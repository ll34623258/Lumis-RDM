const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

app.disableHardwareAcceleration();

const root = path.resolve(__dirname, '..');
const svg = fs.readFileSync(path.join(root, 'src', 'assets', 'logo.svg'), 'utf8');
const renderSize = 1024;

function buildIco(sizes, pngs) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(sizes.length, 4);

  const entries = [];
  let offset = 6 + 16 * sizes.length;
  sizes.forEach((size, index) => {
    const data = pngs[index];
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0);
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += data.length;
  });

  return Buffer.concat([header, ...entries, ...pngs]);
}

async function main() {
  await app.whenReady();

  const window = new BrowserWindow({
    width: renderSize,
    height: renderSize,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    webPreferences: { offscreen: true },
  });

  const html = `<!doctype html><html><head><style>
    html,body{margin:0;padding:0;background:transparent;overflow:hidden}
    svg{display:block;width:${renderSize}px;height:${renderSize}px}
  </style></head><body>${svg}</body></html>`;

  await window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  await new Promise((resolve) => setTimeout(resolve, 500));

  const image = await window.webContents.capturePage();
  if (image.isEmpty()) {
    throw new Error('图标渲染失败：capturePage 为空');
  }

  const sizes = [16, 24, 32, 48, 64, 128, 256, 512];
  const pngs = sizes.map((size) =>
    image.resize({ width: size, height: size, quality: 'best' }).toPNG()
  );

  fs.mkdirSync(path.join(root, 'public'), { recursive: true });
  fs.mkdirSync(path.join(root, 'build'), { recursive: true });
  fs.writeFileSync(
    path.join(root, 'public', 'logo.png'),
    image.resize({ width: 512, height: 512, quality: 'best' }).toPNG()
  );
  fs.writeFileSync(
    path.join(root, 'build', 'icon.png'),
    image.resize({ width: 1024, height: 1024, quality: 'best' }).toPNG()
  );
  fs.writeFileSync(path.join(root, 'build', 'icon.ico'), buildIco(sizes, pngs));

  console.log(`icon rendered: ${image.getSize().width}x${image.getSize().height}`);
  window.destroy();
  app.exit(0);
}

main().catch((error) => {
  console.error(error);
  app.exit(1);
});
