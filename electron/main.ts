import { app, BrowserWindow, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { LumisEngine } from './engine/lumisEngine';
import { registerLumisIpc } from './ipc';

const isDev = process.env.LUMIS_DEV === '1';
let engine: LumisEngine | null = null;

function resolveWindowIcon(): string | undefined {
  return [path.join(__dirname, '..', 'dist', 'logo.png'), path.join(__dirname, '..', 'public', 'logo.png')].find(
    (candidate) => fs.existsSync(candidate)
  );
}

function createMainWindow() {
  const window = new BrowserWindow({
    width: 1600,
    height: 980,
    minWidth: 1180,
    minHeight: 720,
    backgroundColor: '#090B10',
    title: 'Lumis RDM',
    icon: resolveWindowIcon(),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (isDev) {
    void window.loadURL('http://127.0.0.1:3000');
  } else {
    void window.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  window.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(() => {
  engine = new LumisEngine();
  registerLumisIpc(engine);
  void engine.start();

  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('before-quit', () => {
  engine?.stop();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
