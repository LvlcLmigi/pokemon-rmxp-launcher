'use strict'
const { app, BrowserWindow, dialog, ipcMain, protocol, net, shell, nativeImage, desktopCapturer, session } = require('electron')
const fs = require('fs/promises')
const fss = require('fs')
const os = require('os')
const path = require('path')
const { pathToFileURL } = require('url')
const { spawn } = require('child_process')
const { Library, DEFAULTS, inside, imageExt } = require('./lib/library')
const detect = require('./lib/detect')
const saves = require('./lib/saves')
const sprites = require('./lib/sprites')
const web = require('./lib/web')
const dex = require('./lib/dex')
const installer = require('./lib/install')

if (process.env.SHELF_DATA) app.setPath('userData', process.env.SHELF_DATA)
if (!app.requestSingleInstanceLock()) app.quit()

protocol.registerSchemesAsPrivileged([{ scheme: 'shelf', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }])

let win, lib
const running = new Map()
const PIC = /\.(png|jpe?g|gif|webp|bmp)$/i
const FONT = /\.(ttf|otf|woff2?)$/i
const FIELDS = ['title', 'synopsis', 'developer', 'sourceUrl', 'notes', 'status', 'favorite', 'spoilers']

const send = m => { if (win && !win.isDestroyed()) win.webContents.send('event', m) }
const roots = () => ({
  appData: app.getPath('appData'),
  savedGames: path.join(process.env.USERPROFILE || os.homedir(), 'Saved Games')
})
const installDir = () => lib.data.settings.installDir || path.join(app.getPath('home'), 'Games', 'Fangame Shelf')
const originals = g => path.join(lib.dir, 'originals', g.id)
const backups = g => path.join(lib.dir, 'backups', g.id)
const stamp = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 23).replace(/[:.]/g, '-').replace('T', '_')
const notRunning = g => { if (running.has(g.id)) throw new Error('Close the game first, or it may overwrite the change') }

function state() {
  return {
    games: lib.data.games.map(g => ({ ...g, running: running.has(g.id), missing: !fss.existsSync(g.exe) })),
    folders: lib.data.folders, fonts: lib.data.fonts, settings: lib.data.settings,
    installDir: installDir(),
    exe: process.env.PORTABLE_EXECUTABLE_FILE || app.getPath('exe'), version: app.getVersion()
  }
}
const commit = () => { lib.save(); const s = state(); send({ type: 'state', state: s }); return s }

// The strongest colour in a picture, used to paint the rest of its box.
function toneOf(file) {
  try {
    const img = nativeImage.createFromPath(file)
    if (img.isEmpty()) return null
    const px = img.resize({ width: 32, height: 32 }).toBitmap()
    const bins = {}
    for (let i = 0; i < px.length; i += 4) {
      const b = px[i], g = px[i + 1], r = px[i + 2]
      const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min
      const s = max ? d / max : 0
      if (max < 40 || s < 0.2) continue
      const h = (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60
      const k = Math.round(h / 24) % 15
      const e = bins[k] ||= { w: 0, h: 0, s: 0 }
      const w = s * (max / 255)
      e.w += w; e.h += h * w; e.s += s * w
    }
    const top = Object.values(bins).sort((a, b) => b.w - a.w)[0]
    return top ? { h: Math.round(top.h / top.w), s: Math.round(100 * Math.min(0.62, top.s / top.w)) } : { h: 200, s: 6 }
  } catch { return null }
}

async function storeImage(g, data, name) {
  const ext = imageExt(data)
  if (!ext) throw new Error('That file is not a picture')
  const p = path.join(lib.mediaDir(g.id), `${name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}${ext}`)
  await fs.writeFile(p, data)
  return p
}
function setArt(g, p) { g.art = p; g.tone = toneOf(p) }

async function addFound(found) {
  let n = 0
  for (const f of found) {
    const g = lib.add(f)
    if (!g) continue
    n++
    const t = await detect.titleArt(g.dir).catch(() => null)
    try { if (t) setArt(g, await storeImage(g, t.data || await fs.readFile(t.path), 'title')) } catch {}
  }
  return n
}

async function scanFolder(dir) {
  send({ type: 'progress', text: 'Looking for games' })
  const found = await detect.scan(dir)
  const good = found.filter(f => f.essentials)
  const added = await addFound(good)
  send({ type: 'progress', text: null })
  return { added, found: good.length, others: found.filter(f => !f.essentials && !lib.has(f.dir)) }
}

let unpacking = null
async function installArchive(file, password) {
  if (unpacking) throw new Error('Another game is still being unpacked')
  const name = path.basename(file)
  unpacking = new AbortController()
  const say = n => send({ type: 'progress', text: `Unpacking ${name}${n == null ? '' : `, ${n}%`}`, cancel: true })
  try {
    say()
    const found = await installer.unpack(file, installDir(), { password, onProgress: say, signal: unpacking.signal })
    await addFound(found)
    watchInstallDir()
    return { titles: found.map(f => f.title) }
  } catch (e) {
    if (e.code === 'PASSWORD') return { password: true, wrong: !!password }
    if (e.code === 'CANCELLED') return { cancelled: true }
    throw e
  } finally { unpacking = null; send({ type: 'progress', text: null }); commit() }
}
function watchInstallDir() { if (!lib.data.folders.includes(installDir())) lib.data.folders.push(installDir()) }

async function moveIn(g) {
  notRunning(g)
  if (inside(g.dir, app.getPath('exe'))) throw new Error('Fangame Shelf itself is inside that folder')
  const old = g.dir
  try {
    const r = await installer.move(old, g.title, installDir(), { discard: d => shell.trashItem(d), onProgress: t => send({ type: 'progress', text: `${t}: ${g.title}` }) })
    g.exe = path.join(r.dir, path.relative(old, g.exe))
    if (g.saveDir && inside(old, g.saveDir)) g.saveDir = path.join(r.dir, path.relative(old, g.saveDir))
    g.dir = r.dir
    watchInstallDir()
    lib.data.folders = lib.data.folders.filter(f => f !== old)
    return r.kept
  } finally { send({ type: 'progress', text: null }); commit() }
}

async function pickPictures(title, multi) {
  const r = await dialog.showOpenDialog(win, { title, properties: multi ? ['openFile', 'multiSelections'] : ['openFile'], filters: [{ name: 'Pictures', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'] }] })
  return r.canceled ? [] : r.filePaths
}

async function backup(g, dir, file, kind = 'manual') {
  const d = backups(g)
  await fs.mkdir(d, { recursive: true })
  await fs.copyFile(path.join(dir, file), path.join(d, `${stamp()}__${kind}__${file}`))
  if (kind !== 'auto') return
  const old = (await fs.readdir(d)).filter(f => f.includes('__auto__') && f.endsWith(`__${file}`)).sort().slice(0, -10)
  for (const f of old) await fs.rm(path.join(d, f))
}

const plain = f => { if (path.basename(f) !== f || !saves.isSave(f)) throw new Error('That is not a save file'); return f }

async function saveContext(g) {
  const dir = await saves.locate(g, roots())
  if (!dir) throw new Error('No save folder is known for this game yet')
  return dir
}

async function writeSave(file, data) {
  const tmp = file + '.shelf-tmp'
  await fs.writeFile(tmp, data)
  await fs.rename(tmp, file)
}

// ---- playing -------------------------------------------------------------

const windowIds = async () => (await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } })).map(s => s.id)

function flat(img) { // a blank or single-colour frame is not worth keeping
  const b = img.resize({ width: 16, height: 12 }).toBitmap()
  let lo = 255, hi = 0
  for (let i = 0; i < b.length; i += 4) { const v = (b[i] + b[i + 1] + b[i + 2]) / 3; lo = Math.min(lo, v); hi = Math.max(hi, v) }
  return hi - lo < 24
}

function watchOpening(g, before) {
  const names = [g.windowTitle, g.iniTitle, g.title].filter(Boolean)
  const wasEmpty = !g.art && !g.cover
  let last = null
  const timers = [4, 8, 12, 17, 23, 30].map(s => setTimeout(async () => {
    if (!running.has(g.id)) return
    try {
      const src = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 1280, height: 960 } })
      const fresh = src.filter(x => !before.includes(x.id))
      const hit = fresh.find(x => names.includes(x.name)) || (fresh.length === 1 ? fresh[0] : null)
      if (!hit || hit.thumbnail.isEmpty() || flat(hit.thumbnail)) return
      const p = await storeImage(g, hit.thumbnail.toPNG(), 'opening')
      g.shots.push(p)
      last = p
      if (wasEmpty) setArt(g, last)
      commit()
    } catch {}
  }, s * 1000))
  return () => timers.forEach(clearTimeout)
}

async function launch(id, capture) {
  const g = lib.game(id)
  if (running.has(id)) throw new Error(`${g.title} is already running`)
  if (!fss.existsSync(g.exe)) throw new Error('The game\'s program is missing. It may have been moved or deleted')
  const s = lib.data.settings
  if (s.backupBeforePlay) {
    const dir = await saves.locate(g, roots())
    if (dir) for (const f of await saves.saveFiles(dir)) await backup(g, dir, f.file, 'auto').catch(() => {})
  }
  const before = capture || (!g.art && !g.cover) ? await windowIds().catch(() => null) : null
  const child = spawn(g.exe, [], { cwd: g.dir, detached: true, stdio: 'ignore' })
  await new Promise((yes, no) => { child.once('spawn', yes); child.once('error', e => no(new Error(`Windows could not start the game (${e.code || e.message})`))) })
  const began = Date.now()
  running.set(id, child)
  g.lastPlayed = began
  g.sessions++
  commit()
  const stop = before ? watchOpening(g, before) : () => {}
  if (s.onLaunch === 'minimize') win.minimize()
  child.once('exit', async () => {
    stop()
    running.delete(id)
    if (lib.data.games.includes(g)) {
      g.playSeconds += Math.round((Date.now() - began) / 1000)
      if (!(await saves.locate(g, roots()))) g.saveDir = await saves.detectWritten(roots(), began).catch(() => null)
    }
    commit()
    if (s.onLaunch === 'minimize' && win && !win.isDestroyed()) { win.restore(); win.focus() }
  })
}

// ---- requests from the window ----------------------------------------------

const api = {
  state,
  async addFolder(dir) {
    if (!dir) {
      const r = await dialog.showOpenDialog(win, { title: 'Choose the folder that holds your games', properties: ['openDirectory'] })
      if (r.canceled) return null
      dir = r.filePaths[0]
    }
    if (!fss.statSync(dir).isDirectory()) dir = path.dirname(dir)
    const r = await scanFolder(dir)
    if (!lib.data.folders.includes(dir) && (r.found || r.others.length)) lib.data.folders.push(dir)
    commit()
    return r
  },
  async addOthers(list) {
    const ok = []
    for (const o of list) { const f = await detect.inspect(o.dir); if (f) ok.push(f) }
    const n = await addFound(ok); commit(); return n
  },
  async rescan() {
    let added = 0
    for (const d of lib.data.folders) added += (await scanFolder(d)).added
    commit(); return added
  },
  // Sorts whatever was dropped on the window into archives and folders of games.
  async sort(paths) {
    const out = { archives: [], games: [], others: [], unknown: [] }
    for (const p of paths) {
      const st = await fs.stat(p).catch(() => null)
      if (st?.isFile() && installer.ARCHIVE.test(p)) { out.archives.push(p); continue }
      const dir = st?.isDirectory() ? p : /\.exe$/i.test(p) ? path.dirname(p) : null
      const found = dir ? await detect.scan(dir) : []
      if (!found.length) out.unknown.push(path.basename(p))
      for (const f of found) (f.essentials ? out.games : out.others).push({ ...f, shelved: lib.has(f.dir), inLibrary: inside(installDir(), f.dir) })
    }
    return out
  },
  async pickArchives() {
    const r = await dialog.showOpenDialog(win, { title: 'Choose downloaded games', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Archives', extensions: ['zip', 'rar', '7z', '001'] }] })
    return r.canceled ? [] : r.filePaths
  },
  async pickFolder() {
    const r = await dialog.showOpenDialog(win, { title: 'Choose a game folder, or a folder of games', properties: ['openDirectory'] })
    return r.canceled ? [] : r.filePaths
  },
  installArchive,
  cancelUnpack() { unpacking?.abort() },
  async addGames(dirs, move) {
    const kept = []
    let n = 0
    for (const d of dirs) {
      const f = await detect.inspect(d)
      if (!f) continue
      n += await addFound([f])
      const g = lib.data.games.find(x => path.resolve(x.dir) === path.resolve(f.dir))
      if (move && g) { const k = await moveIn(g); if (k) kept.push(k) }
    }
    commit(); return { added: n, kept }
  },
  moveGame: id => moveIn(lib.game(id)),
  async pickInstallDir() {
    const r = await dialog.showOpenDialog(win, { title: 'Choose where games are installed', defaultPath: installDir(), properties: ['openDirectory', 'createDirectory'] })
    if (!r.canceled) { lib.data.settings.installDir = r.filePaths[0]; commit() }
  },
  openInstallDir() { fss.mkdirSync(installDir(), { recursive: true }); shell.openPath(installDir()) },
  async dex(id) { const g = lib.game(id); return dex.read(g, await saves.locate(g, roots()), originals(g)) },
  dropFolder(dir) { lib.data.folders = lib.data.folders.filter(f => f !== dir); commit() },
  updateGame(id, patch) {
    const g = lib.game(id)
    for (const k of FIELDS) if (k in patch) g[k] = ['favorite', 'spoilers'].includes(k) ? !!patch[k] : String(patch[k]).slice(0, 20000)
    commit()
  },
  removeGame(id) { const g = lib.game(id); notRunning(g); lib.data.games = lib.data.games.filter(x => x !== g); commit() },
  launch,
  openGameFolder: id => shell.openPath(lib.game(id).dir),

  async pickCover(id) {
    const g = lib.game(id)
    const [f] = await pickPictures('Choose box art')
    if (!f) return
    g.cover = await storeImage(g, await fs.readFile(f), 'cover'); commit()
  },
  async useImage(id, p, as) {
    const g = lib.game(id)
    if (!allowed(p)) throw new Error('That picture is not part of this library')
    const own = inside(lib.mediaDir(id), p) ? p : await storeImage(g, await fs.readFile(p), as)
    if (as === 'cover') g.cover = own
    else { setArt(g, own); g.cover = null }
    commit()
  },
  clearCover(id) { lib.game(id).cover = null; commit() },
  async addShots(id) {
    const g = lib.game(id)
    for (const f of await pickPictures('Add screenshots', true)) g.shots.push(await storeImage(g, await fs.readFile(f), 'shot'))
    commit()
  },
  async removeShot(id, p) {
    const g = lib.game(id)
    if (!g.shots.includes(p)) return
    g.shots = g.shots.filter(x => x !== p)
    if (p !== g.art && p !== g.cover) await fs.rm(p, { force: true })
    commit()
  },

  browse: id => web.browse(win, lib.game(id)),
  async applyPage(id, page, choice) {
    const g = lib.game(id)
    if (choice.synopsis) g.synopsis = String(choice.synopsis).slice(0, 20000)
    if (page.author && !g.developer) g.developer = String(page.author).slice(0, 200)
    if (web.isWeb(page.url)) g.sourceUrl = page.url
    let failed = 0
    for (const url of choice.shots || []) {
      try { const d = await web.download(url, page.url); g.shots.push(await storeImage(g, d.data, 'web')) } catch { failed++ }
    }
    if (choice.cover) {
      try { const d = await web.download(choice.cover, page.url); g.cover = await storeImage(g, d.data, 'cover') } catch { failed++ }
    }
    commit(); return { failed }
  },
  async lookup(ids) {
    if (!lib.data.settings.onlineLookup) throw new Error('Online lookup is turned off in Settings')
    const games = (ids || lib.data.games.filter(g => !g.synopsis).map(g => g.id)).map(i => lib.game(i))
    if (!games.length) return { found: 0, missed: [] }
    const cacheFile = path.join(lib.dir, 'eevee-expo-index.json')
    let cache = {}
    try { cache = JSON.parse(await fs.readFile(cacheFile, 'utf8')) } catch {}
    let found = 0
    try {
      const r = await web.lookup(games, cache, text => send({ type: 'progress', text }), async (g, page) => {
        if (!g.synopsis) g.synopsis = page.synopsis
        if (!g.developer) g.developer = page.author
        g.sourceUrl = page.url
        for (const i of page.images.slice(0, 6)) {
          try { const d = await web.download(i.url, page.url); g.shots.push(await storeImage(g, d.data, 'web')) } catch {}
        }
        if (!g.art && !g.cover && g.shots[0]) setArt(g, g.shots[0])
        found++
        commit()
      })
      await fs.writeFile(cacheFile, JSON.stringify(r.index))
      return { found, missed: r.missed }
    } finally { send({ type: 'progress', text: null }) }
  },
  openSource(id) { const u = lib.game(id).sourceUrl; if (web.isWeb(u)) shell.openExternal(u) },

  async saves(id) {
    const g = lib.game(id)
    const dir = await saves.locate(g, roots())
    const names = await saves.speciesNames(g.dir)
    const list = []
    for (const f of dir ? await saves.saveFiles(dir) : []) {
      try {
        const { info } = saves.read(await fs.readFile(path.join(dir, f.file)))
        info.mapName = await saves.mapName(g.dir, info.map)
        for (const p of info.party) { p.speciesName = names[p.species] || null; p.icon = await sprites.icon(g, p.species, p.form) }
        list.push({ ...f, info })
      } catch (e) { list.push({ ...f, error: e.message }) }
    }
    const olds = (await fs.readdir(backups(g)).catch(() => [])).map(f => {
      const m = f.match(/^(\d{4}-\d\d-\d\d)_(\d\d)-(\d\d)-\d\d-\d+__(\w+)__(.+)$/)
      return m && { id: f, when: `${m[1]}T${m[2]}:${m[3]}`, kind: m[4], file: m[5] }
    }).filter(Boolean).reverse()
    return { dir, list, backups: olds }
  },
  async backupSave(id, file) { const g = lib.game(id); await backup(g, await saveContext(g), plain(file)) },
  async restoreSave(id, bid) {
    const g = lib.game(id); notRunning(g)
    if (path.basename(bid) !== bid) throw new Error('Unknown backup')
    const file = plain(bid.split('__').slice(2).join('__'))
    const dir = await saveContext(g)
    if (fss.existsSync(path.join(dir, file))) await backup(g, dir, file, 'replaced')
    await writeSave(path.join(dir, file), await fs.readFile(path.join(backups(g), bid)))
  },
  async deleteBackup(id, bid) { if (path.basename(bid) === bid) await shell.trashItem(path.join(backups(lib.game(id)), bid)) },
  async deleteSave(id, file) {
    const g = lib.game(id); notRunning(g)
    const dir = await saveContext(g)
    await backup(g, dir, plain(file), 'deleted')
    await shell.trashItem(path.join(dir, file))
  },
  async editSave(id, file, changes) {
    const g = lib.game(id); notRunning(g)
    const dir = await saveContext(g)
    const p = path.join(dir, plain(file))
    const old = await fs.readFile(p)
    const next = saves.edit(old, changes)
    if (next.equals(old)) return false
    await backup(g, dir, file, 'edited')
    await writeSave(p, next)
    return true
  },
  async exportSave(id, file) {
    const dir = await saveContext(lib.game(id))
    const r = await dialog.showSaveDialog(win, { title: 'Export save', defaultPath: plain(file) })
    if (!r.canceled) await fs.copyFile(path.join(dir, file), r.filePath)
    return !r.canceled
  },
  async importSave(id) {
    const g = lib.game(id); notRunning(g)
    const dir = await saves.locate(g, roots()) || g.saveDir
    if (!dir) throw new Error('Choose the save folder first')
    const r = await dialog.showOpenDialog(win, { title: 'Import a save', properties: ['openFile'], filters: [{ name: 'Save files', extensions: ['rxdata'] }] })
    if (r.canceled) return false
    const data = await fs.readFile(r.filePaths[0])
    saves.read(data)
    const file = path.basename(r.filePaths[0])
    if (fss.existsSync(path.join(dir, file))) await backup(g, dir, file, 'replaced')
    await writeSave(path.join(dir, file), data)
    return true
  },
  async pickSaveDir(id) {
    const r = await dialog.showOpenDialog(win, { title: 'Choose the folder with this game\'s saves', defaultPath: roots().appData, properties: ['openDirectory'] })
    if (r.canceled) return
    lib.game(id).saveDir = r.filePaths[0]; commit()
  },
  async openSaveDir(id) { shell.openPath(await saveContext(lib.game(id))) },

  spriteFolders: id => sprites.folders(lib.game(id)),
  sprites: (id, dir) => { const g = lib.game(id); return sprites.list(g, dir, originals(g)) },
  async replaceSprite(id, rel, from) {
    const g = lib.game(id)
    if (!from) [from] = await pickPictures('Choose the replacement picture')
    return from ? sprites.replace(g, rel, from, originals(g)) : null
  },
  restoreSprite: (id, rel) => { const g = lib.game(id); return sprites.restore(g, rel, originals(g)) },
  async exportSprite(id, rel) {
    const p = sprites.resolve(lib.game(id), rel)
    const r = await dialog.showSaveDialog(win, { title: 'Export picture', defaultPath: path.basename(p) })
    if (!r.canceled) await fs.copyFile(p, r.filePath)
    return !r.canceled
  },
  revealSprite: (id, rel) => shell.showItemInFolder(sprites.resolve(lib.game(id), rel)),

  settings(patch) {
    for (const k of Object.keys(DEFAULTS)) if (k in patch && typeof patch[k] === typeof DEFAULTS[k]) lib.data.settings[k] = patch[k]
    return commit()
  },
  resetFonts() { for (const k of ['headingFont', 'bodyFont', 'textScale']) lib.data.settings[k] = DEFAULTS[k]; return commit() },
  async importFont() {
    const r = await dialog.showOpenDialog(win, { title: 'Add a font', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Fonts', extensions: ['ttf', 'otf', 'woff', 'woff2'] }] })
    if (r.canceled) return null
    const d = path.join(lib.dir, 'fonts')
    await fs.mkdir(d, { recursive: true })
    let name
    for (const f of r.filePaths) {
      name = path.basename(f, path.extname(f)).replace(/[^\p{L}\p{N} _-]/gu, '')
      const p = path.join(d, name + path.extname(f).toLowerCase())
      await fs.copyFile(f, p)
      lib.data.fonts = lib.data.fonts.filter(x => x.name !== name).concat({ name, path: p })
    }
    commit(); return name
  },
  async removeFont(name) {
    const f = lib.data.fonts.find(x => x.name === name)
    if (!f) return
    lib.data.fonts = lib.data.fonts.filter(x => x !== f)
    for (const k of ['headingFont', 'bodyFont']) if (lib.data.settings[k] === name) lib.data.settings[k] = DEFAULTS[k]
    await fs.rm(f.path, { force: true }); commit()
  },
  fullscreen() { win.setFullScreen(!win.isFullScreen()) },
  showExe() { shell.showItemInFolder(state().exe) },
  quit() { app.quit() }
}

// Pictures and fonts may be shown only from the launcher's data or a shelved game.
function allowed(p) {
  if (inside(lib.dir, p)) return PIC.test(p) || FONT.test(p)
  return PIC.test(p) && lib.data.games.some(g => inside(path.join(g.dir, 'Graphics'), p))
}

const ours = url => url.startsWith(pathToFileURL(path.join(__dirname, 'ui', 'index.html')).href)

app.whenReady().then(() => {
  lib = new Library(app.getPath('userData'))
  protocol.handle('shelf', async req => {
    const u = new URL(req.url)
    if (u.host === 'packed') { // a picture inside a packed game
      const [id, name] = u.pathname.slice(1).split('/').map(decodeURIComponent)
      const g = lib.data.games.find(x => x.id === id)
      const data = g && PIC.test(name) ? await dex.packedFile(g, name).catch(() => null) : null
      return data && imageExt(data) ? new Response(data, { headers: { 'content-type': 'image/' + imageExt(data).slice(1) } }) : new Response('Missing', { status: 404 })
    }
    const p = decodeURIComponent(new URL(req.url).pathname.slice(1))
    if (!allowed(p)) return new Response('Not allowed', { status: 403 })
    try {
      const r = await net.fetch(pathToFileURL(p).href)
      return new Response(r.body, { headers: { 'content-type': r.headers.get('content-type') || 'application/octet-stream', 'access-control-allow-origin': '*' } })
    } catch { return new Response('Missing', { status: 404 }) }
  })
  ipcMain.handle('shelf', async (e, name, args) => {
    if (!ours(e.senderFrame?.url || '')) return { error: 'Not allowed' }
    if (!Object.hasOwn(api, name)) return { error: 'Unknown request' }
    try { return { value: await api[name](...args) } } catch (err) { console.error(name, err); return { error: err.message } }
  })
  session.defaultSession.setPermissionRequestHandler((_w, p, cb) => cb(p === 'local-fonts'))
  session.defaultSession.setPermissionCheckHandler((_w, p) => p === 'local-fonts')
  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 760, minHeight: 520, show: false, title: 'Fangame Shelf',
    autoHideMenuBar: true, backgroundColor: '#1d5c63', fullscreen: lib.data.settings.startFullscreen,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true }
  })
  win.removeMenu()
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', e => e.preventDefault())
  win.once('ready-to-show', () => win.show())
  win.loadFile(path.join(__dirname, 'ui', 'index.html'))
})
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } })
app.on('window-all-closed', () => app.quit())
