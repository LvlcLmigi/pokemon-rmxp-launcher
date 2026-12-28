'use strict'
// Everything that touches the internet: the hidden page used for automatic
// lookups, the visible "find it yourself" window, and picture downloads.
const { BrowserWindow, WebContentsView, session, ipcMain } = require('electron')
const path = require('path')
const { extract } = require('./scrape')
const { imageExt } = require('./library')

const CHECKING = /just a moment|attention required|security service|malicious bots|verif(y|ying|ication).{0,20}human|checking your browser|enable javascript and cookies/i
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
      // Slow advertisements must not hold up a page whose text has arrived.
      const ready = new Promise(r => w.webContents.once('dom-ready', r))
      await Promise.race([w.loadURL(url), ready.then(() => wait(9000)), late])
      return await Promise.race([w.webContents.mainFrame.executeJavaScript(`(${script})()`), late])
    } finally { clearTimeout(timer) }
  }
  const again = script => w.webContents.mainFrame.executeJavaScript(`(${script})()`)
  try { return await fn(open, again) } finally { w.destroy() }
}

// Reads one page for each job, one after another. onPage gets what was found there.
async function read(jobs, onStart, onPage) {
  const failed = []
  if (jobs.length) await withPage(async (open, again) => {
    for (const [i, j] of jobs.entries()) {
      onStart?.(j)
      let page = null
      for (const url of j.urls.length > 1 ? j.urls : [j.urls[0], j.urls[0]]) { // a single page gets a second chance
        page = await open(url, extract).catch(() => null)
        // Some sites look at every new visitor for a few seconds before they show the page.
        for (let n = 0; n < 4 && page && CHECKING.test(page.title + page.synopsis); n++) { await wait(3000); page = await again(extract).catch(() => null) }
        if (page && (page.synopsis || page.images.length) && !CHECKING.test(page.title + page.synopsis) && !/^(40\d|50\d|error|page not found|access denied)/i.test(page.title)) break
        page = null; await wait(2000)
      }
      if (page) await onPage(j, page); else failed.push(j)
      if (i < jobs.length - 1) await wait(1200)
    }
  })
  return failed
}

async function text(url) {
  const r = await webSession().fetch(url, { signal: AbortSignal.timeout(20000) })
  if (!r.ok) throw new Error(`The site answered ${r.status}`)
  return r.text()
}

async function download(url, referrer) {
  if (!isWeb(url)) throw new Error('That is not a web address')
  // Chromium refuses the request if a whole page address goes to another site, or anything of a secure page to an insecure one.
  const from = isWeb(referrer) && (/^https:/i.test(url) || /^http:/i.test(referrer)) ? { Referer: new URL(referrer).origin + '/' } : {}
  const r = await webSession().fetch(url, { headers: from, signal: AbortSignal.timeout(25000) })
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
  const q = game.system ? `${game.title} pokemon game` : `"${game.title}" pokemon fan game`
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

module.exports = { read, text, download, browse, isWeb }
