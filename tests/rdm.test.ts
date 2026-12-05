import assert from 'node:assert/strict';
import test from 'node:test';
import {
  decodeArtRdm,
  decodeArtTodData,
  decodeArtTodRequest,
  encodeArtRdm,
  encodeArtTodData,
  encodeArtTodRequest,
} from '../electron/artnet/codec';
import {
  RDM_COMMAND_CLASS,
  RDM_PID,
  RDM_RESPONSE_TYPE,
  bytesToUid,
  decodeDeviceInfo,
  decodeRdmResponse,
  encodeRdmPacket,
  uidToBytes,
} from '../electron/artnet/rdm';
import { ArtNetSimulator } from '../electron/artnet/simulator';
import { INITIAL_ARTNET_NODES } from '../src/data/rdmFixtures';

const CONTROLLER_UID = '4C55:4D495301';
const ROBE_UID = '5253:004A19C1'; // U1 · Robe MegaPointe
const GLP_UID = '474C:008812A1'; // U1 · GLP impression X5
const MAIN_NODE_IP = '10.0.12.101';

function buildRequest(
  destinationUid: string,
  commandClass: number,
  parameterId: number,
  data = Buffer.alloc(0),
  transaction = 1
): Buffer {
  return encodeArtRdm(
    encodeRdmPacket({
      destinationUid,
      sourceUid: CONTROLLER_UID,
      transaction,
      portId: 0,
      messageCount: 0,
      subDevice: 0,
      commandClass,
      parameterId,
      data,
    })
  );
}

function readResponse(packet: Buffer) {
  const rdm = decodeArtRdm(packet);
  assert.ok(rdm, 'ArtRdm 解包失败');
  const response = decodeRdmResponse(rdm);
  assert.ok(response, 'RDM 响应解析失败');
  return response;
}

test('UID 与 RDM 报文编解码往返', () => {
  assert.equal(bytesToUid(uidToBytes('5253:004A19C1')), '5253:004A19C1');

  const data = Buffer.from([0x00, 0x23]);
  const packet = encodeRdmPacket({
    destinationUid: ROBE_UID,
    sourceUid: CONTROLLER_UID,
    transaction: 9,
    portId: 0,
    messageCount: 0,
    subDevice: 0,
    commandClass: RDM_COMMAND_CLASS.GET,
    parameterId: RDM_PID.DMX_START_ADDRESS,
    data,
  });

  assert.equal(packet[0], 0xcc);
  assert.equal(packet[1], 21 + data.length);
  assert.equal(packet.readUInt16BE(20), RDM_PID.DMX_START_ADDRESS);

  const decoded = decodeRdmResponse(packet);
  assert.ok(decoded);
  assert.equal(decoded.transaction, 9);
  assert.ok(decoded.payload);
});

test('RDM 校验和错误时拒绝报文', () => {
  const packet = encodeRdmPacket({
    destinationUid: ROBE_UID,
    sourceUid: CONTROLLER_UID,
    transaction: 1,
    portId: 0,
    messageCount: 0,
    subDevice: 0,
    commandClass: RDM_COMMAND_CLASS.GET,
    parameterId: RDM_PID.DEVICE_INFO,
    data: Buffer.alloc(0),
  });
  packet[packet.length - 1] ^= 0xff;
  assert.equal(decodeRdmResponse(packet), null);
});

test('ArtTodRequest 与 ArtTodData 编解码', () => {
  const request = encodeArtTodRequest({ rdmVer: 1, net: 0, command: 0, addresses: [2] });
  assert.equal(request.length, 55);
  const decodedRequest = decodeArtTodRequest(request);
  assert.ok(decodedRequest);
  assert.deepEqual(decodedRequest.addresses, [2]);

  const data = encodeArtTodData({
    rdmVer: 1,
    port: 1,
    bindIndex: 1,
    net: 0,
    commandResponse: 0,
    address: 0,
    uidTotal: 2,
    blockCount: 0,
    uids: [ROBE_UID, GLP_UID],
  });
  const decodedData = decodeArtTodData(data);
  assert.ok(decodedData);
  assert.equal(decodedData.port, 1);
  assert.deepEqual(decodedData.uids, [ROBE_UID, GLP_UID]);
});

test('模拟器 TOD 发现返回端口设备表', () => {
  const simulator = new ArtNetSimulator(INITIAL_ARTNET_NODES);
  const request = encodeArtTodRequest({ rdmVer: 1, net: 0, command: 0, addresses: [0] });
  const replies = simulator.handleTodRequest(request, MAIN_NODE_IP);

  assert.equal(replies.length, 1);
  const tod = decodeArtTodData(replies[0]);
  assert.ok(tod);
  assert.equal(tod.port, 1);
  assert.equal(tod.address, 0);
  assert.ok(tod.uids.includes(ROBE_UID));
  assert.ok(tod.uids.length >= 8);
});

test('模拟器响应 DEVICE_INFO 与 DMX_START_ADDRESS', () => {
  const simulator = new ArtNetSimulator(INITIAL_ARTNET_NODES);

  const infoReply = simulator.handleRdm(
    buildRequest(ROBE_UID, RDM_COMMAND_CLASS.GET, RDM_PID.DEVICE_INFO),
    MAIN_NODE_IP
  )[0];
  const infoResponse = readResponse(infoReply);
  assert.equal(infoResponse.responseType, RDM_RESPONSE_TYPE.ACK);
  const info = decodeDeviceInfo(infoResponse.payload);
  assert.ok(info);
  assert.equal(info.dmxStartAddress, 1);
  assert.equal(info.dmxPersonality, 2);
  assert.equal(info.dmxFootprint, 34);

  const setReply = simulator.handleRdm(
    buildRequest(
      ROBE_UID,
      RDM_COMMAND_CLASS.SET,
      RDM_PID.DMX_START_ADDRESS,
      Buffer.from([0x00, 0x23])
    ),
    MAIN_NODE_IP
  )[0];
  assert.equal(readResponse(setReply).responseType, RDM_RESPONSE_TYPE.ACK);

  const addressReply = simulator.handleRdm(
    buildRequest(ROBE_UID, RDM_COMMAND_CLASS.GET, RDM_PID.DMX_START_ADDRESS),
    MAIN_NODE_IP
  )[0];
  const address = readResponse(addressReply);
  assert.equal(address.payload.readUInt16BE(0), 35);
});

test('厂商私有 PID 在支持的设备上 ACK，不支持时优雅 NACK', () => {
  const simulator = new ArtNetSimulator(INITIAL_ARTNET_NODES);

  const robeReply = simulator.handleRdm(
    buildRequest(ROBE_UID, RDM_COMMAND_CLASS.SET, RDM_PID.FAN_CONTROL, Buffer.from([2])),
    MAIN_NODE_IP
  )[0];
  assert.equal(readResponse(robeReply).responseType, RDM_RESPONSE_TYPE.ACK);

  const glpReply = simulator.handleRdm(
    buildRequest(GLP_UID, RDM_COMMAND_CLASS.SET, RDM_PID.FAN_CONTROL, Buffer.from([2])),
    MAIN_NODE_IP
  )[0];
  const glpResponse = readResponse(glpReply);
  assert.equal(glpResponse.responseType, RDM_RESPONSE_TYPE.NACK);
  assert.equal(glpResponse.nackReason, 0x0000);
});
