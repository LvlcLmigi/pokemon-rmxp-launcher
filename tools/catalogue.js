'use strict'
// Refreshes catalogue/expo.json, the list of fan games and the address of each
// one's own page. Runs once a week on GitHub, so no copy of the launcher has to
// read the lists itself. Only names and addresses are kept.
// Run with Electron: npx electron tools/catalogue.js
const { app, BrowserWindow } = require('electron')
const fs = require('fs')
const path = require('path')
const { extractListing } = require('../src/lib/scrape')
const FILE = path.join(__dirname, '../catalogue/expo.json')
const SITE = 'https://eeveeexpo.com', LISTS = ['/completed-games/', '/released-games/', '/games-in-development/']
const wait = ms => new Promise(r => setTimeout(r, ms))
app.on('window-all-closed', () => {})

async function open(url, script) {
  const w = new BrowserWindow({ show: false, width: 1100, height: 900, webPreferences: { sandbox: true } })
  w.webContents.setAudioMuted(true)
  let code = 0; w.webContents.on('did-navigate', (_e, _u, c) => { code = c })
  try {
    // The text is there long before every picture and advertisement is.
    const ready = new Promise(r => w.webContents.once('dom-ready', r))
    await Promise.race([w.loadURL(url).catch(e => { if (!code) throw e }), ready.then(() => wait(1500)), wait(40000).then(() => { throw new Error('too slow') })])
    if (code >= 400) throw Object.assign(new Error(`answered ${code}`), { code })
    return await w.webContents.mainFrame.executeJavaScript(`(${script})()`)
  } finally { w.destroy() }
}
const patient = async (url, script) => { for (let i = 0; ; i++) { try { return await open(url, script) } catch (e) { console.log(url, e.message); if (e.code === 404 || i === 2) return null; await wait(15000 * (i + 1)) } } }
// Everything robots.txt asks of all visitors.
function barred(robots) {
  const out = []; let mine = false, open = false
  for (const l of String(robots).split('\n')) { const [k, v = ''] = l.split('#')[0].split(/:(.*)/).map(s => s.trim()); if (/^user-agent$/i.test(k)) { mine = open ? mine || v === '*' : v === '*'; open = true } else if (k) { open = false; if (mine && /^disallow$/i.test(k) && v) out.push(v) } }
  return p => out.some(d => p.startsWith(d.replace(/\*.*$/, '')))
}

app.whenReady().then(async () => {
  let old = { games: [] }
  try { old = JSON.parse(fs.readFileSync(FILE, 'utf8')) } catch {}
  const robots = await patient(SITE + '/robots.txt', 'function () { return document.body.innerText }'), no = barred(robots); console.log(robots)
  const byUrl = new Map(old.games.map(g => [g.u, g]))
  const until = Date.now() + 17 * 6e4 // whatever is left waits for next week's run
  let read = 0
  for (const list of LISTS) {
    if (no(list)) { console.log('not allowed', list); continue }
    let pages = 1
    for (let p = 1; p <= pages && p <= 60 && Date.now() < until; p++) {
      const r = await patient(SITE + list + (p === 1 ? '' : `page-${p}`), extractListing)
      if (!r) continue
      read++; pages = Math.max(pages, r.pages); const had = byUrl.size
      for (const i of r.items) { const u = i.url.replace(/^https:\/\/www\./, 'https://').replace(/(\/threads\/[^/]+\/).*$/, '$1').replace(/[?#].*$/, ''); if (/\/threads\//.test(u)) byUrl.set(u, { t: i.title.replace(/\s+/g, ' ').slice(0, 160), u }) }
      console.log(list, p, 'of', pages, r.items.length, 'items,', byUrl.size, 'games')
      if (byUrl.size === had && old.games.length) break // the newest come first, so the rest is known already
      await wait(4000)
    }
  }
  const games = [...byUrl.values()].sort((a, b) => a.u.localeCompare(b.u, 'en', { numeric: true }))
  console.log(read, 'pages read,', games.length, 'games')
  if (read && games.length >= old.games.length) fs.writeFileSync(FILE, `{"v":1,"games":[\n${games.map(g => JSON.stringify(g)).join(',\n')}\n]}\n`)
  app.exit(read ? 0 : 1)
})
