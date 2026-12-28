'use strict'
// The badge box. Every game has its own family of badges: the outline, colors, edge
// and small charm come from the game itself, and each badge has its own picture.

const seedOf = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0; return h }
const tri = x => Math.abs(((x % 1) + 1) % 1 * 2 - 1)
const sided = (n, t, turn = 0) => { const a = Math.PI / n, q = (((t + turn) % (2 * a)) + 2 * a) % (2 * a) - a; return Math.cos(a) / Math.cos(q) }
const OUTLINES = [ // how far the edge is from the middle, all the way round
  () => 0.94, t => 0.92 + 0.045 * Math.cos(t * 10), t => (sided(6, t, 0) * 0.86 + 0.94 * 0.14) * 1.03, t => sided(8, t, Math.PI / 8) * 0.8 + 0.18,
  t => 0.84 + 0.13 * tri(t / Math.PI / 2 * 12), t => 0.83 + 0.15 * Math.abs(Math.cos(t * 2.5 + Math.PI / 4)), t => 0.87 + 0.075 * Math.tanh(4 * Math.cos(t * 9)), t => (sided(5, t, Math.PI) * 0.72 + 0.27) * 1.03,
  t => (sided(4, t, 0) * 0.62 + 0.4) * 0.98, t => 0.8 + 0.17 * Math.abs(Math.cos(t * 4)) ** 0.6
]
const ring = (f, k) => { let d = ''; for (let i = 0; i < 144; i++) { const t = i / 144 * Math.PI * 2, r = f(t) * k; d += `${i ? 'L' : 'M'}${(Math.sin(t) * r).toFixed(2)} ${(-Math.cos(t) * r).toFixed(2)}` } return d + 'Z' }
const METAL = [['#f0c39a', '#b0703c', '#6d3d1b'], ['#ffffff', '#b4bdc9', '#6b7482'], ['#fff3b8', '#e2ad35', '#8a5a10'], ['#e8fbff', '#9fd8e8', '#5a6fc0']]
// The charm is chosen by a word in the game's title, or else by its name as a whole.
const CHARMS = { flame: 'M0-9C6-3 8 1 5 6 3 9-3 9-5 6-7 2-4 0-3-4-1-2 0-1 1-2 2-4 1-6 0-9Z', drop: 'M0-9C4-3 7 1 7 4 7 8 4 10 0 10S-7 8-7 4C-7 1-4-3 0-9Z', moon: 'M3-9A9 9 0 1 0 9 4 7.5 7.5 0 0 1 3-9Z', leaf: 'M-7 8C-9-4 0-9 9-9 9 1 4 9-5 6L-7 8Z', star: 'M0-10L3-3 10-3 4 2 6 9 0 5-6 9-4 2-10-3-3-3Z', bolt: 'M2-10L-6 2-1 2-3 10 6-3 1-3Z', gem: 'M-5-7L5-7 9-1 0 9-9-1Z', sun: 'M0-10L2-5 7-7 5-2 10 0 5 2 7 7 2 5 0 10-2 5-7 7-5 2-10 0-5-2-7-7-2-5Z', snow: 'M-1-10H1V-2L8-6 9-4 2 0 9 4 8 6 1 2V10H-1V2L-8 6-9 4-2 0-9-4-8-6-1-2Z', wing: 'M-9 6C-9-4-2-9 9-9 8-5 5-3 2-2 5-2 6-1 6 0 4 3 1 3-1 3 1 4 1 5 1 6-3 8-6 8-9 6Z' }
const CHARM_WORDS = [['flame', /fire|flame|ember|ash|cinder|blaze|burn|red|ruby|lava|volcan|infern|scarlet|phoenix/i], ['drop', /water|sea|ocean|tide|rain|blue|sapphire|aqua|harbou?r|wave|island|isle|river/i], ['moon', /moon|night|dark|shadow|eclipse|dream|lunar|void/i], ['leaf', /leaf|green|forest|moss|wood|garden|emerald|briar|nature|jungle|bloom/i], ['bolt', /thunder|bolt|storm|electric|yellow|volt|spark/i], ['gem', /crystal|gem|diamond|pearl|platinum|jewel|quartz|opal|splice|fusion|infinite/i], ['sun', /sun|light|gold|dawn|day|solar|radian/i], ['snow', /snow|ice|frost|winter|silver|white|glaci/i], ['wing', /sky|wing|wind|feather|air|heaven|angel|flight/i], ['star', /star|cosm|galax|space|nova/i]]
const GLYPHS = {
  boot: '<path d="M-12-20H4V2L18 7C23 9 23 14 22 18H-12Z"/><path d="M-14 20H24V25H-14Z" opacity=".65"/>', clock: '<circle r="21" fill="none" stroke-width="5"/><path d="M0-13V1L10 8" fill="none" stroke-width="5"/>', heart: '<path d="M0 20C-34-4-20-24-8-20-3-18 0-13 0-10 0-13 3-18 8-20 20-24 34-4 0 20Z"/>', crown: '<path d="M-23 14L-26-14-11 0 0-21 11 0 26-14 23 14Z"/><path d="M-23 17H23V23H-23Z" opacity=".7"/>',
  ball: '<path d="M-22-3A22 22 0 0 1 22-3H9A9 9 0 0 0-9-3Z"/><path d="M-22 3A22 22 0 0 0 22 3H9A9 9 0 0 1-9 3Z" opacity=".72"/><circle r="5"/>', eye: '<path d="M-26 0C-14-19 14-19 26 0 14 19-14 19-26 0ZM0-11A11 11 0 1 0 0 11 11 11 0 0 0 0-11Z" fill-rule="evenodd"/><circle r="5.5"/>', fuse: '<path d="M-7-17A17 17 0 1 0-7 17 17 17 0 0 0-7-17Z" opacity=".75"/><path d="M8-17A17 17 0 1 1 8 17 17 17 0 0 1 8-17Z" opacity=".75"/>',
  team: [[-15, -9], [0, -9], [15, -9], [-15, 9], [0, 9], [15, 9]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6.4"/>`).join(''), up: '<path d="M0-24L20-4H9V6H-9V-4H-20Z"/><path d="M-9 11H9V17H-9ZM-9 21H9V25H-9Z" opacity=".7"/>', coin: '<circle r="21" fill="none" stroke-width="4.5"/><path d="M7-8C4-12-7-12-7-5S8-1 8 6-5 13-8 8M0-15V15" fill="none" stroke-width="4"/>', spark: '<path d="M0-25C3-7 7-3 25 0 7 3 3 7 0 25-3 7-7 3-25 0-7-3-3-7 0-25Z"/><path d="M17-23L19-17 25-15 19-13 17-7 15-13 9-15 15-17Z" opacity=".8"/>', trade: '<path d="M-24-7H8V-17L25-4 8 9V0H-24Z" transform="translate(0-5)"/><path d="M24 9H-8V-1L-25 12-8 25V16H24Z" transform="translate(0 1)" opacity=".72"/>',
  town: '<path d="M-23 4L-9-9 5 4V20H-23Z"/><path d="M-3-8L10-21 25-7V20H9V3Z" opacity=".75"/><path d="M-13 9H-5V20H-13Z" fill="#0004"/>', cave: '<path d="M-26 20C-24-6-13-22 1-22S24-5 26 20H12C12 6 7-3 0-3S-12 6-12 20Z"/>', forest: '<path d="M-10-20L3 0H-4L5 13H-7V21H-13V13H-25L-16 0H-23Z"/><path d="M12-14L23 3H18L26 15H15V21H9V15H6L1 3H4Z" opacity=".72"/>', tower: '<path d="M-14-23H-8V-17H-3V-23H3V-17H8V-23H14V-9H10V21H-10V-9H-14Z"/><path d="M-4 8H4V21H-4Z" fill="#0004"/>', sea: '<path d="M-26-8C-19-17-13-17-6-8S7 1 13-8 22-15 26-9V0C20-7 17-7 13-1S0 8-6-1-19-8-26 1Z"/><path d="M-26 11C-19 2-13 2-6 11S7 20 13 11 22 4 26 10V19C20 12 17 12 13 18S0 27-6 18-19 11-26 20Z" opacity=".7"/>', peak: '<path d="M-27 20L-7-18 5 3 11-6 27 20Z"/><path d="M-7-18L-1-7-6-9-9-4-14-6Z" fill="#fff"/>'
}
function family(g) {
  const h = seedOf(g.iniTitle || g.title), t = tone(g), charm = CHARM_WORDS.find(([, re]) => re.test(g.title))?.[0] || Object.keys(CHARMS)[(h >>> 9) % 10]
  return { h, hue: t.h, sat: Math.max(38, Math.min(72, t.s + 18)), other: (t.h + [32, 150, 200, 320, 90][(h >>> 4) % 5]) % 360, outline: OUTLINES[h % OUTLINES.length], back: (h >>> 13) % 5, charm }
}
let badgeRun = 0
function badge(g, a, F = family(g)) {
  const n = ++badgeRun, h = seedOf(a.id + F.h), m = METAL[a.tier] || METAL[0], hue = a.tier === 3 ? F.hue : [F.hue, F.other, F.hue + 24, F.other - 26][h % 4], got = !!a.at, f = F.outline
  const back = [() => Array.from({ length: 12 }, (_, i) => `<path d="M0 0L${Math.sin(i * 0.5236) * 60} ${-Math.cos(i * 0.5236) * 60} ${Math.sin(i * 0.5236 + 0.26) * 60} ${-Math.cos(i * 0.5236 + 0.26) * 60}Z"/>`).join(''), () => [14, 26, 38].map(r => `<circle r="${r}" fill="none" stroke="#fff" stroke-width="4"/>`).join(''), () => Array.from({ length: 9 }, (_, i) => `<path d="M${-60 + i * 15}-60h7l-40 120h-7Z"/>`).join(''), () => Array.from({ length: 36 }, (_, i) => `<circle cx="${(i % 6 - 2.5) * 15}" cy="${(Math.floor(i / 6) - 2.5) * 15}" r="3"/>`).join(''), () => '<path d="M-60 0H60V60H-60Z"/>'][F.back]()
  const word = a.glyph === 'gym' ? `<text y="13" text-anchor="middle" font-size="${a.need > 9 ? 33 : 40}" font-weight="600" stroke="none">${a.need}</text><path d="M-20 22C-34 10-34-10-22-21M20 22C34 10 34-10 22-21" fill="none" stroke-width="4" stroke-dasharray="6 3.5"/>` : a.glyph === 'mon' ? (a.pic && !a.secret ? '' : '<text y="13" text-anchor="middle" font-size="42" font-weight="600" stroke="none">?</text>') : GLYPHS[a.glyph] || GLYPHS.spark
  return `<span class="badge ${got ? 'got' : ''}" data-tier="${a.tier}"><svg viewBox="-56 -57 112 119" aria-hidden="true"><defs><linearGradient id="bm${n}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${m[0]}"/><stop offset=".45" stop-color="${m[1]}"/><stop offset=".62" stop-color="${m[0]}"/><stop offset="1" stop-color="${m[2]}"/></linearGradient><radialGradient id="be${n}" cx=".36" cy=".28" r=".95"><stop offset="0" stop-color="hsl(${hue} ${F.sat}% 58%)"/><stop offset=".6" stop-color="hsl(${hue} ${F.sat}% 40%)"/><stop offset="1" stop-color="hsl(${hue} ${F.sat}% 24%)"/></radialGradient><clipPath id="bc${n}"><path d="${ring(f, 42)}"/></clipPath></defs>
  ${[6, 4.5, 3, 1.5].map((y, i) => `<path d="${ring(f, 54)}" transform="translate(0 ${y})" fill="${m[2]}" ${i ? '' : 'stroke="#0006"'}/>`).join('')}<path d="${ring(f, 54)}" fill="url(#bm${n})"/><path d="${ring(f, 45)}" fill="${m[2]}"/><path d="${ring(f, 43.4)}" fill="url(#be${n})"/>
  <g clip-path="url(#bc${n})"><g fill="#fff" opacity=".11">${back}</g></g><g fill="#0005" stroke="#0005" stroke-linecap="round" stroke-width="0" transform="translate(1.2 2.4)">${word}</g><g fill="#fffaf0" stroke="#fffaf0" stroke-linecap="round" stroke-width="0">${word}</g>
  <g transform="translate(0 ${a.tier > 1 ? 45 : 46}) scale(.82)"><circle r="12.5" fill="${m[2]}"/><circle r="11" fill="url(#bm${n})"/><path d="${CHARMS[F.charm]}" fill="hsl(${F.other} ${F.sat}% 34%)" transform="scale(.82)"/></g>
  <path d="M-34-18C-26-37 4-44 22-34 6-34-18-28-34-18Z" fill="#fff" opacity=".38"/></svg>${a.glyph === 'mon' && a.pic && !a.secret ? `<i class="inside">${art(a.pic, '')}</i>` : ''}</span>`
}

// ---- the box ------------------------------------------------------------------------

const badgesEl = document.querySelector('#badges')
let awardList = null, awardSel = null
const sides = (...k) => k.map(x => `<i class="side ${x}"></i>`).join('')
const CASE_HTML = g => { const F = family(g), t = tone(g), lid = badge(g, { id: 'lid', tier: 2, glyph: '', at: 1 }, F).replaceAll(GLYPHS.spark, `<path d="${CHARMS[F.charm]}" transform="scale(2.5)"/>`); return `<div class="case" style="--h:${t.h};--s:${t.s}%"><i class="ground"></i>
  <div class="tray">${sides('front', 'left', 'right')}<i class="lock"></i><i class="grip"></i>
    <div class="well"><i class="wall upp"></i><i class="wall lft"></i><i class="wall rgt"></i><i class="wall low"></i><div id="awardGrid" class="floor slots" data-scroll="awards"></div></div>
    <div class="well"><i class="wall upp"></i><i class="wall lft"></i><i class="wall rgt"></i><i class="wall low"></i><div class="floor told"><div id="awardInfo"></div><div id="awardFoot"></div></div></div>
    <i class="rim t"></i><i class="rim b"></i><i class="rim l"></i><i class="rim r"></i><i class="rim m"></i>${[1, 2, 3, 4].map(n => `<i class="corner c${n}"></i>`).join('')}</div>
  <div class="caselid">${sides('back', 'left', 'right')}<div class="well"><i class="wall upp"></i><i class="wall lft"></i><i class="wall rgt"></i><div class="floor lining"><div id="awardHead"></div></div></div>
    <i class="rim t"></i><i class="rim b"></i><i class="rim l"></i><i class="rim r"></i><i class="hinge one"></i><i class="hinge two"></i>
    <div class="over">${[1, 2, 3, 4].map(n => `<i class="corner c${n}"></i>`).join('')}<b>${esc(g.title)}</b>${lid}</div></div></div>` }
const hiddenAward = (g, a) => a.secret && !g.spoilers && !a.at
function drawAwards() {
  const g = game()
  if (!V.badges || !g || !awardList) return
  const got = awardList.filter(a => a.at).length, sel = awardList.find(a => a.id === awardSel) || awardList[0], F = family(g)
  setHTML($('#awardHead'), `<h2>${esc(g.title)}</h2><p><b>${got}</b> of ${awardList.length} badges</p>`)
  setHTML($('#awardFoot'), `<div class="gauge"><i style="width:${got / awardList.length * 100}%"></i></div><button data-act="closeBadges" data-key="cbx">Close</button>`)
  setHTML($('#awardGrid'), awardList.map((a, i) => { const hid = hiddenAward(g, a); return `<button data-act="awardPick" data-id="${esc(a.id)}" data-key="aw${i}" class="${a.fresh ? 'fresh' : ''}" style="--i:${i}" aria-current="${a === sel}" aria-label="${esc(hid ? 'Hidden badge' : a.name)}${a.at ? ', earned' : ''}">${badge(g, { ...a, secret: hid }, F)}</button>` }).join(''))
  const hid = hiddenAward(g, sel), how = hid ? (sel.place ? 'Reach a place you have not been to yet' : 'Catch a Pokémon you have not met yet') : sel.how
  setHTML($('#awardInfo'), `<div class="tilt">${badge(g, { ...sel, secret: hid }, F)}</div><div><h2>${hid ? '???' : esc(sel.name)}</h2><p>${esc(how)}</p>${sel.at ? `<p class="when">Earned ${day(sel.at)}</p>` : sel.need > 1 ? `<div class="gauge"><i style="width:${sel.have / sel.need * 100}%"></i></div><p class="when">${sel.have.toLocaleString()} of ${sel.need.toLocaleString()}</p>` : '<p class="when">Not earned yet</p>'}</div>`)
}
async function openBadges() {
  if (V.badges) return
  const g = game()
  V.badges = true; awardList = null; awardSel = null; delete scrolls.awards; restRoom()
  const loading = call('awards', g.id).then(l => { if (V.badges && V.id === g.id) { awardList = l; awardSel = (l.find(a => a.fresh) || l.filter(a => a.at).at(-1) || l[0]).id } })
  loading.catch(() => {})
  badgesEl.innerHTML = CASE_HTML(g); for (const k of ['awardGrid', 'awardHead', 'awardInfo', 'awardFoot']) parts.delete(k)
  badgesEl.hidden = false; badgesEl.dataset.phase = 'off'; render()
  if (!Room.isCalm()) { badgesEl.getBoundingClientRect(); badgesEl.dataset.phase = 'fly'; await pause(780) }
  await loading.catch(() => {})
  if (!V.badges) return
  if (!awardList) return closeBadges()
  drawAwards(); badgesEl.dataset.phase = 'open'
  if (!Room.isCalm()) await pause(700)
  if (!V.badges) return
  badgesEl.dataset.phase = 'on'; if (awardList.some(a => a.fresh)) Room.chime()
  $('#awardGrid [aria-current=true]')?.focus({ preventScroll: true })
}
async function closeBadges() {
  if (!V.badges) return
  V.badges = false; Room.pause(false)
  if (!Room.isCalm()) { badgesEl.dataset.phase = 'fly'; await pause(560); badgesEl.dataset.phase = 'off'; await pause(480) }
  if (V.badges) return
  badgesEl.hidden = true; badgesEl.innerHTML = ''; render(); $('[data-act=openBadges]')?.focus({ preventScroll: true })
}
const badgeActs = { openBadges, closeBadges, awardPick(d) { awardSel = d.id; drawAwards() } }
badgesEl.addEventListener('pointermove', e => { // the badge you are looking at catches the light
  const t = badgesEl.querySelector('.tilt'), box = badgesEl.querySelector('.case'); if (!t || Room.isCalm()) return
  box.style.setProperty('--ry', `${(e.clientX / innerWidth - 0.5) * 9}deg`); box.style.setProperty('--rx', `${(0.5 - e.clientY / innerHeight) * 5}deg`)
  const r = t.getBoundingClientRect(); t.style.transform = `perspective(700px) rotateY(${Math.max(-26, Math.min(26, (e.clientX - r.left - r.width / 2) / 12))}deg) rotateX(${Math.max(-26, Math.min(26, (r.top + r.height / 2 - e.clientY) / 12))}deg)`
})
