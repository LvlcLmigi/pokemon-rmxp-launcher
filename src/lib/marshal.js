'use strict'
// Reads Ruby Marshal 4.8 data (what every Essentials save is made of) without
// running any Ruby. Each node remembers where it sat in the file, so a single
// value can be replaced later while every other byte stays exactly as it was.

class Reader {
  constructor(buf, pos = 0) {
    this.b = buf
    this.p = pos
    this.syms = []
    this.objs = []
  }
  byte() {
    if (this.p >= this.b.length) throw new Error('The file ends too early')
    return this.b[this.p++]
  }
  int() {
    const c = this.b.readInt8(this.p++)
    if (c === 0) return 0
    if (c > 4) return c - 5
    if (c < -4) return c + 5
    const n = Math.abs(c)
    let v = 0
    for (let i = 0; i < n; i++) v += this.byte() * 2 ** (8 * i)
    return c > 0 ? v : v - 2 ** (8 * n)
  }
  bytes() {
    const n = this.int()
    if (n < 0 || this.p + n > this.b.length) throw new Error('The file ends too early')
    const s = this.b.subarray(this.p, this.p + n)
    this.p += n
    return s
  }
  symbol() {
    const t = this.byte()
    if (t === 0x49) { // I: symbol carrying an encoding
      const i = this.syms.length
      const s = this.symbol()
      for (let n = this.int(); n > 0; n--) { this.symbol(); this.value() }
      return this.syms[i] ?? s
    }
    if (t === 0x3a) {
      const s = this.bytes().toString('utf8')
      this.syms.push(s)
      return s
    }
    if (t === 0x3b) return this.syms[this.int()]
    throw new Error('Expected a symbol')
  }
  add(node) {
    this.objs.push(node)
    return node
  }
  pairs(into) {
    for (let n = this.int(); n > 0; n--) {
      const k = this.symbol()
      into[k] = this.value()
    }
  }
  value(hasIvars = false) {
    const start = this.p
    const t = String.fromCharCode(this.byte())
    const node = { t, start, end: 0 }
    const done = () => { node.end = this.p; return node }
    switch (t) {
      case '0': node.v = null; return done()
      case 'T': node.v = true; return done()
      case 'F': node.v = false; return done()
      case 'i': node.v = this.int(); return done()
      case ':': this.p--; node.v = this.symbol(); node.t = ':'; return done()
      case ';': this.p--; node.v = this.symbol(); node.t = ':'; return done()
      case '@': {
        const o = this.objs[this.int()]
        if (!o) throw new Error('Broken link inside the file')
        return o
      }
      case 'I': {
        if (this.b[this.p] === 0x3a) { this.p--; node.v = this.symbol(); node.t = ':'; return done() }
        const inner = this.value(true)
        if (!inner.ivarsRead) { inner.ivars = inner.ivars || {}; this.pairs(inner.ivars) }
        return inner
      }
      case '"': node.v = this.bytes(); this.add(node); return done()
      case 'f': {
        const s = this.bytes().toString('latin1').split('\0')[0]
        node.v = s === 'inf' ? Infinity : s === '-inf' ? -Infinity : Number(s)
        this.add(node); return done()
      }
      case 'l': {
        const sign = this.byte() === 0x2d ? -1n : 1n
        const n = this.int() * 2
        let v = 0n
        for (let i = 0; i < n; i++) v |= BigInt(this.byte()) << BigInt(8 * i)
        node.v = sign * v
        this.add(node); return done()
      }
      case '/': node.v = this.bytes(); this.byte(); this.add(node); return done()
      case '[': {
        this.add(node); node.v = []
        for (let n = this.int(); n > 0; n--) node.v.push(this.value())
        return done()
      }
      case '{': case '}': {
        this.add(node); node.v = []
        for (let n = this.int(); n > 0; n--) node.v.push([this.value(), this.value()])
        if (t === '}') node.def = this.value()
        return done()
      }
      case 'o': case 'S':
        node.cls = this.symbol(); this.add(node); node.ivars = {}
        this.pairs(node.ivars); return done()
      case 'u': {
        // Ruby numbers these only after their ivars have been read.
        node.cls = this.symbol(); node.v = this.bytes(); node.ivars = {}
        if (hasIvars) { this.pairs(node.ivars); node.ivarsRead = true }
        this.add(node); return done()
      }
      case 'U': node.cls = this.symbol(); this.add(node); node.v = this.value(); return done()
      case 'e': this.symbol(); return this.value(hasIvars)
      case 'C': { const c = this.symbol(); const n = this.value(hasIvars); n.cls = c; return n }
      case 'd': node.cls = this.symbol(); this.add(node); node.v = this.value(); return done()
      case 'c': case 'm': case 'M': node.v = this.bytes().toString('utf8'); this.add(node); return done()
      default: throw new Error(`Unknown data at byte ${start}`)
    }
  }
}

// A file can hold one dump (v19 and later) or several back to back (v18 and earlier).
function parseAll(buf) {
  const out = []
  let p = 0
  while (p < buf.length) {
    if (buf[p] !== 4 || buf[p + 1] !== 8) {
      if (out.length) break
      throw new Error('This is not a Ruby save file')
    }
    const r = new Reader(buf, p + 2)
    out.push(r.value())
    p = r.p
  }
  if (!out.length) throw new Error('The file is empty')
  return out
}

function encodeInt(n) {
  if (!Number.isInteger(n) || n < -(2 ** 30) || n >= 2 ** 30) throw new Error('That number is too large')
  if (n === 0) return Buffer.from([0])
  if (n > 0 && n < 123) return Buffer.from([n + 5])
  if (n < 0 && n > -124) return Buffer.from([(n - 5) & 255])
  const out = []
  let x = n
  for (let i = 0; i < 4; i++) {
    out.push(x & 255)
    x >>= 8
    if (x === 0 || x === -1) break
  }
  return Buffer.from([(n < 0 ? -out.length : out.length) & 255, ...out])
}

const encodeFix = n => Buffer.concat([Buffer.from('i'), encodeInt(n)])
const encodeStr = s => {
  const b = Buffer.from(s, 'utf8')
  return Buffer.concat([Buffer.from('"'), encodeInt(b.length), b])
}

// edits: [{ node, value }]. Only plain integers and strings may be replaced.
function splice(buf, edits) {
  const list = edits.map(({ node, value }) => {
    if (node.t === 'i' && typeof value === 'number') return { node, bytes: encodeFix(value) }
    if (node.t === '"' && typeof value === 'string') return { node, bytes: encodeStr(value) }
    throw new Error('That value cannot be edited safely')
  }).sort((a, b) => a.node.start - b.node.start)
  const parts = []
  let p = 0
  for (const { node, bytes } of list) {
    if (node.start < p) throw new Error('Two edits overlap')
    parts.push(buf.subarray(p, node.start), bytes)
    p = node.end
  }
  parts.push(buf.subarray(p))
  return Buffer.concat(parts)
}

// Convenience readers
const text = n => (n && n.t === '"' ? n.v.toString('utf8') : n && n.t === ':' ? n.v : null)
const num = n => (n && (n.t === 'i' || n.t === 'f') ? n.v : null)
const list = n => (n && n.t === '[' ? n.v : [])
const iv = (n, k) => (n && n.ivars ? n.ivars[k] : undefined)
const get = (n, key) => {
  if (!n || (n.t !== '{' && n.t !== '}')) return undefined
  const hit = n.v.find(([k]) => k.v === key || text(k) === key)
  return hit && hit[1]
}

module.exports = { parseAll, splice, text, num, list, iv, get }
