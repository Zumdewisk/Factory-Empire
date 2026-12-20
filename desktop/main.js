const { app, BrowserWindow, Menu, net, protocol } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const fs = require('node:fs/promises');

const origin = 'factory-empire://app';
protocol.registerSchemesAsPrivileged([
  { scheme: 'factory-empire', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }
]);

const gameRoot = app.isPackaged
  ? path.join(process.resourcesPath, 'game')
  : path.resolve(__dirname, '../dist');

async function serveGame(request) {
  try {
    const url = new URL(request.url);
    if (url.hostname !== 'app' || request.method !== 'GET') return new Response(null, { status: 403 });
    const relative = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    let file = path.resolve(gameRoot, relative || 'index.html');
    const withinGame = path.relative(gameRoot, file);
    if (withinGame === '..' || withinGame.startsWith('..' + path.sep) || path.isAbsolute(withinGame)) {
      return new Response(null, { status: 403 });
    }
    const stat = await fs.stat(file);
    if (stat.isDirectory()) file = path.join(file, 'index.html');
    return net.fetch(pathToFileURL(file).href);
  } catch {
    return new Response('Not found', { status: 404 });
  }
}

function createWindow() {
  const window = new BrowserWindow({
    title: 'Factory Empire',
    width: 1440,
    height: 900,
    minWidth: 800,
    minHeight: 600,
    backgroundColor: '#101419',
    autoHideMenuBar: true,
    icon: path.join(gameRoot, 'pwa-512x512.png'),
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true }
  });
  const isGameUrl = (value) => {
    try {
      const url = new URL(value);
      return url.protocol === 'factory-empire:' && url.hostname === 'app';
    } catch { return false; }
  };
  window.webContents.on('will-navigate', (event, url) => {
    if (!isGameUrl(url)) event.preventDefault();
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.maximize();
  void window.loadURL(origin + '/');
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  protocol.handle('factory-empire', serveGame);
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});
app.on('window-all-closed', () => app.quit());
