'use strict'
const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('finder', {
  act: a => ipcRenderer.send('finder', a),
  on: cb => ipcRenderer.on('finder', (_e, s) => cb(s))
})
