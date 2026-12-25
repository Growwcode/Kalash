const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kalasDesktop', {
  isDesktop: true,
  getConfig: () => ipcRenderer.invoke('kalas:get-config'),
  saveConfig: (next) => ipcRenderer.invoke('kalas:save-config', next),
  print: (options) => ipcRenderer.invoke('kalas:print', options),
});
