import type {
  ArtPollResult,
  ArtNetNodeUpdateResult,
  BatchOperationResult,
  ConflictResolution,
  FixtureUpdateResult,
  LumisApi,
  LumisSnapshot,
  ScanDiscoveryResult,
} from '../../shared/api';
import type { ArtNetNode, NetworkInterfaceInfo } from '../../shared/types/rdm';
import { LumisStore } from '../../shared/store';
import {
  DISCOVERABLE_ARTNET_NODE,
  DISCOVERABLE_FIXTURE_POOL,
  INITIAL_ARTNET_CONFIG,
  INITIAL_ARTNET_NODES,
  INITIAL_FIXTURES,
  INITIAL_UNIVERSES,
} from '../data/rdmFixtures';

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const store = new LumisStore({
  universes: INITIAL_UNIVERSES,
  fixtures: INITIAL_FIXTURES,
  artNetConfig: INITIAL_ARTNET_CONFIG,
  artNetNodes: INITIAL_ARTNET_NODES,
  packetLogs: [
    'TX ArtPoll (0x2000) → 10.255.255.255:6454 · TalkToMe=0x06',
    'RX ArtPollReply (0x2100) ← 10.0.12.101 (LumiNode-Main-01 · 4 Ports)',
    'RX ArtPollReply (0x2100) ← 10.0.12.102 (LumiNode-FOH-02 · 4 Ports)',
    'RX ArtTodData (0x8100) ← 10.0.12.101 Port 1 · 8 UIDs Loaded',
  ],
});

function isLocateOnlyPatch(patch: Partial<ArtNetNode>): boolean {
  return Object.keys(patch).length === 1 && 'locateLedActive' in patch;
}

export const mockApi: LumisApi = {
  async getSnapshot(): Promise<LumisSnapshot> {
    return store.getSnapshot();
  },

  subscribe(listener) {
    return store.subscribe(listener);
  },

  async clearPacketLogs() {
    store.clearPacketLogs();
  },

  async getNetworkInterfaces(): Promise<NetworkInterfaceInfo[]> {
    return [
      {
        name: 'eth0',
        address: INITIAL_ARTNET_CONFIG.localIp,
        netmask: INITIAL_ARTNET_CONFIG.subnetMask,
        mac: '00:1C:42:00:00:01',
        isVirtual: false,
      },
    ];
  },

  async setShowModeLocked(locked) {
    store.setShowModeLocked(locked);
  },

  async scanDiscovery(): Promise<ScanDiscoveryResult> {
    const snapshot = store.getSnapshot();
    if (snapshot.showModeLocked || snapshot.isScanning) {
      return { total: snapshot.fixtures.length };
    }

    store.setScanning(true);
    await delay(950);

    const existingIds = new Set(store.getSnapshot().fixtures.map((fixture) => fixture.id));
    const nextNew = DISCOVERABLE_FIXTURE_POOL.find((item) => !existingIds.has(item.id));

    if (!nextNew) {
      store.setScanning(false);
      return { total: store.getSnapshot().fixtures.length };
    }

    store.addFixture(nextNew);
    store.setScanning(false);
    return { discovered: nextNew, total: store.getSnapshot().fixtures.length };
  },

  async updateFixture(id, patch): Promise<FixtureUpdateResult> {
    return { applied: store.updateFixture(id, patch) };
  },

  async toggleIdentify(id) {
    store.toggleIdentify(id);
  },

  async batchIdentify(ids, active): Promise<BatchOperationResult> {
    store.batchIdentify(ids, active);
    return { count: ids.length };
  },

  async resolveConflict(fixtureId): Promise<ConflictResolution | null> {
    return store.resolveConflict(fixtureId);
  },

  async autoPatchUniverse(universeId) {
    store.autoPatchUniverse(universeId);
  },

  async setHighCooling(fixtureId) {
    store.setHighCooling(fixtureId);
  },

  async pingDevice(fixtureId) {
    store.pingDevice(fixtureId);
  },

  async batchWriteAddresses(items): Promise<BatchOperationResult> {
    return { count: store.batchWriteAddresses(items) };
  },

  async reorderFixture(dragId, targetId) {
    store.reorderFixture(dragId, targetId);
  },

  async moveFixtureStep(id, direction, visibleIds) {
    store.moveFixtureStep(id, direction, visibleIds);
  },

  async applyCustomOrder(orderedIds) {
    store.applyCustomOrder(orderedIds);
  },

  async updateArtNetNode(nodeId, patch): Promise<ArtNetNodeUpdateResult> {
    if (store.getSnapshot().showModeLocked && !isLocateOnlyPatch(patch)) {
      return { universesSynced: false };
    }

    const result = store.applyArtNetNodePatch(nodeId, patch);
    if (patch.ip || patch.subnetMask) {
      store.appendPacketLog(`TX ArtIpProg (0xF800) → ${nodeId} · IP=${patch.ip ?? '-'}`);
    }
    if (patch.shortName || patch.longName) {
      store.appendPacketLog(
        `TX ArtAddress (0x6000) → ${nodeId} · ShortName="${patch.shortName ?? '-'}" · ACK`
      );
    }
    if (patch.locateLedActive !== undefined) {
      store.appendPacketLog(
        `TX ArtAddress (AcLedLocate=${patch.locateLedActive ? '1' : '0'}) → ${nodeId}`
      );
    }
    return { universesSynced: result.universesSynced };
  },

  async updateArtNetPort(nodeId, portIndex, patch) {
    if (store.patchArtNetPort(nodeId, portIndex, patch)) {
      const keys = Object.keys(patch).join(',');
      store.appendPacketLog(
        `TX ArtAddress (0x6000) → ${nodeId} Port ${portIndex} · ${keys}`
      );
    }
  },

  async flushNodeTod(nodeId, portIndex) {
    store.appendPacketLog(
      `TX ArtTodControl (0x8200 AtcFlush) → ${nodeId} Port ${portIndex}`
    );
  },

  async updateNetworkConfig(patch) {
    store.setNetworkConfig(patch);
    store.appendPacketLog(`更新 Art-Net 网络配置 · ${Object.keys(patch).join(',')}`);
  },

  async sendArtPoll(): Promise<ArtPollResult> {
    const snapshot = store.getSnapshot();
    const exists = snapshot.artNetNodes.some((node) => node.id === DISCOVERABLE_ARTNET_NODE.id);

    if (!exists) {
      const discovered = structuredClone(DISCOVERABLE_ARTNET_NODE);
      store.setArtNetNodes([
        ...snapshot.artNetNodes.map((node) => ({ ...node, lastPollAgoSec: 0 })),
        discovered,
      ]);
      store.appendPacketLog(
        `RX ArtPollReply (0x2100) ← ${discovered.ip} (${discovered.shortName} · 新节点)`
      );
      return { discovered, onlineCount: store.getSnapshot().artNetNodes.length };
    }

    store.setArtNetNodes(
      snapshot.artNetNodes.map((node) => ({ ...node, lastPollAgoSec: 0 }))
    );
    store.appendPacketLog(
      `TX ArtPoll (0x2000) → 255.255.255.255:6454 · ${snapshot.artNetNodes.length} 台节点响应`
    );
    return { onlineCount: store.getSnapshot().artNetNodes.length };
  },
};
