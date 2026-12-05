import { bytesToUid, uidToBytes } from './rdm';

export const ARTNET_PORT = 6454;
export const ARTNET_ID = 'Art-Net\0';
export const ARTNET_PROTOCOL_VERSION = 14;

export const OP_POLL = 0x2000;
export const OP_POLL_REPLY = 0x2100;
export const OP_DMX = 0x5000;
export const OP_ADDRESS = 0x6000;
export const OP_TOD_REQUEST = 0x8000;
export const OP_TOD_DATA = 0x8100;
export const OP_TOD_CONTROL = 0x8200;
export const OP_RDM = 0x8300;
export const OP_IP_PROG = 0xf800;
export const OP_IP_PROG_REPLY = 0xf900;

export const ADDRESS_COMMAND = {
  none: 0x00,
  ledNormal: 0x02,
  ledLocate: 0x04,
} as const;

export interface ArtPollReplyData {
  ip: string;
  port?: number;
  versionHi: number;
  versionLo: number;
  netSwitch: number;
  subSwitch: number;
  oemCode: string;
  estaCode: string;
  shortName: string;
  longName: string;
  nodeReport: string;
  numPorts: number;
  portTypes: number[];
  goodInput: number[];
  goodOutput: number[];
  swIn: number[];
  swOut: number[];
  style: number;
  mac: string;
  bindIp: string;
  bindIndex: number;
  status1: number;
  status2: number;
  status3: number;
  refreshRateHz: number;
}

export interface ArtAddressData {
  netSwitch: number;
  subSwitch: number;
  bindIndex: number;
  shortName: string;
  longName: string;
  swIn: number[];
  swOut: number[];
  command: number;
}

export interface ArtIpProgData {
  command: number;
  ip: string;
  subnetMask: string;
  port: number;
}

export interface ArtIpProgReplyData {
  status: number;
  ip: string;
  subnetMask: string;
  port: number;
}

export function writeHeader(buffer: Buffer, opCode: number) {
  buffer.write('Art-Net\0', 0, 'latin1');
  buffer.writeUInt16LE(opCode, 8);
  buffer[10] = 0;
  buffer[11] = ARTNET_PROTOCOL_VERSION;
}

export function readOpCode(buffer: Buffer): number | null {
  if (buffer.length < 12) return null;
  if (buffer.toString('latin1', 0, 8) !== ARTNET_ID) return null;
  return buffer.readUInt16LE(8);
}

export function encodeArtPoll(talkToMe = 0x06, priority = 0x10): Buffer {
  const buffer = Buffer.alloc(14);
  writeHeader(buffer, OP_POLL);
  buffer[12] = talkToMe;
  buffer[13] = priority;
  return buffer;
}

export function decodeArtPoll(buffer: Buffer): { talkToMe: number; priority: number } | null {
  if (buffer.length < 14 || readOpCode(buffer) !== OP_POLL) return null;
  return { talkToMe: buffer[12], priority: buffer[13] };
}

export function encodeArtPollReply(data: ArtPollReplyData): Buffer {
  const buffer = Buffer.alloc(239);
  writeHeader(buffer, OP_POLL_REPLY);
  writeIp(buffer, 10, data.ip);
  buffer.writeUInt16LE(data.port ?? ARTNET_PORT, 14);
  buffer[16] = data.versionHi & 0xff;
  buffer[17] = data.versionLo & 0xff;
  buffer[18] = data.netSwitch & 0x7f;
  buffer[19] = data.subSwitch & 0x0f;
  const oem = parseHex(data.oemCode);
  buffer[20] = (oem >> 8) & 0xff;
  buffer[21] = oem & 0xff;
  buffer[22] = 0;
  buffer[23] = data.status1 & 0xff;
  const esta = parseHex(data.estaCode);
  buffer[24] = esta & 0xff;
  buffer[25] = (esta >> 8) & 0xff;
  writeString(buffer, 26, 18, data.shortName);
  writeString(buffer, 44, 64, data.longName);
  writeString(buffer, 108, 64, data.nodeReport);
  buffer[172] = (data.numPorts >> 8) & 0xff;
  buffer[173] = data.numPorts & 0xff;
  for (let i = 0; i < 4; i += 1) {
    buffer[174 + i] = data.portTypes[i] ?? 0;
    buffer[178 + i] = data.goodInput[i] ?? 0;
    buffer[182 + i] = data.goodOutput[i] ?? 0;
    buffer[186 + i] = data.swIn[i] ?? 0;
    buffer[190 + i] = data.swOut[i] ?? 0;
  }
  buffer[200] = data.style & 0xff;
  writeMac(buffer, 201, data.mac);
  writeIp(buffer, 207, data.bindIp);
  buffer[211] = data.bindIndex & 0xff;
  buffer[212] = data.status2 & 0xff;
  buffer[217] = data.status3 & 0xff;
  return buffer;
}

export function decodeArtPollReply(buffer: Buffer): ArtPollReplyData | null {
  if (buffer.length < 174 || readOpCode(buffer) !== OP_POLL_REPLY) return null;

  const numPorts = Math.min(((buffer[172] ?? 0) << 8) | (buffer[173] ?? 0), 4);
  const portTypes: number[] = [];
  const goodInput: number[] = [];
  const goodOutput: number[] = [];
  const swIn: number[] = [];
  const swOut: number[] = [];

  for (let i = 0; i < 4; i += 1) {
    portTypes.push(buffer[174 + i] ?? 0);
    goodInput.push(buffer[178 + i] ?? 0);
    goodOutput.push(buffer[182 + i] ?? 0);
    swIn.push(buffer[186 + i] ?? 0);
    swOut.push(buffer[190 + i] ?? 0);
  }

  const oemHi = buffer[20] ?? 0;
  const oemLo = buffer[21] ?? 0;
  const estaLo = buffer[24] ?? 0;
  const estaHi = buffer[25] ?? 0;

  return {
    ip: readIp(buffer, 10),
    versionHi: buffer[16] ?? 0,
    versionLo: buffer[17] ?? 0,
    netSwitch: (buffer[18] ?? 0) & 0x7f,
    subSwitch: (buffer[19] ?? 0) & 0x0f,
    oemCode: `0x${((oemHi << 8) | oemLo).toString(16).toUpperCase().padStart(4, '0')}`,
    estaCode: `0x${((estaHi << 8) | estaLo)
      .toString(16)
      .toUpperCase()
      .padStart(4, '0')}`,
    shortName: readString(buffer, 26, 18),
    longName: readString(buffer, 44, 64),
    nodeReport: readString(buffer, 108, 64),
    numPorts,
    portTypes,
    goodInput,
    goodOutput,
    swIn,
    swOut,
    style: buffer[200] ?? 0,
    mac: readMac(buffer, 201),
    bindIp: readIp(buffer, 207),
    bindIndex: buffer[211] ?? 1,
    status1: buffer[23] ?? 0,
    status2: buffer[212] ?? 0,
    status3: buffer[217] ?? 0,
    refreshRateHz: 44,
  };
}

export function encodeArtAddress(data: ArtAddressData): Buffer {
  const buffer = Buffer.alloc(107);
  writeHeader(buffer, OP_ADDRESS);
  buffer[12] = data.netSwitch & 0x7f;
  buffer[13] = data.bindIndex & 0xff;
  writeString(buffer, 14, 18, data.shortName);
  writeString(buffer, 32, 64, data.longName);
  for (let i = 0; i < 4; i += 1) {
    buffer[96 + i] = (data.swIn[i] ?? 0) & 0x0f;
    buffer[100 + i] = (data.swOut[i] ?? 0) & 0x0f;
  }
  buffer[104] = data.subSwitch & 0x0f;
  buffer[105] = 0;
  buffer[106] = data.command & 0xff;
  return buffer;
}

export function decodeArtAddress(buffer: Buffer): ArtAddressData | null {
  if (buffer.length < 107 || readOpCode(buffer) !== OP_ADDRESS) return null;
  return {
    netSwitch: (buffer[12] ?? 0) & 0x7f,
    bindIndex: buffer[13] ?? 1,
    shortName: readString(buffer, 14, 18),
    longName: readString(buffer, 32, 64),
    swIn: [buffer[96] ?? 0, buffer[97] ?? 0, buffer[98] ?? 0, buffer[99] ?? 0],
    swOut: [buffer[100] ?? 0, buffer[101] ?? 0, buffer[102] ?? 0, buffer[103] ?? 0],
    subSwitch: (buffer[104] ?? 0) & 0x0f,
    command: buffer[106] ?? 0,
  };
}

export function encodeArtTodControl(net: number, command: number, address: number): Buffer {
  const buffer = Buffer.alloc(17);
  writeHeader(buffer, OP_TOD_CONTROL);
  buffer[12] = 0;
  buffer[13] = 0;
  buffer[14] = net & 0x7f;
  buffer[15] = command & 0xff;
  buffer[16] = address & 0x0f;
  return buffer;
}

export interface ArtTodRequestData {
  rdmVer: number;
  net: number;
  command: number;
  addresses: number[];
}

export function encodeArtTodRequest(data: ArtTodRequestData): Buffer {
  const buffer = Buffer.alloc(55);
  writeHeader(buffer, OP_TOD_REQUEST);
  buffer[12] = data.rdmVer ?? 1;
  buffer[20] = data.net & 0x7f;
  buffer[21] = data.command ?? 0x00;
  const count = Math.min(data.addresses.length, 32);
  buffer[22] = count;
  for (let index = 0; index < count; index += 1) {
    buffer[23 + index] = data.addresses[index] & 0xff;
  }
  return buffer;
}

export function decodeArtTodRequest(buffer: Buffer): ArtTodRequestData | null {
  if (buffer.length < 55 || readOpCode(buffer) !== OP_TOD_REQUEST) return null;
  const count = Math.min(buffer[22] ?? 0, 32);
  const addresses: number[] = [];
  for (let index = 0; index < count; index += 1) {
    addresses.push(buffer[23 + index] ?? 0);
  }
  return {
    rdmVer: buffer[12] ?? 1,
    net: (buffer[20] ?? 0) & 0x7f,
    command: buffer[21] ?? 0,
    addresses,
  };
}

export interface ArtTodDataData {
  rdmVer: number;
  port: number;
  bindIndex: number;
  net: number;
  commandResponse: number;
  address: number;
  uidTotal: number;
  blockCount: number;
  uids: string[];
}

export function encodeArtTodData(data: ArtTodDataData): Buffer {
  const uids = data.uids.slice(0, 255);
  const buffer = Buffer.alloc(23 + uids.length * 6);
  writeHeader(buffer, OP_TOD_DATA);
  buffer[12] = data.rdmVer ?? 1;
  buffer[13] = data.port & 0xff;
  buffer[14] = 0;
  buffer[15] = data.bindIndex & 0xff;
  buffer[16] = data.net & 0x7f;
  buffer[17] = data.commandResponse ?? 0x00;
  buffer[18] = data.address & 0xff;
  buffer.writeUInt16BE(data.uidTotal ?? uids.length, 19);
  buffer[21] = data.blockCount ?? 0;
  buffer[22] = uids.length;
  uids.forEach((uid, index) => {
    uidToBytes(uid).copy(buffer, 23 + index * 6);
  });
  return buffer;
}

export function decodeArtTodData(buffer: Buffer): ArtTodDataData | null {
  if (buffer.length < 23 || readOpCode(buffer) !== OP_TOD_DATA) return null;
  const count = buffer[22] ?? 0;
  if (buffer.length < 23 + count * 6) return null;
  const uids: string[] = [];
  for (let index = 0; index < count; index += 1) {
    uids.push(bytesToUid(buffer, 23 + index * 6));
  }
  return {
    rdmVer: buffer[12] ?? 1,
    port: buffer[13] ?? 1,
    bindIndex: buffer[15] ?? 1,
    net: (buffer[16] ?? 0) & 0x7f,
    commandResponse: buffer[17] ?? 0,
    address: buffer[18] ?? 0,
    uidTotal: buffer.readUInt16BE(19),
    blockCount: buffer[21] ?? 0,
    uids,
  };
}

export function encodeArtRdm(rdmPacket: Buffer, rdmVer = 1): Buffer {
  const buffer = Buffer.alloc(14 + rdmPacket.length);
  writeHeader(buffer, OP_RDM);
  buffer[12] = rdmVer & 0xff;
  buffer[13] = 0;
  rdmPacket.copy(buffer, 14);
  return buffer;
}

export function decodeArtRdm(buffer: Buffer): Buffer | null {
  if (buffer.length < 39 || readOpCode(buffer) !== OP_RDM) return null;
  return buffer.subarray(14);
}

export function encodeArtIpProg(data: ArtIpProgData): Buffer {
  const buffer = Buffer.alloc(32);
  writeHeader(buffer, OP_IP_PROG);
  buffer[12] = data.command & 0xff;
  buffer[13] = 0;
  writeIp(buffer, 14, data.ip);
  writeIp(buffer, 18, data.subnetMask);
  buffer.writeUInt16LE(data.port || ARTNET_PORT, 22);
  return buffer;
}

export function decodeArtIpProg(buffer: Buffer): ArtIpProgData | null {
  if (buffer.length < 24 || readOpCode(buffer) !== OP_IP_PROG) return null;
  return {
    command: buffer[12] ?? 0,
    ip: readIp(buffer, 14),
    subnetMask: readIp(buffer, 18),
    port: buffer.readUInt16LE(22),
  };
}

export function encodeArtIpProgReply(data: ArtIpProgReplyData): Buffer {
  const buffer = Buffer.alloc(32);
  writeHeader(buffer, OP_IP_PROG_REPLY);
  buffer[12] = data.status & 0xff;
  buffer[13] = 0;
  writeIp(buffer, 14, data.ip);
  writeIp(buffer, 18, data.subnetMask);
  buffer.writeUInt16LE(data.port || ARTNET_PORT, 22);
  return buffer;
}

export function decodeArtIpProgReply(buffer: Buffer): ArtIpProgReplyData | null {
  if (buffer.length < 24 || readOpCode(buffer) !== OP_IP_PROG_REPLY) return null;
  return {
    status: buffer[12] ?? 0,
    ip: readIp(buffer, 14),
    subnetMask: readIp(buffer, 18),
    port: buffer.readUInt16LE(22),
  };
}

function writeString(buffer: Buffer, offset: number, length: number, value: string) {
  buffer.fill(0, offset, offset + length);
  buffer.write(value.slice(0, length - 1), offset, 'latin1');
}

function readString(buffer: Buffer, offset: number, length: number): string {
  const raw = buffer.subarray(offset, offset + length);
  const end = raw.indexOf(0);
  return raw.subarray(0, end === -1 ? raw.length : end).toString('latin1').trim();
}

function writeIp(buffer: Buffer, offset: number, ip: string) {
  const parts = ip.split('.').map((part) => Number(part) || 0);
  for (let i = 0; i < 4; i += 1) {
    buffer[offset + i] = parts[i] ?? 0;
  }
}

function readIp(buffer: Buffer, offset: number): string {
  return [buffer[offset] ?? 0, buffer[offset + 1] ?? 0, buffer[offset + 2] ?? 0, buffer[offset + 3] ?? 0].join(
    '.'
  );
}

function writeMac(buffer: Buffer, offset: number, mac: string) {
  const parts = mac.split(':').map((part) => parseInt(part, 16) || 0);
  for (let i = 0; i < 6; i += 1) {
    buffer[offset + i] = parts[i] ?? 0;
  }
}

function readMac(buffer: Buffer, offset: number): string {
  return Array.from({ length: 6 }, (_, index) =>
    (buffer[offset + index] ?? 0).toString(16).toUpperCase().padStart(2, '0')
  ).join(':');
}

function parseHex(value: string): number {
  const normalized = value.replace(/^0x/i, '').slice(0, 4);
  return parseInt(normalized, 16) || 0;
}
