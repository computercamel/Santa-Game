// All the page may ask of the friends' window: the full screen, the way out, and that a press counts.
const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('desk', {
  inWindow: true,
  fullScreen: on => ipcRenderer.invoke('full-screen', on === undefined ? null : !!on),
  leave: () => ipcRenderer.invoke('leave'),
  gesture: () => ipcRenderer.invoke('gesture'),
})
