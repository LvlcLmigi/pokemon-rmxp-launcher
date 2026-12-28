'use strict'
// Runs one ROM in a frame of its own. This page has its own address, cannot
// reach the internet or the launcher's functions, and only talks in messages.
const tell = (m, move) => parent.postMessage(m, '*', move || [])
let E = null, last = new Map(), timer = null

// Saves live in the launcher's folder, so the emulator's own browser storage stays unused.
EJS_GameManager.prototype.mountFileSystems = async function () { this.mkdir('/data'); this.mkdir('/data/saves') }
const cfg = EJS_GameManager.prototype.getRetroArchCfg
EJS_GameManager.prototype.getRetroArchCfg = function () { return cfg.call(this) + 'sort_savefiles_enable = "false"\nsort_savefiles_by_content_enable = "false"\n' }
const FOLDER = '/data/saves'
const print = b => { let h = b.length; for (let i = 0; i < b.length; i++) h = (Math.imul(h, 31) + b[i]) | 0; return h }

function start(m) {
  E = new EmulatorJS('#game', {
    dataPath: 'emu://play/data/', system: m.core, gameUrl: m.rom, gameName: m.system, gameId: 1, volume: m.volume ?? 0.6,
    startOnLoad: true, disableDatabases: true, disableCue: true, backgroundColor: 'rgb(0,0,0)', color: '#d8402f', defaultOptions: m.options || {}, shaders: window.EJS_SHADERS || {}
  })
  E.on('saveDatabaseLoaded', FS => {
    const base = decodeURIComponent(m.rom).split('/').pop().replace(/\.[^.]+$/, '')
    for (const f of m.saves || []) { const b = new Uint8Array(f.data), ext = f.ext === 'main' ? E.saveFileExt || 'srm' : f.ext; FS.writeFile(`${FOLDER}/${base}.${ext}`, b); last.set(`${base}.${ext}`, print(b)) }
  })
  E.on('start', () => {
    tell({ t: 'started' }); focusGame()
    for (const [k, v] of Object.entries(m.options || {})) try { E.gameManager.setVariable(k, String(v)) } catch {}
    timer = setInterval(() => save(), 4000)
  })
  const text = new MutationObserver(() => { const e = document.querySelector('.ejs_error_text'); if (e) { text.disconnect(); tell({ t: 'failed', why: e.textContent }) } })
  text.observe(document.body, { subtree: true, attributes: true, childList: true })
}
const focusGame = () => { window.focus(); E?.elements.parent.focus() }

// Sends every save file that changed since the last look.
function save() {
  if (!E?.started) return
  const g = E.gameManager, out = []
  try { g.functions.saveSaveFiles() } catch { return }
  const main = E.saveFileExt || 'srm'
  for (const n of g.FS.readdir(FOLDER)) {
    if (n[0] === '.' || !g.FS.isFile(g.FS.stat(`${FOLDER}/${n}`).mode)) continue
    const b = g.FS.readFile(`${FOLDER}/${n}`), h = print(b), ext = n.split('.').pop().toLowerCase()
    if (last.get(n) === h) continue
    if (!last.has(n) && ext === main && b.every(x => x === b[0])) { last.set(n, h); continue } // an untouched, empty save
    last.set(n, h); out.push({ ext: ext === main ? 'main' : ext, data: b.slice().buffer })
  }
  if (out.length) tell({ t: 'save', files: out }, out.map(f => f.data))
}

addEventListener('message', async e => {
  if (e.source !== parent) return
  const m = e.data
  if (m.t === 'start' && !E) return start(m)
  if (m.t === 'stop') { clearInterval(timer); save(); try { E?.pause?.(true); E?.gameManager?.toggleMainLoop(0) } catch {} return tell({ t: 'stopped' }) }
  if (!E?.started) return
  if (m.t === 'focus') focusGame()
  if (m.t === 'pause') { E.gameManager.toggleMainLoop(m.on ? 0 : 1); try { E.Module.AL?.currentCtx?.audioCtx?.[m.on ? 'suspend' : 'resume']() } catch {} if (!m.on) focusGame() }
  if (m.t === 'volume') E.setVolume(m.v)
  if (m.t === 'options') for (const [k, v] of Object.entries(m.options)) E.gameManager.setVariable(k, String(v))
  if (m.t === 'keys') { E.controlMenu.style.display = E.controlMenu.style.display === 'none' ? '' : 'none' }
  if (m.t === 'fast') E.gameManager.functions.toggleFastForward(m.on ? 1 : 0)
  if (m.t === 'state') { try { const s = E.gameManager.getState().slice(); tell({ t: 'state', data: s.buffer }, [s.buffer]) } catch (x) { tell({ t: 'nostate' }) } }
  if (m.t === 'load') E.gameManager.loadState(new Uint8Array(m.data))
  if (m.t === 'shot') { const s = (await E.gameManager.screenshot()).slice(); tell({ t: 'shot', why: m.why, data: s.buffer }, [s.buffer]) }
})
// The launcher needs to know about its own keys, and that the pointer is here.
const PADS = { 0: 'b', 1: 'y', 2: 'select', 3: 'start', 4: 'up', 5: 'down', 6: 'left', 7: 'right', 8: 'a', 9: 'x', 10: 'l', 11: 'r' }
for (const t of ['keydown', 'keyup']) addEventListener(t, e => {
  if (t === 'keydown' && (e.key === 'F11' || e.key === 'Escape')) { e.preventDefault(); e.stopPropagation(); return tell({ t: 'key', key: e.key }) }
  if (e.repeat || !E?.controls) return
  for (const [i, k] of Object.entries(PADS)) if (E.controls[0]?.[i]?.value === e.keyCode) tell({ t: 'press', k, on: t === 'keydown' })
}, true)
let moved = 0
addEventListener('pointermove', e => { if (e.timeStamp - moved > 90) { moved = e.timeStamp; tell({ t: 'move', x: e.clientX, y: e.clientY }) } })
tell({ t: 'ready' })
