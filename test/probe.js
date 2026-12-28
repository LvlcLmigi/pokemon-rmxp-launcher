'use strict'
// Run with Electron. Shows what the game lookup really gets back from the web.
const { app, BrowserWindow } = require('electron')
const { extract, extractListing } = require('../src/lib/scrape')
app.on('window-all-closed', () => {}) // or the first closed window would end the run
app.whenReady().then(async () => {
  const look = async (url, script) => {
    const w = new BrowserWindow({ show: false, width: 1100, height: 900, webPreferences: { partition: 'persist:web', sandbox: true } })
    try {
      let code = 0
      w.webContents.on('did-navigate', (_e, _u, c) => { code = c })
      await Promise.race([w.loadURL(url).catch(e => console.log('  load', e.message)), new Promise(r => setTimeout(r, 25000))])
      await new Promise(r => setTimeout(r, 6000))
      console.log(url, code, w.webContents.getURL(), JSON.stringify(w.getTitle()))
      return await w.webContents.executeJavaScript(`(${script})()`)
    } catch (e) { console.log(url, 'failed', e.message) } finally { w.destroy() }
  }
  const peek = 'function () { return document.body.innerText.slice(0, 160) }'
  for (const u of ['https://eeveeexpo.com/completed-games/', 'https://eeveeexpo.com/released-games/', 'https://eeveeexpo.com/games-in-development/', 'https://www.eeveeexpo.com/released-games/page-3']) {
    const r = await look(u, extractListing); console.log('  items', r?.items.length, 'pages', r?.pages, JSON.stringify(r?.items.slice(0, 4)))
    if (!r?.items.length) console.log('  text', JSON.stringify(await look(u, peek)))
  }
  const t = await look('https://www.eeveeexpo.com/threads/8480/', extract); console.log('  thread', JSON.stringify({ ...t, synopsis: t?.synopsis?.slice(0, 80), images: t?.images.length }))
  for (const u of ['https://www.eeveeexpo.com/released-games/index.rss', 'https://duckduckgo.com/html/?q=pokemon+plasma+eeveeexpo', 'https://www.pokecommunity.com/forums/completed-games-showcase.593/', 'https://infinitefusion.fandom.com/api.php?action=query&meta=siteinfo&format=json', 'https://en.wikipedia.org/w/api.php?action=opensearch&search=pokemon+uranium&format=json']) console.log('  ', JSON.stringify(await look(u, peek)))
  app.quit()
})
