'use strict'
// Everything that touches the internet: the hidden page used for automatic
// lookups, the visible "find it yourself" window, and picture downloads.
const { BrowserWindow, WebContentsView, session, ipcMain } = require('electron')
const path = require('path')
const { extract, extractListing, match } = require('./scrape')
const { imageExt } = require('./library')

const LISTS = ['https://eeveeexpo.com/completed-games/', 'https://eeveeexpo.com/released-games/', 'https://eeveeexpo.com/games-in-development/']
const WEEK = 7 * 864e5
const wait = ms => new Promise(r => setTimeout(r, ms))
const isWeb = u => { try { return /^https?:$/.test(new URL(u).protocol) } catch { return false } }

function webSession() {
  const s = session.fromPartition('persist:web')
  s.setPermissionRequestHandler((_w, _p, cb) => cb(false))
  if (!s.listenerCount('will-download')) s.on('will-download', e => e.preventDefault())
  return s
}
const prefs = () => ({ session: webSession(), sandbox: true, contextIsolation: true, nodeIntegration: false })

async function withPage(fn) {
  const w = new BrowserWindow({ show: false, width: 1100, height: 900, webPreferences: { ...prefs(), images: true } })
  w.webContents.setAudioMuted(true)
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  const open = async (url, script) => {
    if (!isWeb(url)) throw new Error('That is not a web address')
    let timer
    const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error('The page took too long to load')), 25000) })
    try {
      await Promise.race([w.loadURL(url), late])
      return await Promise.race([w.webContents.executeJavaScript(`(${script})()`), late])
    } finally { clearTimeout(timer) }
  }
  try { return await fn(open) } finally { w.destroy() }
}

// The list of games on Eevee Expo, refreshed at most weekly and read slowly.
async function refreshIndex(cache, open, onProgress) {
  if (cache.items?.length && Date.now() - cache.at < WEEK) return cache
  const items = []
  let failed = null
  for (const base of LISTS) {
    try {
      let pages = 1
      for (let p = 1; p <= pages && p <= 40; p++) {
        const r = await open(p === 1 ? base : `${base}page-${p}`, extractListing)
        items.push(...r.items)
        pages = Math.max(pages, r.pages)
        onProgress?.(`Reading the Eevee Expo game list, page ${p} of ${pages}`)
        await wait(1200)
      }
    } catch (e) { failed = e }
  }
  if (!items.length) throw failed || new Error('Eevee Expo did not return any games')
  return { at: failed ? 0 : Date.now(), items }
}

async function lookup(games, cache, onProgress, onFound) {
  return withPage(async open => {
    const idx = await refreshIndex(cache, open, onProgress)
    const missed = []
    for (const g of games) {
      onProgress?.(`Looking up ${g.title}`)
      const hit = match(g.title, idx.items)
      if (!hit) { missed.push(g.title); continue }
      try { await onFound(g, await open(hit.url, extract)) } catch { missed.push(g.title) }
      await wait(1200)
    }
    return { index: idx, missed }
  })
}

async function download(url, referrer) {
  if (!isWeb(url)) throw new Error('That is not a web address')
  const r = await webSession().fetch(url, { headers: referrer ? { Referer: referrer } : {}, signal: AbortSignal.timeout(25000) })
  if (!r.ok) throw new Error(`The site answered ${r.status}`)
  if (Number(r.headers.get('content-length')) > 2e7) throw new Error('That picture is too large')
  const data = Buffer.from(await r.arrayBuffer())
  const ext = imageExt(data)
  if (!ext || data.length > 2e7) throw new Error('That link is not a usable picture')
  return { data, ext }
}

// A window with the real website in it. Resolves with the page's details, or null if closed.
let picker = null
function browse(parent, game) {
  if (picker) picker.close()
  const BAR = 64
  const w = picker = new BrowserWindow({
    parent, width: 1160, height: 860, title: `Find ${game.title}`, autoHideMenuBar: true, backgroundColor: '#f4efe4',
    webPreferences: { preload: path.join(__dirname, '..', 'preload-finder.js'), sandbox: true, contextIsolation: true }
  })
  const view = new WebContentsView({ webPreferences: prefs() })
  const wc = view.webContents
  w.contentView.addChildView(view)
  const fit = () => { const { width, height } = w.getContentBounds(); view.setBounds({ x: 0, y: BAR, width, height: Math.max(0, height - BAR) }) }
  fit(); w.on('resize', fit)
  const guard = (e, u) => { if (!isWeb(u)) e.preventDefault() }
  wc.on('will-navigate', guard); wc.on('will-redirect', guard)
  wc.setWindowOpenHandler(({ url }) => { if (isWeb(url)) wc.loadURL(url).catch(() => {}); return { action: 'deny' } })
  const tell = () => { if (!w.isDestroyed()) w.webContents.send('finder', { url: wc.getURL(), title: wc.getTitle(), back: wc.navigationHistory.canGoBack() }) }
  for (const ev of ['did-navigate', 'did-navigate-in-page', 'page-title-updated', 'did-finish-load']) wc.on(ev, tell)
  w.loadFile(path.join(__dirname, '..', 'ui', 'finder.html'))
  const q = `"${game.title}" pokemon fan game eeveeexpo OR pokecommunity`
  wc.loadURL(isWeb(game.sourceUrl) ? game.sourceUrl : `https://duckduckgo.com/?q=${encodeURIComponent(q)}`).catch(() => {})
  return new Promise(resolve => {
    let result = null
    const on = async (e, action) => {
      if (e.sender !== w.webContents) return
      if (action === 'back' && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack()
      if (action === 'use') {
        result = await wc.executeJavaScript(`(${extract})()`).catch(() => null)
        if (result) w.close()
      }
    }
    ipcMain.on('finder', on)
    w.on('closed', () => { ipcMain.off('finder', on); if (picker === w) picker = null; if (!wc.isDestroyed()) wc.close(); resolve(result) })
  })
}

module.exports = { lookup, download, browse, isWeb }
