'use strict'
const { contextBridge, ipcRenderer, webUtils } = require('electron')
contextBridge.exposeInMainWorld('shelf', {
  call: (name, ...args) => ipcRenderer.invoke('shelf', name, args),
  on: cb => ipcRenderer.on('event', (_e, m) => cb(m)),
  pathOf: file => webUtils.getPathForFile(file)
})
