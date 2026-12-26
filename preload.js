const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('tonea', {
  isElectron: true, platform: process.platform,
  // YouTube Music: iniciar sesión en una ventana propia (devuelve la cookie, o '' si se cierra) y borrar esa sesión
  // Ajustes de escritorio (carpeta de descargas, reiniciar, abrir al iniciar Windows)
  desk: {
    info: () => ipcRenderer.invoke('desk-info'),
    pickFolder: current => ipcRenderer.invoke('desk-pick-folder', current),
    autostart: on => ipcRenderer.invoke('desk-autostart', on),
    relaunch: () => ipcRenderer.invoke('desk-relaunch')
  },
  ytm: { login: () => ipcRenderer.invoke('ytm-login'), logout: () => ipcRenderer.invoke('ytm-logout') },
  // reproductor: estado para la bandeja, órdenes desde la bandeja y mini reproductor
  player: {
    state: s => ipcRenderer.send('player-state', s),
    mini: on => ipcRenderer.invoke('player-mini', !!on),
    onCommand: cb => ipcRenderer.on('player-cmd', (_e, c) => cb(c))
  }
});
