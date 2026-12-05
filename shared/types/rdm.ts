export type ConsoleView = 'devices' | 'dmx512' | 'topology' | 'artnet' | 'diagnostics';

export type FixtureFilterStatus = 'all' | 'online' | 'warning' | 'conflict' | 'offline';

export type FanMode = 'Auto' | 'Studio Silent' | 'High Cooling';
export type DisplayMode = 'Auto' | 'Always On' | 'Off';

export interface DmxPersonality {
  id: number;
  name: string;
  channels: number;
}

export interface FixtureSensors {
  headTempC: number;
  baseTempC: number;
  fanRpm: number;
  voltageV: number;
}

export interface RdmFixture {
  id: string;
  uid: string;
  universeId: number;
  label: string;
  manufacturer: string;
  model: string;
  category: 'Moving Head' | 'Wash' | 'Profile' | 'Strobe' | 'Hazer';
  dmxAddress: number;
  personalities: DmxPersonality[];
  activePersonalityId: number;
  identifyActive: boolean;
  online: boolean;
  panInvert: boolean;
  tiltInvert: boolean;
  displayInvert: boolean;
  displayMode: DisplayMode;
  fanMode: FanMode;
  lampHours: number;
  deviceHours: number;
  firmwareVersion: string;
  sensors: FixtureSensors;
  rdmLatencyMs: number;
  splitterPort: string;
  chainIndex: number;
  accentHex: string;
}

export interface UniverseConfig {
  id: number;
  name: string;
  protocol: 'Art-Net 4' | 'sACN / E1.33';
  nodeName: string;
  nodeIp: string;
  portLabel: string;
  refreshRateHz: number;
}

export interface ArtNetPortConfig {
  portIndex: number; // 1..N（跨 BindIndex 合并后的全局端口号）
  label: string;
  direction: 'Output' | 'Input' | 'Disabled';
  protocol: 'Art-Net 4' | 'sACN';
  universeId: number; // Mapped local Universe 1..4
  net: number; // 0..127
  subNet: number; // 0..15
  universe: number; // 0..15
  rdmEnabled: boolean;
  mergeMode: 'HTP' | 'LTP';
  refreshRateHz: number;
  todDeviceCount: number;
  bindIndex?: number; // Art-Net BindIndex（每 4 口一页）
  bindIp?: string; // 上报该组端口的节点 IP（兼容旧版多 IP 绑定）
}

export interface ArtNetNode {
  id: string;
  shortName: string;
  longName: string;
  ip: string;
  subnetMask: string;
  mac: string;
  dhcpEnabled: boolean;
  firmwareVersion: string;
  oemCode: string;
  estaCode: string;
  status: 'online' | 'offline';
  locateLedActive: boolean;
  lastPollAgoSec: number;
  artDmxPacketsPerSec: number;
  artRdmErrorCount: number;
  ports: ArtNetPortConfig[];
}

export interface ArtNetNetworkConfig {
  adapterName: string;
  localIp: string;
  subnetMask: string;
  udpPort: number;
  transmitMode: 'Directed Broadcast' | 'Unicast' | 'Limited Broadcast (255.255.255.255)';
  artPollIntervalSec: number;
  rdmOverArtNet: boolean;
}

export interface NetworkInterfaceInfo {
  name: string;
  address: string;
  netmask: string;
  mac: string;
  isVirtual: boolean;
  status?: string;
  description?: string;
}

export interface ConflictInfo {
  fixtureId: string;
  overlappingWithIds: string[];
  outOfBounds: boolean;
  endChannel: number;
}

export interface DiagnosticIssue {
  id: string;
  severity: 'critical' | 'warning';
  universeId: number;
  fixtureId: string;
  fixtureLabel: string;
  uid: string;
  title: string;
  detail: string;
  suggestedAction: string;
  actionType: 'fix_conflict' | 'set_cooling' | 'ping_device' | 'inspect';
}

export interface BatchWritePlanItem {
  fixtureId: string;
  newAddress: number;
  newLabel?: string;
}
