'use strict'
// Trading: two handhelds joined by a link cable, one save in each.
let L = null // { a, b, phase, done }
const sideOf = k => L[k]
const linkSave = s => s.data?.saves.find(x => x.file === s.file && !x.error)
const linkList = s => { const v = linkSave(s); return !v ? [] : s.box < 0 ? v.party : v.boxes[s.box]?.mons || [] }
const linkMon = s => linkList(s).find(m => m.slot === s.slot)
const monPic = m => (m?.pic ? artFor(m) : m?.egg ? '<i class="egg"></i>' : '<em>?</em>')
const trades = g => !g.missing && (!g.system || system(g).reads)
let artGame = null
function artFor(m) { // packed pictures are served by game, so say which one
  const old = V.id; V.id = artGame
  try { return art(m.pic) } finally { V.id = old }
}

const LINK = `<div class="linkup"><svg class="wire" viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden="true"><path d="M250 200 C250 0 750 0 750 200"/><path class="glint" d="M250 200 C250 0 750 0 750 200"/></svg>
  ${['a', 'b'].map(k => `<section class="gb" id="gb-${k}"><i class="plug"></i><div class="lens-row"><i class="led"></i><b id="gbt-${k}"></b></div><div class="screen"><div class="scrolls" id="gbs-${k}" data-scroll="gb${k}"></div><div class="boot"><b>Link</b><span class="load"><i></i></span></div></div>
    <div class="ctl"><i class="dpad"></i><span id="gbp-${k}"></span><i class="ab"><i></i><i></i></i></div></section>`).join('')}
  <i class="parcel one"></i><i class="parcel two"></i></div><div class="linkbar glass" id="linkBar"></div>`

async function openLink(net) {
  if (V.link) return
  const me = (game() && trades(game()) && game()) || S.games.find(g => trades(g) && g.lastPlayed) || S.games.find(trades)
  if (!me) return toast('Trading needs an RPG Maker game or a Pokémon ROM on the shelf', true)
  const others = S.games.filter(g => g.id !== me.id && trades(g))
  L = { a: { id: me.id, box: -1, slot: null }, b: { id: (others.find(g => g.lastPlayed) || others[0] || me).id, box: -1, slot: null }, phase: 'pick', plan: null, net: net === true }
  V.link = true; restRoom(); if (L.net) netStart()
  linkEl.innerHTML = LINK; parts.clear(); linkEl.hidden = false; linkEl.dataset.phase = 'off'
  render()
  const calm = Room.isCalm(), loading = Promise.all([loadLink('a'), L.net ? null : loadLink('b')])
  loading.catch(() => {})
  linkEl.getBoundingClientRect()
  if (!calm) { linkEl.dataset.phase = 'fly'; await pause(750); if (!V.link) return; linkEl.dataset.phase = 'join'; await pause(520); if (!V.link) return; linkEl.dataset.phase = 'boot'; await Promise.all([pause(750), loading.catch(() => {})]) } else await loading.catch(() => {})
  if (!V.link) return
  linkEl.dataset.phase = 'on'; drawLink()
  ;(linkEl.querySelector('.link-mon') || linkEl.querySelector('select'))?.focus({ preventScroll: true })
}
async function closeLink() {
  if (!V.link || L.busy) return
  if (L.net) netStop()
  V.link = false; Room.pause(false)
  if (!Room.isCalm()) { linkEl.dataset.phase = 'off'; await pause(600) }
  if (V.link) return
  linkEl.hidden = true; linkEl.innerHTML = ''; L = null; parts.clear(); render()
  if (V.reload) return location.reload()
  if (V.tab === 'saves') loadSaves()
  $('[data-key=linkbtn],[data-key=net]')?.focus({ preventScroll: true })
}
async function loadLink(k) {
  const s = sideOf(k), id = s.id
  s.data = null; drawLink()
  const d = await call('tradeSaves', id).catch(e => ({ saves: [], problem: e.message }))
  if (!L || sideOf(k).id !== id) return
  s.data = d
  const ok = d.saves.filter(x => !x.error), taken = L[k === 'a' ? 'b' : 'a'], free = ok.filter(x => !(taken.id === id && taken.file === x.file))
  if (!ok.some(x => x.file === s.file)) s.file = (free[0] || ok[0])?.file
  drawLink()
}

function linkScreen(k) {
  const s = sideOf(k), d = s.data, v = d && linkSave(s)
  const games = S.games.filter(trades)
  const top = `<div class="picks-row"><select data-link="game" data-side="${k}" aria-label="Game" data-key="lg${k}">${games.map(g => opt(g.id, g.title, s.id)).join('')}</select>
    ${v ? `<select data-link="file" data-side="${k}" aria-label="Save" data-key="lf${k}">${d.saves.filter(x => !x.error).map(x => opt(x.file, `${x.trainer || 'Save'} (${x.file})`, s.file)).join('')}</select>
    <select data-link="box" data-side="${k}" aria-label="Where" data-key="lb${k}">${opt('-1', 'Party', String(s.box))}${v.boxes.map(b => opt(String(b.index), `${b.name} (${b.mons.length})`, String(s.box))).join('')}</select>` : ''}</div>`
  if (!d) return top + '<p class="hint">Reading the save</p>'
  if (!v) return `${top}<p class="hint">${esc(d.problem || d.saves[0]?.error || 'This game has no saves yet. Save once in the game first.')}</p>`
  artGame = s.id
  const list = linkList(s)
  return `${top}<div class="link-grid">${list.map(m => `<button class="link-mon" data-act="linkMon" data-side="${k}" data-slot="${m.slot}" data-key="lm${k}${m.slot}" aria-pressed="${s.slot === m.slot}"><span class="frame">${monPic(m)}</span><b>${esc(m.nickname || m.name)}</b><small>${[m.level && !m.egg && `Lv. ${m.level}`, m.shiny && !m.egg && 'Shiny'].filter(Boolean).join(', ') || '&nbsp;'}</small></button>`).join('') || '<p class="hint">Nobody is in here.</p>'}</div>`
}
function linkText() {
  const a = linkMon(L.a), b = linkMon(L.b), P = L.plan
  const called = m => esc(m.nickname || m.name)
  if (L.done) return `<p><b>${esc(L.done)}</b></p><button class="red" data-act="linkAgain" data-key="la">Trade again</button><button data-act="closeLink" data-key="lc">Finish</button>`
  if (L.busy) return '<p>Trading. Keep both handhelds switched on.</p>'
  if (!a || !b) return `<p>${a || b ? 'Now choose one on the other handheld.' : 'Choose a Pokémon on each handheld.'}</p><button data-act="linkOnline" data-key="lo">Trade online instead</button><button data-act="closeLink" data-key="lc">Close</button>`
  if (!P) return '<p>Checking both games</p><button data-act="closeLink" data-key="lc">Close</button>'
  const bad = [...new Set([P.error, P.go?.reason, P.come?.reason].filter(Boolean))]
  if (bad.length) return `<p class="no">${bad.map(esc).join('. ')}.</p><button data-act="closeLink" data-key="lc">Close</button>`
  const notes = [...P.go.notes, ...P.come.notes]
  return `<p>Trade <b>${called(a)}</b> for <b>${called(b)}</b>?${notes.map(n => `<br><small>${esc(n)}.</small>`).join('')}</p><button class="red" data-act="linkGo" data-key="lgo">Trade</button><button data-act="closeLink" data-key="lc">Close</button>`
}
function drawLink() {
  if (!V.link || !L || !$('#gbs-a')) return
  if (L.net) return drawNet()
  for (const k of ['a', 'b']) {
    const s = sideOf(k), v = linkSave(s)
    setHTML($(`#gbs-${k}`), L.stageView ? `<div class="alone">${L.stageView[k]}</div>` : linkScreen(k))
    setHTML($(`#gbt-${k}`), esc(S.games.find(g => g.id === s.id)?.title || '')); setHTML($(`#gbp-${k}`), v ? esc(v.trainer || '') : '')
  }
  setHTML($('#linkBar'), linkText())
}
const at = s => ({ id: s.id, file: s.file, box: s.box, slot: s.slot })
async function replan() {
  if (L.net) return offerMine()
  L.plan = null; drawLink()
  if (!linkMon(L.a) || !linkMon(L.b)) return
  const mark = L.mark = {}
  const r = await shelf.call('tradePlan', at(L.a), at(L.b))
  if (L?.mark === mark) { L.plan = r.error ? { error: r.error } : r.value; drawLink() }
}
function pickLink(d) {
  if (L.busy || L.done) return
  const s = sideOf(d.side); s.slot = s.slot === Number(d.slot) ? null : Number(d.slot)
  return replan()
}
function changeLink(t) {
  const s = sideOf(t.dataset.side)
  if (L.busy || L.done) { parts.delete('gbs-a'); return drawLink() }
  s.slot = null
  if (t.dataset.link === 'game') { s.id = t.value; s.file = null; s.box = -1; loadLink(t.dataset.side) }
  if (t.dataset.link === 'file') { s.file = t.value; s.box = -1 }
  if (t.dataset.link === 'box') s.box = Number(t.value)
  replan()
}
const big = (m, id) => { artGame = id; return `<span class="frame">${monPic(m)}</span><b>${esc(m.nickname || m.name)}</b>` }
async function doTrade() {
  if (L.busy || L.done) return
  const a = linkMon(L.a), b = linkMon(L.b), sa = { ...L.a }, sb = { ...L.b }
  L.busy = true; drawLink()
  let r
  try { r = await call('tradeDo', at(L.a), at(L.b)) } catch { L.busy = false; await Promise.all([loadLink('a'), loadLink('b')]); return replan() }
  const calm = Room.isCalm(), step = async (phase, ms) => { linkEl.dataset.phase = phase; if (!calm) await pause(ms) }
  L.stageView = { a: big(a, sa.id), b: big(b, sb.id) }; drawLink()
  await step('ready', 900); await step('ball', 700); await step('send', 1700)
  // Reading the saves again shows exactly what each game will find.
  const fresh = await Promise.all([call('tradeSaves', sa.id), call('tradeSaves', sb.id)]).catch(() => null)
  if (fresh) { L.a.data = fresh[0]; L.b.data = fresh[1] }
  const na = linkMon(L.a) || b, nb = linkMon(L.b) || a
  const evolved = r.toA.evolvedFrom || r.toB.evolvedFrom
  L.stageView = { a: big(evolved && r.toA.evolvedFrom ? b : na, fresh ? sa.id : sb.id), b: big(r.toB.evolvedFrom ? a : nb, fresh ? sb.id : sa.id) }
  if (r.toA.evolvedFrom) L.stageView.a = big({ ...b, nickname: null }, sb.id)
  if (r.toB.evolvedFrom) L.stageView.b = big({ ...a, nickname: null }, sa.id)
  drawLink(); await step('land', 900)
  if (evolved) {
    linkEl.dataset.evo = `${r.toA.evolvedFrom ? 'a' : ''}${r.toB.evolvedFrom ? 'b' : ''}`
    await step('evolve', 1500)
    L.stageView = { a: big(na, sa.id), b: big(nb, sb.id) }; drawLink(); await step('evolved', 1000)
  }
  delete linkEl.dataset.evo
  const name = m => (m.nickname || m.name), title = id => S.games.find(g => g.id === id)?.title || 'the other game'
  const grew = [r.toA, r.toB].filter(x => x.evolvedFrom).map(x => `${x.evolvedFrom} evolved into ${x.name}`)
  L.done = `${name(a)} is now in ${title(sb.id)}, and ${name(b)} is in ${title(sa.id)}.${grew.length ? ` ${grew.join(', and ')}!` : ''}`
  L.busy = false; linkEl.dataset.phase = 'on'; drawLink()
  linkEl.querySelector('[data-act=linkAgain]')?.focus({ preventScroll: true })
}
function linkAgain() { Object.assign(L, { done: null, stageView: null, plan: null }); L.a.slot = L.b.slot = null; if (L.net) offerMine(); drawLink() }
