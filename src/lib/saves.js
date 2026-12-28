'use strict'
const fs = require('fs/promises')
const path = require('path')
const M = require('./marshal')

const FPS = 40 // RPG Maker XP's frame rate, used by saves that only count frames
const CLASS_OK = /Trainer|Player/

function trainerOf(roots) {
  const r = roots[0]
  const fromHash = M.get(r, 'player') || M.get(r, 'trainer')
  if (fromHash) return fromHash
  return roots.find(n => n.t === 'o' && CLASS_OK.test(n.cls) && n.ivars['@party'])
}

function playSeconds(roots) {
  const r = roots[0]
  if (r.t === '{') {
    const s = M.num(M.iv(M.get(r, 'stats'), '@play_time'))
    if (s != null) return s
    const f = M.num(M.get(r, 'frame_count'))
    return f == null ? null : f / FPS
  }
  return roots[1] && roots[1].t === 'i' ? roots[1].v / FPS : null
}

function mapId(roots) {
  const r = roots[0]
  if (r.t !== '{') return roots[4] && roots[4].t === 'i' ? roots[4].v : null
  const f = M.get(r, 'map_factory')
  const maps = M.list(M.iv(f, '@maps'))
  return M.num(M.iv(maps[M.num(M.iv(f, '@mapIndex')) || 0], '@map_id'))
}

function monster(n) {
  if (!n || !n.ivars) return null
  const g = k => n.ivars[k]
  return {
    species: M.num(g('@species')) ?? M.text(g('@species')),
    name: M.text(g('@name')),
    level: M.num(g('@level')),
    form: M.num(g('@form')) || 0,
    item: M.num(g('@item')) || M.text(g('@item')),
    happiness: M.num(g('@happiness')),
    shiny: g('@shiny')?.v === true || g('@shinyflag')?.v === true,
    egg: (M.num(g('@steps_to_hatch')) ?? M.num(g('@eggsteps')) ?? 0) > 0,
    canRename: g('@name')?.t === '"',
    canCheer: g('@happiness')?.t === 'i'
  }
}

const FIELDS = {
  name: '@name', money: '@money', coins: '@coins', battlePoints: '@battle_points'
}
const LIMITS = { money: 999999, coins: 99999, battlePoints: 9999, happiness: 255 }

function read(buf) {
  const roots = M.parseAll(buf)
  const t = trainerOf(roots)
  if (!t || !t.ivars) throw new Error('No trainer was found in this save')
  const party = M.list(M.iv(t, '@party'))
  const values = {}
  const editable = []
  for (const [k, v] of Object.entries(FIELDS)) {
    const n = M.iv(t, v)
    if (n && (n.t === 'i' || n.t === '"')) {
      values[k] = n.t === 'i' ? n.v : M.text(n)
      editable.push(k)
    }
  }
  return {
    roots, trainer: t, partyNodes: party,
    info: {
      ...values,
      editable,
      badges: M.list(M.iv(t, '@badges')).filter(b => b.v === true).length,
      seconds: playSeconds(roots),
      map: mapId(roots),
      party: party.map(monster).filter(Boolean)
    }
  }
}

function edit(buf, changes) {
  const s = read(buf)
  const edits = []
  const put = (node, value, key) => {
    if (!node || (node.t !== 'i' && node.t !== '"')) throw new Error('This save does not store that value')
    if (node.t === 'i') {
      value = Number(value)
      if (!Number.isInteger(value) || value < 0 || value > LIMITS[key]) {
        throw new Error(`Enter a whole number from 0 to ${LIMITS[key]}`)
      }
      if (value === node.v) return
    } else {
      value = String(value).trim()
      if (!value || value.length > 12) throw new Error('Names must be 1 to 12 characters')
      if (value === M.text(node)) return
    }
    if (!edits.some(e => e.node === node)) edits.push({ node, value })
  }
  for (const k of Object.keys(FIELDS)) if (k in changes) put(M.iv(s.trainer, FIELDS[k]), changes[k], k)
  for (const p of changes.party || []) {
    const n = s.partyNodes[p.index]
    if ('name' in p) put(M.iv(n, '@name'), p.name, 'name')
    if ('happiness' in p) put(M.iv(n, '@happiness'), p.happiness, 'happiness')
  }
  if (!edits.length) return buf
  const out = M.splice(buf, edits)
  read(out) // must still make sense before anything is written
  return out
}

async function mapName(gameDir, id) {
  if (!id) return null
  try {
    const [root] = M.parseAll(await fs.readFile(path.join(gameDir, 'Data', 'MapInfos.rxdata')))
    return M.text(M.iv(M.get(root, id), '@name'))
  } catch { return null }
}

// Older games store species as numbers. Their PBS file, when shipped, names them.
async function speciesNames(gameDir) {
  const names = {}
  try {
    const txt = await fs.readFile(path.join(gameDir, 'PBS', 'pokemon.txt'), 'utf8')
    let id = null
    for (const line of txt.split(/\r?\n/)) {
      const h = line.match(/^\s*\[([^\]]+)\]/)
      if (h) id = h[1].trim()
      const n = line.match(/^\s*Name\s*=\s*(.+?)\s*$/)
      if (n && id) names[id] = n[1]
    }
  } catch {}
  return names
}

const isSave = f => /\.rxdata$/i.test(f)

// Every folder an Essentials game may write to, newest convention first.
function candidates(game, roots) {
  const clean = s => s && s.replace(/[<>:"/\\|?*]/g, '').trim()
  const names = [...new Set([game.dataPathApp, game.windowTitle, game.iniTitle].map(clean).filter(Boolean))]
  const out = []
  for (const n of names) {
    if (game.dataPathOrg) out.push(path.join(roots.appData, clean(game.dataPathOrg), n))
    out.push(path.join(roots.appData, n), path.join(roots.savedGames, n))
  }
  out.push(game.dir)
  return out
}

async function saveFiles(dir) {
  let names
  try { names = await fs.readdir(dir) } catch { return [] }
  const out = []
  for (const f of names.filter(isSave)) {
    const st = await fs.stat(path.join(dir, f)).catch(() => null)
    if (st?.isFile()) out.push({ file: f, size: st.size, mtime: st.mtimeMs })
  }
  return out.sort((a, b) => b.mtime - a.mtime)
}

async function locate(game, roots) {
  if (game.saveDir) return game.saveDir
  for (const d of candidates(game, roots)) if ((await saveFiles(d)).length) return d
  return null
}

// After a session, the folder whose save changed while the game ran is its folder.
async function detectWritten(roots, since) {
  const hits = []
  for (const base of [roots.appData, roots.savedGames]) {
    const entries = await fs.readdir(base, { withFileTypes: true }).catch(() => [])
    for (const e of entries) {
      if (!e.isDirectory()) continue
      const d = path.join(base, e.name)
      const files = await saveFiles(d)
      if (files.some(f => f.mtime >= since)) hits.push(d)
    }
  }
  return hits.length === 1 ? hits[0] : null
}

module.exports = { read, edit, mapName, speciesNames, saveFiles, locate, candidates, detectWritten, isSave }
