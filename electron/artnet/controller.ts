import type {
  ArtNetNetworkConfig,
  ArtNetNode,
  ArtNetPortConfig,
} from '../../shared/types/rdm';
import {
  ADDRESS_COMMAND,
  ARTNET_PORT,
  ArtPollReplyData,
  decodeArtIpProgReply,
  decodeArtPollReply,
  decodeArtRdm,
  decodeArtTodData,
  encodeArtAddress,
  encodeArtIpProg,
  encodeArtPoll,
  encodeArtRdm,
  encodeArtTodControl,
  encodeArtTodRequest,
  OP_IP_PROG_REPLY,
  OP_POLL_REPLY,
  OP_RDM,
  OP_TOD_DATA,
  readOpCode,
} from './codec';
import {
  RDM_COMMAND_CLASS,
  decodeRdmResponse,
  encodeRdmPacket,
  normalizeUid,
  rdmPidLabel,
  type RdmResponsePacket,
} from './rdm';
import { ArtNetTransport, directedBroadcast } from './transport';

export interface ArtNetControllerCallbacks {
  onLog: (line: string) => void;
  onNodes: (nodes: ArtNetNode[]) => void;
}

export interface ArtNetControllerOptions {
  config: ArtNetNetworkConfig;
  callbacks: ArtNetControllerCallbacks;
}

export interface RdmDiscoveryLocation {
  nodeIp: string;
  nodeName: string;
  portIndex: number;
  net: number;
  address: number;
  uids: string[];
}

export interface RdmExchange {
  response: RdmResponsePacket;
  latencyMs: number;
}

interface PendingRdm {
  nodeIp: string;
  uid: string;
  parameterId: number;
  startedAt: number;
  timer: NodeJS.Timeout;
  resolve: (value: RdmExchange | null) => void;
}

interface PendingTod {
  nodeIp: string;
  portIndex: number;
  address: number;
  timer: NodeJS.Timeout;
  resolve: (uids: string[]) => void;
}

const CONTROLLER_UID = '4C55:4D495301';
const RDM_TIMEOUT_MS = 900;
const TOD_TIMEOUT_MS = 900;

export class ArtNetController {
  private config: ArtNetNetworkConfig;
  private readonly callbacks: ArtNetControllerCallbacks;
  private readonly transport: ArtNetTransport;
  private readonly nodes = new Map<string, ArtNetNode>();
  private readonly lastSeen = new Map<string, number>();
  private readonly pendingRdm = new Map<number, PendingRdm>();
  private readonly pendingTod = new Map<string, PendingTod>();
  private readonly queues = new Map<string, Promise<void>>();
  private readonly deviceIndex = new Map<string, { nodeIp: string; portIndex: number }>();
  private readonly bindPortIds = new Map<string, number>();
  private transaction = 0;
  private pollTimer: NodeJS.Timeout | null = null;
  private paused = false;
  private started = false;

  constructor(options: ArtNetControllerOptions) {
    this.config = structuredClone(options.config);
    this.callbacks = options.callbacks;
    this.transport = new ArtNetTransport({
      port: this.config.udpPort,
      onPacket: (packet, remote) => this.handlePacket(packet, remote.address),
      onLog: (line) => this.log(line),
    });
  }

  async start() {
    if (this.started) return;
    this.started = true;

    await this.transport.start(this.config.udpPort);
    this.log(
      `Art-Net 引擎就绪 · 本地 ${this.config.localIp}/${this.config.subnetMask} · ArtPoll ${this.config.artPollIntervalSec}s`
    );

    this.emitNodes();
    this.pollNow();
    this.restartPollTimer();
  }

  stop() {
    this.started = false;
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.pendingRdm.forEach((pending) => {
      clearTimeout(pending.timer);
      pending.resolve(null);
    });
    this.pendingRdm.clear();
    this.pendingTod.forEach((pending) => {
      clearTimeout(pending.timer);
      pending.resolve([]);
    });
    this.pendingTod.clear();
    this.transport.stop();
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    this.log(paused ? 'ArtPoll 后台轮询已暂停（演出锁定）' : 'ArtPoll 后台轮询已恢复');
  }

  async updateConfig(patch: Partial<ArtNetNetworkConfig>) {
    const previousPort = this.config.udpPort;
    const previousInterval = this.config.artPollIntervalSec;
    this.config = { ...this.config, ...patch };

    if (patch.udpPort !== undefined && patch.udpPort !== previousPort) {
      await this.transport.start(this.config.udpPort);
    }
    if (
      patch.artPollIntervalSec !== undefined &&
      patch.artPollIntervalSec !== previousInterval
    ) {
      this.restartPollTimer();
    }
    this.log(
      `网络配置更新 · 接口 ${this.config.adapterName} · ${this.config.transmitMode} · UDP ${this.config.udpPort}`
    );
  }

  pollNow(manual = false) {
    if (this.paused) return;

    const port = this.config.udpPort;
    const poll = encodeArtPoll();
    this.log(
      `TX ArtPoll (0x2000) → 255.255.255.255:${port} · TalkToMe=0x06${
        manual ? ' · 手动触发' : ''
      }`
    );

    if (this.transport.canReceive) {
      this.transport.broadcast(poll);
      const directed = directedBroadcast(this.config.localIp, this.config.subnetMask);
      if (directed) {
        this.transport.send(poll, directed, port);
      }
    }

    this.refreshNodes();
  }

  /** TOD 发现：对所有在线节点、所有启用了 RDM 的输出端口请求设备表 */
  async discover(): Promise<RdmDiscoveryLocation[]> {
    const locations: RdmDiscoveryLocation[] = [];
    const nodes = Array.from(this.nodes.values()).filter((node) => node.status === 'online');

    for (const node of nodes) {
      const ports = node.ports.filter(
        (port) => port.direction === 'Output' && port.rdmEnabled
      );
      for (const port of ports) {
        const nodeIp = port.bindIp || node.ip;
        const address = ((port.subNet & 0x0f) << 4) | (port.universe & 0x0f);
        const uids = await this.requestTod(node, port, address);
        port.todDeviceCount = uids.length;
        uids.forEach((uid) => {
          this.deviceIndex.set(normalizeUid(uid), {
            nodeIp,
            portIndex: port.portIndex,
          });
        });
        this.log(
          `RX ArtTodData (0x8100) ← ${nodeIp} Port ${port.portIndex} · ${uids.length} UIDs`
        );
        locations.push({
          nodeIp,
          nodeName: node.shortName,
          portIndex: port.portIndex,
          net: port.net,
          address,
          uids,
        });
      }
    }

    this.emitNodes();
    return locations;
  }

  locateUid(uid: string): { nodeIp: string; portIndex: number } | null {
    return this.deviceIndex.get(normalizeUid(uid)) ?? null;
  }

  async getParameter(
    nodeIp: string,
    portIndex: number,
    uid: string,
    parameterId: number,
    data: Buffer = Buffer.alloc(0),
    timeoutMs = RDM_TIMEOUT_MS
  ): Promise<RdmExchange | null> {
    return this.requestRdm(
      nodeIp,
      portIndex,
      uid,
      RDM_COMMAND_CLASS.GET,
      parameterId,
      data,
      timeoutMs
    );
  }

  async setParameter(
    nodeIp: string,
    portIndex: number,
    uid: string,
    parameterId: number,
    data: Buffer,
    timeoutMs = RDM_TIMEOUT_MS
  ): Promise<RdmExchange | null> {
    return this.requestRdm(
      nodeIp,
      portIndex,
      uid,
      RDM_COMMAND_CLASS.SET,
      parameterId,
      data,
      timeoutMs
    );
  }

  sendNodeConfig(node: ArtNetNode, patch: Partial<ArtNetNode>) {
    const needsAddress =
      patch.shortName !== undefined ||
      patch.longName !== undefined ||
      patch.locateLedActive !== undefined;

    if (needsAddress) {
      const command =
        patch.locateLedActive === undefined
          ? ADDRESS_COMMAND.none
          : patch.locateLedActive
          ? ADDRESS_COMMAND.ledLocate
          : ADDRESS_COMMAND.ledNormal;
      const packet = encodeArtAddress({
        netSwitch: node.ports[0]?.net ?? 0,
        subSwitch: node.ports[0]?.subNet ?? 0,
        bindIndex: 1,
        shortName: patch.shortName ?? '',
        longName: patch.longName ?? '',
        swIn: node.ports.map((port) => (port.direction === 'Input' ? port.universe : 0)),
        swOut: node.ports.map((port) => (port.direction === 'Output' ? port.universe : 0)),
        command,
      });
      this.log(
        `TX ArtAddress (0x6000) → ${node.ip} · ShortName="${patch.shortName ?? ''}" · Command=0x${command
          .toString(16)
          .toUpperCase()
          .padStart(2, '0')}`
      );
      this.deliverToNode(node, packet);
    }

    if (patch.ip !== undefined || patch.subnetMask !== undefined || patch.dhcpEnabled !== undefined) {
      const command =
        0x01 |
        (patch.dhcpEnabled ? 0x02 : 0) |
        (patch.ip ? 0x04 : 0) |
        (patch.subnetMask ? 0x08 : 0);
      const packet = encodeArtIpProg({
        command,
        ip: patch.ip ?? '0.0.0.0',
        subnetMask: patch.subnetMask ?? '0.0.0.0',
        port: ARTNET_PORT,
      });
      this.log(
        `TX ArtIpProg (0xF800) → ${node.ip} · IP=${patch.ip ?? '-'} Mask=${
          patch.subnetMask ?? '-'
        } Command=0x${command.toString(16).toUpperCase().padStart(2, '0')}`
      );
      this.deliverToNode(node, packet);
    }
  }

  sendPortConfig(node: ArtNetNode, portIndex: number, patch: Partial<ArtNetPortConfig>) {
    const affectsAddress =
      patch.net !== undefined || patch.subNet !== undefined || patch.universe !== undefined;

    if (!affectsAddress) {
      this.log(
        `UPDATE ${node.shortName} Port ${portIndex} · ${Object.keys(patch).join(',')} (本地配置)`
      );
      return;
    }

    const ports = node.ports.map((port) =>
      port.portIndex === portIndex ? { ...port, ...patch } : port
    );
    const packet = encodeArtAddress({
      netSwitch: ports[0]?.net ?? 0,
      subSwitch: ports[0]?.subNet ?? 0,
      bindIndex: 1,
      shortName: '',
      longName: '',
      swIn: ports.map((port) => (port.direction === 'Input' ? port.universe : 0)),
      swOut: ports.map((port) => (port.direction === 'Output' ? port.universe : 0)),
      command: ADDRESS_COMMAND.none,
    });
    this.log(
      `TX ArtAddress (0x6000) → ${node.ip} Port ${portIndex} · Net:Sub:Uni=${ports
        .find((port) => port.portIndex === portIndex)
        ?.net ?? 0}:${patch.subNet ?? ports[0]?.subNet ?? 0}:${
        patch.universe ?? 0
      }`
    );
    this.deliverToNode(node, packet);
  }

  flushTod(node: ArtNetNode, portIndex: number) {
    const port = node.ports.find((item) => item.portIndex === portIndex);
    const net = node.ports[0]?.net ?? 0;
    const packet = encodeArtTodControl(net, 0x01, port?.universe ?? 0);
    this.log(`TX ArtTodControl (0x8200 AtcFlush) → ${node.ip} Port ${portIndex}`);

    if (this.transport.canReceive) {
      this.transport.send(packet, node.ip, ARTNET_PORT);
    }
  }

  getOnlineCount(): number {
    return Array.from(this.nodes.values()).filter((node) => node.status === 'online').length;
  }

  private restartPollTimer() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (!this.started) return;
    const intervalMs = Math.max(1, this.config.artPollIntervalSec) * 1000;
    this.pollTimer = setInterval(() => this.pollNow(), intervalMs);
  }

  private deliverToNode(node: ArtNetNode, packet: Buffer) {
    if (!this.transport.canReceive) {
      this.log(`UDP 未就绪，无法向 ${node.ip} 发送配置`);
      return;
    }
    this.transport.send(packet, node.ip, ARTNET_PORT);
  }

  private transmit(nodeIp: string, packet: Buffer) {
    if (!this.transport.canReceive) {
      this.log(`UDP 未就绪，无法向 ${nodeIp} 发送 RDM 请求`);
      return;
    }
    this.transport.send(packet, nodeIp, ARTNET_PORT);
  }

  private enqueue<T>(key: string, task: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(key) ?? Promise.resolve();
    const next = previous.then(task, task);
    this.queues.set(
      key,
      next.then(
        () => undefined,
        () => undefined
      )
    );
    return next;
  }

  private nextTransaction(): number {
    for (let attempt = 0; attempt < 256; attempt += 1) {
      this.transaction = (this.transaction + 1) & 0xff;
      if (!this.pendingRdm.has(this.transaction)) return this.transaction;
    }
    return this.transaction;
  }

  private requestTod(node: ArtNetNode, port: ArtNetPortConfig, address: number): Promise<string[]> {
    const nodeIp = port.bindIp || node.ip;
    const key = this.portKey(nodeIp, port.portIndex);
    return this.enqueue(
      key,
      () =>
        new Promise<string[]>((resolve) => {
          const packet = encodeArtTodRequest({
            rdmVer: 1,
            net: port.net,
            command: 0x00,
            addresses: [address],
          });
          const timer = setTimeout(() => {
            this.pendingTod.delete(key);
            this.log(
              `ArtTodData 超时 ← ${nodeIp} Port ${port.portIndex} · 未收到设备表`
            );
            resolve([]);
          }, TOD_TIMEOUT_MS);

          this.pendingTod.set(key, {
            nodeIp,
            portIndex: port.portIndex,
            address,
            timer,
            resolve,
          });

          this.log(
            `TX ArtTodRequest (0x8000) → ${nodeIp} Port ${port.portIndex} · Net ${port.net} Addr 0x${address
              .toString(16)
              .toUpperCase()
              .padStart(2, '0')}`
          );
          this.transmit(nodeIp, packet);
        })
    );
  }

  private requestRdm(
    nodeIp: string,
    portIndex: number,
    uid: string,
    commandClass: number,
    parameterId: number,
    data: Buffer,
    timeoutMs: number
  ): Promise<RdmExchange | null> {
    const key = this.portKey(nodeIp, portIndex);
    return this.enqueue(
      key,
      () =>
        new Promise<RdmExchange | null>((resolve) => {
          const attemptSend = () => {
            const transaction = this.nextTransaction();
            const packet = encodeRdmPacket({
              destinationUid: uid,
              sourceUid: CONTROLLER_UID,
              transaction,
              portId: this.bindPortIds.get(key) ?? Math.max(0, portIndex - 1),
              messageCount: 0,
              subDevice: 0,
              commandClass,
              parameterId,
              data,
            });
            const startedAt = Date.now();
            const timer = setTimeout(() => {
              this.pendingRdm.delete(transaction);
              this.log(
                `RDM 超时 · ${nodeIp} Port ${portIndex} · ${uid} ${rdmPidLabel(parameterId)}`
              );
              resolve(null);
            }, timeoutMs);

            this.pendingRdm.set(transaction, {
              nodeIp,
              uid,
              parameterId,
              startedAt,
              timer,
              resolve,
            });
            this.transmit(nodeIp, encodeArtRdm(packet));
          };

          attemptSend();
        })
    );
  }

  private handlePacket(packet: Buffer, remoteAddress: string) {
    const opCode = readOpCode(packet);
    if (opCode === null) return;

    if (opCode === OP_POLL_REPLY) {
      const reply = decodeArtPollReply(packet);
      if (!reply) return;
      this.applyPollReply(reply);
      this.log(
        `RX ArtPollReply (0x2100) ← ${reply.ip} (${reply.shortName} · Bind ${
          reply.bindIndex || 1
        } · ${reply.numPorts} Ports)${remoteAddress ? ` · from ${remoteAddress}` : ''}`
      );
      return;
    }

    if (opCode === OP_IP_PROG_REPLY) {
      const reply = decodeArtIpProgReply(packet);
      if (!reply) return;
      this.applyIpProgReply(remoteAddress, reply.ip, reply.subnetMask);
      this.log(
        `RX ArtIpProgReply (0xF900) ← ${reply.ip} · IP=${reply.ip} Mask=${reply.subnetMask}`
      );
      return;
    }

    if (opCode === OP_TOD_DATA) {
      this.handleTodData(packet, remoteAddress);
      return;
    }

    if (opCode === OP_RDM) {
      this.handleRdmResponse(packet, remoteAddress);
    }
  }

  private handleTodData(packet: Buffer, remoteAddress: string) {
    const data = decodeArtTodData(packet);
    if (!data) return;

    const exactKey = this.portKey(remoteAddress, data.port);
    let resolvedKey: string | null = this.pendingTod.has(exactKey) ? exactKey : null;

    if (!resolvedKey) {
      const candidates = Array.from(this.pendingTod.entries()).filter(([key]) =>
        key.startsWith(`${remoteAddress}#`)
      );
      const byAddress = candidates.find(([, value]) => value.address === data.address);
      if (byAddress) {
        resolvedKey = byAddress[0];
      } else if (candidates.length === 1) {
        resolvedKey = candidates[0][0];
      }
    }

    if (!resolvedKey) return;
    const pending = this.pendingTod.get(resolvedKey);
    if (!pending) return;

    this.pendingTod.delete(resolvedKey);
    clearTimeout(pending.timer);
    pending.resolve(data.uids);
  }

  private handleRdmResponse(packet: Buffer, remoteAddress: string) {
    const rdmPacket = decodeArtRdm(packet);
    if (!rdmPacket) return;

    const response = decodeRdmResponse(rdmPacket);
    if (!response) return;

    const pending = this.pendingRdm.get(response.transaction);
    if (!pending) return;
    if (pending.nodeIp !== remoteAddress) return;
    if (normalizeUid(response.sourceUid) !== normalizeUid(pending.uid)) return;

    this.pendingRdm.delete(response.transaction);
    clearTimeout(pending.timer);
    pending.resolve({
      response,
      latencyMs: Math.max(0, Date.now() - pending.startedAt),
    });
  }

  private applyPollReply(reply: ArtPollReplyData) {
    const bindIndex = Math.max(1, reply.bindIndex || 1);
    const existingEntry = Array.from(this.nodes.entries()).find(([, node]) => {
      if (node.ip === reply.ip) return true;
      return reply.mac !== '00:00:00:00:00:00' && node.mac === reply.mac;
    });
    const existing = existingEntry?.[1];
    const previousPortCount = existing?.ports.length ?? 0;
    const key = this.nodeKey(reply.ip, 1);
    const id = existing?.id ?? `node-${reply.ip.replace(/\./g, '-')}`;
    const node = this.mergeNode(existing, reply, id, bindIndex);

    if (node.ports.length !== previousPortCount) {
      this.log(
        `端口合并 ← ${node.shortName} (${reply.ip}) · Bind ${bindIndex} · 共 ${node.ports.length} 个 DMX 端口`
      );
    }

    if (existingEntry && existingEntry[0] !== key) {
      this.nodes.delete(existingEntry[0]);
      this.lastSeen.delete(existingEntry[0]);
    }

    this.nodes.set(key, node);
    this.lastSeen.set(key, Date.now());
    this.emitNodes();
  }

  private applyIpProgReply(previousIp: string, ip: string, subnetMask: string) {
    const entry = Array.from(this.nodes.entries()).find(([, node]) => node.ip === previousIp);
    if (!entry) return;

    const [oldKey, node] = entry;
    const updated: ArtNetNode = {
      ...node,
      ip,
      subnetMask,
      ports: node.ports.map((port) =>
        (port.bindIp ?? previousIp) === previousIp ? { ...port, bindIp: ip } : port
      ),
    };
    this.nodes.delete(oldKey);

    const newKey = this.nodeKey(ip, 1);
    this.nodes.set(newKey, updated);
    this.lastSeen.set(newKey, Date.now());
    this.emitNodes();
  }

  private mergeNode(
    existing: ArtNetNode | undefined,
    reply: ArtPollReplyData,
    id: string,
    bindIndex: number
  ): ArtNetNode {
    return {
      id,
      shortName: reply.shortName || existing?.shortName || 'Unnamed Node',
      longName: reply.longName || existing?.longName || '',
      ip: reply.ip,
      subnetMask: existing?.subnetMask ?? '255.0.0.0',
      mac: reply.mac,
      dhcpEnabled: (reply.status2 & 0x40) !== 0,
      firmwareVersion: `v${reply.versionHi}.${reply.versionLo}`,
      oemCode: reply.oemCode,
      estaCode: reply.estaCode,
      status: 'online',
      locateLedActive: existing?.locateLedActive ?? false,
      lastPollAgoSec: 0,
      artDmxPacketsPerSec: existing?.artDmxPacketsPerSec ?? 0,
      artRdmErrorCount: existing?.artRdmErrorCount ?? 0,
      ports: this.buildPorts(existing, reply, bindIndex),
    };
  }

  private buildPorts(
    existing: ArtNetNode | undefined,
    reply: ArtPollReplyData,
    bindIndex: number
  ): ArtNetPortConfig[] {
    const bindIp = reply.ip;
    const existingPorts = existing?.ports ?? [];
    const groupPorts = existingPorts.filter(
      (port) =>
        (port.bindIp ?? existing?.ip ?? bindIp) === bindIp &&
        (port.bindIndex ?? 1) === bindIndex
    );

    // Art-Net 4 用 BindIndex 分页；旧版多 IP 节点则每个 IP 视为一组端口
    const groupStart =
      groupPorts.length > 0
        ? Math.min(...groupPorts.map((port) => port.portIndex))
        : bindIndex > 1
        ? (bindIndex - 1) * 4 + 1
        : existingPorts.reduce((max, port) => Math.max(max, port.portIndex), 0) + 1;

    const ports: ArtNetPortConfig[] = Array.from({ length: reply.numPorts }, (_, index) => {
      const portIndex = groupStart + index;
      const previous = existingPorts.find((port) => port.portIndex === portIndex);
      const portType = reply.portTypes[index] ?? 0;
      const isOutput = (portType & 0x80) !== 0;
      const isInput = (portType & 0x40) !== 0;
      const direction: ArtNetPortConfig['direction'] = isOutput
        ? 'Output'
        : isInput
        ? 'Input'
        : 'Disabled';
      const universe = (isOutput ? reply.swOut[index] : reply.swIn[index]) ?? 0;
      const portAddress =
        ((reply.netSwitch & 0x7f) << 8) |
        ((reply.subSwitch & 0x0f) << 4) |
        ((universe ?? 0) & 0x0f);

      this.bindPortIds.set(this.portKey(bindIp, portIndex), index);

      return {
        portIndex,
        label:
          previous?.label ??
          `Port ${portIndex} · ${direction === 'Output' ? 'Out' : direction === 'Input' ? 'In' : 'Off'}`,
        direction,
        protocol: 'Art-Net 4',
        universeId: portAddress + 1,
        net: reply.netSwitch,
        subNet: reply.subSwitch,
        universe: (universe ?? 0) & 0x0f,
        rdmEnabled: previous?.rdmEnabled ?? direction === 'Output',
        mergeMode: previous?.mergeMode ?? 'HTP',
        refreshRateHz: reply.refreshRateHz,
        todDeviceCount: previous?.todDeviceCount ?? 0,
        bindIndex,
        bindIp,
      };
    });

    const kept = existingPorts.filter(
      (port) =>
        (port.bindIp ?? existing?.ip ?? bindIp) !== bindIp ||
        (port.bindIndex ?? 1) !== bindIndex
    );
    return [...kept, ...ports].sort((a, b) => a.portIndex - b.portIndex);
  }

  private refreshNodes() {
    const now = Date.now();
    const timeoutMs = Math.max(1, this.config.artPollIntervalSec) * 3000;

    this.nodes.forEach((node, key) => {
      const seen = this.lastSeen.get(key) ?? now;
      const elapsed = now - seen;
      const wasOnline = node.status === 'online';
      node.lastPollAgoSec = Math.floor(elapsed / 1000);
      node.status = elapsed <= timeoutMs ? 'online' : 'offline';

      if (wasOnline && node.status === 'offline') {
        this.log(`节点心跳超时 → ${node.shortName} (${node.ip}) 已标记离线`);
      }
    });

    this.emitNodes();
  }

  private emitNodes() {
    const nodes = Array.from(this.nodes.values())
      .sort((a, b) => a.ip.localeCompare(b.ip))
      .map((node) => structuredClone(node));
    this.callbacks.onNodes(nodes);
  }

  private portKey(nodeIp: string, portIndex: number) {
    return `${nodeIp}#${portIndex}`;
  }

  private nodeKey(ip: string, bindIndex: number) {
    return `${ip}#${bindIndex}`;
  }

  private log(line: string) {
    this.callbacks.onLog(line);
  }
}
