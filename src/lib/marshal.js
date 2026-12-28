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
    const c = (this.byte() << 24) >> 24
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
        inner.wrapped = true
        if (!inner.ivarsRead) { inner.ivars = inner.ivars || {}; this.pairs(inner.ivars) }
        return inner
      }
      case '"': node.v = this.bytes(); this.add(node); return done()
      case 'f': {
        const s = this.bytes().toString('latin1').split('\0')[0]
        node.raw = this.b.subarray(node.start, this.p)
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
      case '/': node.v = this.bytes(); node.opt = this.byte(); this.add(node); return done()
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
      case 'e': { const m = this.symbol(); const n = this.value(hasIvars); (n.extended ||= []).unshift(m); return n }
      case 'C': { const c = this.symbol(); const n = this.value(hasIvars); n.cls = n.sub = c; return n }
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

// ---- writing a whole file ----------------------------------------------------
// Turns nodes back into a file. Ruby numbers every object and symbol as it goes,
// so anything that adds or removes objects has to write the file out again.
// Callers must first check that `write(parseAll(x))` gives back x exactly.
class Writer {
  constructor() { this.out = []; this.syms = new Map(); this.objs = new Map() }
  raw(...b) { this.out.push(...b) }
  tag(c) { this.out.push(Buffer.from(c, 'latin1')) }
  int(n) { this.out.push(encodeInt(n)) }
  bytes(b) { this.int(b.length); this.out.push(b) }
  symbol(s) {
    if (this.syms.has(s)) { this.tag(';'); this.int(this.syms.get(s)); return }
    const b = Buffer.from(s, 'utf8'), plain = b.length === s.length
    if (!plain) this.tag('I')
    this.tag(':'); this.bytes(b)
    this.syms.set(s, this.syms.size)
    if (!plain) { this.int(1); this.symbol('E'); this.tag('T') }
  }
  pairs(o) {
    const k = Object.keys(o)
    this.int(k.length)
    for (const x of k) { this.symbol(x); this.value(o[x]) }
  }
  value(n) {
    if (n.t === '0' || n.t === 'T' || n.t === 'F') return this.tag(n.t)
    if (n.t === 'i') { this.tag('i'); return this.int(n.v) }
    if (n.t === ':') return this.symbol(n.v)
    if (this.objs.has(n)) { this.tag('@'); return this.int(this.objs.get(n)) }
    const add = () => this.objs.set(n, this.objs.size)
    if (n.wrapped) this.tag('I')
    for (const m of n.extended || []) { this.tag('e'); this.symbol(m) }
    if (n.sub) { this.tag('C'); this.symbol(n.sub) }
    switch (n.t) {
      case '"': this.tag('"'); this.bytes(n.v); add(); break
      case 'f': this.raw(n.raw); add(); break
      case 'l': {
        let v = n.v < 0n ? -n.v : n.v
        const b = []
        while (v) { b.push(Number(v & 255n)); v >>= 8n }
        if (b.length % 2) b.push(0)
        this.tag(n.v < 0n ? 'l-' : 'l+'); this.int(b.length / 2); this.raw(Buffer.from(b)); add(); break
      }
      case '/': this.tag('/'); this.bytes(n.v); this.raw(Buffer.from([n.opt])); add(); break
      case '[': add(); this.tag('['); this.int(n.v.length); for (const x of n.v) this.value(x); break
      case '{': case '}':
        add(); this.tag(n.t); this.int(n.v.length)
        for (const [k, v] of n.v) { this.value(k); this.value(v) }
        if (n.t === '}') this.value(n.def)
        break
      case 'o': case 'S': add(); this.tag(n.t); this.symbol(n.cls); this.pairs(n.ivars); break
      case 'u':
        this.tag('u'); this.symbol(n.cls); this.bytes(n.v)
        if (n.wrapped) this.pairs(n.ivars)
        add(); return
      case 'U': case 'd': add(); this.tag(n.t); this.symbol(n.cls); this.value(n.v); break
      case 'c': case 'm': case 'M': this.tag(n.t); this.bytes(Buffer.from(n.v, 'utf8')); add(); break
      default: throw new Error('This save holds something that cannot be written back')
    }
    if (n.wrapped) this.pairs(n.ivars || {})
  }
}
function writeAll(roots) {
  const parts = []
  for (const r of roots) { const w = new Writer(); w.value(r); parts.push(Buffer.from([4, 8]), Buffer.concat(w.out)) }
  return Buffer.concat(parts)
}

// New values to place in a file
const make = {
  nil: () => ({ t: '0', v: null }),
  bool: b => ({ t: b ? 'T' : 'F', v: !!b }),
  int: n => (n < 2 ** 30 && n >= -(2 ** 30) ? { t: 'i', v: n } : { t: 'l', v: BigInt(n) }),
  sym: s => ({ t: ':', v: s }),
  str: (s, utf8 = true) => ({ t: '"', v: Buffer.from(s, 'utf8'), ivars: utf8 ? { E: { t: 'T', v: true } } : {}, ...(utf8 ? { wrapped: true } : {}) }),
  arr: v => ({ t: '[', v }),
  hash: v => ({ t: '{', v })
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
const num = n => (n && (n.t === 'i' || n.t === 'f') ? n.v : n && n.t === 'l' ? Number(n.v) : null)
const list = n => (n && n.t === '[' ? n.v : [])
const iv = (n, k) => (n && n.ivars ? n.ivars[k] : undefined)
const get = (n, key) => {
  if (!n || (n.t !== '{' && n.t !== '}')) return undefined
  const hit = n.v.find(([k]) => k.v === key || text(k) === key)
  return hit && hit[1]
}

module.exports = { parseAll, writeAll, make, splice, text, num, list, iv, get }
