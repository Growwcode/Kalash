const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const fs = require('fs');
const http = require('http');
const https = require('https');
const net = require('net');
const path = require('path');
const tls = require('tls');
const { createLocalBackupManager } = require('./localBackup.cjs');

const DEFAULT_API_URL = (process.env.KALAS_API_URL || 'http://localhost:8080').trim().replace(/\/+$/, '');
const WEB_DIR = path.join(__dirname, 'web');
const APP_ICON_PATH = path.join(__dirname, 'build', 'icon.ico');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json; charset=utf-8',
};

let mainWindow = null;
let settingsWindow = null;
let localServer = null;
let localBaseUrl = '';
let currentConfig = { apiBaseUrl: DEFAULT_API_URL };
let isQuitting = false;

const backupManager = createLocalBackupManager({
  getApiBaseUrl: () => currentConfig.apiBaseUrl,
  getBaseDir: () => path.join(app.getPath('documents'), 'KalasData'),
});

function configFilePath() {
  return path.join(app.getPath('userData'), 'kalas-config.json');
}

function normalizeUrl(raw) {
  const value = String(raw || '').trim().replace(/\/+$/, '');
  if (!value) return DEFAULT_API_URL;
  const parsed = new URL(value);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Backend URL must start with http:// or https://');
  }
  return value;
}

function loadConfig() {
  try {
    const file = configFilePath();
    if (!fs.existsSync(file)) return { apiBaseUrl: DEFAULT_API_URL };
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { apiBaseUrl: normalizeUrl(parsed.apiBaseUrl || DEFAULT_API_URL) };
  } catch {
    return { apiBaseUrl: DEFAULT_API_URL };
  }
}

function saveConfig(next) {
  const clean = { apiBaseUrl: normalizeUrl(next.apiBaseUrl) };
  fs.mkdirSync(path.dirname(configFilePath()), { recursive: true });
  fs.writeFileSync(configFilePath(), JSON.stringify(clean, null, 2), 'utf8');
  currentConfig = clean;
  return clean;
}

function shouldProxy(urlPath) {
  return urlPath.startsWith('/api/') || urlPath === '/api' || urlPath.startsWith('/uploads/') || urlPath === '/uploads';
}

function proxyHttpRequest(req, res) {
  let target;
  try {
    target = new URL(req.url || '/', currentConfig.apiBaseUrl);
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ message: `Invalid backend URL: ${err.message}` }));
    return;
  }

  const isHttps = target.protocol === 'https:';
  const transport = isHttps ? https : http;
  const headers = { ...req.headers, host: target.host };

  // Keep bearer token in memory only to run automatic local PC backups
  const reqUrlStr = req.url || '/';
  const authHeader = req.headers.authorization || '';
  if (reqUrlStr.startsWith('/api/v1/auth/logout')) {
    backupManager.clearAuth();
  } else if (reqUrlStr.startsWith('/api/v1/') && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const branchId = target.searchParams.get('branchId') || req.headers['x-branch-id'] || null;
    backupManager.noteAuth(token, branchId ? String(branchId) : null);
  }

  const isMutating =
    ['POST', 'PATCH', 'PUT', 'DELETE'].includes(String(req.method || 'GET').toUpperCase()) &&
    reqUrlStr.startsWith('/api/v1/') &&
    !reqUrlStr.startsWith('/api/v1/auth/');

  const proxyReq = transport.request(
    {
      protocol: target.protocol,
      hostname: target.hostname,
      port: target.port || (isHttps ? 443 : 80),
      method: req.method,
      path: target.pathname + target.search,
      headers,
    },
    (proxyRes) => {
      if (isMutating && proxyRes.statusCode >= 200 && proxyRes.statusCode < 300) {
        backupManager.scheduleBackup('change');
      }
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res);
    }
  );

  proxyReq.on('error', (err) => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          error: 'BACKEND_UNREACHABLE',
          message: `Cannot reach backend (${currentConfig.apiBaseUrl}): ${err.message}`,
        })
      );
    } else {
      res.end();
    }
  });

  req.pipe(proxyReq);
}

function proxyWebSocketUpgrade(req, clientSocket, head) {
  let target;
  try {
    target = new URL(req.url || '/ws', currentConfig.apiBaseUrl);
  } catch {
    clientSocket.destroy();
    return;
  }

  const isTls = target.protocol === 'https:';
  const port = Number(target.port || (isTls ? 443 : 80));
  const connectOpts = { host: target.hostname, port, ...(isTls ? { servername: target.hostname } : {}) };
  const upstream = isTls ? tls.connect(connectOpts) : net.connect(connectOpts);

  const onError = () => {
    if (!clientSocket.destroyed) clientSocket.destroy();
    if (!upstream.destroyed) upstream.destroy();
  };

  upstream.on('error', onError);
  clientSocket.on('error', onError);

  const forward = () => {
    const lines = [`${req.method || 'GET'} ${target.pathname}${target.search} HTTP/${req.httpVersion || '1.1'}`];
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      const k = req.rawHeaders[i];
      const v = req.rawHeaders[i + 1];
      const lower = k.toLowerCase();
      if (lower === 'host') {
        lines.push(`Host: ${target.host}`);
      } else if (lower === 'origin') {
        continue;
      } else {
        lines.push(`${k}: ${v}`);
      }
    }
    lines.push('', '');
    upstream.write(lines.join('\r\n'));
    if (head && head.length > 0) upstream.write(head);
    upstream.pipe(clientSocket);
    clientSocket.pipe(upstream);
  };

  if (isTls) {
    upstream.once('secureConnect', forward);
  } else {
    upstream.once('connect', forward);
  }
}

function serveStaticFile(req, res) {
  const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
  let relPath = decodeURIComponent(urlObj.pathname);
  if (relPath === '/') relPath = '/index.html';

  // Prevent path traversal outside WEB_DIR
  const safePath = path.normalize(path.join(WEB_DIR, relPath));
  if (!safePath.startsWith(WEB_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  let filePath = safePath;
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    // SPA fallback for /hotel-admin, /manager, /cashier/*, /kitchen
    filePath = path.join(WEB_DIR, 'index.html');
  }

  if (!fs.existsSync(filePath)) {
    res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<h2>Web build missing</h2><p>Run <code>npm run prepare:web</code> in Manageexe.</p>');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': mime,
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
  });
  fs.createReadStream(filePath).pipe(res);
}

function startLocalServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      if (shouldProxy(req.url || '')) {
        proxyHttpRequest(req, res);
        return;
      }
      serveStaticFile(req, res);
    });
    server.on('upgrade', (req, socket, head) => {
      if ((req.url || '').startsWith('/ws')) {
        proxyWebSocketUpgrade(req, socket, head);
      } else {
        socket.destroy();
      }
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      localServer = server;
      localBaseUrl = `http://127.0.0.1:${addr.port}`;
      resolve(localBaseUrl);
    });
  });
}

function openServerSettings() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.focus();
    return;
  }
  settingsWindow = new BrowserWindow({
    width: 460,
    height: 290,
    resizable: false,
    minimizable: false,
    maximizable: false,
    parent: mainWindow || undefined,
    modal: Boolean(mainWindow),
    title: 'Backend Server Settings',
    icon: APP_ICON_PATH,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  settingsWindow.loadFile(path.join(__dirname, 'server-settings.html'));
  settingsWindow.on('closed', () => {
    settingsWindow = null;
  });
}

function buildAppMenu() {
  const template = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Backend Server URL...',
          accelerator: 'CmdOrCtrl+,',
          click: () => openServerSettings(),
        },
        {
          label: 'Backup Data Now',
          accelerator: 'CmdOrCtrl+Shift+B',
          click: async () => {
            const res = await backupManager.runBackup('manual');
            if (res.ok) {
              dialog.showMessageBox(mainWindow || undefined, {
                type: 'info',
                title: 'Local Backup Complete',
                message: `Saved ${res.datasetsSaved} datasets to your PC.`,
                detail: `Folder:\n${res.dailyFolder}\n\n(Passwords & login tokens are never saved.)`,
              });
            } else {
              dialog.showMessageBox(mainWindow || undefined, {
                type: 'warning',
                title: 'Local Backup',
                message: res.error || 'Backup could not run.',
              });
            }
          },
        },
        {
          label: 'Open Local Data Folder',
          click: () => {
            shell.openPath(backupManager.getTargetFolder()).catch(() => {});
          },
        },
        { type: 'separator' },
        {
          label: 'Print',
          accelerator: 'CmdOrCtrl+P',
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.print({ silent: false, printBackground: true });
            }
          },
        },
        { type: 'separator' },
        { role: 'quit', label: 'Exit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        { type: 'separator' },
        { role: 'toggleDevTools' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 840,
    minWidth: 1024,
    minHeight: 640,
    title: 'Kalas Management',
    icon: APP_ICON_PATH,
    backgroundColor: '#f1f2f4',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(localBaseUrl) || url === 'about:blank') {
      return { action: 'allow' };
    }
    shell.openExternal(url).catch(() => {});
    return { action: 'deny' };
  });

  mainWindow.loadURL(`${localBaseUrl}/hotel-admin`);
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Single instance lock so hotel staff don't accidentally open duplicate POS windows
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  ipcMain.handle('kalas:get-config', () => ({ ...currentConfig, version: app.getVersion() }));
  ipcMain.handle('kalas:get-backup-status', () => backupManager.getStatus());
  ipcMain.handle('kalas:run-backup', () => backupManager.runBackup('manual'));
  ipcMain.handle('kalas:open-data-folder', () => shell.openPath(backupManager.getTargetFolder()));
  ipcMain.handle('kalas:save-config', (_event, next) => {
    const saved = saveConfig(next || {});
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.reload();
    }
    return saved;
  });
  ipcMain.handle('kalas:print', (_event, options) => {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    return new Promise((resolve) => {
      mainWindow.webContents.print(
        { silent: Boolean(options && options.silent), printBackground: true },
        (success) => resolve(success)
      );
    });
  });

  app.whenReady().then(async () => {
    currentConfig = loadConfig();
    buildAppMenu();
    await startLocalServer();
    createMainWindow();
  });

  app.on('before-quit', (event) => {
    backupManager.stopTimers();
    if (!isQuitting && backupManager.getStatus().loggedIn) {
      isQuitting = true;
      event.preventDefault();
      Promise.race([
        backupManager.runBackup('quit').catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, 4500)),
      ]).finally(() => {
        app.quit();
      });
    }
  });

  app.on('window-all-closed', () => {
    if (localServer) {
      localServer.close();
      localServer = null;
    }
    if (process.platform !== 'darwin') app.quit();
  });
}
