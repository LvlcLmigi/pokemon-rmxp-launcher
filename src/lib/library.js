'use strict'
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const DEFAULTS = {
  headingFont: 'Fredoka', bodyFont: 'Figtree', textScale: 100,
  wall: 'lagoon', playIn: 'handheld', onLaunch: 'minimize', motion: true, sounds: true, graphics: 'high',
  startFullscreen: false, backupBeforePlay: true, installDir: '', onlineLookup: true,
  glass: 24, playerName: '', friendsOnline: false,
  volume: 60, fadeButtons: true, view: 'far', matchShape: true, player: {}, skins: [], n64core: 'mupen64plus_next',
  trainer: {}, room: {}, clock: 'auto', dayMinutes: 24
}

class Library {
  constructor(dir) {
    this.dir = dir
    this.file = path.join(dir, 'library.json')
    this.data = { version: 1, games: [], folders: [], fonts: [], settings: {} }
    fs.mkdirSync(dir, { recursive: true })
    for (const f of [this.file, this.file + '.bak']) {
      if (!fs.existsSync(f)) continue
      try { Object.assign(this.data, JSON.parse(fs.readFileSync(f, 'utf8'))); break } catch {
        fs.copyFileSync(f, `${f}.damaged-${Date.now()}`)
      }
    }
    this.data.settings = { ...DEFAULTS, ...this.data.settings }
  }
  save() {
    const tmp = this.file + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2))
    if (fs.existsSync(this.file)) fs.copyFileSync(this.file, this.file + '.bak')
    fs.renameSync(tmp, this.file)
  }
  game(id) {
    const g = this.data.games.find(x => x.id === id)
    if (!g) throw new Error('That game is no longer on the shelf')
    return g
  }
  // A game is its folder, except for a ROM, which is a file that may share its folder.
  has(found) {
    const k = path.resolve(found.system ? found.exe : found.dir).toLowerCase()
    return this.data.games.some(g => !g.system === !found.system && path.resolve(g.system ? g.exe : g.dir).toLowerCase() === k)
  }
  add(found) {
    if (this.has(found)) return null
    const g = {
      id: crypto.randomUUID().slice(0, 8), ...found,
      synopsis: '', developer: '', sourceUrl: '', notes: '', status: '', favorite: false, spoilers: false,
      cover: null, art: null, tone: null, shots: [], saveDir: null,
      added: Date.now(), lastPlayed: null, playSeconds: 0, sessions: 0
    }
    this.data.games.push(g)
    return g
  }
  mediaDir(id) {
    const d = path.join(this.dir, 'media', id)
    fs.mkdirSync(d, { recursive: true })
    return d
  }
}

const inside = (root, p) => {
  const r = path.relative(path.resolve(root), path.resolve(p))
  return r === '' || (r !== '..' && !r.startsWith('..' + path.sep) && !path.isAbsolute(r))
}

// What an image really is, whatever its name or web address says.
function imageExt(b) {
  if (b.length > 12) {
    if (b.readUInt32BE(0) === 0x89504e47) return '.png'
    if (b[0] === 0xff && b[1] === 0xd8) return '.jpg'
    if (b.toString('latin1', 0, 4) === 'GIF8') return '.gif'
    if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return '.webp'
    if (b.toString('latin1', 0, 2) === 'BM') return '.bmp'
  }
  return null
}

module.exports = { Library, DEFAULTS, inside, imageExt }
