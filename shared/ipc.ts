import type { LumisApi } from './api';

export const IPC_CHANNELS = {
  invoke: 'lumis:invoke',
  snapshot: 'lumis:snapshot',
} as const;

export type IpcMethodName = Exclude<keyof LumisApi, 'subscribe'>;

export const IPC_METHODS: IpcMethodName[] = [
  'getSnapshot',
  'clearPacketLogs',
  'getNetworkInterfaces',
  'setShowModeLocked',
  'scanDiscovery',
  'updateFixture',
  'toggleIdentify',
  'batchIdentify',
  'resolveConflict',
  'autoPatchUniverse',
  'setHighCooling',
  'pingDevice',
  'batchWriteAddresses',
  'reorderFixture',
  'moveFixtureStep',
  'applyCustomOrder',
  'updateArtNetNode',
  'updateArtNetPort',
  'flushNodeTod',
  'updateNetworkConfig',
  'sendArtPoll',
];
