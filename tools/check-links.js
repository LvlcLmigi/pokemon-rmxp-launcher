'use strict'
// Opens each page named in catalogue/known.json and says what the launcher would find there.
// Run with Electron: npx electron tools/check-links.js [file]
const { app, BrowserWindow } = require('electron')
const fs = require('fs')
const path = require('path')
const { extract } = require('../src/lib/scrape')
app.on('window-all-closed', () => {})
app.whenReady().then(async () => {
  const { games } = JSON.parse(fs.readFileSync(process.argv.find(a => a.endsWith('.json')) || path.join(__dirname, '../catalogue/known.json'), 'utf8'))
  let bad = 0
  for (const u of [...new Set(games.flatMap(g => [g.u, ...g.m || []]))]) {
    const w = new BrowserWindow({ show: false, width: 1100, height: 900 }); w.webContents.setAudioMuted(true)
    let code = 0; w.webContents.on('did-navigate', (_e, _u, c) => { code = c })
    await Promise.race([w.loadURL(u).catch(() => {}), new Promise(r => setTimeout(r, 20000))]); await new Promise(r => setTimeout(r, 1500))
    const r = code === 200 && await w.webContents.executeJavaScript(`(${extract})()`).catch(() => null)
    if (!r) bad++
    console.log(code, u, r ? JSON.stringify([r.title.slice(0, 50), r.synopsis.length, r.images.length, r.synopsis.slice(0, 70)]) : 'NOTHING')
    w.destroy()
  }
  console.log(bad, 'could not be read'); app.exit(0)
})
