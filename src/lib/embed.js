'use strict'
// Lays a running game's window exactly over the handheld's screen (Windows only).
// The game keeps its own window and is never made a child of the launcher, so
// nothing the launcher does, not even crashing, can take a session down with it.
const { screen } = require('electron')

let W = null
function win32() {
  if (W !== null) return W
  W = false
  if (process.platform !== 'win32') return W
  try {
    const koffi = require('koffi'), u = koffi.load('user32.dll')
    koffi.struct('RECT', { left: 'long', top: 'long', right: 'long', bottom: 'long' })
    koffi.proto('bool __stdcall EnumProc(intptr_t hwnd, intptr_t lParam)')
    W = {
      EnumWindows: u.func('bool __stdcall EnumWindows(EnumProc *cb, intptr_t l)'),
      IsWindow: u.func('bool __stdcall IsWindow(intptr_t h)'), IsWindowVisible: u.func('bool __stdcall IsWindowVisible(intptr_t h)'), IsIconic: u.func('bool __stdcall IsIconic(intptr_t h)'),
      Pid: u.func('uint32_t __stdcall GetWindowThreadProcessId(intptr_t h, _Out_ uint32_t *pid)'),
      GetText: u.func('int __stdcall GetWindowTextW(intptr_t h, _Out_ uint16_t *s, int n)'), GetClass: u.func('int __stdcall GetClassNameW(intptr_t h, _Out_ uint16_t *s, int n)'),
      GetWindowRect: u.func('bool __stdcall GetWindowRect(intptr_t h, _Out_ RECT *r)'), GetClientRect: u.func('bool __stdcall GetClientRect(intptr_t h, _Out_ RECT *r)'),
      GetLong: u.func('intptr_t __stdcall GetWindowLongPtrW(intptr_t h, int i)'), SetLong: u.func('intptr_t __stdcall SetWindowLongPtrW(intptr_t h, int i, intptr_t v)'),
      SetPos: u.func('bool __stdcall SetWindowPos(intptr_t h, intptr_t after, int x, int y, int w, int ht, uint32_t f)'),
      Show: u.func('bool __stdcall ShowWindowAsync(intptr_t h, int n)'), GetForeground: u.func('intptr_t __stdcall GetForegroundWindow()'), SetForeground: u.func('bool __stdcall SetForegroundWindow(intptr_t h)'),
      Post: u.func('bool __stdcall PostMessageW(intptr_t h, uint32_t m, intptr_t w, intptr_t l)')
    }
  } catch (e) { console.error('Windows calls are not available:', e.message) }
  return W
}

const NOSIZE = 1, NOMOVE = 2, NOACTIVATE = 0x10, FRAME = 0x20, ASYNC = 0x4000
const CAPTION = 0x00C00000n | 0x00040000n | 0x00080000n | 0x00020000n | 0x00010000n // title bar, borders and their buttons
const str = f => { const b = new Uint16Array(260); const n = f(b, 260); return String.fromCharCode(...b.subarray(0, n)) }
const size = h => { const r = {}; W.GetWindowRect(h, r); return { x: r.left, y: r.top, w: r.right - r.left, h: r.bottom - r.top } }
const inner = h => { const r = {}; W.GetClientRect(h, r); return { w: r.right, h: r.bottom } }
const same = (a, b, t = 2) => Math.abs(a.w - b.w) <= t && Math.abs(a.h - b.h) <= t

function list() {
  const out = []
  W.EnumWindows(h => {
    if (W.IsWindowVisible(h)) { const p = [0]; W.Pid(h, p); out.push({ h, pid: p[0] }) }
    return true
  }, 0)
  return out
}
const handles = () => new Set(win32() ? list().map(w => String(w.h)) : [])

class Seat {
  // win: the launcher's window. names: titles the game's window may carry.
  constructor(win, { pid, names, before, tell }) {
    Object.assign(this, { win, pid, names, before, tell, hwnd: null, rect: null, shown: false, own: false, tries: 0, began: Date.now() })
    this.me = Number(win.getNativeWindowHandle().readBigUInt64LE())
    this.timer = setInterval(() => this.look(), 120)
    const on = (e, f) => { win.on(e, f); (this.offs ||= []).push(() => win.off(e, f)) }
    for (const e of ['move', 'resize', 'restore', 'show']) on(e, () => this.lay())
    on('minimize', () => { if (this.hwnd && !this.own) W.Show(this.hwnd, 7) })
    on('restore', () => { if (this.hwnd && !this.own) { W.Show(this.hwnd, 4); this.lay() } })
    on('focus', () => { this.lay(); clearTimeout(this.back); this.back = setTimeout(() => { if (win.isFocused() && !this.waiting) this.focus() }, 300) })
  }
  look() {
    if (this.hwnd && !W.IsWindow(this.hwnd)) { this.hwnd = null; this.shown = false; this.began = Date.now() } // some games close one window and open another
    if (!this.hwnd) {
      const all = list().filter(w => !this.before.has(String(w.h)) && w.h !== this.me)
      const real = all.filter(w => { const s = size(w.h); return s.w >= 200 && s.h >= 150 && !/^(ConsoleWindowClass|IME|MSCTFIME UI|#32770)$/.test(str((b, n) => W.GetClass(w.h, b, n))) })
      const hit = real.find(w => w.pid === this.pid) || real.find(w => w.pid !== process.pid && (this.names.includes(str((b, n) => W.GetText(w.h, b, n))) || str((b, n) => W.GetClass(w.h, b, n)) === 'RGSS Player'))
      if (hit) this.found(hit.h); else if (!this.late && Date.now() - this.began > 25000) { this.late = true; this.tell({ kind: 'none' }) }
      return
    }
    if (this.own) return
    if (this.rect) this.watch()
    const f = W.GetForeground()
    if (f === this.hwnd && this.front !== f && this.shown && !this.waiting) W.SetPos(this.me, this.hwnd, 0, 0, 0, 0, NOSIZE | NOMOVE | NOACTIVATE) // bring the handheld along
    this.front = f
  }
  found(h) {
    this.hwnd = h
    const s = size(h), full = screen.getDisplayMatching(screen.screenToDipRect(null, { x: s.x, y: s.y, width: s.w, height: s.h })), p = screen.dipToScreenRect(null, full.bounds)
    this.style = W.GetLong(h, -16)
    if (s.w >= p.width && s.h >= p.height) { this.own = true; this.tell({ kind: 'full' }); return }
    this.fixed = str((b, n) => W.GetClass(h, b, n)) === 'RGSS Player' // draws at one size only, whatever its window does
    const c = inner(h)
    this.native = c; this.start = s
    W.SetLong(h, -16, Number(BigInt(this.style) & ~CAPTION))
    W.SetPos(h, this.me, s.x, s.y, c.w, c.h, NOACTIVATE | FRAME | ASYNC) // behind the launcher until its screen is ready
    this.say()
  }
  say() { const k = this.scale(); this.tell({ kind: 'window', fixed: this.fixed ? { w: this.native.w / k, h: this.native.h / k } : null }) }
  scale() { return screen.getDisplayMatching(this.win.getBounds()).scaleFactor }
  place(r) { this.rect = r; this.shown = true; this.tries = 0; this.lay(); this.focus() }
  goal() {
    const c = this.win.getContentBounds(), r = screen.dipToScreenRect(this.win, { x: Math.round(c.x + this.rect.x), y: Math.round(c.y + this.rect.y), width: Math.round(this.rect.w), height: Math.round(this.rect.h) })
    if (!this.fixed) return { x: r.x, y: r.y, w: r.width, h: r.height }
    return { x: Math.round(r.x + (r.width - this.native.w) / 2), y: Math.round(r.y + (r.height - this.native.h) / 2), ...this.native }
  }
  lay() {
    if (!this.hwnd || this.own || !this.rect || this.waiting || this.win.isMinimized()) return
    const g = this.goal(); W.SetPos(this.hwnd, 0, g.x, g.y, g.w, g.h, NOACTIVATE | ASYNC)
  }
  watch() {
    if (this.waiting || this.win.isMinimized() || W.IsIconic(this.hwnd)) return
    const g = this.goal(), s = size(this.hwnd)
    if (same(g, s) && Math.abs(g.x - s.x) <= 2 && Math.abs(g.y - s.y) <= 2) { this.tries = 0; return }
    const d = screen.dipToScreenRect(null, screen.getDisplayMatching(this.win.getBounds()).bounds)
    if (s.w >= d.width && s.h >= d.height && !same(g, s)) { this.own = true; this.tell({ kind: 'full' }); return } // the game went to full screen by itself
    if (!same(g, s) && (this.fixed || ++this.tries > 5)) { // it chose a size of its own, so the handheld fits round it
      const bars = BigInt(W.GetLong(this.hwnd, -16)) & 0x00C00000n
      if (bars) W.SetLong(this.hwnd, -16, Number(BigInt(W.GetLong(this.hwnd, -16)) & ~CAPTION))
      const c = inner(this.hwnd); this.fixed = true; this.native = c; this.tries = 0
      W.SetPos(this.hwnd, 0, 0, 0, c.w, c.h, NOMOVE | NOACTIVATE | FRAME | ASYNC); this.say(); return
    }
    this.lay()
  }
  // While the launcher asks something, the game steps behind it.
  wait(on) {
    this.waiting = on
    if (!this.hwnd || this.own) return
    if (on) { W.SetPos(this.hwnd, this.me, 0, 0, 0, 0, NOSIZE | NOMOVE | NOACTIVATE | ASYNC); this.win.focus() } else { this.lay(); this.focus() }
  }
  focus() { if (this.hwnd) W.SetForeground(this.hwnd) }
  close() { if (this.hwnd) W.Post(this.hwnd, 0x10, 0, 0) }
  end(keep) { // keep: the game goes on without the handheld, so give it its frame back
    clearInterval(this.timer); clearTimeout(this.back); for (const f of this.offs || []) f()
    if (keep && this.hwnd && !this.own && W.IsWindow(this.hwnd)) { W.SetLong(this.hwnd, -16, this.style); W.SetPos(this.hwnd, 0, Math.max(0, this.start.x), Math.max(0, this.start.y), this.start.w, this.start.h, FRAME | ASYNC); W.Show(this.hwnd, 4) }
  }
  report() { return { hwnd: !!this.hwnd, own: this.own, fixed: this.fixed, goal: this.rect && this.hwnd ? this.goal() : null, now: this.hwnd ? size(this.hwnd) : null, front: W.GetForeground() === this.hwnd } }
}

module.exports = { Seat, handles, ready: () => !!win32() }
