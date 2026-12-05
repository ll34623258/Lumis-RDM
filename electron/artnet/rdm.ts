/**
 * ANSI E1.20 (RDM) 报文编解码。
 *
 * RDM 报文中所有多字节字段均采用「高字节在前」(big-endian) 的顺序，
 * 与 Art-Net 头部的小端字段不同，注意区分。
 */

export const RDM_START_CODE = 0xcc;

export const RDM_COMMAND_CLASS = {
  DISCOVERY: 0x10,
  DISCOVERY_RESPONSE: 0x11,
  GET: 0x20,
  GET_RESPONSE: 0x21,
  SET: 0x30,
  SET_RESPONSE: 0x31,
} as const;

export const RDM_RESPONSE_TYPE = {
  ACK: 0x00,
  ACK_TIMER: 0x01,
  NACK: 0x02,
  ACK_OVERFLOW: 0x03,
} as const;

export const RDM_PID = {
  DISC_UNIQUE_BRANCH: 0x0001,
  DISC_MUTE: 0x0002,
  DISC_UN_MUTE: 0x0003,
  SUPPORTED_PARAMETERS: 0x0050,
  PARAMETER_DESCRIPTION: 0x0051,
  DEVICE_INFO: 0x0060,
  DEVICE_MODEL_DESCRIPTION: 0x0080,
  MANUFACTURER_LABEL: 0x0081,
  DEVICE_LABEL: 0x0082,
  SOFTWARE_VERSION_LABEL: 0x00c0,
  DMX_PERSONALITY: 0x00e0,
  DMX_PERSONALITY_DESCRIPTION: 0x00e1,
  DMX_START_ADDRESS: 0x00f0,
  SENSOR_DEFINITION: 0x0200,
  SENSOR_VALUE: 0x0201,
  DEVICE_HOURS: 0x0400,
  LAMP_HOURS: 0x0401,
  DISPLAY_FLIP: 0x0500,
  DISPLAY_LEVEL: 0x0501,
  PAN_INVERT: 0x0600,
  TILT_INVERT: 0x0601,
  IDENTIFY_DEVICE: 0x1000,
  RESET_DEVICE: 0x1001,
  /** 厂商私有：散热风机模式（模拟器约定） */
  FAN_CONTROL: 0x8010,
  /** 厂商私有：机身屏幕模式（模拟器约定） */
  DISPLAY_MODE: 0x8050,
} as const;

export const RDM_PID_NAMES: Record<number, string> = {
  [RDM_PID.DISC_UNIQUE_BRANCH]: 'DISC_UNIQUE_BRANCH',
  [RDM_PID.DISC_MUTE]: 'DISC_MUTE',
  [RDM_PID.DISC_UN_MUTE]: 'DISC_UN_MUTE',
  [RDM_PID.SUPPORTED_PARAMETERS]: 'SUPPORTED_PARAMETERS',
  [RDM_PID.PARAMETER_DESCRIPTION]: 'PARAMETER_DESCRIPTION',
  [RDM_PID.DEVICE_INFO]: 'DEVICE_INFO',
  [RDM_PID.DEVICE_MODEL_DESCRIPTION]: 'DEVICE_MODEL_DESCRIPTION',
  [RDM_PID.MANUFACTURER_LABEL]: 'MANUFACTURER_LABEL',
  [RDM_PID.DEVICE_LABEL]: 'DEVICE_LABEL',
  [RDM_PID.SOFTWARE_VERSION_LABEL]: 'SOFTWARE_VERSION_LABEL',
  [RDM_PID.DMX_PERSONALITY]: 'DMX_PERSONALITY',
  [RDM_PID.DMX_PERSONALITY_DESCRIPTION]: 'DMX_PERSONALITY_DESCRIPTION',
  [RDM_PID.DMX_START_ADDRESS]: 'DMX_START_ADDRESS',
  [RDM_PID.SENSOR_DEFINITION]: 'SENSOR_DEFINITION',
  [RDM_PID.SENSOR_VALUE]: 'SENSOR_VALUE',
  [RDM_PID.DEVICE_HOURS]: 'DEVICE_HOURS',
  [RDM_PID.LAMP_HOURS]: 'LAMP_HOURS',
  [RDM_PID.DISPLAY_FLIP]: 'DISPLAY_FLIP',
  [RDM_PID.DISPLAY_LEVEL]: 'DISPLAY_LEVEL',
  [RDM_PID.PAN_INVERT]: 'PAN_INVERT',
  [RDM_PID.TILT_INVERT]: 'TILT_INVERT',
  [RDM_PID.IDENTIFY_DEVICE]: 'IDENTIFY_DEVICE',
  [RDM_PID.RESET_DEVICE]: 'RESET_DEVICE',
  [RDM_PID.FAN_CONTROL]: 'FAN_CONTROL (Vendor)',
  [RDM_PID.DISPLAY_MODE]: 'DISPLAY_MODE (Vendor)',
};

export const RDM_NACK_CODE = {
  UNKNOWN_PID: 0x0000,
  FORMAT_ERROR: 0x0001,
  HARDWARE_FAULT: 0x0002,
  PROXY_REJECT: 0x0003,
  WRITE_PROTECT: 0x0004,
  UNSUPPORTED_COMMAND_CLASS: 0x0005,
  DATA_OUT_OF_RANGE: 0x0006,
  BUFFER_FULL: 0x0007,
  PACKET_SIZE_UNSUPPORTED: 0x0008,
  SUB_DEVICE_OUT_OF_RANGE: 0x0009,
  PROXY_BUFFER_FULL: 0x000a,
} as const;

export const RDM_NACK_REASON: Record<number, string> = {
  0x0000: 'UNKNOWN_PID',
  0x0001: 'FORMAT_ERROR',
  0x0002: 'HARDWARE_FAULT',
  0x0003: 'PROXY_REJECT',
  0x0004: 'WRITE_PROTECT',
  0x0005: 'UNSUPPORTED_COMMAND_CLASS',
  0x0006: 'DATA_OUT_OF_RANGE',
  0x0007: 'BUFFER_FULL',
  0x0008: 'PACKET_SIZE_UNSUPPORTED',
  0x0009: 'SUB_DEVICE_OUT_OF_RANGE',
  0x000a: 'PROXY_BUFFER_FULL',
};

export interface RdmPacket {
  destinationUid: string;
  sourceUid: string;
  transaction: number;
  portId: number;
  messageCount: number;
  subDevice: number;
  commandClass: number;
  parameterId: number;
  data: Buffer;
}

export interface RdmResponsePacket extends RdmPacket {
  responseType: number;
  nackReason?: number;
  nackReasonLabel?: string;
  ackTimer?: number;
  payload: Buffer;
}

export function normalizeUid(uid: string): string {
  return uid.replace(/[^0-9a-fA-F]/g, '').toUpperCase();
}

export function isValidUid(uid: string): boolean {
  return /^[0-9A-F]{12}$/.test(normalizeUid(uid));
}

export function uidToBytes(uid: string): Buffer {
  const hex = normalizeUid(uid).padStart(12, '0').slice(0, 12);
  const buffer = Buffer.alloc(6);
  for (let index = 0; index < 6; index += 1) {
    buffer[index] = parseInt(hex.slice(index * 2, index * 2 + 2), 16) || 0;
  }
  return buffer;
}

export function bytesToUid(buffer: Buffer, offset = 0): string {
  const hex = Array.from({ length: 6 }, (_, index) =>
    (buffer[offset + index] ?? 0).toString(16).toUpperCase().padStart(2, '0')
  ).join('');
  return `${hex.slice(0, 4)}:${hex.slice(4)}`;
}

export function rdmChecksum(buffer: Buffer, end: number): number {
  let sum = 0;
  for (let index = 0; index < end; index += 1) {
    sum = (sum + (buffer[index] ?? 0)) & 0xffff;
  }
  return sum;
}

export function encodeRdmPacket(packet: RdmPacket): Buffer {
  const data = packet.data ?? Buffer.alloc(0);
  const pdl = data.length;
  const buffer = Buffer.alloc(25 + pdl);

  buffer[0] = RDM_START_CODE;
  buffer[1] = 21 + pdl;
  uidToBytes(packet.destinationUid).copy(buffer, 2);
  uidToBytes(packet.sourceUid).copy(buffer, 8);
  buffer[14] = packet.transaction & 0xff;
  buffer[15] = packet.portId & 0xff;
  buffer[16] = packet.messageCount & 0xff;
  buffer.writeUInt16BE(packet.subDevice & 0xffff, 17);
  buffer[19] = packet.commandClass & 0xff;
  buffer.writeUInt16BE(packet.parameterId & 0xffff, 20);
  buffer[22] = pdl;
  data.copy(buffer, 23);

  const checksum = rdmChecksum(buffer, 23 + pdl);
  buffer.writeUInt16BE(checksum, 23 + pdl);
  return buffer;
}

export function decodeRdmPacket(buffer: Buffer): RdmPacket | null {
  if (buffer.length < 25 || buffer[0] !== RDM_START_CODE) return null;

  const pdl = buffer[22] ?? 0;
  const total = 25 + pdl;
  if (buffer.length < total) return null;

  const expectedChecksum = buffer.readUInt16BE(23 + pdl);
  if (rdmChecksum(buffer, 23 + pdl) !== expectedChecksum) return null;

  return {
    destinationUid: bytesToUid(buffer, 2),
    sourceUid: bytesToUid(buffer, 8),
    transaction: buffer[14] ?? 0,
    portId: buffer[15] ?? 0,
    messageCount: buffer[16] ?? 0,
    subDevice: buffer.readUInt16BE(17),
    commandClass: buffer[19] ?? 0,
    parameterId: buffer.readUInt16BE(20),
    data: buffer.subarray(23, 23 + pdl),
  };
}

export function decodeRdmResponse(buffer: Buffer): RdmResponsePacket | null {
  const packet = decodeRdmPacket(buffer);
  if (!packet) return null;

  const isGetResponse = packet.commandClass === RDM_COMMAND_CLASS.GET_RESPONSE;
  const isSetResponse = packet.commandClass === RDM_COMMAND_CLASS.SET_RESPONSE;

  let responseType: number = RDM_RESPONSE_TYPE.ACK;
  let nackReason: number | undefined;
  let ackTimer: number | undefined;
  let payload = packet.data;

  if (isGetResponse || isSetResponse) {
    responseType = packet.data[0] ?? RDM_RESPONSE_TYPE.ACK;
    if (responseType === RDM_RESPONSE_TYPE.NACK) {
      nackReason = ((packet.data[1] ?? 0) << 8) | (packet.data[2] ?? 0);
      payload = Buffer.alloc(0);
    } else if (responseType === RDM_RESPONSE_TYPE.ACK_TIMER) {
      ackTimer = ((packet.data[1] ?? 0) << 8) | (packet.data[2] ?? 0);
      payload = Buffer.alloc(0);
    } else {
      payload = packet.data.subarray(1);
    }
  }

  return {
    ...packet,
    responseType,
    nackReason,
    nackReasonLabel: nackReason !== undefined ? RDM_NACK_REASON[nackReason] ?? `0x${nackReason.toString(16)}` : undefined,
    ackTimer,
    payload,
  };
}

export function rdmPidLabel(pid: number): string {
  return RDM_PID_NAMES[pid] ?? `PID 0x${pid.toString(16).toUpperCase().padStart(4, '0')}`;
}

export function decodeAscii(data: Buffer): string {
  const end = data.indexOf(0);
  return data.subarray(0, end === -1 ? data.length : end).toString('latin1').trim();
}

export function encodeAscii(value: string, maxLength = 32): Buffer {
  const text = value.slice(0, maxLength);
  const buffer = Buffer.alloc(text.length + 1);
  buffer.write(text, 0, 'latin1');
  return buffer;
}

export interface RdmDeviceInfo {
  protocolVersion: string;
  deviceModelId: number;
  productCategory: number;
  softwareVersionId: number;
  dmxFootprint: number;
  dmxPersonality: number;
  dmxStartAddress: number;
  subDeviceCount: number;
  sensorCount: number;
}

export function encodeDeviceInfo(info: RdmDeviceInfo): Buffer {
  const buffer = Buffer.alloc(18);
  const [protoHi, protoLo] = info.protocolVersion.split('.').map((part) => Number(part) || 0);
  buffer[0] = protoHi & 0xff;
  buffer[1] = protoLo & 0xff;
  buffer.writeUInt16BE(info.deviceModelId & 0xffff, 2);
  buffer.writeUInt16BE(info.productCategory & 0xffff, 4);
  buffer.writeUInt32BE(info.softwareVersionId >>> 0, 6);
  buffer.writeUInt16BE(info.dmxFootprint & 0xffff, 10);
  buffer[12] = info.dmxPersonality & 0xff;
  buffer.writeUInt16BE(info.dmxStartAddress & 0xffff, 13);
  buffer.writeUInt16BE(info.subDeviceCount & 0xffff, 15);
  buffer[17] = info.sensorCount & 0xff;
  return buffer;
}

export function decodeDeviceInfo(data: Buffer): RdmDeviceInfo | null {
  if (data.length < 18) return null;
  return {
    protocolVersion: `${data[0] ?? 0}.${data[1] ?? 0}`,
    deviceModelId: data.readUInt16BE(2),
    productCategory: data.readUInt16BE(4),
    softwareVersionId: data.readUInt32BE(6),
    dmxFootprint: data.readUInt16BE(10),
    dmxPersonality: data[12] ?? 0,
    dmxStartAddress: data.readUInt16BE(13),
    subDeviceCount: data.readUInt16BE(15),
    sensorCount: data[17] ?? 0,
  };
}

export interface RdmSensorReading {
  sensorId: number;
  value: number;
  lowest: number;
  highest: number;
  recorded: number;
}

export function encodeSensorValue(reading: RdmSensorReading): Buffer {
  const buffer = Buffer.alloc(9);
  buffer[0] = reading.sensorId & 0xff;
  buffer.writeUInt16BE(reading.value & 0xffff, 1);
  buffer.writeUInt16BE(reading.lowest & 0xffff, 3);
  buffer.writeUInt16BE(reading.highest & 0xffff, 5);
  buffer.writeUInt16BE(reading.recorded & 0xffff, 7);
  return buffer;
}

export function decodeSensorValue(data: Buffer): RdmSensorReading | null {
  if (data.length < 9) return null;
  return {
    sensorId: data[0] ?? 0,
    value: data.readUInt16BE(1),
    lowest: data.readUInt16BE(3),
    highest: data.readUInt16BE(5),
    recorded: data.readUInt16BE(7),
  };
}

export function encodeHours(value: number): Buffer {
  const buffer = Buffer.alloc(4);
  buffer.writeUInt32BE(Math.max(0, Math.round(value)) >>> 0, 0);
  return buffer;
}

export function decodeHours(data: Buffer): number | null {
  if (data.length < 4) return null;
  return data.readUInt32BE(0);
}
