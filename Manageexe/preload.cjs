const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kalasDesktop', {
  isDesktop: true,
  getConfig: () => ipcRenderer.invoke('kalas:get-config'),
  saveConfig: (next) => ipcRenderer.invoke('kalas:save-config', next),
  getBackupStatus: () => ipcRenderer.invoke('kalas:get-backup-status'),
  runBackup: () => ipcRenderer.invoke('kalas:run-backup'),
  openDataFolder: () => ipcRenderer.invoke('kalas:open-data-folder'),
  print: (options) => ipcRenderer.invoke('kalas:print', options),
});
