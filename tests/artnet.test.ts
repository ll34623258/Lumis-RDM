import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ADDRESS_COMMAND,
  decodeArtAddress,
  decodeArtIpProg,
  decodeArtIpProgReply,
  decodeArtPollReply,
  encodeArtAddress,
  encodeArtIpProg,
  encodeArtIpProgReply,
  encodeArtPoll,
  encodeArtPollReply,
  encodeArtTodControl,
  OP_ADDRESS,
  OP_IP_PROG,
  OP_IP_PROG_REPLY,
  OP_POLL,
  OP_POLL_REPLY,
  readOpCode,
} from '../electron/artnet/codec';

test('ArtPoll 编码符合 Art-Net 4 头部', () => {
  const packet = encodeArtPoll();
  assert.equal(packet.length, 14);
  assert.equal(packet.toString('latin1', 0, 8), 'Art-Net\0');
  assert.equal(readOpCode(packet), OP_POLL);
  assert.equal(packet[10], 0);
  assert.equal(packet[11], 14);
  assert.equal(packet[12], 0x06);
});

test('ArtPollReply 编解码往返', () => {
  const packet = encodeArtPollReply({
    ip: '10.0.12.101',
    versionHi: 2,
    versionLo: 9,
    netSwitch: 0,
    subSwitch: 0,
    oemCode: '0x2390',
    estaCode: '0x4C58',
    shortName: 'LumiNode-Main-01',
    longName: 'Luminex LumiNode 12',
    nodeReport: '#0001 [0000] OK',
    numPorts: 2,
    portTypes: [0x80, 0x80, 0, 0],
    goodInput: [0, 0, 0, 0],
    goodOutput: [0x80, 0x80, 0, 0],
    swIn: [0, 0, 0, 0],
    swOut: [0, 2, 0, 0],
    style: 0,
    mac: '00:50:C2:8A:14:01',
    bindIp: '10.0.12.101',
    bindIndex: 1,
    status1: 0,
    status2: 0,
    status3: 0,
    refreshRateHz: 44,
  });

  assert.equal(packet.length, 239);
  assert.equal(readOpCode(packet), OP_POLL_REPLY);

  const decoded = decodeArtPollReply(packet);
  assert.ok(decoded);
  assert.equal(decoded.ip, '10.0.12.101');
  assert.equal(decoded.shortName, 'LumiNode-Main-01');
  assert.equal(decoded.numPorts, 2);
  assert.equal(decoded.oemCode, '0x2390');
  assert.equal(decoded.estaCode, '0x4C58');
  assert.equal(decoded.mac, '00:50:C2:8A:14:01');
  assert.deepEqual(decoded.swOut, [0, 2, 0, 0]);
});

test('ArtAddress 编解码往返', () => {
  const packet = encodeArtAddress({
    netSwitch: 0,
    subSwitch: 1,
    bindIndex: 1,
    shortName: 'Stage-Left',
    longName: 'Stage Left Gateway',
    swIn: [0, 0, 0, 0],
    swOut: [3, 5, 0, 0],
    command: ADDRESS_COMMAND.ledLocate,
  });

  assert.equal(packet.length, 107);
  assert.equal(readOpCode(packet), OP_ADDRESS);

  const decoded = decodeArtAddress(packet);
  assert.ok(decoded);
  assert.equal(decoded.shortName, 'Stage-Left');
  assert.equal(decoded.longName, 'Stage Left Gateway');
  assert.equal(decoded.subSwitch, 1);
  assert.deepEqual(decoded.swOut, [3, 5, 0, 0]);
  assert.equal(decoded.command, ADDRESS_COMMAND.ledLocate);
});

test('ArtIpProg 与 ArtIpProgReply 编解码', () => {
  const program = encodeArtIpProg({
    command: 0x0d,
    ip: '10.0.12.150',
    subnetMask: '255.255.255.0',
    port: 6454,
  });

  assert.equal(readOpCode(program), OP_IP_PROG);
  const decodedProgram = decodeArtIpProg(program);
  assert.ok(decodedProgram);
  assert.equal(decodedProgram.command, 0x0d);
  assert.equal(decodedProgram.ip, '10.0.12.150');
  assert.equal(decodedProgram.subnetMask, '255.255.255.0');

  const reply = encodeArtIpProgReply({
    status: 0,
    ip: '10.0.12.150',
    subnetMask: '255.255.255.0',
    port: 6454,
  });
  assert.equal(readOpCode(reply), OP_IP_PROG_REPLY);
  const decodedReply = decodeArtIpProgReply(reply);
  assert.ok(decodedReply);
  assert.equal(decodedReply.ip, '10.0.12.150');
  assert.equal(decodedReply.port, 6454);
});

test('ArtTodControl Flush 编码', () => {
  const packet = encodeArtTodControl(0, 0x01, 3);
  assert.equal(packet.length, 17);
  assert.equal(readOpCode(packet), 0x8200);
  assert.equal(packet[14], 0);
  assert.equal(packet[15], 0x01);
  assert.equal(packet[16], 3);
});

test('非法报文返回 null', () => {
  assert.equal(readOpCode(Buffer.from('not-artnet')), null);
  assert.equal(decodeArtPollReply(Buffer.alloc(12)), null);
  assert.equal(decodeArtAddress(Buffer.alloc(20)), null);
});
