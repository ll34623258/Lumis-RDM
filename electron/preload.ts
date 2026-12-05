import { contextBridge, ipcRenderer } from 'electron';
import type { LumisApi, LumisSnapshot } from '../shared/api';
import { IPC_CHANNELS } from '../shared/ipc';

function invoke(method: string, args: unknown[]): Promise<unknown> {
  return ipcRenderer.invoke(IPC_CHANNELS.invoke, method, args);
}

const api = {
  getSnapshot: () => invoke('getSnapshot', []),
  subscribe: (listener: (snapshot: LumisSnapshot) => void) => {
    const handler = (_event: unknown, snapshot: LumisSnapshot) => listener(snapshot);
    ipcRenderer.on(IPC_CHANNELS.snapshot, handler);
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.snapshot, handler);
    };
  },
  clearPacketLogs: () => invoke('clearPacketLogs', []),
  getNetworkInterfaces: () => invoke('getNetworkInterfaces', []),
  setShowModeLocked: (locked: boolean) => invoke('setShowModeLocked', [locked]),
  scanDiscovery: () => invoke('scanDiscovery', []),
  updateFixture: (id: string, patch: unknown) => invoke('updateFixture', [id, patch]),
  toggleIdentify: (id: string) => invoke('toggleIdentify', [id]),
  batchIdentify: (ids: string[], active: boolean) => invoke('batchIdentify', [ids, active]),
  resolveConflict: (fixtureId: string) => invoke('resolveConflict', [fixtureId]),
  autoPatchUniverse: (universeId?: number) => invoke('autoPatchUniverse', [universeId]),
  setHighCooling: (fixtureId: string) => invoke('setHighCooling', [fixtureId]),
  pingDevice: (fixtureId: string) => invoke('pingDevice', [fixtureId]),
  batchWriteAddresses: (items: unknown[]) => invoke('batchWriteAddresses', [items]),
  reorderFixture: (dragId: string, targetId: string) =>
    invoke('reorderFixture', [dragId, targetId]),
  moveFixtureStep: (id: string, direction: 'up' | 'down', visibleIds: string[]) =>
    invoke('moveFixtureStep', [id, direction, visibleIds]),
  applyCustomOrder: (orderedIds: string[]) => invoke('applyCustomOrder', [orderedIds]),
  updateArtNetNode: (nodeId: string, patch: unknown) => invoke('updateArtNetNode', [nodeId, patch]),
  updateArtNetPort: (nodeId: string, portIndex: number, patch: unknown) =>
    invoke('updateArtNetPort', [nodeId, portIndex, patch]),
  flushNodeTod: (nodeId: string, portIndex: number) =>
    invoke('flushNodeTod', [nodeId, portIndex]),
  updateNetworkConfig: (patch: unknown) => invoke('updateNetworkConfig', [patch]),
  sendArtPoll: () => invoke('sendArtPoll', []),
} as unknown as LumisApi;

contextBridge.exposeInMainWorld('lumis', { api });
contextBridge.exposeInMainWorld('lumisRuntime', {
  platform: process.platform,
  electronVersion: process.versions.electron,
});
