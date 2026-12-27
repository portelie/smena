const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('smenaDesktop', {
  saveKey: (value) => ipcRenderer.invoke('key:save', value),
  loadKey: () => ipcRenderer.invoke('key:load'),
  clearKey: () => ipcRenderer.invoke('key:clear'),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  copyText: (value) => ipcRenderer.invoke('copy-text', value),
  getDisplayInfo: () => ipcRenderer.invoke('display:info'),
  moveToDisplay: (id) => ipcRenderer.invoke('display:move', id),
  showDisplayMenu: () => ipcRenderer.invoke('display:menu'),
  toggleFullscreen: () => ipcRenderer.invoke('window:toggle-fullscreen'),
  toggleAlwaysOnTop: () => ipcRenderer.invoke('window:toggle-always-on-top'),
});
