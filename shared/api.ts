import type {
  ArtNetNetworkConfig,
  ArtNetNode,
  ArtNetPortConfig,
  BatchWritePlanItem,
  NetworkInterfaceInfo,
  RdmFixture,
  UniverseConfig,
} from './types/rdm';

export interface LumisSnapshot {
  universes: UniverseConfig[];
  fixtures: RdmFixture[];
  artNetConfig: ArtNetNetworkConfig;
  artNetNodes: ArtNetNode[];
  packetLogs: string[];
  showModeLocked: boolean;
  isScanning: boolean;
}

export interface ScanDiscoveryResult {
  discovered?: RdmFixture;
  total: number;
}

export interface FixtureUpdateResult {
  applied: boolean;
}

export interface ConflictResolution {
  fixtureLabel: string;
  address: number;
}

export interface BatchWriteItemResult {
  fixtureId: string;
  uid: string;
  address: number;
  success: boolean;
  message: string;
}

export interface BatchOperationResult {
  count: number;
  results?: BatchWriteItemResult[];
}

export interface ArtPollResult {
  discovered?: ArtNetNode;
  onlineCount: number;
}

export interface ArtNetNodeUpdateResult {
  universesSynced: boolean;
}

export interface LumisApi {
  getSnapshot(): Promise<LumisSnapshot>;
  subscribe(listener: (snapshot: LumisSnapshot) => void): () => void;
  clearPacketLogs(): Promise<void>;
  getNetworkInterfaces(): Promise<NetworkInterfaceInfo[]>;

  setShowModeLocked(locked: boolean): Promise<void>;
  scanDiscovery(): Promise<ScanDiscoveryResult>;

  updateFixture(id: string, patch: Partial<RdmFixture>): Promise<FixtureUpdateResult>;
  toggleIdentify(id: string): Promise<void>;
  batchIdentify(ids: string[], active: boolean): Promise<BatchOperationResult>;
  resolveConflict(fixtureId: string): Promise<ConflictResolution | null>;
  autoPatchUniverse(universeId?: number): Promise<void>;
  setHighCooling(fixtureId: string): Promise<void>;
  pingDevice(fixtureId: string): Promise<void>;
  batchWriteAddresses(items: BatchWritePlanItem[]): Promise<BatchOperationResult>;

  reorderFixture(dragId: string, targetId: string): Promise<void>;
  moveFixtureStep(id: string, direction: 'up' | 'down', visibleIds: string[]): Promise<void>;
  applyCustomOrder(orderedIds: string[]): Promise<void>;

  updateArtNetNode(
    nodeId: string,
    patch: Partial<ArtNetNode>
  ): Promise<ArtNetNodeUpdateResult>;
  updateArtNetPort(
    nodeId: string,
    portIndex: number,
    patch: Partial<ArtNetPortConfig>
  ): Promise<void>;
  flushNodeTod(nodeId: string, portIndex: number): Promise<void>;
  updateNetworkConfig(patch: Partial<ArtNetNetworkConfig>): Promise<void>;
  sendArtPoll(): Promise<ArtPollResult>;
}
