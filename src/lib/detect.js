'use strict'
const fs = require('fs/promises')
const path = require('path')
const rgssad = require('./rgssad')

const SKIP = /^(node_modules|\$recycle\.bin|system volume information|windows|graphics|audio|data|pbs|fonts|plugins|\..*)$/i

function decode(buf) {
  const s = buf.toString('utf8').replace(/^\uFEFF/, '')
  return s.includes('\uFFFD') ? new TextDecoder('windows-1252').decode(buf) : s
}

function parseIni(s) {
  const get = k => s.match(new RegExp(`^\\s*${k}\\s*=\\s*(.*?)\\s*$`, 'im'))?.[1] || null
  return { title: get('Title'), library: get('Library'), scripts: get('Scripts') }
}

// mkxp.json allows comments and trailing commas, so pick out only the needed keys.
function parseMkxp(s) {
  const get = k => {
    const m = s.match(new RegExp(`^\\s*"${k}"\\s*:\\s*("(?:[^"\\\\]|\\\\.)*")`, 'm'))
    try { return m ? JSON.parse(m[1]) : null } catch { return null }
  }
  return { windowTitle: get('windowTitle'), dataPathOrg: get('dataPathOrg'), dataPathApp: get('dataPathApp') }
}

const ls = d => fs.readdir(d, { withFileTypes: true }).catch(() => [])

function pickExe(files) {
  const exes = files.filter(f => /\.exe$/i.test(f) && !/unins|setup|install|editor|crash|patch|updat|notification/i.test(f))
  return exes.find(f => /^game\.exe$/i.test(f)) || exes.find(f => /^game/i.test(f)) || exes[0] || null
}

async function inspect(dir) {
  const entries = await ls(dir)
  const files = entries.filter(e => !e.isDirectory()).map(e => e.name)
  const dirs = entries.filter(e => e.isDirectory()).map(e => e.name)
  const find = (list, re) => list.find(n => re.test(n))
  const ini = find(files, /^game\.ini$/i)
  const mk = find(files, /^mkxp\.json$/i)
  const archive = find(files, /^game\.rgssad$/i)
  const data = find(dirs, /^data$/i)
  if (!ini && !mk && !archive) return null
  if (!archive && !data) return null
  const exe = pickExe(files)
  if (!exe) return null
  const i = ini ? parseIni(decode(await fs.readFile(path.join(dir, ini)))) : {}
  const m = mk ? parseMkxp(decode(await fs.readFile(path.join(dir, mk)))) : {}
  if (i.library && /RGSS[23]/i.test(i.library) && !mk) return null // VX and VX Ace games

  let essentials = !!find(dirs, /^pbs$/i)
  if (!essentials && data) {
    const d = (await fs.readdir(path.join(dir, data)).catch(() => []))
    essentials = d.some(f => /^(species|dexdata|pokemon|trainer_?types|trainertypes|moves|encounters)\.dat$|^PluginScripts\.rxdata$/i.test(f))
  }
  if (!essentials && archive) {
    const idx = await rgssad.index(path.join(dir, archive)).catch(() => [])
    essentials = idx.some(e => /^Data\/(species|dexdata|pokemon|trainertypes|moves|encounters)\.dat$|^Graphics\/(Battlers|Pokemon)\//i.test(e.name))
  }
  const title = m.windowTitle || i.title || path.basename(dir)
  return {
    dir, exe: path.join(dir, exe), title: title.trim(),
    iniTitle: i.title, windowTitle: m.windowTitle,
    dataPathOrg: m.dataPathOrg, dataPathApp: m.dataPathApp,
    packed: !!archive, essentials
  }
}

async function scan(root, depth = 4) {
  const hit = await inspect(root).catch(() => null)
  if (hit) return [hit]
  if (depth === 0) return []
  const out = []
  for (const e of await ls(root)) {
    if (e.isDirectory() && !SKIP.test(e.name)) out.push(...await scan(path.join(root, e.name), depth - 1))
  }
  return out
}

function rankTitle(name) {
  const b = path.basename(name).toLowerCase()
  if (!/\.(png|jpe?g|bmp)$/.test(b)) return -1
  if (/splash|credit|press|cursor|icon|particle/.test(b)) return 0
  if (/^title\.(png|jpe?g)$/.test(b)) return 5
  if (/^title/.test(b)) return 4
  if (/title|logo/.test(b)) return 3
  if (/start|background|bg/.test(b)) return 2
  return 1
}

// The game's own title picture: { path } on disk, or { data, ext } from a packed game.
async function titleArt(dir) {
  const best = list => list.map(f => [rankTitle(f), f]).filter(x => x[0] > 0).sort((a, b) => b[0] - a[0])[0]?.[1]
  for (const sub of ['Graphics/Titles', 'Graphics/MODTS', 'Graphics/MODTS/Backgrounds']) {
    const d = path.join(dir, sub)
    const f = best((await ls(d)).filter(e => e.isFile()).map(e => e.name))
    if (f) return { path: path.join(d, f) }
  }
  const pack = path.join(dir, 'Game.rgssad')
  try {
    const idx = (await rgssad.index(pack)).filter(e => /^Graphics\/(Titles|MODTS)\//i.test(e.name) && e.size < 2e7)
    const n = best(idx.map(e => e.name))
    if (n) return { data: await rgssad.extract(pack, idx.find(e => e.name === n)), ext: path.extname(n).toLowerCase() }
  } catch {}
  return null
}

module.exports = { inspect, scan, titleArt, parseIni, parseMkxp, rankTitle }
