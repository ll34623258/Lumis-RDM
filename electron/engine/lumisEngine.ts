import { execFile } from 'node:child_process';
import os from 'node:os';
import { promisify } from 'node:util';
import type {
  ArtPollResult,
  ArtNetNodeUpdateResult,
  BatchOperationResult,
  BatchWriteItemResult,
  ConflictResolution,
  FixtureUpdateResult,
  LumisApi,
  LumisSnapshot,
  ScanDiscoveryResult,
} from '../../shared/api';
import type {
  ArtNetNetworkConfig,
  ArtNetNode,
  ArtNetPortConfig,
  BatchWritePlanItem,
  DisplayMode,
  DmxPersonality,
  FanMode,
  FixtureSensors,
  NetworkInterfaceInfo,
  RdmFixture,
  UniverseConfig,
} from '../../shared/types/rdm';
import { findNextFreeAddress, getActivePersonality } from '../../shared/domain/rdm';
import { LumisStore } from '../../shared/store';
import { INITIAL_ARTNET_CONFIG } from '../../src/data/rdmFixtures';
import { ArtNetController, RdmDiscoveryLocation, RdmExchange } from '../artnet/controller';
import {
  RDM_PID,
  RDM_RESPONSE_TYPE,
  decodeAscii,
  decodeDeviceInfo,
  decodeHours,
  decodeSensorValue,
  normalizeUid,
  rdmPidLabel,
} from '../artnet/rdm';

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const FAN_MODES: FanMode[] = ['Auto', 'Studio Silent', 'High Cooling'];
const DISPLAY_MODES: DisplayMode[] = ['Auto', 'Always On', 'Off'];
const SENSOR_FIELDS: (keyof FixtureSensors)[] = ['headTempC', 'baseTempC', 'fanRpm', 'voltageV'];
const CATEGORY_ACCENTS: Record<RdmFixture['category'], string> = {
  'Moving Head': '#F59E0B',
  Wash: '#38BDF8',
  Profile: '#34D399',
  Strobe: '#A78BFA',
  Hazer: '#22D3EE',
};

interface DeviceLocation {
  nodeIp: string;
  portIndex: number;
}

interface RdmDeviceRead {
  footprint: number;
  dmxAddress: number;
  activePersonalityId: number;
  identifyActive: boolean;
  panInvert: boolean;
  tiltInvert: boolean;
  firmwareVersion: string;
  label: string;
  manufacturer: string;
  model: string;
  deviceHours: number;
  lampHours: number;
  sensors: FixtureSensors;
  fanMode: FanMode | null;
  displayMode: DisplayMode | null;
  latencyMs: number;
}

function isLocateOnlyPatch(patch: Partial<ArtNetNode>): boolean {
  return Object.keys(patch).length === 1 && 'locateLedActive' in patch;
}

/** DMX 域由真实在线的 Art-Net 节点输出端口动态生成 */
function buildUniverses(nodes: ArtNetNode[]): UniverseConfig[] {
  const universes = new Map<number, UniverseConfig>();
  nodes.forEach((node) => {
    node.ports.forEach((port) => {
      if (port.direction !== 'Output' || universes.has(port.universeId)) return;
      universes.set(port.universeId, {
        id: port.universeId,
        name: `${node.shortName} · Port ${port.portIndex}`,
        protocol: 'Art-Net 4',
        nodeName: node.shortName,
        nodeIp: node.ip,
        portLabel: port.label,
        refreshRateHz: port.refreshRateHz,
      });
    });
  });
  return [...universes.values()].sort((a, b) => a.id - b.id);
}

const VIRTUAL_ADAPTER_PATTERN =
  /(vmware|virtualbox|vbox|hyper-?v|vethernet|wsl|vpn|tap|tun|docker|loopback|zerotier|tailscale|radmin|bluetooth|virtual)/i;

const execFileAsync = promisify(execFile);

const WINDOWS_INTERFACE_SCRIPT = [
  "$ErrorActionPreference='SilentlyContinue';",
  '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8;',
  '$adapters=@{}; Get-NetAdapter | ForEach-Object { $adapters[[string]$_.ifIndex]=$_ };',
  'Get-NetIPAddress -AddressFamily IPv4 | ForEach-Object {',
  '$a=$adapters[[string]$_.InterfaceIndex];',
  "[pscustomobject]@{name=$_.InterfaceAlias;address=$_.IPAddress;prefixLength=[int]$_.PrefixLength;addressState=[string]$_.AddressState;mac=$(if($a){[string]$a.MacAddress}else{''});description=$(if($a){[string]$a.InterfaceDescription}else{''});status=$(if($a){[string]$a.Status}else{''})}",
  '} | ConvertTo-Json -Compress',
].join(' ');

interface WindowsInterfaceRecord {
  name?: string;
  address?: string;
  prefixLength?: number;
  addressState?: string;
  mac?: string;
  description?: string;
  status?: string;
}

function prefixToMask(prefix: number): string {
  const normalized = Math.max(0, Math.min(32, prefix));
  const mask = normalized === 0 ? 0 : (0xffffffff << (32 - normalized)) >>> 0;
  return [24, 16, 8, 0].map((shift) => (mask >>> shift) & 0xff).join('.');
}

function interfaceScore(item: NetworkInterfaceInfo): number {
  return (
    (item.isVirtual ? 4 : 0) +
    (item.status && item.status !== 'Up' ? 2 : 0) +
    (item.address.startsWith('169.254.') ? 1 : 0)
  );
}

function sortNetworkInterfaces(list: NetworkInterfaceInfo[]): NetworkInterfaceInfo[] {
  return list.sort(
    (a, b) =>
      interfaceScore(a) - interfaceScore(b) ||
      a.name.localeCompare(b.name) ||
      a.address.localeCompare(b.address)
  );
}

/** Node 自带枚举只返回已启用且就绪的网卡；Windows 下补充枚举全部 IPv4 配置 */
function collectNetworkInterfaces(): NetworkInterfaceInfo[] {
  const result: NetworkInterfaceInfo[] = [];
  for (const [name, entries] of Object.entries(os.networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family !== 'IPv4' || entry.internal) continue;
      result.push({
        name,
        address: entry.address,
        netmask: entry.netmask,
        mac: entry.mac,
        isVirtual: VIRTUAL_ADAPTER_PATTERN.test(name),
      });
    }
  }

  return sortNetworkInterfaces(result);
}

async function collectNetworkInterfacesAsync(): Promise<NetworkInterfaceInfo[]> {
  if (process.platform !== 'win32') return collectNetworkInterfaces();

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', WINDOWS_INTERFACE_SCRIPT],
      { timeout: 5000, windowsHide: true, encoding: 'utf8', maxBuffer: 1024 * 1024 }
    );
    const raw = String(stdout).trim();
    if (!raw) return collectNetworkInterfaces();

    const parsed = JSON.parse(raw) as WindowsInterfaceRecord | WindowsInterfaceRecord[];
    const records = Array.isArray(parsed) ? parsed : [parsed];
    const list = records
      .filter((record) => Boolean(record.address) && !record.address!.startsWith('127.'))
      .map<NetworkInterfaceInfo>((record) => ({
        name: record.name || '未知网卡',
        address: record.address!,
        netmask: prefixToMask(record.prefixLength ?? 0),
        mac: record.mac ?? '',
        isVirtual: VIRTUAL_ADAPTER_PATTERN.test(
          `${record.name ?? ''} ${record.description ?? ''}`
        ),
        status: record.status || record.addressState || undefined,
        description: record.description || undefined,
      }));

    if (list.length > 0) return sortNetworkInterfaces(list);
  } catch {
    // PowerShell 不可用时退回 Node 自带枚举
  }

  return collectNetworkInterfaces();
}

function detectNetworkConfig(base: ArtNetNetworkConfig): ArtNetNetworkConfig {
  const primary = collectNetworkInterfaces()[0];
  if (!primary) return base;
  return {
    ...base,
    adapterName: primary.name,
    localIp: primary.address,
    subnetMask: primary.netmask,
  };
}

function isAck(exchange: RdmExchange): boolean {
  const type = exchange.response.responseType;
  return type === RDM_RESPONSE_TYPE.ACK || type === RDM_RESPONSE_TYPE.ACK_OVERFLOW;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function pad3(value: number): string {
  return String(value).padStart(3, '0');
}

function hex4(value: number): string {
  return value.toString(16).toUpperCase().padStart(4, '0');
}

function inferCategory(manufacturer: string, model: string): RdmFixture['category'] {
  const text = `${manufacturer} ${model}`.toLowerCase();
  if (text.includes('hazer') || text.includes('atme')) return 'Hazer';
  if (text.includes('strobe') || text.includes('jdc')) return 'Strobe';
  if (text.includes('wash') || text.includes('x5')) return 'Wash';
  if (text.includes('profile') || text.includes('source four')) return 'Profile';
  return 'Moving Head';
}

export class LumisEngine implements LumisApi {
  private readonly store: LumisStore;
  private readonly controller: ArtNetController;
  private readonly deviceLocations = new Map<string, DeviceLocation>();
  private syncChain: Promise<unknown> = Promise.resolve();

  constructor() {
    const artNetConfig = detectNetworkConfig(INITIAL_ARTNET_CONFIG);

    this.store = new LumisStore({
      universes: [],
      fixtures: [],
      artNetConfig,
      artNetNodes: [],
      packetLogs: [],
    });

    this.controller = new ArtNetController({
      config: artNetConfig,
      callbacks: {
        onLog: (line) => this.store.appendPacketLog(line),
        onNodes: (nodes) => {
          this.store.setArtNetNodes(nodes);
          this.store.setUniverses(buildUniverses(nodes));
        },
      },
    });
  }

  async start() {
    const [primary] = await collectNetworkInterfacesAsync();
    const current = this.store.getSnapshot().artNetConfig;
    if (
      primary &&
      (primary.address !== current.localIp ||
        primary.netmask !== current.subnetMask ||
        primary.name !== current.adapterName)
    ) {
      await this.updateNetworkConfig({
        adapterName: primary.name,
        localIp: primary.address,
        subnetMask: primary.netmask,
      });
    }

    await this.controller.start();
    // 等待首轮 ArtPollReply 到达后，再用真实 RDM 读回校验设备表
    void (async () => {
      await delay(700);
      await this.queueSync(() => this.scanRdm(false));
    })().catch(() => undefined);
  }

  stop() {
    this.controller.stop();
  }

  getSnapshotSync(): LumisSnapshot {
    return this.store.getSnapshot();
  }

  async getSnapshot(): Promise<LumisSnapshot> {
    return this.store.getSnapshot();
  }

  subscribe(listener: (snapshot: LumisSnapshot) => void): () => void {
    return this.store.subscribe(listener);
  }

  async clearPacketLogs() {
    this.store.clearPacketLogs();
  }

  async getNetworkInterfaces(): Promise<NetworkInterfaceInfo[]> {
    return collectNetworkInterfacesAsync();
  }

  async setShowModeLocked(locked: boolean) {
    this.store.setShowModeLocked(locked);
    this.controller.setPaused(locked);
    this.store.appendPacketLog(
      locked ? '演出锁定已启用 · 后端拦截全部 RDM SET' : '演出锁定已解除 · 恢复 RDM 参数写入'
    );
  }

  async scanDiscovery(): Promise<ScanDiscoveryResult> {
    const snapshot = this.store.getSnapshot();
    if (snapshot.showModeLocked || snapshot.isScanning) {
      return { total: snapshot.fixtures.length };
    }

    this.store.setScanning(true);
    try {
      this.controller.pollNow(true);
      await delay(600);
      const { added } = await this.queueSync(() => this.scanRdm(true));
      return { discovered: added[0], total: this.store.getSnapshot().fixtures.length };
    } finally {
      this.store.setScanning(false);
    }
  }

  async updateFixture(id: string, patch: Partial<RdmFixture>): Promise<FixtureUpdateResult> {
    const snapshot = this.store.getSnapshot();
    const fixture = snapshot.fixtures.find((item) => item.id === id);
    if (!fixture) return { applied: false };

    if (snapshot.showModeLocked) {
      this.store.appendPacketLog(
        `SET 被演出锁定拦截 · ${fixture.uid} · ${Object.keys(patch).join(',')}`
      );
      return { applied: false };
    }

    const local: Partial<RdmFixture> = {};
    let allApplied = true;

    for (const [key, value] of Object.entries(patch)) {
      switch (key) {
        case 'label':
          local.label = String(value ?? '');
          break;
        case 'displayInvert':
          local.displayInvert = Boolean(value);
          break;
        case 'dmxAddress': {
          const address = Math.max(1, Math.min(512, Number(value) || 1));
          const data = Buffer.alloc(2);
          data.writeUInt16BE(address, 0);
          if (await this.applySet(fixture, RDM_PID.DMX_START_ADDRESS, data, pad3(address))) {
            local.dmxAddress = address;
          } else {
            allApplied = false;
          }
          break;
        }
        case 'activePersonalityId': {
          const personalityId = Number(value) || 1;
          if (
            await this.applySet(
              fixture,
              RDM_PID.DMX_PERSONALITY,
              Buffer.from([personalityId & 0xff]),
              `#${personalityId}`
            )
          ) {
            local.activePersonalityId = personalityId;
          } else {
            allApplied = false;
          }
          break;
        }
        case 'identifyActive': {
          const active = Boolean(value);
          if (
            await this.applySet(
              fixture,
              RDM_PID.IDENTIFY_DEVICE,
              Buffer.from([active ? 1 : 0]),
              active ? 'ON' : 'OFF'
            )
          ) {
            local.identifyActive = active;
          } else {
            allApplied = false;
          }
          break;
        }
        case 'panInvert': {
          const active = Boolean(value);
          if (
            await this.applySet(
              fixture,
              RDM_PID.PAN_INVERT,
              Buffer.from([active ? 1 : 0]),
              active ? 'ON' : 'OFF'
            )
          ) {
            local.panInvert = active;
          } else {
            allApplied = false;
          }
          break;
        }
        case 'tiltInvert': {
          const active = Boolean(value);
          if (
            await this.applySet(
              fixture,
              RDM_PID.TILT_INVERT,
              Buffer.from([active ? 1 : 0]),
              active ? 'ON' : 'OFF'
            )
          ) {
            local.tiltInvert = active;
          } else {
            allApplied = false;
          }
          break;
        }
        case 'fanMode': {
          const mode = value as FanMode;
          const index = Math.max(0, FAN_MODES.indexOf(mode));
          if (
            await this.applySet(
              fixture,
              RDM_PID.FAN_CONTROL,
              Buffer.from([index]),
              mode
            )
          ) {
            local.fanMode = mode;
          } else {
            allApplied = false;
          }
          break;
        }
        case 'displayMode': {
          const mode = value as DisplayMode;
          const index = Math.max(0, DISPLAY_MODES.indexOf(mode));
          if (
            await this.applySet(
              fixture,
              RDM_PID.DISPLAY_MODE,
              Buffer.from([index]),
              mode
            )
          ) {
            local.displayMode = mode;
          } else {
            allApplied = false;
          }
          break;
        }
        default:
          (local as unknown as Record<string, unknown>)[key] = value;
          break;
      }
    }

    if (Object.keys(local).length > 0) {
      this.store.applyRemoteFixturePatch(id, local);
    }
    return { applied: allApplied };
  }

  async toggleIdentify(id: string) {
    const snapshot = this.store.getSnapshot();
    const fixture = snapshot.fixtures.find((item) => item.id === id);
    if (!fixture) return;

    if (snapshot.showModeLocked) {
      this.store.appendPacketLog(`SET 被演出锁定拦截 · ${fixture.uid} · IDENTIFY_DEVICE`);
      return;
    }

    const active = !fixture.identifyActive;
    if (
      await this.applySet(
        fixture,
        RDM_PID.IDENTIFY_DEVICE,
        Buffer.from([active ? 1 : 0]),
        active ? 'ON' : 'OFF'
      )
    ) {
      this.store.applyRemoteFixturePatch(id, { identifyActive: active });
    }
  }

  async batchIdentify(ids: string[], active: boolean): Promise<BatchOperationResult> {
    if (this.store.getSnapshot().showModeLocked) {
      this.store.appendPacketLog('批量 Identify 被演出锁定拦截');
      return { count: 0 };
    }

    let count = 0;
    for (const id of ids) {
      const fixture = this.store.getSnapshot().fixtures.find((item) => item.id === id);
      if (!fixture || !fixture.online) continue;
      if (
        await this.applySet(
          fixture,
          RDM_PID.IDENTIFY_DEVICE,
          Buffer.from([active ? 1 : 0]),
          active ? 'ON' : 'OFF'
        )
      ) {
        this.store.applyRemoteFixturePatch(id, { identifyActive: active });
        count += 1;
      }
    }
    return { count };
  }

  async resolveConflict(fixtureId: string): Promise<ConflictResolution | null> {
    const snapshot = this.store.getSnapshot();
    if (snapshot.showModeLocked) {
      this.store.appendPacketLog('冲突修复被演出锁定拦截');
      return null;
    }

    const target = snapshot.fixtures.find((fixture) => fixture.id === fixtureId);
    if (!target) return null;

    const needed = getActivePersonality(target).channels;
    const peers = snapshot.fixtures.filter(
      (fixture) => fixture.universeId === target.universeId
    );
    const address = findNextFreeAddress(peers, target.id, needed);

    const data = Buffer.alloc(2);
    data.writeUInt16BE(address, 0);
    await this.applySet(target, RDM_PID.DMX_START_ADDRESS, data, pad3(address));
    // 即使设备暂时离线，也先把控制台配接顺延，避免后续演出冲突
    this.store.applyRemoteFixturePatch(target.id, { dmxAddress: address });
    return { fixtureLabel: target.label, address };
  }

  async autoPatchUniverse(universeId?: number) {
    if (this.store.getSnapshot().showModeLocked) {
      this.store.appendPacketLog('自动顺延编址被演出锁定拦截');
      return;
    }

    const snapshot = this.store.getSnapshot();
    const universeIds = universeId
      ? [universeId]
      : snapshot.universes.map((universe) => universe.id);
    const plan: { fixture: RdmFixture; address: number }[] = [];

    universeIds.forEach((uid) => {
      const universeFixtures = snapshot.fixtures
        .filter((fixture) => fixture.universeId === uid)
        .sort((a, b) => a.dmxAddress - b.dmxAddress);

      let cursor = 1;
      universeFixtures.forEach((fixture) => {
        const channels = getActivePersonality(fixture).channels;
        if (cursor + channels - 1 <= 512) {
          plan.push({ fixture, address: cursor });
          cursor += channels;
        }
      });
    });

    for (const item of plan) {
      if (item.address === item.fixture.dmxAddress) continue;
      const data = Buffer.alloc(2);
      data.writeUInt16BE(item.address, 0);
      await this.applySet(item.fixture, RDM_PID.DMX_START_ADDRESS, data, pad3(item.address));
      this.store.applyRemoteFixturePatch(item.fixture.id, { dmxAddress: item.address });
    }
  }

  async setHighCooling(fixtureId: string) {
    const snapshot = this.store.getSnapshot();
    if (snapshot.showModeLocked) {
      this.store.appendPacketLog('强冷模式 SET 被演出锁定拦截');
      return;
    }

    const fixture = snapshot.fixtures.find((item) => item.id === fixtureId);
    if (!fixture) return;

    const applied = await this.applySet(
      fixture,
      RDM_PID.FAN_CONTROL,
      Buffer.from([Math.max(0, FAN_MODES.indexOf('High Cooling'))]),
      'High Cooling'
    );
    if (applied) {
      this.store.applyRemoteFixturePatch(fixtureId, { fanMode: 'High Cooling' });
    } else {
      this.store.appendPacketLog(
        `厂商私有 PID 0x8010 FAN_CONTROL 不可用 · ${fixture.uid} 保持原散热策略`
      );
    }
  }

  async pingDevice(fixtureId: string) {
    const fixture = this.store
      .getSnapshot()
      .fixtures.find((item) => item.id === fixtureId);
    if (!fixture) return;

    const location = this.resolveLocation(fixture);
    if (!location) {
      this.store.applyRemoteFixturePatch(fixtureId, { online: false, rdmLatencyMs: 0 });
      this.store.appendPacketLog(`RDM 探测失败 · ${fixture.uid} 未在 TOD 中定位`);
      return;
    }

    const exchange = await this.controller.getParameter(
      location.nodeIp,
      location.portIndex,
      fixture.uid,
      RDM_PID.DEVICE_INFO
    );

    if (!exchange || !isAck(exchange)) {
      this.store.applyRemoteFixturePatch(fixtureId, { online: false, rdmLatencyMs: 0 });
      this.store.appendPacketLog(`RDM 探测超时 · ${fixture.uid} · ${location.nodeIp}`);
      return;
    }

    const sensors = await this.readSensors(
      location.nodeIp,
      location.portIndex,
      fixture.uid,
      fixture.sensors
    );
    this.store.applyRemoteFixturePatch(fixtureId, {
      online: true,
      sensors,
      rdmLatencyMs: round1(exchange.latencyMs),
    });
    this.store.appendPacketLog(
      `RDM 探测成功 · ${fixture.uid} · DEVICE_INFO ACK (${exchange.latencyMs.toFixed(1)}ms)`
    );
  }

  async batchWriteAddresses(items: BatchWritePlanItem[]): Promise<BatchOperationResult> {
    if (this.store.getSnapshot().showModeLocked) {
      this.store.appendPacketLog('批量写码被演出锁定拦截');
      return { count: 0, results: [] };
    }

    const results: BatchWriteItemResult[] = [];
    let count = 0;

    for (const item of items) {
      const fixture = this.store
        .getSnapshot()
        .fixtures.find((entry) => entry.id === item.fixtureId);
      if (!fixture) {
        results.push({
          fixtureId: item.fixtureId,
          uid: '-',
          address: item.newAddress,
          success: false,
          message: '未找到灯具',
        });
        continue;
      }

      const data = Buffer.alloc(2);
      data.writeUInt16BE(item.newAddress, 0);
      const success = await this.applySet(
        fixture,
        RDM_PID.DMX_START_ADDRESS,
        data,
        pad3(item.newAddress)
      );

      if (success) {
        this.store.applyRemoteFixturePatch(fixture.id, {
          dmxAddress: item.newAddress,
          label: item.newLabel ?? fixture.label,
        });
        count += 1;
      }

      results.push({
        fixtureId: fixture.id,
        uid: fixture.uid,
        address: item.newAddress,
        success,
        message: success ? 'ACK' : 'NACK / 超时',
      });
    }

    return { count, results };
  }

  async reorderFixture(dragId: string, targetId: string) {
    this.store.reorderFixture(dragId, targetId);
  }

  async moveFixtureStep(id: string, direction: 'up' | 'down', visibleIds: string[]) {
    this.store.moveFixtureStep(id, direction, visibleIds);
  }

  async applyCustomOrder(orderedIds: string[]) {
    this.store.applyCustomOrder(orderedIds);
  }

  async updateArtNetNode(
    nodeId: string,
    patch: Partial<ArtNetNode>
  ): Promise<ArtNetNodeUpdateResult> {
    const snapshot = this.store.getSnapshot();
    if (snapshot.showModeLocked && !isLocateOnlyPatch(patch)) {
      return { universesSynced: false };
    }

    const node = snapshot.artNetNodes.find((item) => item.id === nodeId);
    if (!node) return { universesSynced: false };

    this.controller.sendNodeConfig(node, patch);
    return { universesSynced: this.store.applyArtNetNodePatch(nodeId, patch).universesSynced };
  }

  async updateArtNetPort(
    nodeId: string,
    portIndex: number,
    patch: Partial<ArtNetPortConfig>
  ) {
    const node = this.store
      .getSnapshot()
      .artNetNodes.find((item) => item.id === nodeId);
    if (!node) return;

    this.controller.sendPortConfig(node, portIndex, patch);
    this.store.patchArtNetPort(nodeId, portIndex, patch);
  }

  async flushNodeTod(nodeId: string, portIndex: number) {
    const node = this.store
      .getSnapshot()
      .artNetNodes.find((item) => item.id === nodeId);
    if (!node) return;
    this.controller.flushTod(node, portIndex);
  }

  async updateNetworkConfig(patch: Partial<ArtNetNetworkConfig>) {
    this.store.setNetworkConfig(patch);
    await this.controller.updateConfig(patch);
  }

  async sendArtPoll(): Promise<ArtPollResult> {
    this.controller.pollNow(true);
    await delay(150);
    return { onlineCount: this.controller.getOnlineCount() };
  }

  private queueSync<T>(task: () => Promise<T>): Promise<T> {
    const next = this.syncChain.then(task, task);
    this.syncChain = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  private async scanRdm(addUnknown: boolean): Promise<{ added: RdmFixture[] }> {
    const locations = await this.controller.discover();
    const found = new Set<string>();
    const added: RdmFixture[] = [];

    locations.forEach((location) => {
      location.uids.forEach((uid) => {
        this.deviceLocations.set(normalizeUid(uid), {
          nodeIp: location.nodeIp,
          portIndex: location.portIndex,
        });
      });
    });

    for (const location of locations) {
      for (const uid of location.uids) {
        const key = normalizeUid(uid);
        found.add(key);
        const existing = this.store
          .getSnapshot()
          .fixtures.find((fixture) => normalizeUid(fixture.uid) === key);

        const read = await this.readDevice(location, uid, existing);
        if (!read) {
          if (existing) {
            this.store.applyRemoteFixturePatch(existing.id, {
              online: false,
              rdmLatencyMs: 0,
            });
          }
          this.store.appendPacketLog(
            `RDM 读取失败 · ${uid} · ${location.nodeIp} Port ${location.portIndex}`
          );
          continue;
        }

        if (existing) {
          this.store.applyRemoteFixturePatch(existing.id, this.buildRemotePatch(existing, read));
        } else if (addUnknown) {
          const fixture = this.buildFixtureFromRdm(uid, read, location);
          this.store.addFixture(fixture);
          added.push(fixture);
          this.store.appendPacketLog(
            `RDM 新设备 · ${fixture.uid} · ${fixture.manufacturer} ${fixture.model} · U${fixture.universeId} ${pad3(fixture.dmxAddress)}`
          );
        }
      }
    }

    // TOD 中不存在的设备标记为离线
    this.store.getSnapshot().fixtures.forEach((fixture) => {
      if (!found.has(normalizeUid(fixture.uid)) && fixture.online) {
        this.store.applyRemoteFixturePatch(fixture.id, {
          online: false,
          rdmLatencyMs: 0,
        });
      }
    });

    this.store.appendPacketLog(
      `RDM 同步完成 · ${found.size} 台设备响应${added.length ? ` · 新增 ${added.length} 台` : ''}`
    );
    return { added };
  }

  private async readDevice(
    location: RdmDiscoveryLocation,
    uid: string,
    fallback?: RdmFixture
  ): Promise<RdmDeviceRead | null> {
    const infoExchange = await this.controller.getParameter(
      location.nodeIp,
      location.portIndex,
      uid,
      RDM_PID.DEVICE_INFO
    );
    if (!infoExchange || !isAck(infoExchange)) return null;

    const info = decodeDeviceInfo(infoExchange.response.payload);

    const readBuffer = async (pid: number, requestData = Buffer.alloc(0)) => {
      const exchange = await this.controller.getParameter(
        location.nodeIp,
        location.portIndex,
        uid,
        pid,
        requestData
      );
      if (!exchange || !isAck(exchange)) return null;
      return exchange.response.payload;
    };
    const readByte = async (pid: number) => {
      const payload = await readBuffer(pid);
      return payload && payload.length > 0 ? payload[0] : null;
    };
    const readString = async (pid: number) => {
      const payload = await readBuffer(pid);
      return payload ? decodeAscii(payload) : null;
    };

    const label = await readString(RDM_PID.DEVICE_LABEL);
    const manufacturer = await readString(RDM_PID.MANUFACTURER_LABEL);
    const model = await readString(RDM_PID.DEVICE_MODEL_DESCRIPTION);
    const firmware = await readString(RDM_PID.SOFTWARE_VERSION_LABEL);
    const identify = await readByte(RDM_PID.IDENTIFY_DEVICE);
    const panInvert = await readByte(RDM_PID.PAN_INVERT);
    const tiltInvert = await readByte(RDM_PID.TILT_INVERT);
    const fanByte = await readByte(RDM_PID.FAN_CONTROL);
    const displayByte = await readByte(RDM_PID.DISPLAY_MODE);

    const deviceHoursPayload = await readBuffer(RDM_PID.DEVICE_HOURS);
    const lampHoursPayload = await readBuffer(RDM_PID.LAMP_HOURS);
    const deviceHours = deviceHoursPayload ? decodeHours(deviceHoursPayload) : null;
    const lampHours = lampHoursPayload ? decodeHours(lampHoursPayload) : null;

    const sensors = await this.readSensors(
      location.nodeIp,
      location.portIndex,
      uid,
      fallback?.sensors ?? { headTempC: 0, baseTempC: 0, fanRpm: 0, voltageV: 0 }
    );

    return {
      footprint:
        info?.dmxFootprint ??
        (fallback ? getActivePersonality(fallback).channels : 1),
      dmxAddress: info?.dmxStartAddress ?? fallback?.dmxAddress ?? 1,
      activePersonalityId: info?.dmxPersonality ?? fallback?.activePersonalityId ?? 1,
      identifyActive: identify !== null ? identify !== 0 : fallback?.identifyActive ?? false,
      panInvert: panInvert !== null ? panInvert !== 0 : fallback?.panInvert ?? false,
      tiltInvert: tiltInvert !== null ? tiltInvert !== 0 : fallback?.tiltInvert ?? false,
      firmwareVersion: firmware || fallback?.firmwareVersion || 'RDM 1.0',
      label: label || fallback?.label || '',
      manufacturer: manufacturer || fallback?.manufacturer || 'Unknown',
      model: model || fallback?.model || 'RDM Device',
      deviceHours: deviceHours ?? fallback?.deviceHours ?? 0,
      lampHours: lampHours ?? fallback?.lampHours ?? 0,
      sensors,
      fanMode: fanByte !== null ? FAN_MODES[fanByte] ?? null : null,
      displayMode: displayByte !== null ? DISPLAY_MODES[displayByte] ?? null : null,
      latencyMs: infoExchange.latencyMs,
    };
  }

  private async readSensors(
    nodeIp: string,
    portIndex: number,
    uid: string,
    fallback: FixtureSensors
  ): Promise<FixtureSensors> {
    const sensors: FixtureSensors = { ...fallback };
    for (let sensorId = 0; sensorId < SENSOR_FIELDS.length; sensorId += 1) {
      const exchange = await this.controller.getParameter(
        nodeIp,
        portIndex,
        uid,
        RDM_PID.SENSOR_VALUE,
        Buffer.from([sensorId])
      );
      if (!exchange || !isAck(exchange)) continue;
      const reading = decodeSensorValue(exchange.response.payload);
      if (reading) sensors[SENSOR_FIELDS[sensorId]] = reading.value;
    }
    return sensors;
  }

  private buildRemotePatch(existing: RdmFixture, read: RdmDeviceRead): Partial<RdmFixture> {
    const personalityValid = existing.personalities.some(
      (personality) => personality.id === read.activePersonalityId
    );
    return {
      dmxAddress: read.dmxAddress,
      activePersonalityId: personalityValid
        ? read.activePersonalityId
        : existing.activePersonalityId,
      identifyActive: read.identifyActive,
      panInvert: read.panInvert,
      tiltInvert: read.tiltInvert,
      firmwareVersion: read.firmwareVersion,
      sensors: read.sensors,
      fanMode: read.fanMode ?? existing.fanMode,
      displayMode: read.displayMode ?? existing.displayMode,
      deviceHours: read.deviceHours,
      lampHours: read.lampHours,
      rdmLatencyMs: round1(read.latencyMs),
      online: true,
    };
  }

  private buildFixtureFromRdm(
    uid: string,
    read: RdmDeviceRead,
    location: RdmDiscoveryLocation
  ): RdmFixture {
    const category = inferCategory(read.manufacturer, read.model);
    const footprint = Math.max(1, read.footprint);
    const personalities: DmxPersonality[] = [
      {
        id: read.activePersonalityId || 1,
        name: `RDM Mode · ${footprint}ch`,
        channels: footprint,
      },
    ];
    const activePersonalityId =
      personalities.find((personality) => personality.id === read.activePersonalityId)?.id ??
      personalities[0]?.id ??
      1;
    const universeId = this.resolveUniverseId(location, 1);
    const node = this.store.getSnapshot().artNetNodes.find((item) => item.ip === location.nodeIp);
    const chainIndex =
      this.store.getSnapshot().fixtures.filter((fixture) => fixture.universeId === universeId)
        .length + 1;

    return {
      id: `rdm-${normalizeUid(uid).toLowerCase()}`,
      uid,
      universeId,
      label: read.label || `${read.manufacturer} ${read.model}`,
      manufacturer: read.manufacturer,
      model: read.model,
      category,
      dmxAddress: read.dmxAddress,
      personalities,
      activePersonalityId,
      identifyActive: read.identifyActive,
      online: true,
      panInvert: read.panInvert,
      tiltInvert: read.tiltInvert,
      displayInvert: false,
      displayMode: read.displayMode ?? 'Auto',
      fanMode: read.fanMode ?? 'Auto',
      lampHours: read.lampHours,
      deviceHours: read.deviceHours,
      firmwareVersion: read.firmwareVersion,
      sensors: read.sensors,
      rdmLatencyMs: round1(read.latencyMs),
      splitterPort: `${node?.shortName ?? location.nodeName} · Port ${location.portIndex}`,
      chainIndex,
      accentHex: CATEGORY_ACCENTS[category],
    };
  }

  private resolveUniverseId(location: DeviceLocation, fallback: number): number {
    const node = this.store
      .getSnapshot()
      .artNetNodes.find((item) => item.ip === location.nodeIp);
    return (
      node?.ports.find((port) => port.portIndex === location.portIndex)?.universeId ?? fallback
    );
  }

  private resolveLocation(fixture: RdmFixture): DeviceLocation | null {
    return (
      this.deviceLocations.get(normalizeUid(fixture.uid)) ??
      this.controller.locateUid(fixture.uid)
    );
  }

  /** 统一的 RDM SET 下发与审计日志；返回设备是否 ACK */
  private async applySet(
    fixture: RdmFixture,
    parameterId: number,
    data: Buffer,
    valueLabel: string
  ): Promise<boolean> {
    const location = this.resolveLocation(fixture);
    const pidLabel = rdmPidLabel(parameterId);
    if (!location) {
      this.store.appendPacketLog(
        `RDM SET 0x${hex4(parameterId)} ${pidLabel} → ${fixture.uid} = ${valueLabel} · 设备未在 TOD 中定位`
      );
      return false;
    }

    const exchange = await this.controller.setParameter(
      location.nodeIp,
      location.portIndex,
      fixture.uid,
      parameterId,
      data
    );

    if (!exchange) {
      this.store.appendPacketLog(
        `RDM SET 0x${hex4(parameterId)} ${pidLabel} → ${fixture.uid} = ${valueLabel} · 超时无响应`
      );
      return false;
    }

    const latency = `${exchange.latencyMs.toFixed(1)}ms`;
    if (isAck(exchange)) {
      this.store.appendPacketLog(
        `RDM SET 0x${hex4(parameterId)} ${pidLabel} → ${fixture.uid} = ${valueLabel} · ACK (${latency})`
      );
      this.deviceLocations.set(normalizeUid(fixture.uid), location);
      return true;
    }

    this.store.appendPacketLog(
      `RDM SET 0x${hex4(parameterId)} ${pidLabel} → ${fixture.uid} = ${valueLabel} · NACK 0x${hex4(
        exchange.response.nackReason ?? 0
      )} ${exchange.response.nackReasonLabel ?? 'UNKNOWN'} (${latency})`
    );
    return false;
  }
}
