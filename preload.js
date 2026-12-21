const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('tonea', {
  isElectron: true, platform: process.platform,
  // reproductor: estado para la bandeja, órdenes desde la bandeja y mini reproductor
  player: {
    state: s => ipcRenderer.send('player-state', s),
    mini: on => ipcRenderer.invoke('player-mini', !!on),
    onCommand: cb => ipcRenderer.on('player-cmd', (_e, c) => cb(c))
  }
});
