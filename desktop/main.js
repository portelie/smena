const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  ipcMain,
  screen,
  shell,
  clipboard,
  safeStorage,
  nativeImage,
} = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const APP_ID = 'ai.capy.smena.desktop';
const APP_NAME = 'Смена';
const TEST_MODE = process.env.SMENA_TEST === '1';
const DEFAULT_SETTINGS = {
  displayId: null,
  fullscreen: true,
  alwaysOnTop: false,
};

let mainWindow = null;
let tray = null;
let settingsPath = '';
let keyPath = '';
let settings = { ...DEFAULT_SETTINGS };

function resourcePath(name) {
  return app.isPackaged
    ? path.join(process.resourcesPath, name)
    : path.join(__dirname, 'build', name);
}

function loadSettings() {
  try {
    const raw = fs.readFileSync(settingsPath, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      settings = { ...DEFAULT_SETTINGS, ...parsed };
    }
  } catch {
    settings = { ...DEFAULT_SETTINGS };
  }
}

function saveSettings() {
  try {
    fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2));
  } catch {
    // Settings are best-effort; the app still works with defaults.
  }
}

function isExternalUrl(value) {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

function primaryDisplay() {
  return screen.getPrimaryDisplay();
}

function secondaryDisplay() {
  const primary = primaryDisplay();
  return screen.getAllDisplays().find((display) => display.id !== primary.id) || null;
}

function targetDisplay() {
  const saved = screen.getAllDisplays().find((display) => display.id === settings.displayId);
  return saved || secondaryDisplay() || primaryDisplay();
}

function windowedBounds(display) {
  const area = display.workArea;
  const width = Math.max(720, Math.min(1280, area.width - 80));
  const height = Math.max(520, Math.min(800, area.height - 80));
  return {
    x: area.x + Math.round((area.width - width) / 2),
    y: area.y + Math.round((area.height - height) / 2),
    width,
    height,
  };
}

function displayLabel(display, index) {
  const primary = primaryDisplay();
  const name = display.id === primary.id ? 'Основной' : `Монитор ${index + 1}`;
  return `${name} · ${display.size.width}×${display.size.height}`;
}

function createWindow() {
  const display = targetDisplay();
  const bounds = settings.fullscreen ? display.bounds : windowedBounds(display);

  mainWindow = new BrowserWindow({
    ...bounds,
    minWidth: 720,
    minHeight: 520,
    frame: false,
    fullscreen: settings.fullscreen,
    backgroundColor: '#12110f',
    show: false,
    title: APP_NAME,
    icon: resourcePath('icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.setAlwaysOnTop(settings.alwaysOnTop);
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow) return;
    mainWindow.show();
    if (settings.fullscreen) {
      mainWindow.setBounds(display.bounds);
      mainWindow.setFullScreen(true);
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isExternalUrl(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith('file://')) return;
    event.preventDefault();
    if (isExternalUrl(url)) shell.openExternal(url);
  });

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const key = String(input.key || '').toLowerCase();
    if (key === 'f11') {
      event.preventDefault();
      toggleFullscreen();
    } else if (input.control && input.shift && key === 'm') {
      event.preventDefault();
      cycleDisplay();
    } else if (input.control && input.shift && key === 'q') {
      event.preventDefault();
      app.quit();
    }
  });
}

function moveToDisplay(display) {
  if (!display) return;
  settings.displayId = display.id;
  saveSettings();
  if (!mainWindow) return;

  if (settings.fullscreen) {
    mainWindow.setFullScreen(false);
    setTimeout(() => {
      if (!mainWindow) return;
      mainWindow.setBounds(display.bounds);
      mainWindow.setFullScreen(true);
    }, 80);
  } else {
    mainWindow.setBounds(windowedBounds(display));
  }
  updateTrayMenu();
}

function toggleFullscreen() {
  if (!mainWindow) return;
  const display = screen.getDisplayMatching(mainWindow.getBounds());
  settings.fullscreen = !mainWindow.isFullScreen();
  if (settings.fullscreen) {
    mainWindow.setBounds(display.bounds);
    mainWindow.setFullScreen(true);
  } else {
    mainWindow.setFullScreen(false);
    mainWindow.setBounds(windowedBounds(display));
  }
  saveSettings();
  updateTrayMenu();
}

function toggleAlwaysOnTop() {
  settings.alwaysOnTop = !settings.alwaysOnTop;
  if (mainWindow) mainWindow.setAlwaysOnTop(settings.alwaysOnTop);
  saveSettings();
  updateTrayMenu();
}

function cycleDisplay() {
  if (!mainWindow) return;
  const all = screen.getAllDisplays();
  if (all.length < 2) return;
  const current = screen.getDisplayMatching(mainWindow.getBounds());
  const index = all.findIndex((display) => display.id === current.id);
  const next = all[(index + 1) % all.length];
  moveToDisplay(next);
}

function updateTrayMenu() {
  if (!tray) return;
  const all = screen.getAllDisplays();
  const current = mainWindow ? screen.getDisplayMatching(mainWindow.getBounds()) : targetDisplay();
  const displayItems = all.map((display, index) => ({
    label: displayLabel(display, index),
    type: 'radio',
    checked: Boolean(current && current.id === display.id),
    click: () => moveToDisplay(display),
  }));

  const template = [
    { label: APP_NAME, enabled: false },
    { type: 'separator' },
    ...displayItems,
    { type: 'separator' },
    {
      label: 'Полный экран',
      type: 'checkbox',
      checked: settings.fullscreen,
      click: () => toggleFullscreen(),
    },
    {
      label: 'Поверх всех окон',
      type: 'checkbox',
      checked: settings.alwaysOnTop,
      click: () => toggleAlwaysOnTop(),
    },
    { type: 'separator' },
    { label: 'Выход', click: () => app.quit() },
  ];

  tray.setContextMenu(Menu.buildFromTemplate(template));
}

function createTray() {
  let icon = nativeImage.createFromPath(resourcePath('icon.ico'));
  if (icon.isEmpty()) {
    icon = nativeImage.createFromPath(resourcePath('icon.png'));
  }
  tray = new Tray(icon);
  tray.setToolTip(APP_NAME);
  tray.on('click', () => {
    if (!mainWindow) return;
    mainWindow.show();
    mainWindow.focus();
  });
  updateTrayMenu();
}

function registerIpc() {
  ipcMain.handle('key:save', (_event, value) => {
    if (typeof value !== 'string' || !value) throw new Error('invalid key');
    if (!safeStorage.isEncryptionAvailable()) throw new Error('encryption unavailable');
    const encrypted = safeStorage.encryptString(value);
    fs.writeFileSync(keyPath, encrypted, { mode: 0o600 });
    return true;
  });

  ipcMain.handle('key:load', () => {
    try {
      if (!fs.existsSync(keyPath) || !safeStorage.isEncryptionAvailable()) return '';
      return safeStorage.decryptString(fs.readFileSync(keyPath));
    } catch {
      return '';
    }
  });

  ipcMain.handle('key:clear', () => {
    try {
      fs.rmSync(keyPath, { force: true });
    } catch {
      // Nothing to clear.
    }
    return true;
  });

  ipcMain.handle('open-external', (_event, url) => {
    if (!isExternalUrl(url)) return false;
    shell.openExternal(url);
    return true;
  });

  ipcMain.handle('copy-text', (_event, value) => {
    if (typeof value === 'string') clipboard.writeText(value);
    return true;
  });

  ipcMain.handle('display:info', () => {
    const all = screen.getAllDisplays();
    const current = mainWindow ? screen.getDisplayMatching(mainWindow.getBounds()) : targetDisplay();
    return {
      displays: all.map((display, index) => ({
        id: display.id,
        label: displayLabel(display, index),
        width: display.size.width,
        height: display.size.height,
        primary: display.id === primaryDisplay().id,
      })),
      currentId: current ? current.id : null,
      fullscreen: settings.fullscreen,
      alwaysOnTop: settings.alwaysOnTop,
    };
  });

  ipcMain.handle('display:move', (_event, id) => {
    const display = screen.getAllDisplays().find((item) => item.id === id);
    if (display) moveToDisplay(display);
    return true;
  });

  ipcMain.handle('display:menu', () => {
    if (tray) tray.popUpContextMenu();
    return true;
  });

  ipcMain.handle('window:toggle-fullscreen', () => {
    toggleFullscreen();
    return settings.fullscreen;
  });

  ipcMain.handle('window:toggle-always-on-top', () => {
    toggleAlwaysOnTop();
    return settings.alwaysOnTop;
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setName(APP_NAME);
  app.setAppUserModelId(APP_ID);

  app.on('second-instance', () => {
    if (!mainWindow) return;
    mainWindow.show();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    settingsPath = path.join(app.getPath('userData'), 'settings.json');
    keyPath = path.join(app.getPath('userData'), 'key.bin');
    loadSettings();
    if (TEST_MODE) {
      settings.fullscreen = false;
      settings.alwaysOnTop = false;
    }
    registerIpc();
    createWindow();
    createTray();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('before-quit', () => {
    if (tray) {
      tray.destroy();
      tray = null;
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
