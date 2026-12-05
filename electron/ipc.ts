import { BrowserWindow, ipcMain } from 'electron';
import { IPC_CHANNELS, IPC_METHODS } from '../shared/ipc';
import type { LumisEngine } from './engine/lumisEngine';

export function registerLumisIpc(engine: LumisEngine): () => void {
  const allowedMethods = new Set<string>(IPC_METHODS);

  ipcMain.handle(IPC_CHANNELS.invoke, async (_event, method: string, args: unknown[]) => {
    if (!allowedMethods.has(method)) {
      throw new Error(`不支持的 Lumis API 方法：${method}`);
    }

    const target = engine as unknown as Record<string, (...params: unknown[]) => unknown>;
    const handler = target[method];
    if (typeof handler !== 'function') {
      throw new Error(`Lumis API 方法未实现：${method}`);
    }

    return await handler.apply(engine, Array.isArray(args) ? args : []);
  });

  let pending = false;
  return engine.subscribe(() => {
    if (pending) return;
    pending = true;
    setTimeout(() => {
      pending = false;
      const snapshot = engine.getSnapshotSync();
      BrowserWindow.getAllWindows().forEach((window) => {
        if (!window.isDestroyed()) {
          window.webContents.send(IPC_CHANNELS.snapshot, snapshot);
        }
      });
    }, 50);
  });
}
