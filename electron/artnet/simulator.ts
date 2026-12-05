import type {
  ArtNetNode,
  DisplayMode,
  DmxPersonality,
  FanMode,
  FixtureSensors,
  RdmFixture,
} from '../../shared/types/rdm';
import {
  DISCOVERABLE_FIXTURE_POOL,
  INITIAL_FIXTURES,
} from '../../src/data/rdmFixtures';
import {
  ADDRESS_COMMAND,
  ARTNET_PORT,
  ArtPollReplyData,
  decodeArtAddress,
  decodeArtIpProg,
  decodeArtRdm,
  decodeArtTodRequest,
  encodeArtIpProgReply,
  encodeArtPollReply,
  encodeArtRdm,
  encodeArtTodData,
  readOpCode,
  OP_ADDRESS,
  OP_IP_PROG,
  OP_RDM,
  OP_TOD_REQUEST,
} from './codec';
import {
  RDM_COMMAND_CLASS,
  RDM_NACK_CODE,
  RDM_PID,
  RDM_RESPONSE_TYPE,
  decodeAscii,
  decodeRdmPacket,
  encodeAscii,
  encodeDeviceInfo,
  encodeHours,
  encodeRdmPacket,
  encodeSensorValue,
  type RdmPacket,
} from './rdm';

const FAN_MODES: FanMode[] = ['Auto', 'Studio Silent', 'High Cooling'];
const DISPLAY_MODES: DisplayMode[] = ['Auto', 'Always On', 'Off'];

interface SimRdmDevice {
  uid: string;
  nodeIp: string;
  portIndex: number;
  net: number;
  address: number;
  label: string;
  manufacturer: string;
  model: string;
  firmwareVersion: string;
  personalities: DmxPersonality[];
  activePersonalityId: number;
  dmxAddress: number;
  identifyActive: boolean;
  panInvert: boolean;
  tiltInvert: boolean;
  fanMode: FanMode;
  displayMode: DisplayMode;
  sensors: FixtureSensors;
  lampHours: number;
  deviceHours: number;
  online: boolean;
  supportsFanPid: boolean;
  supportsDisplayPid: boolean;
  modelId: number;
  softwareVersionId: number;
}

export interface SimulatorDeviceSnapshot {
  uid: string;
  nodeIp: string;
  portIndex: number;
  dmxAddress: number;
  activePersonalityId: number;
  identifyActive: boolean;
  label: string;
  online: boolean;
}

function vendorSupport(manufacturer: string): { fan: boolean; display: boolean } {
  switch (manufacturer) {
    case 'Robe':
      return { fan: true, display: true };
    case 'Clay Paky':
      return { fan: true, display: false };
    case 'GLP':
      return { fan: false, display: true };
    case 'Ayrton':
      return { fan: false, display: true };
    default:
      return { fan: false, display: false };
  }
}

function hashText(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) & 0xffffffff;
  }
  return hash >>> 0;
}

function portAddressOf(port: { subNet: number; universe: number }): number {
  return ((port.subNet & 0x0f) << 4) | (port.universe & 0x0f);
}

export class ArtNetSimulator {
  private readonly nodes: ArtNetNode[];
  private readonly devices: SimRdmDevice[];

  constructor(seedNodes: ArtNetNode[], seedFixtures?: RdmFixture[]) {
    this.nodes = structuredClone(seedNodes);
    const fixtures =
      seedFixtures ??
      ([...INITIAL_FIXTURES, ...DISCOVERABLE_FIXTURE_POOL] as RdmFixture[]);
    this.devices = this.buildDevices(fixtures);
  }

  listNodes(): ArtNetNode[] {
    return structuredClone(this.nodes);
  }

  listDevices(): SimulatorDeviceSnapshot[] {
    return this.devices.map((device) => ({
      uid: device.uid,
      nodeIp: device.nodeIp,
      portIndex: device.portIndex,
      dmxAddress: device.dmxAddress,
      activePersonalityId: device.activePersonalityId,
      identifyActive: device.identifyActive,
      label: device.label,
      online: device.online,
    }));
  }

  hasNode(ip: string): boolean {
    return this.nodes.some((node) => node.ip === ip);
  }

  pollReplies(): Buffer[] {
    return this.nodes
      .filter((node) => node.status === 'online')
      .map((node) => encodeArtPollReply(this.toReplyData(node)));
  }

  /** 统一入口：控制器会把发往模拟节点的报文交给这里处理 */
  handlePacket(packet: Buffer, fromIp: string): Buffer[] {
    const opCode = readOpCode(packet);
    if (opCode === OP_TOD_REQUEST) return this.handleTodRequest(packet, fromIp);
    if (opCode === OP_RDM) return this.handleRdm(packet, fromIp);
    if (opCode === OP_ADDRESS) return this.handleAddress(packet, fromIp);
    if (opCode === OP_IP_PROG) return this.handleIpProg(packet, fromIp);
    return [];
  }

  handleTodRequest(packet: Buffer, fromIp: string): Buffer[] {
    const request = decodeArtTodRequest(packet);
    const node = this.nodes.find((item) => item.ip === fromIp);
    if (!request || !node) return [];

    return request.addresses.map((address) => {
      const port = node.ports.find(
        (item) => item.direction === 'Output' && portAddressOf(item) === address
      );
      const portIndex = port?.portIndex ?? 1;
      const devices = this.devices.filter(
        (device) =>
          device.nodeIp === fromIp &&
          device.portIndex === portIndex &&
          device.address === address &&
          device.online
      );
      if (port) port.todDeviceCount = devices.length;

      return encodeArtTodData({
        rdmVer: 1,
        port: portIndex,
        bindIndex: 1,
        net: request.net,
        commandResponse: 0,
        address,
        uidTotal: devices.length,
        blockCount: 0,
        uids: devices.map((device) => device.uid),
      });
    });
  }

  handleRdm(packet: Buffer, fromIp: string): Buffer[] {
    const rdmPacket = decodeArtRdm(packet);
    if (!rdmPacket) return [];

    const request = decodeRdmPacket(rdmPacket);
    if (!request) return [];

    const device = this.devices.find(
      (item) => item.nodeIp === fromIp && item.uid === request.destinationUid && item.online
    );
    if (!device) return []; // 设备未响应，控制器会按超时处理

    const response = this.buildRdmResponse(device, request);
    if (!response) return [];
    return [encodeArtRdm(encodeRdmPacket(response))];
  }

  handleAddress(packet: Buffer, fromIp: string): Buffer[] {
    const address = decodeArtAddress(packet);
    const node = this.nodes.find((item) => item.ip === fromIp);
    if (!address || !node) return [];

    if (address.shortName) node.shortName = address.shortName;
    if (address.longName) node.longName = address.longName;

    node.ports.forEach((port) => {
      port.net = address.netSwitch;
      port.subNet = address.subSwitch;
      if (port.direction === 'Output') {
        port.universe = address.swOut[port.portIndex - 1] ?? port.universe;
      } else if (port.direction === 'Input') {
        port.universe = address.swIn[port.portIndex - 1] ?? port.universe;
      }
    });

    if (address.command === ADDRESS_COMMAND.ledLocate) {
      node.locateLedActive = true;
    } else if (address.command === ADDRESS_COMMAND.ledNormal) {
      node.locateLedActive = false;
    }

    // 端口地址变化后同步模拟 RDM 设备的端口地址
    this.devices
      .filter((device) => device.nodeIp === fromIp)
      .forEach((device) => {
        const port = node.ports.find((item) => item.portIndex === device.portIndex);
        if (!port) return;
        device.net = port.net;
        device.address = portAddressOf(port);
      });

    return [encodeArtPollReply(this.toReplyData(node))];
  }

  handleIpProg(packet: Buffer, fromIp: string): Buffer[] {
    const program = decodeArtIpProg(packet);
    const node = this.nodes.find((item) => item.ip === fromIp);
    if (!program || !node) return [];

    node.dhcpEnabled = (program.command & 0x02) !== 0;
    if ((program.command & 0x04) !== 0 && program.ip !== '0.0.0.0') {
      const previousIp = node.ip;
      node.ip = program.ip;
      this.devices
        .filter((device) => device.nodeIp === previousIp)
        .forEach((device) => {
          device.nodeIp = node.ip;
        });
    }
    if ((program.command & 0x08) !== 0 && program.subnetMask !== '0.0.0.0') {
      node.subnetMask = program.subnetMask;
    }

    const reply = encodeArtIpProgReply({
      status: 0,
      ip: node.ip,
      subnetMask: node.subnetMask,
      port: ARTNET_PORT,
    });

    return [reply, encodeArtPollReply(this.toReplyData(node))];
  }

  private buildRdmResponse(device: SimRdmDevice, request: RdmPacket): RdmPacket | null {
    const isGet = request.commandClass === RDM_COMMAND_CLASS.GET;
    const isSet = request.commandClass === RDM_COMMAND_CLASS.SET;
    if (!isGet && !isSet) return null;

    const base = {
      destinationUid: request.sourceUid,
      sourceUid: device.uid,
      transaction: request.transaction,
      portId: request.portId,
      messageCount: request.messageCount,
      subDevice: request.subDevice,
      parameterId: request.parameterId,
    };

    const respond = (
      commandClass: number,
      responseType: number,
      payload: Buffer = Buffer.alloc(0),
      nackReason?: number
    ): RdmPacket => {
      let data: Buffer;
      if (responseType === RDM_RESPONSE_TYPE.NACK) {
        const reasonCode = nackReason ?? RDM_NACK_CODE.UNKNOWN_PID;
        data = Buffer.from([
          RDM_RESPONSE_TYPE.NACK,
          (reasonCode >> 8) & 0xff,
          reasonCode & 0xff,
        ]);
      } else {
        data = Buffer.concat([Buffer.from([responseType]), payload]);
      }
      return { ...base, commandClass, data };
    };

    const ack = (
      payload: Buffer = Buffer.alloc(0),
      commandClass: number = RDM_COMMAND_CLASS.GET_RESPONSE
    ) => respond(commandClass, RDM_RESPONSE_TYPE.ACK, payload);
    const nack = (
      reason: number,
      commandClass: number = RDM_COMMAND_CLASS.GET_RESPONSE
    ) => respond(commandClass, RDM_RESPONSE_TYPE.NACK, Buffer.alloc(0), reason);

    if (isGet) {
      switch (request.parameterId) {
        case RDM_PID.SUPPORTED_PARAMETERS:
          return ack(this.encodeSupportedParameters());
        case RDM_PID.DEVICE_INFO: {
          const personality = this.activePersonality(device);
          return ack(
            encodeDeviceInfo({
              protocolVersion: '1.0',
              deviceModelId: device.modelId,
              productCategory: categoryCode(device.manufacturer),
              softwareVersionId: device.softwareVersionId,
              dmxFootprint: personality.channels,
              dmxPersonality: device.activePersonalityId,
              dmxStartAddress: device.dmxAddress,
              subDeviceCount: 0,
              sensorCount: 4,
            })
          );
        }
        case RDM_PID.DMX_START_ADDRESS: {
          const buffer = Buffer.alloc(2);
          buffer.writeUInt16BE(device.dmxAddress, 0);
          return ack(buffer);
        }
        case RDM_PID.DMX_PERSONALITY:
          return ack(Buffer.from([device.activePersonalityId]));
        case RDM_PID.DMX_PERSONALITY_DESCRIPTION: {
          const personalityId = request.data[0] ?? 0;
          const personality = device.personalities.find((item) => item.id === personalityId);
          if (!personality) return nack(RDM_NACK_CODE.DATA_OUT_OF_RANGE);
          const buffer = Buffer.alloc(35);
          buffer[0] = personality.id;
          buffer.writeUInt16BE(personality.channels, 1);
          buffer.write(personality.name.slice(0, 31), 3, 'latin1');
          return ack(buffer);
        }
        case RDM_PID.DEVICE_LABEL:
          return ack(encodeAscii(device.label, 32));
        case RDM_PID.MANUFACTURER_LABEL:
          return ack(encodeAscii(device.manufacturer, 32));
        case RDM_PID.DEVICE_MODEL_DESCRIPTION:
          return ack(encodeAscii(device.model, 32));
        case RDM_PID.SOFTWARE_VERSION_LABEL:
          return ack(encodeAscii(device.firmwareVersion, 32));
        case RDM_PID.IDENTIFY_DEVICE:
          return ack(Buffer.from([device.identifyActive ? 1 : 0]));
        case RDM_PID.PAN_INVERT:
          return ack(Buffer.from([device.panInvert ? 1 : 0]));
        case RDM_PID.TILT_INVERT:
          return ack(Buffer.from([device.tiltInvert ? 1 : 0]));
        case RDM_PID.DISPLAY_FLIP:
          return ack(Buffer.from([0]));
        case RDM_PID.SENSOR_VALUE:
          return this.readSensor(device, request.data[0] ?? 0, ack, () =>
            nack(RDM_NACK_CODE.DATA_OUT_OF_RANGE)
          );
        case RDM_PID.DEVICE_HOURS:
          return ack(encodeHours(device.deviceHours));
        case RDM_PID.LAMP_HOURS:
          return ack(encodeHours(device.lampHours));
        case RDM_PID.FAN_CONTROL:
          if (!device.supportsFanPid) return nack(RDM_NACK_CODE.UNKNOWN_PID);
          return ack(Buffer.from([Math.max(0, FAN_MODES.indexOf(device.fanMode))]));
        case RDM_PID.DISPLAY_MODE:
          if (!device.supportsDisplayPid) return nack(RDM_NACK_CODE.UNKNOWN_PID);
          return ack(Buffer.from([Math.max(0, DISPLAY_MODES.indexOf(device.displayMode))]));
        default:
          return nack(RDM_NACK_CODE.UNKNOWN_PID);
      }
    }

    // SET
    switch (request.parameterId) {
      case RDM_PID.IDENTIFY_DEVICE:
        if (request.data.length < 1) return nack(RDM_NACK_CODE.FORMAT_ERROR, RDM_COMMAND_CLASS.SET_RESPONSE);
        device.identifyActive = (request.data[0] ?? 0) !== 0;
        return ack(Buffer.alloc(0), RDM_COMMAND_CLASS.SET_RESPONSE);
      case RDM_PID.DMX_START_ADDRESS: {
        if (request.data.length < 2)
          return nack(RDM_NACK_CODE.FORMAT_ERROR, RDM_COMMAND_CLASS.SET_RESPONSE);
        const value = request.data.readUInt16BE(0);
        if (value < 1 || value > 512)
          return nack(RDM_NACK_CODE.DATA_OUT_OF_RANGE, RDM_COMMAND_CLASS.SET_RESPONSE);
        device.dmxAddress = value;
        return ack(Buffer.alloc(0), RDM_COMMAND_CLASS.SET_RESPONSE);
      }
      case RDM_PID.DMX_PERSONALITY: {
        if (request.data.length < 1)
          return nack(RDM_NACK_CODE.FORMAT_ERROR, RDM_COMMAND_CLASS.SET_RESPONSE);
        const personalityId = request.data[0] ?? 0;
        if (!device.personalities.some((item) => item.id === personalityId))
          return nack(RDM_NACK_CODE.DATA_OUT_OF_RANGE, RDM_COMMAND_CLASS.SET_RESPONSE);
        device.activePersonalityId = personalityId;
        return ack(Buffer.alloc(0), RDM_COMMAND_CLASS.SET_RESPONSE);
      }
      case RDM_PID.DEVICE_LABEL:
        device.label = decodeAscii(request.data) || device.label;
        return ack(Buffer.alloc(0), RDM_COMMAND_CLASS.SET_RESPONSE);
      case RDM_PID.PAN_INVERT:
        device.panInvert = (request.data[0] ?? 0) !== 0;
        return ack(Buffer.alloc(0), RDM_COMMAND_CLASS.SET_RESPONSE);
      case RDM_PID.TILT_INVERT:
        device.tiltInvert = (request.data[0] ?? 0) !== 0;
        return ack(Buffer.alloc(0), RDM_COMMAND_CLASS.SET_RESPONSE);
      case RDM_PID.DISPLAY_FLIP:
        return ack(Buffer.alloc(0), RDM_COMMAND_CLASS.SET_RESPONSE);
      case RDM_PID.FAN_CONTROL:
        if (!device.supportsFanPid)
          return nack(RDM_NACK_CODE.UNKNOWN_PID, RDM_COMMAND_CLASS.SET_RESPONSE);
        device.fanMode = FAN_MODES[request.data[0] ?? 0] ?? device.fanMode;
        return ack(Buffer.alloc(0), RDM_COMMAND_CLASS.SET_RESPONSE);
      case RDM_PID.DISPLAY_MODE:
        if (!device.supportsDisplayPid)
          return nack(RDM_NACK_CODE.UNKNOWN_PID, RDM_COMMAND_CLASS.SET_RESPONSE);
        device.displayMode = DISPLAY_MODES[request.data[0] ?? 0] ?? device.displayMode;
        return ack(Buffer.alloc(0), RDM_COMMAND_CLASS.SET_RESPONSE);
      default:
        return nack(RDM_NACK_CODE.UNKNOWN_PID, RDM_COMMAND_CLASS.SET_RESPONSE);
    }
  }

  private readSensor(
    device: SimRdmDevice,
    sensorId: number,
    ack: (payload: Buffer) => RdmPacket,
    fail: () => RdmPacket
  ): RdmPacket {
    const readings = [
      { value: device.sensors.headTempC, lowest: 20, highest: 90 },
      { value: device.sensors.baseTempC, lowest: 18, highest: 70 },
      { value: device.sensors.fanRpm, lowest: 0, highest: 5000 },
      { value: device.sensors.voltageV, lowest: 190, highest: 260 },
    ];
    const reading = readings[sensorId];
    if (!reading) return fail();
    return ack(
      encodeSensorValue({
        sensorId,
        value: reading.value,
        lowest: reading.lowest,
        highest: reading.highest,
        recorded: reading.value,
      })
    );
  }

  private encodeSupportedParameters(): Buffer {
    const standard = [
      RDM_PID.DISC_UNIQUE_BRANCH,
      RDM_PID.DISC_MUTE,
      RDM_PID.DISC_UN_MUTE,
      RDM_PID.SUPPORTED_PARAMETERS,
      RDM_PID.DEVICE_INFO,
      RDM_PID.DEVICE_MODEL_DESCRIPTION,
      RDM_PID.MANUFACTURER_LABEL,
      RDM_PID.DEVICE_LABEL,
      RDM_PID.SOFTWARE_VERSION_LABEL,
      RDM_PID.DMX_PERSONALITY,
      RDM_PID.DMX_PERSONALITY_DESCRIPTION,
      RDM_PID.DMX_START_ADDRESS,
      RDM_PID.SENSOR_VALUE,
      RDM_PID.DEVICE_HOURS,
      RDM_PID.LAMP_HOURS,
      RDM_PID.DISPLAY_FLIP,
      RDM_PID.PAN_INVERT,
      RDM_PID.TILT_INVERT,
      RDM_PID.IDENTIFY_DEVICE,
    ];
    return Buffer.from(standard.flatMap((pid) => [(pid >> 8) & 0xff, pid & 0xff]));
  }

  private activePersonality(device: SimRdmDevice): DmxPersonality {
    return (
      device.personalities.find((item) => item.id === device.activePersonalityId) ??
      device.personalities[0] ?? { id: 1, name: 'Default', channels: 1 }
    );
  }

  private buildDevices(fixtures: RdmFixture[]): SimRdmDevice[] {
    const portMap = new Map<
      number,
      { nodeIp: string; portIndex: number; net: number; address: number }
    >();

    this.nodes.forEach((node) => {
      node.ports.forEach((port) => {
        if (port.direction !== 'Output' || !port.rdmEnabled) return;
        if (portMap.has(port.universeId)) return;
        portMap.set(port.universeId, {
          nodeIp: node.ip,
          portIndex: port.portIndex,
          net: port.net,
          address: portAddressOf(port),
        });
      });
    });

    return fixtures
      .map((fixture) => {
        const location = portMap.get(fixture.universeId);
        if (!location) return null;

        const support = vendorSupport(fixture.manufacturer);
        const device: SimRdmDevice = {
          uid: fixture.uid,
          nodeIp: location.nodeIp,
          portIndex: location.portIndex,
          net: location.net,
          address: location.address,
          label: fixture.label,
          manufacturer: fixture.manufacturer,
          model: fixture.model,
          firmwareVersion: fixture.firmwareVersion,
          personalities: structuredClone(fixture.personalities),
          activePersonalityId: fixture.activePersonalityId,
          dmxAddress: fixture.dmxAddress,
          identifyActive: fixture.identifyActive,
          panInvert: fixture.panInvert,
          tiltInvert: fixture.tiltInvert,
          fanMode: fixture.fanMode,
          displayMode: fixture.displayMode,
          sensors: { ...fixture.sensors },
          lampHours: fixture.lampHours,
          deviceHours: fixture.deviceHours,
          online: fixture.online,
          supportsFanPid: support.fan,
          supportsDisplayPid: support.display,
          modelId: hashText(fixture.model) & 0xffff,
          softwareVersionId: hashText(fixture.firmwareVersion),
        };
        return device;
      })
      .filter((device): device is SimRdmDevice => device !== null);
  }

  private toReplyData(node: ArtNetNode): ArtPollReplyData {
    const [versionHi, versionLo] = parseVersion(node.firmwareVersion);
    const primaryPort = node.ports[0];

    return {
      ip: node.ip,
      versionHi,
      versionLo,
      netSwitch: primaryPort?.net ?? 0,
      subSwitch: primaryPort?.subNet ?? 0,
      oemCode: node.oemCode,
      estaCode: node.estaCode.split(' ')[0],
      shortName: node.shortName,
      longName: node.longName,
      nodeReport: '#0001 [0000] OK',
      numPorts: node.ports.length,
      portTypes: node.ports.map((port) =>
        port.direction === 'Output' ? 0x80 : port.direction === 'Input' ? 0x40 : 0
      ),
      goodInput: node.ports.map(() => 0),
      goodOutput: node.ports.map((port) => (port.direction === 'Output' ? 0x80 : 0)),
      swIn: node.ports.map((port) => (port.direction === 'Input' ? port.universe & 0x0f : 0)),
      swOut: node.ports.map((port) => (port.direction === 'Output' ? port.universe & 0x0f : 0)),
      style: 0,
      mac: node.mac,
      bindIp: node.ip,
      bindIndex: 1,
      status1: 0,
      status2: node.dhcpEnabled ? 0x40 : 0,
      status3: 0,
      refreshRateHz: primaryPort?.refreshRateHz ?? 44,
    };
  }
}

function categoryCode(manufacturer: string): number {
  switch (manufacturer) {
    case 'Robe':
      return 0x0101;
    case 'GLP':
      return 0x0102;
    case 'Ayrton':
      return 0x0103;
    case 'ETC':
      return 0x0104;
    case 'Clay Paky':
      return 0x0105;
    case 'MDG':
      return 0x0201;
    default:
      return 0x0000;
  }
}

function parseVersion(version: string): [number, number] {
  const parts = version.replace(/^v/i, '').split('.');
  return [Number(parts[0]) || 0, Number(parts[1]) || 0];
}
