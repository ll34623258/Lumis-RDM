import type { LumisSnapshot } from './api';
import type {
  ArtNetNetworkConfig,
  ArtNetNode,
  ArtNetPortConfig,
  BatchWritePlanItem,
  RdmFixture,
  UniverseConfig,
} from './types/rdm';
import { findNextFreeAddress, getActivePersonality } from './domain/rdm';

const clone = <T>(value: T): T => structuredClone(value);

export interface LumisInitialData {
  universes: UniverseConfig[];
  fixtures: RdmFixture[];
  artNetConfig: ArtNetNetworkConfig;
  artNetNodes: ArtNetNode[];
  packetLogs?: string[];
}

export interface ArtNetNodePatchResult {
  applied: boolean;
  universesSynced: boolean;
}

export class LumisStore {
  private state: LumisSnapshot;
  private readonly listeners = new Set<(snapshot: LumisSnapshot) => void>();

  constructor(initial: LumisInitialData) {
    this.state = {
      universes: clone(initial.universes),
      fixtures: clone(initial.fixtures),
      artNetConfig: clone(initial.artNetConfig),
      artNetNodes: clone(initial.artNetNodes),
      packetLogs: [...(initial.packetLogs ?? [])],
      showModeLocked: false,
      isScanning: false,
    };
  }

  getSnapshot(): LumisSnapshot {
    return this.state;
  }

  subscribe(listener: (snapshot: LumisSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private commit(patch: Partial<LumisSnapshot>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener(this.state));
  }

  appendPacketLog(entry: string) {
    const now = new Date();
    const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(
      2,
      '0'
    )}:${String(now.getSeconds()).padStart(2, '0')}`;
    this.commit({
      packetLogs: [`[${ts}] ${entry}`, ...this.state.packetLogs].slice(0, 24),
    });
  }

  clearPacketLogs() {
    this.commit({ packetLogs: [] });
  }

  setShowModeLocked(locked: boolean) {
    this.commit({ showModeLocked: locked });
  }

  setScanning(scanning: boolean) {
    this.commit({ isScanning: scanning });
  }

  addFixture(fixture: RdmFixture) {
    this.commit({ fixtures: [...this.state.fixtures, clone(fixture)] });
  }

  updateFixture(id: string, patch: Partial<RdmFixture>): boolean {
    const identifyOnly = Object.keys(patch).length === 1 && 'identifyActive' in patch;
    if (this.state.showModeLocked && !identifyOnly) return false;

    let changed = false;
    const fixtures = this.state.fixtures.map((fixture) => {
      if (fixture.id !== id) return fixture;
      const next = { ...fixture, ...patch };
      changed = true;
      return next;
    });

    if (changed) this.commit({ fixtures });
    return changed;
  }

  /** RDM 读回的数据同步：只读操作，不受演出锁定影响 */
  applyRemoteFixturePatch(id: string, patch: Partial<RdmFixture>): boolean {
    let changed = false;
    const fixtures = this.state.fixtures.map((fixture) => {
      if (fixture.id !== id) return fixture;
      changed = true;
      return { ...fixture, ...patch };
    });

    if (changed) this.commit({ fixtures });
    return changed;
  }

  toggleIdentify(id: string) {
    this.commit({
      fixtures: this.state.fixtures.map((fixture) =>
        fixture.id === id
          ? { ...fixture, identifyActive: !fixture.identifyActive }
          : fixture
      ),
    });
  }

  batchIdentify(ids: string[], active: boolean) {
    const idSet = new Set(ids);
    this.commit({
      fixtures: this.state.fixtures.map((fixture) =>
        idSet.has(fixture.id) && fixture.online
          ? { ...fixture, identifyActive: active }
          : fixture
      ),
    });
  }

  resolveConflict(fixtureId: string): { fixtureLabel: string; address: number } | null {
    if (this.state.showModeLocked) return null;

    const target = this.state.fixtures.find((fixture) => fixture.id === fixtureId);
    if (!target) return null;

    const needed = getActivePersonality(target).channels;
    const peers = this.state.fixtures.filter(
      (fixture) => fixture.universeId === target.universeId
    );
    const address = findNextFreeAddress(peers, target.id, needed);

    this.commit({
      fixtures: this.state.fixtures.map((fixture) =>
        fixture.id === fixtureId ? { ...fixture, dmxAddress: address } : fixture
      ),
    });
    return { fixtureLabel: target.label, address };
  }

  autoPatchUniverse(universeId?: number) {
    if (this.state.showModeLocked) return;

    const universeIds = universeId
      ? [universeId]
      : this.state.universes.map((universe) => universe.id);
    const next = [...this.state.fixtures];

    universeIds.forEach((uid) => {
      const universeFixtures = next
        .filter((fixture) => fixture.universeId === uid)
        .sort((a, b) => a.dmxAddress - b.dmxAddress);

      let cursor = 1;
      universeFixtures.forEach((item) => {
        const channels = getActivePersonality(item).channels;
        if (cursor + channels - 1 <= 512) {
          const index = next.findIndex((fixture) => fixture.id === item.id);
          if (index !== -1) {
            next[index] = { ...next[index], dmxAddress: cursor };
          }
          cursor += channels;
        }
      });
    });

    this.commit({ fixtures: next });
  }

  setHighCooling(fixtureId: string) {
    if (this.state.showModeLocked) return;

    this.commit({
      fixtures: this.state.fixtures.map((fixture) =>
        fixture.id === fixtureId
          ? {
              ...fixture,
              fanMode: 'High Cooling',
              sensors: { ...fixture.sensors, headTempC: 54, fanRpm: 3850 },
            }
          : fixture
      ),
    });
  }

  pingDevice(fixtureId: string) {
    this.commit({
      fixtures: this.state.fixtures.map((fixture) =>
        fixture.id === fixtureId
          ? {
              ...fixture,
              online: true,
              rdmLatencyMs: 5.4,
              sensors: {
                headTempC: 41,
                baseTempC: 31,
                fanRpm: 1720,
                voltageV: 230,
              },
            }
          : fixture
      ),
    });
  }

  batchWriteAddresses(items: BatchWritePlanItem[]): number {
    if (this.state.showModeLocked) return 0;

    const planMap = new Map(items.map((item) => [item.fixtureId, item]));
    this.commit({
      fixtures: this.state.fixtures.map((fixture) => {
        const plan = planMap.get(fixture.id);
        if (!plan) return fixture;
        return {
          ...fixture,
          dmxAddress: plan.newAddress,
          label: plan.newLabel ?? fixture.label,
        };
      }),
    });
    return items.length;
  }

  reorderFixture(dragId: string, targetId: string) {
    const next = [...this.state.fixtures];
    const fromIndex = next.findIndex((fixture) => fixture.id === dragId);
    const toIndex = next.findIndex((fixture) => fixture.id === targetId);
    if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) return;

    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    this.commit({ fixtures: next });
  }

  moveFixtureStep(id: string, direction: 'up' | 'down', visibleIds: string[]) {
    const position = visibleIds.indexOf(id);
    if (position === -1) return;

    const swapPosition = direction === 'up' ? position - 1 : position + 1;
    if (swapPosition < 0 || swapPosition >= visibleIds.length) return;

    const targetId = visibleIds[swapPosition];
    const next = [...this.state.fixtures];
    const indexA = next.findIndex((fixture) => fixture.id === id);
    const indexB = next.findIndex((fixture) => fixture.id === targetId);
    if (indexA === -1 || indexB === -1) return;

    [next[indexA], next[indexB]] = [next[indexB], next[indexA]];
    this.commit({ fixtures: next });
  }

  applyCustomOrder(orderedIds: string[]) {
    const orderRank = new Map(orderedIds.map((id, index) => [id, index]));
    const subset = this.state.fixtures
      .filter((fixture) => orderRank.has(fixture.id))
      .sort((a, b) => (orderRank.get(a.id) ?? 0) - (orderRank.get(b.id) ?? 0));
    let cursor = 0;

    this.commit({
      fixtures: this.state.fixtures.map((fixture) =>
        orderRank.has(fixture.id) ? subset[cursor++] : fixture
      ),
    });
  }

  setArtNetNodes(nodes: ArtNetNode[]) {
    this.commit({ artNetNodes: nodes });
  }

  setUniverses(universes: UniverseConfig[]) {
    this.commit({ universes });
  }

  applyArtNetNodePatch(nodeId: string, patch: Partial<ArtNetNode>): ArtNetNodePatchResult {
    const locateOnly = Object.keys(patch).length === 1 && 'locateLedActive' in patch;
    if (this.state.showModeLocked && !locateOnly) {
      return { applied: false, universesSynced: false };
    }

    const targetNode = this.state.artNetNodes.find((node) => node.id === nodeId);
    if (!targetNode) return { applied: false, universesSynced: false };

    const artNetNodes = this.state.artNetNodes.map((node) =>
      node.id === nodeId ? { ...node, ...patch } : node
    );

    let universes = this.state.universes;
    let universesSynced = false;
    if (patch.shortName || patch.ip) {
      universes = this.state.universes.map((universe) =>
        universe.nodeName === targetNode.shortName || universe.nodeIp === targetNode.ip
          ? {
              ...universe,
              nodeName: patch.shortName ?? universe.nodeName,
              nodeIp: patch.ip ?? universe.nodeIp,
            }
          : universe
      );
      universesSynced = true;
    }

    this.commit({ artNetNodes, universes });
    return { applied: true, universesSynced };
  }

  patchArtNetPort(
    nodeId: string,
    portIndex: number,
    patch: Partial<ArtNetPortConfig>
  ): boolean {
    if (this.state.showModeLocked) return false;

    let changed = false;
    const artNetNodes = this.state.artNetNodes.map((node) => {
      if (node.id !== nodeId) return node;
      const ports = node.ports.map((port) => {
        if (port.portIndex !== portIndex) return port;
        changed = true;
        return { ...port, ...patch };
      });
      return { ...node, ports };
    });

    if (changed) this.commit({ artNetNodes });
    return changed;
  }

  setNetworkConfig(patch: Partial<ArtNetNetworkConfig>) {
    this.commit({ artNetConfig: { ...this.state.artNetConfig, ...patch } });
  }
}
