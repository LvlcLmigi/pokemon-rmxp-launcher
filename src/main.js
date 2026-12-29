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
const fusion = require('./lib/fusion')
const gamedata = require('./lib/gamedata')
const trade = require('./lib/trade')
const romsaves = require('./lib/romsaves')
const { createHash } = require('crypto')
const embed = require('./lib/embed')
const roms = require('./lib/roms')
const awards = require('./lib/awards')
const { Catalogue } = require('./lib/catalogue')

// The launcher used to be called Fangame Shelf. Its library stays where it always was.
const NAME = 'Pokemon Essentials Launcher', OLD = 'Fangame Shelf'
const oldHome = path.join(app.getPath('appData'), OLD)
if (process.env.SHELF_DATA) app.setPath('userData', process.env.SHELF_DATA)
else if (fss.existsSync(path.join(oldHome, 'library.json'))) app.setPath('userData', oldHome)
if (!app.requestSingleInstanceLock()) app.quit()

protocol.registerSchemesAsPrivileged([{ scheme: 'shelf', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }, { scheme: 'emu', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }])

let win, lib, catalogue
const running = new Map()
const PIC = /\.(png|jpe?g|gif|webp|bmp)$/i
const FONT = /\.(ttf|otf|woff2?)$/i
const FIELDS = ['title', 'synopsis', 'developer', 'sourceUrl', 'notes', 'status', 'favorite', 'spoilers']

const send = m => { if (win && !win.isDestroyed()) win.webContents.send('event', m) }
const roots = () => ({
  appData: app.getPath('appData'),
  savedGames: path.join(process.env.USERPROFILE || os.homedir(), 'Saved Games')
})
const gamesDir = n => path.join(app.getPath('home'), 'Games', n)
const installDir = () => lib.data.settings.installDir || (lib.data.folders.includes(gamesDir(OLD)) || fss.existsSync(gamesDir(OLD)) ? gamesDir(OLD) : gamesDir(NAME))
const originals = g => path.join(lib.dir, 'originals', g.id)
const backups = g => path.join(lib.dir, 'backups', g.id)
const stamp = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 23).replace(/[:.]/g, '-').replace('T', '_')
const notRunning = g => { if (running.has(g.id)) throw new Error('Close the game first, or it may overwrite the change') }

const SYSTEMS = Object.fromEntries(Object.entries(roms.SYSTEMS).map(([k, { name, short, cart, shape, reads, app: a }]) => [k, { name, short, cart, shape, reads, app: a && { id: a, name: roms.APPS[a].name, site: roms.APPS[a].site } }]))
const romDir = g => path.join(lib.dir, 'roms', g.id)

function state() {
  return {
    games: lib.data.games.map(g => ({ ...g, running: running.has(g.id), missing: !fss.existsSync(g.exe) })),
    folders: lib.data.folders, fonts: lib.data.fonts, settings: lib.data.settings,
    installDir: installDir(), systems: SYSTEMS, emulators: lib.data.emulators || {},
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
    if (g.system) continue
    const t = await detect.titleArt(g.dir).catch(() => null)
    try { if (t) setArt(g, await storeImage(g, t.data || await fs.readFile(t.path), 'title')) } catch {}
  }
  return n
}

async function scanFolder(dir) {
  send({ type: 'progress', text: 'Looking for games' })
  const found = await detect.scan(dir)
  const good = [...found.filter(f => f.essentials), ...await roms.scan(dir)]
  const added = await addFound(good)
  send({ type: 'progress', text: null })
  return { added, found: good.length, others: found.filter(f => !f.essentials && !lib.has(f)) }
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
  if (g.system) {
    try {
      if (inside(installDir(), g.exe)) return null
      const r = await installer.moveFile(g.exe, g.title, installDir(), { discard: f => shell.trashItem(f) })
      g.exe = r.file; g.dir = path.dirname(r.file); watchInstallDir()
      return r.kept
    } finally { commit() }
  }
  if (inside(g.dir, app.getPath('exe'))) throw new Error('The launcher itself is inside that folder')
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

const oldSaves = async g => (await fs.readdir(backups(g)).catch(() => [])).map(f => {
  const m = f.match(/^(\d{4}-\d\d-\d\d)_(\d\d)-(\d\d)-\d\d-\d+__(\w+)__(.+)$/)
  return m && { id: f, when: `${m[1]}T${m[2]}:${m[3]}`, kind: m[4], file: m[5] }
}).filter(Boolean).reverse()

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

// ---- pictures cut from sheets ----------------------------------------------

const sheets = new Map()
async function sheet(file) {
  const m = (await fs.stat(file)).mtimeMs, old = sheets.get(file)
  if (old?.m === m) return old.img
  const img = nativeImage.createFromPath(file)
  sheets.set(file, { m, img })
  if (sheets.size > 12) sheets.delete(sheets.keys().next().value)
  return img
}
const cut = async p => (await sheet(p.path)).crop({ x: p.cell.x, y: p.cell.y, width: p.cell.size, height: p.cell.size })
async function drawn(p) { // false for a cell with nothing in it
  if (!p.cell) return true
  try {
    const { width, height } = (await sheet(p.path)).getSize()
    if (p.cell.x + p.cell.size > width || p.cell.y + p.cell.size > height) return false
    const b = (await cut(p)).toBitmap()
    for (let i = 3; i < b.length; i += 4) if (b[i]) return true
  } catch {}
  return false
}
async function pastePicture(g, p, from) {
  const file = sprites.resolve(g, p.rel), big = nativeImage.createFromPath(file), { width, height } = big.getSize()
  let small = nativeImage.createFromPath(from)
  if (small.isEmpty()) throw new Error('That file is not a picture that can be used here')
  const { x, y, size } = p.cell, old = small.getSize()
  if (![x, y, size].every(Number.isInteger) || x < 0 || y < 0 || x + size > width || y + size > height) throw new Error('That place is not on the sheet')
  if (old.width !== size || old.height !== size) small = small.resize({ width: size, height: size, quality: 'best' })
  const all = big.toBitmap(), bit = small.toBitmap()
  for (let r = 0; r < size; r++) bit.copy(all, ((y + r) * width + x) * 4, r * size * 4, (r + 1) * size * 4)
  await sprites.put(g, p.rel, nativeImage.createFromBitmap(all, { width, height }).toPNG(), originals(g))
  return { old: { w: size, h: size }, now: { w: old.width, h: old.height }, sameSize: old.width === size && old.height === size }
}

// ---- trading -----------------------------------------------------------------

async function readDex(g) { return g.system ? romDex(g) : dex.read(g, await saves.locate(g, roots()), originals(g)) }
const stampOf = buf => createHash('sha256').update(buf).digest('hex')
const TID = /^[0-9a-f]{32}$/
const friendCode = c => { if (!/^[0-9A-Za-z]{22}$/.test(c)) throw new Error('That is not a friend code'); return c }
const plainName = s => String(s ?? '').replace(/[\p{C}<>]/gu, '').trim().slice(0, 24)
// Kept apart from state(), so the page never shows or passes on the private key by accident.
const net_ = () => (lib.data.online ||= { key: '', friends: [], done: [], pending: null })
const pendingFile = tid => path.join(lib.dir, `arriving-${tid}.bin`)
async function dropPending() {
  const o = net_(), p = o.pending
  if (!p) return
  o.pending = null; lib.save()
  await fs.rm(pendingFile(p.tid), { force: true })
}

// The picture this game itself has for a Pokemon.
async function monPicture(g, art, m) {
  if (m.egg) return null
  const h = gamedata.halves(m.species)
  if (h) return (await fusion.pics(g, h.head, h.body)).pics[0]
  const e = art.get(m.species) || [...art.values()].find(x => x.internal === m.species)
  const want = `Front${m.shiny ? ', shiny' : ''}${m.form ? `, form ${m.form}` : ''}`
  return (e && (e.pics.find(p => p.label.replace(', EBDX', '') === want) || e.pics[e.main])) || null
}
const artOf = async g => new Map((await dex.read(g, null, originals(g))).entries.map(e => [e.key, e]))

// ROMs: their one save, read by a separate program.
function romSaveFile(g) {
  roms.official(g)
  const f = g.system === '3ds' ? romsaves.azahar(g.exe, lib.data.emulators?.azahar, app.getPath('appData')) : path.join(romDir(g), 'game.sav')
  if (!f || !fss.existsSync(f)) throw new Error(g.system === '3ds' ? 'No save of this game was found in Azahar yet' : 'This game has no save yet. Save once in the game first')
  return f
}
const ART = { 1: ['generation-i/red-blue/transparent'], 2: ['generation-ii/crystal/transparent', 'generation-ii/crystal/transparent/shiny'], 3: ['generation-iii/emerald', 'generation-iii/emerald/shiny'], 4: ['generation-iv/platinum', 'generation-iv/platinum/shiny', 'generation-iv/platinum/back'], 5: ['generation-v/black-white/animated', 'generation-v/black-white/animated/shiny', 'generation-v/black-white/animated/back'], 6: ['generation-vi/x-y', 'generation-vi/x-y/shiny'], 7: ['', 'shiny', 'back'] }
const ART_OF = { YW: 'generation-i/yellow/transparent', G: 'generation-ii/gold/transparent', GD: 'generation-ii/gold/transparent', GS: 'generation-ii/gold/transparent', SI: 'generation-ii/silver/transparent',  FR: 'generation-iii/firered-leafgreen', LG: 'generation-iii/firered-leafgreen', FRLG: 'generation-iii/firered-leafgreen', RS: 'generation-iii/ruby-sapphire', R: 'generation-iii/ruby-sapphire', S: 'generation-iii/ruby-sapphire', DP: 'generation-iv/diamond-pearl', D: 'generation-iv/diamond-pearl', P: 'generation-iv/diamond-pearl', HG: 'generation-iv/heartgold-soulsilver', SS: 'generation-iv/heartgold-soulsilver', HGSS: 'generation-iv/heartgold-soulsilver' }
function romPics(v, num) {
  const own = ART_OF[v.version], dirs = ART[v.generation].map((d, i) => (own ? own + ['', '/shiny', '/back'][i] : d)), ext = v.generation === 5 ? 'gif' : 'png'
  return dirs.map((d, i) => ({ label: ['Front', 'Front, shiny', 'Back'][i], mon: `${d ? d + '/' : ''}${num}.${ext}` }))
}
async function romDex(g) {
  try {
    const v = await romsaves.view(await fs.readFile(romSaveFile(g)))
    return { rom: true, entries: v.entries.map(e => ({ ...e, pics: romPics(v, e.num), main: 0 })), saves: [{ file: 'game.sav', name: v.trainer, seen: v.seen, owned: v.owned }], facts: v.facts }
  } catch (e) { return { rom: true, entries: [], saves: [], problem: e.message } }
}
const romPic = (v, m) => (m.egg ? null : romPics(v, m.num)[m.shiny && v.generation > 1 ? 1 : 0])

async function tradeSide(at) {
  const g = lib.game(at.id), spot = { box: Number(at.box ?? -1), slot: Number(at.slot ?? 0) }
  if (running.has(g.id)) throw new Error(`Close ${g.title} first`)
  if (g.system) { const file = romSaveFile(g); return { g, rom: true, dir: path.dirname(file), file, buf: await fs.readFile(file), title: g.title, ...spot } }
  const data = await gamedata.load(g)
  if (!data) throw new Error(`${g.title} stores its Pokémon data in a way the launcher can't read, so it can't trade`)
  const dir = await saveContext(g), file = path.join(dir, plain(at.file)), buf = await fs.readFile(file)
  return { g, data, dir, file, buf, save: trade.open(buf), title: g.title, ...spot }
}
// What leaves a save and what may enter it, whichever kind of game it is.
const offer = async s => (s.rom ? romsaves.describe(s) : trade.describe(s))
const judge = async (s, wire) => (s.rom ? romsaves.judge(s, wire) : trade.judge(s, wire))
const take = async (s, wire) => (s.rom ? romsaves.receive(s, wire) : trade.receive(s, wire))
// A quick save from before a trade would bring the old Pokemon back, so it is set aside.
const quick = g => path.join(romDir(g), 'quick.state')
async function traded(g) { g.trades = (g.trades || 0) + 1; if (g.system && fss.existsSync(quick(g))) await fs.rename(quick(g), path.join(romDir(g), 'before-trade.state')).catch(() => {}) }
const warn = (s, r) => { if (r.ok && s.rom && fss.existsSync(quick(s.g))) r.notes.push(`The quick save of ${s.title} is from before this trade, so it will be set aside`); return r }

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

const seats = new Map()

// `inside` asks for the game to be shown on the handheld's screen.
async function launch(id, capture, inside) {
  const g = lib.game(id)
  if (running.has(id)) throw new Error(`${g.title} is already running`)
  if (!fss.existsSync(g.exe)) throw new Error('The game\'s program is missing. It may have been moved or deleted')
  const s = lib.data.settings, helper = g.system && roms.SYSTEMS[g.system].app
  if (g.system && !helper) throw new Error('This ROM plays on the handheld only')
  const program = helper ? lib.data.emulators?.[helper] : g.exe
  if (helper && !(program && fss.existsSync(program))) throw new Error(`${roms.SYSTEMS[g.system].name} games need ${roms.APPS[helper].name}. Choose its program on the game's page first`)
  if (s.backupBeforePlay && !g.system) {
    const dir = await saves.locate(g, roots())
    if (dir) for (const f of await saves.saveFiles(dir)) await backup(g, dir, f.file, 'auto').catch(() => {})
  }
  const before = capture || (!g.art && !g.cover) ? await windowIds().catch(() => null) : null
  inside = !!inside && embed.ready()
  const wins = inside ? embed.handles() : null
  const child = spawn(program, helper ? roms.APPS[helper].args(g.exe) : [], { cwd: path.dirname(program), detached: true, stdio: 'ignore' })
  await new Promise((yes, no) => { child.once('spawn', yes); child.once('error', e => no(new Error(`Windows could not start the game (${e.code || e.message})`))) })
  const began = Date.now()
  running.set(id, child)
  g.lastPlayed = began
  g.sessions++
  commit()
  const stop = before ? watchOpening(g, before) : () => {}
  if (inside) seats.set(id, new embed.Seat(win, { pid: child.pid, names: [g.windowTitle, g.iniTitle, g.title].filter(Boolean), before: wins, tell: m => send({ type: 'seat', id, ...m }) }))
  const away = s.onLaunch === 'minimize' && !inside
  if (away) win.minimize()
  child.once('exit', async () => {
    stop()
    seats.get(id)?.end(); seats.delete(id)
    running.delete(id)
    send({ type: 'closed', id })
    if (lib.data.games.includes(g)) {
      g.playSeconds += Math.round((Date.now() - began) / 1000)
      if (!g.system && !(await saves.locate(g, roots()))) g.saveDir = await saves.detectWritten(roots(), began).catch(() => null)
      await tellAwards(g)
    }
    commit()
    if ((away || inside) && win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.focus() }
  })
  return { inside }
}

// The page's address is kept either way, so it can be tried again or opened.
async function readPages(jobs) {
  try {
    const failed = await web.read(jobs, j => send({ type: 'progress', text: `Looking up ${lib.data.games.find(g => g.id === j.id)?.title || ''}` }), async (j, page) => {
      const g = lib.data.games.find(x => x.id === j.id)
      if (!g) return
      if (!g.synopsis) g.synopsis = page.synopsis
      if (!g.developer) g.developer = page.author
      g.sourceUrl = web.isWeb(page.url) ? page.url : j.urls[0]
      if (!g.shots.length) for (const i of page.images.slice(0, 6)) try { const d = await web.download(i.url, page.url); g.shots.push(await storeImage(g, d.data, 'web')) } catch {}
      if (!g.art && !g.cover && g.shots[0]) setArt(g, g.shots[0])
      commit()
    })
    for (const j of failed) { const g = lib.data.games.find(x => x.id === j.id); if (g) g.sourceUrl = j.urls[0] }
    if (failed.length) commit()
    return failed.map(j => j.id)
  } finally { send({ type: 'progress', text: null }) }
}

// ---- ROMs -----------------------------------------------------------------------
// The page runs the emulator in a frame of its own; files are only touched here.

const playing = new Map()
const rom = id => { const g = lib.game(id); if (!g.system) throw new Error('That is not a ROM'); return g }
async function backupRom(g, kind) {
  for (const f of await roms.readSaves(romDir(g))) await backup(g, romDir(g), f.ext === 'main' ? 'game.sav' : `game.${f.ext}`, kind)
}
const romApi = {
  async romStart(id) {
    const g = rom(id), S = roms.SYSTEMS[g.system]
    if (running.has(id)) throw new Error(`${g.title} is already running`)
    if (!fss.existsSync(g.exe)) throw new Error('The ROM file is missing. It may have been moved or deleted')
    if (lib.data.settings.backupBeforePlay) await backupRom(g, 'auto').catch(() => {})
    running.set(id, 'rom'); playing.set(id, Date.now()); g.lastPlayed = Date.now(); g.sessions++; commit()
    return { core: S.cores?.includes(lib.data.settings.n64core) ? lib.data.settings.n64core : S.core, system: g.system, rom: `emu://play/rom/${g.id}/game${path.extname(g.exe).toLowerCase()}`, saves: await roms.readSaves(romDir(g)), state: fss.existsSync(path.join(romDir(g), 'quick.state')) }
  },
  async romSave(id, files) { const g = rom(id); if (!playing.has(id)) throw new Error('That game is not running'); await roms.writeSaves(romDir(g), files) },
  romStop(id) {
    const g = rom(id), t = playing.get(id)
    if (t) g.playSeconds += Math.round((Date.now() - t) / 1000)
    playing.delete(id); if (running.get(id) === 'rom') running.delete(id); commit(); tellAwards(g).then(n => n && commit())
  },
  async romKeep(id, data) { const g = rom(id), b = Buffer.from(data); if (b.length > 1e8) throw new Error('That is too large to keep'); await fs.mkdir(romDir(g), { recursive: true }); await writeSave(path.join(romDir(g), 'quick.state'), b) },
  romKept: id => fs.readFile(path.join(romDir(rom(id)), 'quick.state')).catch(() => null),
  async romShot(id, data, first) {
    const g = rom(id), b = Buffer.from(data)
    if (b.length > 2e7 || flat(nativeImage.createFromBuffer(b))) return false
    const p = await storeImage(g, b, 'opening'); g.shots.push(p)
    if (first && !g.art && !g.cover) setArt(g, p)
    commit(); return true
  },
  async romSaves(id) {
    const g = rom(id), dir = romDir(g), list = []
    for (const f of await fs.readdir(dir).catch(() => [])) { const st = await fs.stat(path.join(dir, f)); if (/^(game\.[a-z0-9]{1,8}|quick\.state)$/.test(f)) list.push({ file: f, mtime: st.mtimeMs, size: st.size }) }
    return { rom: true, dir, list, backups: await oldSaves(g) }
  },
  async romImport(id) {
    const g = rom(id); notRunning(g)
    const r = await dialog.showOpenDialog(win, { title: 'Import a save', properties: ['openFile'], filters: [{ name: 'Save files', extensions: ['sav', 'srm', 'sra', 'eep', 'fla', 'dsv'] }] })
    if (r.canceled) return false
    const data = roms.foreign(g.system, path.extname(r.filePaths[0]).slice(1).toLowerCase(), await fs.readFile(r.filePaths[0]))
    await backupRom(g, 'replaced')
    await roms.writeSaves(romDir(g), [{ ext: 'main', data }]); return true
  },
  async romExport(id) {
    const g = rom(id), r = await dialog.showSaveDialog(win, { title: 'Export save', defaultPath: path.basename(g.exe, path.extname(g.exe)) + '.sav' })
    if (!r.canceled) await fs.copyFile(path.join(romDir(g), 'game.sav'), r.filePath)
    return !r.canceled
  },
  async romBackup(id) { await backupRom(rom(id), 'manual') },
  async romRestore(id, bid) {
    const g = rom(id); notRunning(g)
    const f = path.basename(bid) === bid && bid.split('__').slice(2).join('__')
    if (g.system === '3ds' && f === 'main') { const to = romSaveFile(g); await backup(g, path.dirname(to), 'main', 'replaced'); return writeSave(to, await fs.readFile(path.join(backups(g), bid))) }
    if (!f || !/^game\.[a-z0-9]{1,8}$/.test(f)) throw new Error('Unknown backup')
    await backupRom(g, 'replaced'); await writeSave(path.join(romDir(g), f), await fs.readFile(path.join(backups(g), bid)))
  },
  async pickEmulator(which) {
    const a = Object.hasOwn(roms.APPS, which) && roms.APPS[which]
    if (!a) throw new Error('Unknown emulator')
    const r = await dialog.showOpenDialog(win, { title: `Choose ${a.name}'s program`, properties: ['openFile'], filters: process.platform === 'win32' ? [{ name: 'Programs', extensions: ['exe'] }] : [] })
    if (r.canceled) return false
    ;(lib.data.emulators ||= {})[which] = r.filePaths[0]; commit(); return true
  },
  emulatorSite(which) { if (Object.hasOwn(roms.APPS, which)) shell.openExternal(roms.APPS[which].site) },
  async pickSkinPicture(kind) {
    const [f] = await pickPictures(kind === 'logo' ? 'Choose a logo' : 'Choose a picture for the shell')
    if (!f) return null
    const d = path.join(lib.dir, 'media', 'player'), data = await fs.readFile(f), ext = imageExt(data)
    if (!ext) throw new Error('That file is not a picture')
    await fs.mkdir(d, { recursive: true }); const p = path.join(d, `${kind === 'logo' ? 'logo' : 'shell'}-${Date.now()}${ext}`); await fs.writeFile(p, data); return p
  }
}

// ---- how the handheld looks ----------------------------------------------------------

const COLOR = /^#[0-9a-f]{6}$/i, WORD = /^[a-z0-9]{1,12}$/
function skinOf(o) { // only the parts the page may set, each in the form it should have
  const s = {}
  if (!o || typeof o !== 'object') return s
  for (const k of ['shell', 'second', 'trim', 'key', 'a', 'b', 'x', 'y', 'c', 'z', 'mid', 'side', 'stickA', 'stickB', 'ink', 'led']) if (COLOR.test(o[k])) s[k] = o[k]
  for (const k of ['shape', 'pattern', 'finish', 'button', 'pad', 'stickL', 'stickR', 'order', 'face', 'pills', 'count', 'sides']) if (WORD.test(o[k])) s[k] = o[k]
  if (o.home === true) s.home = true
  for (const [k, n] of [['name', 28], ['la', 3], ['lb', 3], ['lx', 3], ['ly', 3], ['lc', 3], ['lz', 3], ['label', 28]]) if (typeof o[k] === 'string') s[k] = [...o[k].replace(/[\p{C}]/gu, '')].slice(0, n).join('')
  for (const k of ['art', 'logo']) if (typeof o[k] === 'string' && o[k] && inside(path.join(lib.dir, 'media', 'player'), o[k])) s[k] = o[k]
  return s
}

// The room: colors, words, switches and sliders, nothing else.
function plainLook(o, limit = 60) {
  const s = {}
  for (const [k, v] of Object.entries(o && typeof o === 'object' ? o : {}).slice(0, limit)) if (/^[a-zA-Z0-9]{1,14}$/.test(k) && (COLOR.test(v) || (typeof v === 'string' && WORD.test(v)) || typeof v === 'boolean' || (Number.isFinite(v) && Math.abs(v) < 1000))) s[k] = v
  return s
}

// ---- requests from the window ----------------------------------------------

// ---- achievements ---------------------------------------------------------------

async function awardsOf(g) {
  const dir = g.system ? null : await saves.locate(g, roots()), d = await readDex(g).catch(() => null)
  const list = await awards.read(g, dir, d || undefined)
  return { list, fresh: awards.settle(g, list) }
}
async function tellAwards(g) {
  try { const { fresh } = await awardsOf(g); if (fresh.length) send({ type: 'awards', id: g.id, names: fresh.map(a => a.name) }); return fresh.length } catch (e) { console.error('awards', e); return 0 }
}

const api = {
  state, ...romApi,
  async awards(id) {
    const g = lib.game(id), before = g.awards || {}, { list, fresh } = await awardsOf(g)
    if (fresh.length) commit()
    return list.map(a => ({ ...a, at: g.awards?.[a.id] || null, fresh: !before[a.id] && !!g.awards?.[a.id] }))
  },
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
      if (st?.isFile() && roms.isRom(p)) {
        const f = await roms.inspect(p).catch(() => null)
        if (f) out.games.push({ ...f, shelved: lib.has(f), inLibrary: inside(installDir(), f.dir) }); else out.unknown.push(path.basename(p))
        continue
      }
      const dir = st?.isDirectory() ? p : /\.exe$/i.test(p) ? path.dirname(p) : null
      const found = dir ? await detect.scan(dir) : []
      if (st?.isDirectory()) found.push(...(await roms.scan(p)).filter(x => !found.some(f => inside(f.dir, x.exe))))
      if (!found.length) out.unknown.push(path.basename(p))
      for (const f of found) (f.essentials ? out.games : out.others).push({ ...f, shelved: lib.has(f), inLibrary: inside(installDir(), f.dir) })
    }
    return out
  },
  async pickArchives() {
    const r = await dialog.showOpenDialog(win, { title: 'Choose downloaded games', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Archives and ROMs', extensions: ['zip', 'rar', '7z', '001', ...Object.values(roms.SYSTEMS).flatMap(s => s.ext)] }] })
    return r.canceled ? [] : r.filePaths
  },
  async pickFolder() {
    const r = await dialog.showOpenDialog(win, { title: 'Choose a game folder, or a folder of games', properties: ['openDirectory'] })
    return r.canceled ? [] : r.filePaths
  },
  installArchive,
  cancelUnpack() { unpacking?.abort() },
  // Each is a game's folder, or a ROM file.
  async addGames(places, move) {
    const kept = []
    let n = 0
    for (const d of places) {
      const f = roms.isRom(d) ? await roms.inspect(d) : await detect.inspect(d)
      if (!f) continue
      n += await addFound([f])
      const g = lib.data.games.find(x => path.resolve(x.exe) === path.resolve(f.exe))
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
  dex: id => readDex(lib.game(id)),
  async fuse(id, head, body) {
    const g = lib.game(id), f = await fusion.make(g, head, body, originals(g)), ok = []
    for (const p of f.pics) if (await drawn(p)) ok.push(p)
    return { ...f, pics: ok }
  },
  fusions: (id, keys) => fusion.many(lib.game(id), keys.map(String)),
  // A fusion's own drawing is a single file that the game looks for before its sheets.
  async drawFusion(id, head, body) {
    const g = lib.game(id), f = await fusion.make(g, head, body, originals(g))
    const [from] = await pickPictures('Choose the picture for this fusion')
    if (!from) return null
    const data = await fs.readFile(from)
    if (imageExt(data) !== '.png') throw new Error('Fusion sprites must be PNG files')
    if (fss.existsSync(sprites.resolve(g, f.own))) return sprites.replace(g, f.own, from, originals(g))
    await sprites.add(g, f.own, data)
    const { width, height } = nativeImage.createFromPath(from).getSize()
    return { old: { w: 96, h: 96 }, now: { w: width, h: height }, sameSize: width === height && width % 96 === 0 }
  },
  async removeFusionDrawing(id, rel) {
    const g = lib.game(id)
    if (!/^CustomBattlers\/(local_sprites\/)?indexed\/\d+\/\d+\.\d+[a-z]*\.png$/.test(rel)) throw new Error('That is not one of your own fusion pictures')
    await shell.trashItem(sprites.resolve(g, rel))
  },
  async tradeSaves(id) {
    const g = lib.game(id)
    if (g.system) {
      try {
        const file = romSaveFile(g), { entries, seen, owned, facts, ...v } = await romsaves.view(await fs.readFile(file))
        for (const m of [...v.party, ...v.boxes.flatMap(b => b.mons)]) m.pic = romPic(v, m)
        return { saves: [{ file: 'game.sav', mtime: (await fs.stat(file)).mtimeMs, ...v }], problem: null }
      } catch (e) { return { saves: [], problem: e.message } }
    }
    const dir = await saves.locate(g, roots()), out = []
    const data = await gamedata.load(g)
    if (!data) return { saves: [], problem: 'This game stores its Pokémon data in a way the launcher can\'t read' }
    let art = null
    for (const f of dir ? await saves.saveFiles(dir) : []) {
      try {
        const v = trade.view(trade.open(await fs.readFile(path.join(dir, f.file))), data)
        art ||= await artOf(g)
        for (const m of [...v.party, ...v.boxes.flatMap(b => b.mons)]) m.pic = await monPicture(g, art, m)
        out.push({ file: f.file, mtime: f.mtime, ...v })
      } catch (e) { out.push({ file: f.file, error: e.message }) }
    }
    return { saves: out, problem: dir ? null : 'No saves were found for this game yet' }
  },
  async tradePlan(a, b) {
    const x = await tradeSide(a), y = await tradeSide(b)
    if (x.file === y.file) throw new Error('Choose two different saves')
    if (x.rom || y.rom) {
      const [wx, wy] = [await offer(x), await offer(y)], go = await judge(y, wx), come = await judge(x, wy)
      warn(x, come); warn(y, go)
      return { go, come }
    }
    const { go, come } = trade.plan(x, y)
    return { go, come }
  },
  async tradeDo(a, b) {
    const x = await tradeSide(a), y = await tradeSide(b)
    if (x.file === y.file) throw new Error('Choose two different saves')
    let r
    if (x.rom || y.rom) { const [wx, wy] = [await offer(x), await offer(y)]; r = { b: await take(y, wx), a: await take(x, wy) } } else r = trade.swap(x, y)
    for (const s of [x, y]) await backup(s.g, s.dir, path.basename(s.file), 'traded')
    for (const s of [x, y]) if (!(await fs.readFile(s.file)).equals(s.buf)) throw new Error('A save changed while trading, so nothing was traded')
    // Both new files are complete on disk before either old one is touched.
    await fs.writeFile(x.file + '.shelf-tmp', r.a.buf); await fs.writeFile(y.file + '.shelf-tmp', r.b.buf)
    await fs.rename(x.file + '.shelf-tmp', x.file)
    try { await fs.rename(y.file + '.shelf-tmp', y.file) } catch (e) { await writeSave(x.file, x.buf); throw new Error(`Nothing was traded, because ${y.title}'s save could not be written (${e.code})`) }
    for (const q of [x, y]) await traded(q.g)
    commit()
    const say = ({ name, species, evolvedFrom }) => ({ name, species, evolvedFrom })
    return { toA: say(r.a), toB: say(r.b) }
  },

  // Trading with another computer. The page carries the messages; everything that
  // reads or writes a save, and every check of what arrived, happens here.
  online() {
    const o = net_()
    return { key: o.key, friends: o.friends, relays: (process.env.SHELF_RELAYS || '').split(',').filter(Boolean), pending: o.pending && { tid: o.pending.tid, who: o.pending.who, name: o.pending.name, title: lib.data.games.find(g => g.id === o.pending.id)?.title || 'a game' } }
  },
  onlineKey(key) { if (typeof key !== 'string' || key.length > 1000) throw new Error('That key can\'t be saved'); net_().key = key; lib.save() },
  friendAdd(code, name) {
    const o = net_(), old = o.friends.find(f => f.code === friendCode(code))
    if (old) old.name = plainName(name) || old.name
    else if (o.friends.length >= 30) throw new Error('The friends list is full. Remove someone first')
    else o.friends.push({ code, name: plainName(name) || 'Friend' })
    lib.save(); return o.friends
  },
  friendDrop(code) { const o = net_(); o.friends = o.friends.filter(f => f.code !== code); lib.save(); return o.friends },
  async netOffer(at) { const s = await tradeSide(at); const { raw, ...wire } = await offer(s); return { wire, stamp: stampOf(s.buf) } },
  async netJudge(at, wire) { const s = await tradeSide(at); return warn(s, await judge(s, s.rom ? trade.clean(wire) : wire)) },
  async netView(id, wire) {
    const g = lib.game(id), w = trade.accept(wire), m = w.m
    if (g.system) {
      const v = await romsaves.view(await fs.readFile(romSaveFile(g))), e = v.entries.find(x => x.key === m.id)
      const r = { species: e?.key || null, form: m.form, name: m.egg ? 'Egg' : m.sp.name, nickname: m.egg ? null : m.nickname, level: m.level, shiny: m.shiny, egg: m.egg, title: w.title, item: !!m.item }
      return { ...r, pic: e ? romPic(v, { ...r, num: e.num }) : null }
    }
    const data = await gamedata.load(g)
    const there = data && trade.counterpart(m, w.from, data)
    const v = { species: there, form: m.form, name: m.egg ? 'Egg' : m.sp.name, nickname: m.egg ? null : m.nickname, level: m.level, shiny: m.shiny, egg: m.egg, title: w.title, item: !!m.item }
    v.pic = there ? await monPicture(g, await artOf(g), v).catch(() => null) : null
    return v
  },
  // The new save is worked out and set aside. Nothing is replaced until netCommit.
  async netPrepare(tid, at, stamp, wire, who, name) {
    if (!TID.test(tid)) throw new Error('That trade can\'t be started')
    if (net_().pending) throw new Error('An earlier trade is still waiting to be finished')
    const s = await tradeSide(at)
    if (stampOf(s.buf) !== stamp) throw new Error('The save changed since the Pokémon was offered. Choose it again')
    const r = await take(s, s.rom ? trade.clean(wire) : wire)
    await fs.writeFile(pendingFile(tid), r.buf)
    net_().pending = { tid, id: s.g.id, file: path.basename(s.file), stamp, who: friendCode(who), name: plainName(name), say: { name: r.name, species: r.species, evolvedFrom: r.evolvedFrom } }
    lib.save()
  },
  async netCommit(tid) {
    const o = net_(), p = o.pending
    if (!p || p.tid !== tid) throw new Error('That trade is no longer waiting')
    const g = lib.game(p.id)
    if (running.has(g.id)) throw new Error(`Close ${g.title} first`)
    const file = g.system ? romSaveFile(g) : path.join(await saveContext(g), plain(p.file)), dir = path.dirname(file)
    if (stampOf(await fs.readFile(file)) !== p.stamp) throw new Error(`${g.title} was saved again since the trade, so the Pokémon can't be put in`)
    await backup(g, dir, path.basename(file), 'traded')
    await writeSave(file, await fs.readFile(pendingFile(tid)))
    o.done = [...o.done, tid].slice(-200)
    await traded(g)
    await dropPending(); commit()
    return p.say
  },
  async netDrop(tid) { if (net_().pending?.tid === tid) await dropPending() },
  netDone: tid => net_().done.includes(tid),
  dropFolder(dir) { lib.data.folders = lib.data.folders.filter(f => f !== dir); commit() },
  updateGame(id, patch) {
    const g = lib.game(id)
    for (const k of FIELDS) if (k in patch) g[k] = ['favorite', 'spoilers'].includes(k) ? !!patch[k] : String(patch[k]).slice(0, 20000)
    commit()
  },
  removeGame(id) { const g = lib.game(id); notRunning(g); lib.data.games = lib.data.games.filter(x => x !== g); commit() },
  launch,
  seatPlace(id, r) { seats.get(id)?.place({ x: Number(r.x), y: Number(r.y), w: Number(r.w), h: Number(r.h) }) },
  seatFocus(id, wait) { seats.get(id)?.wait(!!wait) },
  seatClose: id => seats.get(id)?.close(),
  seatLeave(id) { seats.get(id)?.end(true); seats.delete(id) },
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
  // Finds each game in the catalogue and reads its page. Doubtful ones come back as questions.
  async lookup(ids) {
    if (!lib.data.settings.onlineLookup) throw new Error('Online lookup is turned off in Settings')
    const games = (ids || lib.data.games.filter(g => !g.synopsis).map(g => g.id)).map(i => lib.game(i))
    await catalogue.refresh(web.text).catch(() => {})
    const jobs = [], unsure = [], missed = []
    for (const g of games) {
      if (web.isWeb(g.sourceUrl)) { jobs.push({ id: g.id, urls: await catalogue.pages(g.sourceUrl) || [g.sourceUrl] }); continue }
      const { hit, close } = await catalogue.find(g)
      if (hit) jobs.push({ id: g.id, urls: await catalogue.pages(hit.u) }); else if (close.length) unsure.push({ id: g.id, title: g.title, close }); else missed.push(g.id)
    }
    const failed = await readPages(jobs)
    return { found: jobs.length - failed.length, unsure, missed, failed }
  },
  async lookupPick(id, url) { // an answer to "Is this your game?"
    lib.game(id)
    const urls = await catalogue.pages(url)
    if (!urls) throw new Error('That page is not in the game list')
    return !(await readPages([{ id, urls }])).length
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
    return { dir, list, backups: await oldSaves(g) }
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
  async replaceSprite(id, rel, from, cell) {
    const g = lib.game(id)
    if (!from) [from] = await pickPictures('Choose the replacement picture')
    return !from ? null : cell ? pastePicture(g, { rel, cell }, from) : sprites.replace(g, rel, from, originals(g))
  },
  restoreSprite: (id, rel) => { const g = lib.game(id); return sprites.restore(g, rel, originals(g)) },
  async exportSprite(id, rel, cell, name) {
    const p = sprites.resolve(lib.game(id), rel)
    const r = await dialog.showSaveDialog(win, { title: 'Export picture', defaultPath: cell ? `${String(name).replace(/[^\p{L}\p{N} _-]/gu, '')}.png` : path.basename(p) })
    if (!r.canceled) await (cell ? fs.writeFile(r.filePath, (await cut({ path: p, cell })).toPNG()) : fs.copyFile(p, r.filePath))
    return !r.canceled
  },
  revealSprite: (id, rel) => shell.showItemInFolder(sprites.resolve(lib.game(id), rel)),

  settings(patch) {
    const as = { playerName: plainName, player: skinOf, trainer: look => plainLook(look, 104), room: plainLook, skins: l => (Array.isArray(l) ? l.slice(0, 24).map(skinOf) : []) }
    for (const k of Object.keys(DEFAULTS)) if (k in patch && typeof patch[k] === typeof DEFAULTS[k]) lib.data.settings[k] = as[k] ? as[k](patch[k]) : patch[k]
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
  fullscreen(on) { win.setFullScreen(typeof on === 'boolean' ? on : !win.isFullScreen()); return win.isFullScreen() },
  isFullscreen: () => win.isFullScreen(),
  showExe() { shell.showItemInFolder(state().exe) },
  quit(now) { if (now) { playing.clear(); win.destroy() } else win.close() }
}

// Pictures and fonts may be shown only from the launcher's data or a shelved game.
function allowed(p) {
  if (inside(lib.dir, p)) return PIC.test(p) || FONT.test(p)
  return PIC.test(p) && lib.data.games.some(g => !g.system && inside(path.join(g.dir, 'Graphics'), p))
}

// Pictures for ROMs come from PokeAPI's collection the first time they are wanted, and are kept.
const MONS = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/'
const fetching = new Map()
async function monArt(rel) {
  const m = rel.match(/^((?:generation-[ivx]+\/[a-z-]+\/)?(?:[a-z]+\/){0,2})(\d{1,4})\.(png|gif)$/)
  if (!m) return new Response('Missing', { status: 404 })
  const kind = m[1].match(/(shiny|back)\/$/)?.[0] || '', file = path.join(lib.dir, 'mons', rel)
  const get = async () => {
    for (const p of [m[1].startsWith('generation') ? `versions/${rel}` : rel, `${kind}${m[2]}.png`]) {
      const r = await net.fetch(MONS + p, { credentials: 'omit' }).catch(e => (console.warn('Picture', p, e.message), null))
      if (!r?.ok) continue
      const b = Buffer.from(await r.arrayBuffer())
      if (b.length < 2e6 && imageExt(b)) { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file + '.tmp', b); await fs.rename(file + '.tmp', file); return b }
    }
    return null
  }
  let b = await fs.readFile(file).catch(() => null)
  if (!b && lib.data.settings.onlineLookup) { if (!fetching.has(rel)) fetching.set(rel, get().catch(() => null).finally(() => fetching.delete(rel))); b = await fetching.get(rel) }
  return b ? new Response(b, { headers: { 'content-type': 'image/' + imageExt(b).slice(1), 'access-control-allow-origin': '*' } }) : new Response('Missing', { status: 404 })
}
const ours = url => url.startsWith(pathToFileURL(path.join(__dirname, 'ui', 'index.html')).href)

app.whenReady().then(() => {
  lib = new Library(app.getPath('userData')); catalogue = new Catalogue(lib.dir)
  protocol.handle('shelf', async req => {
    const u = new URL(req.url)
    if (u.host === 'packed') { // a picture inside a packed game
      const [id, name] = u.pathname.slice(1).split('/').map(decodeURIComponent)
      const g = lib.data.games.find(x => x.id === id)
      const data = g && PIC.test(name) ? await dex.packedFile(g, name).catch(() => null) : null
      return data && imageExt(data) ? new Response(data, { headers: { 'content-type': 'image/' + imageExt(data).slice(1), 'access-control-allow-origin': '*' } }) : new Response('Missing', { status: 404 })
    }
    if (u.host === 'mon') return monArt(decodeURIComponent(u.pathname.slice(1)))
    const p = decodeURIComponent(new URL(req.url).pathname.slice(1))
    if (!allowed(p)) return new Response('Not allowed', { status: 403 })
    try {
      const r = await net.fetch(pathToFileURL(p).href)
      return new Response(r.body, { headers: { 'content-type': r.headers.get('content-type') || 'application/octet-stream', 'access-control-allow-origin': '*' } })
    } catch { return new Response('Missing', { status: 404 }) }
  })
  protocol.handle('emu', async req => { // the emulator's own files, and the ROM being played
    const u = new URL(req.url), f = u.host === 'play' && roms.serve(u.pathname, id => (playing.has(id) ? lib.game(id).exe : null))
    if (!f) return new Response('Missing', { status: 404 })
    try {
      const { size } = await fs.stat(f), r = await net.fetch(pathToFileURL(f).href)
      return new Response(req.method === 'HEAD' ? null : r.body, { headers: { 'content-type': roms.typeOf(f), 'content-length': String(size) } })
    } catch { return new Response('Missing', { status: 404 }) }
  })
  ipcMain.handle('shelf', async (e, name, args) => {
    if (!ours(e.senderFrame?.url || '')) return { error: 'Not allowed' }
    if (!Object.hasOwn(api, name)) return { error: 'Unknown request' }
    try { return { value: await api[name](...args) } } catch (err) { console.error(name, err); return { error: err.message } }
  })
  const OK = new Set(['local-fonts', 'screen-wake-lock'])
  session.defaultSession.setPermissionRequestHandler((_w, p, cb) => cb(OK.has(p)))
  session.defaultSession.setPermissionCheckHandler((_w, p) => OK.has(p))
  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 760, minHeight: 520, show: false, title: NAME,
    autoHideMenuBar: true, backgroundColor: '#0b1416', fullscreen: lib.data.settings.startFullscreen,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, autoplayPolicy: 'no-user-gesture-required' }
  })
  win.removeMenu()
  for (const e of ['enter-full-screen', 'leave-full-screen']) win.on(e, () => send({ type: 'screen', full: win.isFullScreen() }))
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', e => e.preventDefault())
  win.once('ready-to-show', () => win.show())
  let leaving = false
  win.on('close', e => { // a ROM's save is written before the window goes
    if (!playing.size || leaving) return
    e.preventDefault(); leaving = true; send({ type: 'closing' })
    setTimeout(() => { for (const id of [...playing.keys()]) romApi.romStop(id); if (!win.isDestroyed()) win.destroy() }, 5000)
  })
  win.loadFile(path.join(__dirname, 'ui', 'index.html'))
})
if (process.env.SHELF_DATA) global.shelfSeats = seats // lets the smoke test look
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } })
// A game lying over the window must not make Chromium stop drawing the room.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
app.on('before-quit', () => { for (const s of seats.values()) s.end(true); seats.clear() })
app.on('window-all-closed', () => app.quit())
