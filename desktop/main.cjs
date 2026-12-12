// Electron main process: owns the per-launch API token, supervises the local server process,
// and exposes a minimal, validated IPC surface to the sandboxed renderer.
const { app, BrowserWindow, ipcMain, shell, dialog, session } = require('electron');
const { fork } = require('node:child_process');
const crypto = require('node:crypto');
const net = require('node:net');
const path = require('node:path');

const TOKEN = crypto.randomBytes(32).toString('hex');
const isPackaged = app.isPackaged;
const ROOT = isPackaged ? process.resourcesPath : path.resolve(__dirname, '..');
let serverProc = null;
let port = Number(process.env.SEMIVRA_PORT) || 4317;
let win = null;
let quitting = false;

function freePort(start) {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once('error', () => resolve(freePort(start + 1)));
    s.listen(start, '127.0.0.1', () => s.close(() => resolve(start)));
  });
}

function startServer() {
  return new Promise((resolve, reject) => {
    const entry = path.join(ROOT, 'server', 'src', 'index.js');
    serverProc = fork(entry, [], {
      cwd: path.join(ROOT, 'server'),
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: '1',
        SEMIVRA_API_TOKEN: TOKEN,
        SEMIVRA_PORT: String(port),
        SEMIVRA_STUDIO_ROOT: path.join(ROOT, 'studio'),
      },
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    });
    let stderr = '';
    serverProc.stdout.on('data', (b) => process.stdout.write(`[server] ${b}`));
    serverProc.stderr.on('data', (b) => { stderr = (stderr + b).slice(-4000); process.stderr.write(`[server] ${b}`); });
    const timer = setTimeout(() => reject(new Error(`Server did not start in 30s.\n${stderr}`)), 30_000);
    serverProc.on('message', (m) => { if (m?.type === 'ready') { clearTimeout(timer); resolve(); } });
    serverProc.on('exit', (code) => {
      clearTimeout(timer);
      if (!quitting) {
        reject(new Error(`Server exited (code ${code}).\n${stderr}`));
        if (win) dialog.showErrorBox('Semivra server stopped', `The local server exited with code ${code}. Restart the app.\n\n${stderr.slice(-1500)}`);
      }
    });
  });
}

const appOrigin = () => `http://127.0.0.1:${port}`;
const fromApp = (e) => {
  try { return new URL(e.senderFrame.url).origin === appOrigin(); } catch { return false; }
};

ipcMain.handle('auth:token', (e) => {
  if (!fromApp(e)) throw new Error('forbidden');
  return TOKEN;
});

ipcMain.handle('project:open', async (e, id) => {
  if (!fromApp(e) || typeof id !== 'string' || !/^[a-f0-9]{24}$/.test(id)) throw new Error('forbidden');
  const res = await fetch(`${appOrigin()}/api/projects/${id}`, { headers: { Authorization: `Bearer ${TOKEN}` } });
  if (!res.ok) throw new Error('Project not found');
  const { directory } = await res.json();
  const engine = await (await fetch(`${appOrigin()}/api/engine`, { headers: { Authorization: `Bearer ${TOKEN}` } })).json();
  const projectsRoot = path.join(engine.dataRoot, 'projects') + path.sep;
  if (!path.resolve(directory).startsWith(projectsRoot)) throw new Error('forbidden');
  const err = await shell.openPath(directory);
  if (err) throw new Error(err);
  return true;
});

async function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1100, minHeight: 700, backgroundColor: '#0a0a0a', show: false, title: 'Semivra Game Studio',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true, spellcheck: false },
  });
  win.setMenuBarVisibility(false);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (ev, url) => { if (!url.startsWith(appOrigin())) ev.preventDefault(); });
  win.once('ready-to-show', () => win.show());
  await win.loadURL(`${appOrigin()}/`);
}

app.on('web-contents-created', (_e, contents) => {
  contents.on('will-attach-webview', (ev) => ev.preventDefault());
});

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

app.whenReady().then(async () => {
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  try {
    port = await freePort(port);
    await startServer();
    await createWindow();
  } catch (err) {
    dialog.showErrorBox('Semivra Game Studio could not start', `${err.message}\n\nCheck that MongoDB is running (mongodb://127.0.0.1:27017 or SEMIVRA_MONGO_URI).`);
    app.quit();
  }
});

app.on('before-quit', () => {
  quitting = true;
  if (serverProc && serverProc.exitCode === null) serverProc.kill('SIGTERM');
});
app.on('window-all-closed', () => app.quit());
