'use strict'
// Trading with another launcher: friends, rooms, and the exchange itself.
// N lives as long as the app does; L (in trade.js) only while the handhelds are out.
const N = { me: null, friends: [], lines: new Map(), here: new Map(), draft: {}, pending: null, room: null, note: '' }
// One trade with one player. `line` carries messages, `them` is what they last told us.
let X = null
const clip = (s, n = 24) => String(s ?? '').replace(/[\p{C}<>]/gu, '').trim().slice(0, n)
const myName = () => S.settings.playerName || 'A trainer'
const friendOf = code => N.friends.find(f => f.code === code)
const theirName = () => friendOf(X?.line.user)?.name || X?.name || 'The other player'
const redraw = () => { if (V.link && L?.net) drawLink() }
const tell = (line, m) => line.send(m).catch(() => {})
const PROBLEMS = {
  'relay-failed': 'The meeting points can\'t be reached. Check your internet connection.',
  'room-full': 'That room already has two players in it.',
  'peer-connect-failed': 'The other player was found, but the two computers couldn\'t reach each other. A strict network or VPN on either side is the usual cause.',
  'decrypt-failed': 'The other player was found, but the connection could not be made safe.'
}

async function netReady() {
  const o = await call('online'); N.friends = o.friends; N.pending = o.pending
  if (N.me) return
  const r = await Net.start(o.key, o.relays); N.me = r.code
  if (r.key !== o.key) await call('onlineKey', r.key)
}
// Keeps a line open to every friend while the screen is up (or always, if chosen).
async function friendLines() {
  const want = V.link && L?.net || S.settings.friendsOnline ? N.friends.map(f => f.code) : []
  for (const [code, l] of N.lines) if (!want.includes(code) && X?.line !== l) { N.lines.delete(code); N.here.delete(code); l.leave() }
  for (const code of want) {
    if (N.lines.has(code)) continue
    const l = {}; N.lines.set(code, l) // holds the place while the line opens
    const real = await Net.line({
      friend: code,
      onOpen: () => { N.here.set(code, 'here'); opened(real); redraw() },
      onClose: () => { N.here.delete(code); closed(real); redraw() },
      onMessage: m => heard(real, m, code)
    }).catch(() => null)
    if (N.lines.get(code) !== l) { real?.leave(); continue }
    if (real) { N.lines.set(code, real); if (real.open) opened(real) } else N.lines.delete(code)
  }
}
async function netStart() {
  N.note = ''
  try { await netReady(); redraw(); await friendLines() } catch (e) { N.note = e.message; redraw() }
}
function netStop() { endTrade(); leaveRoom(); setTimeout(() => friendLines().catch(() => {})) }
function leaveRoom() { const r = N.room; N.room = null; r?.line?.leave() }
function endTrade(quiet) {
  if (!X) return
  const x = X; X = null; clearTimeout(x.timer)
  if (!quiet && x.line.open) tell(x.line, { t: 'bye' })
}

async function enterRoom(code) {
  leaveRoom(); N.note = ''
  const r = N.room = { code }
  redraw()
  const line = await Net.line({
    code,
    onOpen: () => { opened(line); begin(line); redraw() },
    onClose: () => { closed(line); redraw() },
    onMessage: m => heard(line, m),
    onProblem: c => { if (N.room === r && !X && PROBLEMS[c]) { N.note = PROBLEMS[c]; redraw() } }
  }).catch(e => { N.note = e.message; return null })
  if (N.room !== r) return line?.leave()
  if (!line) { N.room = null; return redraw() }
  r.line = line; if (line.open && !X) { opened(line); begin(line) }
  redraw()
}

// Both sides say who they are, and settle any trade that was cut off last time.
function opened(line) {
  if (!line) return
  tell(line, { t: 'hello', name: myName() })
  if (N.pending?.who === line.user) tell(line, { t: 'asking', tid: N.pending.tid })
}
function closed(line) {
  if (X?.line !== line) return
  const cut = L?.busy && X.deal?.stored && !X.deal.lead
  if (cut) { N.note = `The connection dropped at the last moment. Please don't play this game until you've met ${theirName()} here again: the trade will then finish, or be called off, by itself.`; call('online').then(o => { N.pending = o.pending; redraw() }).catch(() => {}) }
  else {
    if (L?.busy && X.deal?.tid && !X.deal.sure) call('netDrop', X.deal.tid).catch(() => {})
    N.note = `${theirName()} has left.`
  }
  const sure = X.deal?.sure
  clearTimeout(X.timer); X = null
  if (L && !L.stageView && !(sure)) L.busy = false
}
function begin(line) {
  if (X?.line === line || !L?.net) return
  endTrade(); X = { line, name: '', n: 0, mine: null, theirs: null, view: null, verdict: null, fits: null, ready: false, theyReady: null }
  L.done = null; L.a.slot = null; N.note = ''
  if (line.hello) X.name = line.hello
  offerMine()
}

async function heard(line, m, friend) {
  if (!line) return
  if (m.t === 'hello') { line.hello = clip(m.name); if (X?.line === line) X.name = line.hello; return redraw() }
  if (m.t === 'asking' && /^[0-9a-f]{32}$/.test(m.tid)) return tell(line, { t: 'answer', tid: m.tid, done: await call('netDone', m.tid) })
  if (m.t === 'answer' && N.pending && m.tid === N.pending.tid && line.user === N.pending.who) return settle(m.done === true)
  if (friend) {
    if (m.t === 'invite') {
      if (X || L?.busy || V.page === 'playing') return tell(line, { t: 'busy' })
      N.here.set(friend, 'asks')
      if (!(V.link && L?.net)) toast(`${friendOf(friend)?.name || 'A friend'} wants to trade. Open Trade online to answer`)
      return redraw()
    }
    if (m.t === 'accept' && N.here.get(friend) === 'asked') { N.here.set(friend, 'here'); leaveRoom(); begin(line); return redraw() }
    if (m.t === 'busy' || m.t === 'no') { N.here.set(friend, 'here'); N.note = `${friendOf(friend)?.name || 'Your friend'} ${m.t === 'busy' ? 'is busy' : 'can\'t trade right now'}.`; return redraw() }
  }
  if (X?.line !== line) return
  if (m.t === 'bye') { closed(line); if (friend) N.here.set(friend, 'here'); return redraw() }
  if (m.t === 'befriend') { X.befriend = true; return redraw() }
  if (m.t === 'offer') {
    if (L.busy) return
    X.theirs = Number.isInteger(m.n) ? { n: m.n, wire: m.wire && typeof m.wire === 'object' ? m.wire : null, title: clip(m.title, 60) } : null
    X.view = null; X.fits = null; X.ready = false; X.theyReady = null
    redraw(); return consider()
  }
  if (m.t === 'verdict' && m.n === X.n) { X.verdict = { ok: m.ok === true, reason: clip(m.reason, 200), notes: (Array.isArray(m.notes) ? m.notes : []).slice(0, 4).map(n => clip(n, 200)) }; return redraw() }
  if (m.t === 'ready') { X.theyReady = [m.theirs, m.mine]; redraw(); return maybeGo() }
  if (m.t === 'wait') { X.theyReady = null; return redraw() }
  deal(m).catch(e => failDeal(e.message))
}

// ---- choosing -------------------------------------------------------------------

async function offerMine() {
  if (!X || L.busy) return redraw()
  const x = X, n = ++x.n, side = at(L.a), mon = linkMon(L.a)
  Object.assign(x, { mine: null, verdict: null, fits: null, ready: false, theyReady: null, problem: '' }); redraw()
  const title = S.games.find(g => g.id === side.id)?.title || ''
  if (!mon) { await tell(x.line, { t: 'offer', n, wire: null, title }); return consider() }
  const r = await shelf.call('netOffer', side)
  if (X !== x || x.n !== n) return
  if (r.error) { x.problem = r.error; await tell(x.line, { t: 'offer', n, wire: null, title }); return redraw() }
  x.mine = { side, ...r.value }
  await tell(x.line, { t: 'offer', n, wire: r.value.wire, title })
  consider()
}
// Looks at their Pokemon with this game's data, and says whether it can come in.
async function consider() {
  const x = X, t = x?.theirs, n = x?.n
  if (!t?.wire) return redraw()
  const id = L.a.id, view = await shelf.call('netView', id, t.wire)
  if (X !== x || x.theirs !== t || L.a.id !== id) return
  x.view = view.error ? { name: 'Unknown', problem: view.error } : view.value; x.viewGame = id; redraw()
  if (!x.mine) return
  const j = await shelf.call('netJudge', x.mine.side, t.wire)
  if (X !== x || x.theirs !== t || x.n !== n) return
  x.fits = j.error ? { ok: false, reason: j.error } : j.value
  tell(x.line, { t: 'verdict', n: t.n, ok: x.fits.ok, reason: x.fits.reason || '', notes: x.fits.notes || [] })
  redraw()
}

// ---- the exchange -----------------------------------------------------------------
// The player with the lower code leads. Both launchers first work out and store
// their new save. The leader then replaces its own and says so, and only then does
// the other. If the line drops in between, the stored save waits, and the leader's
// answer the next time the two meet decides what happens to it.

const agreed = () => X?.ready && X.theyReady && X.mine && X.theirs?.wire && X.fits?.ok && X.verdict?.ok && X.theyReady[0] === X.n && X.theyReady[1] === X.theirs.n
function sayReady() {
  if (!X || L.busy || !X.fits?.ok || !X.verdict?.ok) return
  X.ready = true; tell(X.line, { t: 'ready', mine: X.n, theirs: X.theirs.n }); redraw(); return maybeGo()
}
async function maybeGo() {
  if (!agreed() || L.busy) return
  L.busy = true
  const lead = N.me < X.line.user
  X.deal = { lead, tid: null }; X.timer = setTimeout(() => failDeal('The other player took too long to answer'), 30000)
  redraw()
  if (!lead) return
  X.deal.tid = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('')
  try { if (await prepare()) tell(X.line, { t: 'prepare', tid: X.deal.tid, mine: X.n, theirs: X.theirs.n }) } catch (e) { failDeal(e.message) }
}
async function prepare() {
  const x = X, d = x.deal, r = await shelf.call('netPrepare', d.tid, x.mine.side, x.mine.stamp, x.theirs.wire, x.line.user, theirName())
  if (r.error) throw new Error(r.error)
  if (X !== x || x.deal !== d) { await call('netDrop', d.tid); return false } // called off meanwhile
  return d.stored = true
}
async function commitDeal(tid) { const r = await shelf.call('netCommit', tid); if (r.error) throw new Error(r.error); return r.value }
async function deal(m) {
  const x = X, d = x.deal, who = theirName()
  if (!d || !L.busy) { // they started before this side saw both agree
    if (m.t === 'prepare') tell(X.line, { t: 'fail', tid: m.tid, why: 'The other player changed their mind' })
    return
  }
  if (m.t === 'prepare' && !d.lead && !d.tid && /^[0-9a-f]{32}$/.test(m.tid) && m.mine === X.theirs.n && m.theirs === X.n) {
    d.tid = m.tid; if (await prepare()) tell(x.line, { t: 'prepared', tid: d.tid })
    return
  }
  if (m.tid !== d.tid) return
  if (m.t === 'prepared' && d.lead && d.stored && !d.sure) {
    d.sure = true; clearTimeout(x.timer); const say = await commitDeal(d.tid)
    await tell(x.line, { t: 'done', tid: d.tid }); return finish(say, x, who)
  }
  if (m.t === 'done' && !d.lead && d.stored) { d.sure = true; clearTimeout(x.timer); return finish(await commitDeal(d.tid), x, who) }
  if (m.t === 'fail') failDeal(clip(m.why, 200) || 'The trade was called off', true)
}
function failDeal(why, theirs) {
  if (!X?.deal || L.stageView) return
  const { tid, lead, stored } = X.deal; clearTimeout(X.timer)
  if (!lead && stored && !theirs) { // only the leader knows how this ended
    N.note = `${why}. Please don't play this game until you've met ${theirName()} here again: the trade will then finish, or be called off, by itself.`
    call('online').then(o => { N.pending = o.pending; redraw() }).catch(() => {}); L.busy = false; endTrade(); return redraw()
  }
  if (tid) call('netDrop', tid).catch(() => {})
  if (!theirs) tell(X.line, { t: 'fail', tid, why })
  X.deal = null; X.ready = false; X.theyReady = null; L.busy = false; N.note = `Nothing was traded. ${why}.`; redraw()
}
async function settle(done) {
  const p = N.pending; N.pending = null
  if (!done) { await call('netDrop', p.tid); N.note = 'The trade that was cut off last time was called off. Nothing changed.'; return redraw() }
  const r = await shelf.call('netCommit', p.tid)
  if (r.error) { N.pending = p; N.note = `The trade that was cut off could not be finished. ${r.error}.` } else { N.note = `The trade that was cut off is now finished: ${r.value.name} is in ${p.title}.`; if (L) loadLink('a') }
  redraw()
}

async function finish(say, x, who) {
  const mine = linkMon(L.a), theirs = x.view, id = L.a.id, calm = Room.isCalm()
  const step = async (phase, ms) => { linkEl.dataset.phase = phase; if (!calm) await pause(ms) }
  const seen = big(theirs, id)
  L.stageView = { a: big(mine, id), b: seen }; redraw()
  await step('ready', 900); await step('ball', 700); await step('send', 1700)
  const fresh = await call('tradeSaves', id).catch(() => null)
  if (fresh) L.a.data = fresh
  const got = linkMon(L.a) || theirs
  L.stageView = { a: say.evolvedFrom ? seen : big(got, id), b: big(mine, id) }; redraw(); await step('land', 900)
  if (say.evolvedFrom) { linkEl.dataset.evo = 'a'; await step('evolve', 1500); L.stageView.a = big(got, id); redraw(); await step('evolved', 1000); delete linkEl.dataset.evo }
  L.done = `${got.nickname || got.name} is now in ${S.games.find(g => g.id === id)?.title}, and ${who} has your ${mine.nickname || mine.name}.${say.evolvedFrom ? ` ${say.evolvedFrom} evolved into ${say.name}!` : ''}`
  L.busy = false; linkEl.dataset.phase = 'on'; L.a.slot = null
  if (X === x) Object.assign(x, { deal: null, ready: false, theyReady: null, theirs: null, view: null, mine: null, fits: null, verdict: null })
  redraw()
}

// ---- what the two screens show ------------------------------------------------------

const copyBtn = (text, key) => `<button data-act="netCopy" data-text="${esc(text)}" data-key="${key}">Copy</button>`
function meScreen() {
  return `<h3>You</h3><label>Name others see<input data-net="name" data-key="nn" maxlength="24" placeholder="A trainer"></label>
    <p class="cap">Your friend code</p><div class="coderow"><code class="long">${esc(N.me || 'Getting ready')}</code>${N.me ? copyBtn(N.me, 'cm') : ''}</div>
    <label class="check"><input type="checkbox" data-net="stay" data-key="ns" ${S.settings.friendsOnline ? 'checked' : ''}> Let friends reach me while the launcher is open</label>
    <h3>Trade room</h3><p>Open a room and send the code to someone, or type the code they sent you.</p>
    <div class="coderow"><button class="red" data-act="netOpen" data-key="no" ${N.me ? '' : 'disabled'}>Open a room</button></div>
    <div class="coderow"><input data-net="code" data-key="nc" aria-label="Room code" placeholder="Room code" maxlength="16"><button data-act="netJoin" data-key="nj" ${N.me ? '' : 'disabled'}>Join</button></div>`
}
function friendScreen() {
  const rowOf = f => {
    const st = N.here.get(f.code), says = { here: 'Here now', asks: 'Wants to trade', asked: 'Asked, waiting for an answer' }[st] || 'Not here'
    return `<li><i class="dot ${st ? 'on' : ''}"></i><span><b>${esc(f.name)}</b><small>${says}</small></span>${st === 'asks' ? `<button class="red" data-act="netYes" data-code="${f.code}" data-key="fy${f.code}">Trade</button><button data-act="netNo" data-code="${f.code}" data-key="fn${f.code}">Not now</button>`
      : st === 'here' ? `<button class="red" data-act="netAsk" data-code="${f.code}" data-key="fa${f.code}">Trade</button>` : ''}<button data-act="netForget" data-code="${f.code}" data-key="fx${f.code}" aria-label="Remove ${esc(f.name)}">Remove</button></li>`
  }
  return `<h3>Friends</h3>${N.friends.length ? `<ul class="pals">${N.friends.map(rowOf).join('')}</ul>` : '<p>Nobody yet. Add each other\'s friend code, or add someone after meeting them in a room.</p>'}
    <h3>Add a friend</h3><label>Their friend code<input data-net="pal" data-key="np" maxlength="30"></label><label>Name<input data-net="palName" data-key="npn" maxlength="24"></label>
    <div class="coderow"><button data-act="netAdd" data-key="na">Add friend</button></div><p class="cap">They need to add your code too. You see each other when you both have this screen open.</p>`
}
function theirScreen() {
  if (!X) return `<div class="alone"><b>Waiting</b><p>Send this code to the other player.</p><code>${esc(Net.showCode(N.room.code))}</code>${copyBtn(Net.showCode(N.room.code), 'cr')}</div>`
  const f = friendOf(X.line.user), add = f ? '' : `<button data-act="netPal" data-key="npal">${X.befriend ? `${esc(theirName())} added you. Add them back` : 'Add as a friend'}</button>`
  const v = X.view
  return `<div class="alone">${v ? big(v, X.viewGame) + `<p>${[v.level && !v.egg && `Lv. ${v.level}`, v.shiny && !v.egg && 'Shiny', v.item && 'Holding an item'].filter(Boolean).join(', ')}</p>` : `<b>${esc(theirName())}</b><p>${X.theirs?.wire ? 'Looking at their Pokémon' : 'is choosing a Pokémon'}</p>`}${add}</div>`
}
function netText() {
  const close = '<button data-act="closeLink" data-key="lc">Close</button>', leave = '<button data-act="netLeave" data-key="nl">Leave</button>', note = N.note ? `<p class="no">${esc(N.note)}</p>` : ''
  if (L.done) return `<p><b>${esc(L.done)}</b></p>${X ? '<button class="red" data-act="linkAgain" data-key="la">Trade again</button>' : ''}<button data-act="netLeave" data-key="nl">Finish</button>`
  if (L.busy) return '<p>Trading. Keep both handhelds switched on.</p>'
  if (!X && N.room) return `${note || '<p>Waiting for the other player. This can take up to a minute.</p>'}${leave}`
  if (!X) return `${N.pending ? `<p class="no">A trade with ${esc(N.pending.name || 'another player')} was cut off. Meet them here again before you play ${esc(N.pending.title)}.</p><button data-act="netGiveUp" data-key="ng">Call it off</button>` : note || '<p><small>Players find each other through free public meeting points, which can see your internet address but not what you trade. The other player\'s computer sees your address too.</small></p>'}${close}`
  const mine = linkMon(L.a), who = esc(theirName())
  if (X.problem) return `<p class="no">${esc(X.problem)}.</p>${leave}`
  if (!mine) return `${note}<p>Choose the Pokémon you want to give ${who}.</p>${leave}`
  if (!X.theirs?.wire) return `${note}<p>Waiting for ${who} to choose.</p>${leave}`
  if (!X.fits || !X.verdict) return `<p>Checking both games</p>${leave}`
  const bad = [...new Set([X.fits.reason, X.verdict.reason].filter(Boolean))]
  if (!X.fits.ok || !X.verdict.ok) return `<p class="no">${bad.map(esc).join('. ') || 'This trade isn\'t possible'}.</p>${leave}`
  const notes = [...X.verdict.notes, ...(X.fits.notes || [])]
  return `${note}<p>Trade <b>${esc(mine.nickname || mine.name)}</b> for <b>${esc(X.view.nickname || X.view.name)}</b>?${X.ready ? `<br><small>Waiting for ${who} to agree.</small>` : X.theyReady ? `<br><small>${who} agrees.</small>` : ''}${notes.map(n => `<br><small>${esc(n)}.</small>`).join('')}</p>
    ${X.ready ? '<button data-act="netWait" data-key="nw">Not yet</button>' : '<button class="red" data-act="netReady" data-key="lgo">Trade</button>'}${leave}`
}
function drawNet() {
  const lobby = !X && !N.room && !L.stageView
  linkEl.classList.toggle('apart', !X && !L.stageView)
  const show = L.stageView ? { a: `<div class="alone">${L.stageView.a}</div>`, b: `<div class="alone">${L.stageView.b}</div>` } : lobby ? { a: `<div class="desk">${meScreen()}</div>`, b: `<div class="desk">${friendScreen()}</div>` } : { a: linkScreen('a'), b: theirScreen() }
  for (const k of ['a', 'b']) setHTML($(`#gbs-${k}`), show[k])
  setHTML($('#gbt-a'), lobby ? 'Trade online' : esc(S.games.find(g => g.id === L.a.id)?.title || '')); setHTML($('#gbt-b'), lobby ? 'Friends' : esc(X?.theirs?.title || 'Trade room'))
  setHTML($('#gbp-a'), lobby ? '' : esc(linkSave(L.a)?.trainer || '')); setHTML($('#gbp-b'), X ? esc(theirName()) : '')
  setHTML($('#linkBar'), netText())
  if (!('name' in N.draft)) N.draft.name = S.settings.playerName
  for (const i of linkEl.querySelectorAll('input[data-net]:not([type=checkbox])')) { const v = N.draft[i.dataset.net] || ''; if (i.value !== v) i.value = v }
}

const netActs = {
  async netCopy(d) { try { await navigator.clipboard.writeText(d.text); toast('Copied') } catch { toast('The code couldn\'t be copied. Select it and copy it yourself', true) } },
  netOpen: () => enterRoom(Net.newCode()),
  netJoin() { const c = Net.readCode(N.draft.code || ''); if (!c) return toast('A room code has 10 letters and numbers', true); N.draft.code = ''; return enterRoom(c) },
  netLeave() { if (L.busy) return; endTrade(); leaveRoom(); N.note = ''; Object.assign(L, { done: null, stageView: null }); L.a.slot = null; redraw() },
  async netAdd() {
    const c = Net.readFriend(N.draft.pal || '')
    if (!c) return toast('A friend code has 22 letters and numbers', true)
    if (c === N.me) return toast('That is your own code', true)
    N.friends = await call('friendAdd', c, N.draft.palName || ''); N.draft.pal = N.draft.palName = ''; redraw(); await friendLines()
  },
  async netPal() { if (!X) return; N.friends = await call('friendAdd', X.line.user, X.name); tell(X.line, { t: 'befriend' }); redraw(); toast('Added to your friends'); await friendLines() },
  async netForget(d) { if (!await ask('Remove friend?', `${friendOf(d.code)?.name} will no longer see when you're here.`, 'Remove')) return; N.friends = await call('friendDrop', d.code); redraw(); await friendLines() },
  async netAsk(d) { const l = N.lines.get(d.code); if (!l?.open) return; N.here.set(d.code, 'asked'); N.note = ''; redraw(); await tell(l, { t: 'invite' }) },
  async netYes(d) { const l = N.lines.get(d.code); if (!l?.open) return; N.here.set(d.code, 'here'); leaveRoom(); await tell(l, { t: 'accept' }); begin(l); redraw() },
  netNo(d) { const l = N.lines.get(d.code); N.here.set(d.code, 'here'); if (l?.open) tell(l, { t: 'no' }); redraw() },
  netReady: () => sayReady(),
  netWait() { if (!X || L.busy) return; X.ready = false; tell(X.line, { t: 'wait' }); redraw() },
  async netGiveUp() {
    if (!await ask('Call off the trade?', 'If the other player\'s side already finished, they keep your Pokémon and you keep it too, and theirs is lost to you. Meeting them again is safer.', 'Call it off')) return
    await call('netDrop', N.pending.tid); N.pending = null; N.note = ''; redraw()
  }
}
function netInput(t) { N.draft[t.dataset.net] = t.value }
async function netChange(t) {
  if (t.dataset.net === 'name') await call('settings', { playerName: t.value })
  if (t.dataset.net === 'stay') await call('settings', { friendsOnline: t.checked })
}
