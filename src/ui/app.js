'use strict'
const $ = s => document.querySelector(s)
const shelfEl = $('#shelf'), stage = $('#stage'), panel = $('#panel'), dexEl = $('#dex')
const shown = new Set() // Pokemon revealed one at a time
const app = $('#app'), dlg = $('#dialog')
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const media = (p, v = '') => `shelf://media/${encodeURIComponent(p)}${v ? `?v=${v}` : ''}`

let S = null
const V = { page: 'shelf', id: null, tab: 'about', q: '', sort: 'recent', only: '', folder: null, find: '', limit: 120, dexSave: '', dexShow: '', dexFind: '', dex: false, dexSel: null }
let dexData = null, saveData = null, folderData = null, spriteData = null, spriteVersion = 1, systemFonts = null

const WALLS = { lagoon: 'Lagoon', berry: 'Berry', sky: 'Sky', plaster: 'Plaster', night: 'Night' }
const SHAPES = { tall: ['Tall box', '2/3', 11, 17], case: ['Handheld case', '1.12/1', 14, 19], square: ['Square box', '1/1', 13, 18] }
const STATUS = ['', 'Playing', 'Finished', 'On hold', 'Want to play']
const FONTS = ['Fredoka', 'Figtree', 'Pixelify Sans']

// ---- small helpers ---------------------------------------------------------
let toastTimer
function toast(text, bad) {
  const t = $('#toast')
  t.textContent = text; t.className = bad ? 'bad' : ''; t.hidden = false
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true }, bad ? 8000 : 4000)
}
async function call(name, ...args) {
  const r = await shelf.call(name, ...args)
  if (r.error) { toast(r.error, true); throw new Error(r.error) }
  return r.value
}
const game = () => S.games.find(g => g.id === V.id)
const time = s => (s < 60 ? 'Not yet' : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.round(s % 3600 / 60)} min`)
const day = t => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
const moment = t => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
const nice = s => String(s).toLowerCase().replace(/(^|[_\s])(\w)/g, (_, a, b) => (a ? ' ' : '') + b.toUpperCase())
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`

function tone(g) {
  if (g.tone) return g.tone
  let h = 0
  for (const c of g.title) h = (h * 31 + c.charCodeAt(0)) % 360
  return { h, s: 38 }
}
const toneStyle = g => { const t = tone(g); return `--h:${t.h};--s:${t.s}` }

function box(g) {
  if (g.cover) return `<span class="box" style="${toneStyle(g)}"><img class="full" src="${media(g.cover)}" alt=""></span>`
  const m = g.title.match(/^(pok[eé]mon)[\s:-]+(.+)$/i)
  const name = m ? m[2] : g.title
  const pic = g.art ? `<img src="${media(g.art)}" alt="">` : '<span class="blank"></span>'
  return `<span class="box" style="${toneStyle(g)}"><span class="made"><header>${m ? `<small>${esc(m[1])}</small>` : ''}<b class="${name.length > 16 ? 'long' : ''}">${esc(name)}</b></header>${pic}<footer>${esc(g.developer || 'RPG Maker XP')}</footer></span></span>`
}

const spineOf = g => `<span class="face spine" data-f="spine" style="${toneStyle(g)}"><b>${esc(g.title)}</b></span>`
const plainFace = (f, g) => `<span class="face ${f}" data-f="${f}" style="${toneStyle(g)}"></span>`
function cube(g, whole) {
  const back = whole ? `<span class="face back" data-f="back" style="${toneStyle(g)}"><span class="blurb"><b>${esc(g.title)}</b>
    <span class="says">${esc(g.synopsis ? g.synopsis.slice(0, 420) + (g.synopsis.length > 420 ? '…' : '') : 'No synopsis on the back of this box yet. Look the game up, or write one under Edit.')}</span>
    ${g.shots.length ? `<span class="snaps">${g.shots.slice(0, 2).map(p => `<img src="${media(p)}" alt="">`).join('')}</span>` : ''}
    <small>${esc(g.developer ? `Made by ${g.developer}` : 'Made with RPG Maker XP')}</small></span></span>${plainFace('base', g)}` : ''
  return `<span class="cube"><span class="face front" data-f="front">${box(g)}</span>${spineOf(g)}${plainFace('edge', g)}${plainFace('top', g)}${back}</span>`
}

// ---- look and fonts --------------------------------------------------------
const loaded = new Set()
function dress() {
  const s = S.settings, r = document.documentElement
  for (const f of S.fonts) {
    if (loaded.has(f.path)) continue
    loaded.add(f.path)
    new FontFace(f.name, `url("${media(f.path)}")`).load().then(x => document.fonts.add(x), () => toast(`${f.name} could not be loaded as a font`, true))
  }
  r.style.setProperty('--head', JSON.stringify(s.headingFont))
  r.style.setProperty('--body', JSON.stringify(s.bodyFont))
  r.style.setProperty('--scale', s.textScale / 100)
  document.body.dataset.wall = s.wall
  document.body.dataset.shape = s.boxShape
  const [, ar, w, big] = SHAPES[s.boxShape] || SHAPES.tall
  const calm = !s.motion || matchMedia('(prefers-reduced-motion: reduce)').matches
  document.body.classList.toggle('calm', calm); Scene.setCalm(calm)
  r.style.setProperty('--ar', ar.split('/')[0] / ar.split('/')[1]); r.style.setProperty('--w', w + 'rem'); r.style.setProperty('--big', String(big))
  r.style.setProperty('--gap', '1.9rem')
}

// ---- pages -----------------------------------------------------------------
function visibleGames() {
  const q = V.q.trim().toLowerCase()
  const by = {
    recent: (a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0) || b.added - a.added,
    name: (a, b) => a.title.localeCompare(b.title),
    time: (a, b) => b.playSeconds - a.playSeconds,
    added: (a, b) => b.added - a.added
  }
  return S.games.filter(g => (!q || `${g.title} ${g.developer}`.toLowerCase().includes(q)) &&
    (!V.only || (V.only === 'fav' ? g.favorite : g.status === V.only))).sort(by[V.sort])
}

function rows() {
  const list = visibleGames()
  if (!S.games.length) {
    return `<div class="empty"><h2>Your shelf is ready</h2><p>Drop a downloaded game here (.zip, .rar or .7z), or a folder that already has games in it. Each game gets its own box.</p><button class="red" data-act="addGames" data-key="add">Add games</button></div><div class="row"></div>`
  }
  if (!list.length) return '<div class="empty"><h2>Nothing matches</h2><p>Try a different search or filter.</p></div>'
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
  const w = (SHAPES[S.settings.boxShape] || SHAPES.tall)[2] * rem, gap = 1.9 * rem
  const side = Math.min(3.5 * rem, Math.max(1.2 * rem, innerWidth * 0.04))
  const room = innerWidth - 2 * side - 3.6 * rem - 14
  const n = Math.max(1, Math.floor((room + gap) / (w + gap)))
  let out = ''
  for (let i = 0; i < list.length; i += n) {
    out += `<div class="row">${list.slice(i, i + n).map(g => `<button class="slot ${g.missing ? 'gone' : ''}" data-act="open" data-id="${g.id}" data-key="g${g.id}" aria-label="${esc(g.title)}">${
      g.running ? '<span class="tag">Playing now</span>' : g.missing ? '<span class="tag">Missing</span>' : g.favorite ? '<span class="tag fav">Favorite</span>' : ''}${cube(g)}<span class="plate">${esc(g.title)}</span></button>`).join('')}</div>`
  }
  // Empty boards below, so the wall never looks unfinished.
  const [, ar, , ] = SHAPES[S.settings.boxShape] || SHAPES.tall
  const high = w / (ar.split('/')[0] / ar.split('/')[1]) + 5.2 * rem
  for (let i = Math.ceil(list.length / n); i * high < innerHeight - 15 * rem; i++) out += `<div class="row bare" style="height:${(high - 3.1 * rem).toFixed(0)}px"></div>`
  return out
}

const opt = (v, label, cur) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(label)}</option>`

function shelfPage() {
  return `<div class="shelfpage"><div class="top"><h1>Fangame Shelf</h1>${S.games.length ? `
    <input id="q" type="search" placeholder="Search" aria-label="Search games" value="${esc(V.q)}" data-key="q">
    <select id="only" aria-label="Show" data-key="only">${opt('', 'All games', V.only)}${opt('fav', 'Favorites', V.only)}${STATUS.slice(1).map(s => opt(s, s, V.only)).join('')}</select>
    <select id="sort" aria-label="Sort" data-key="sort">${opt('recent', 'Last played', V.sort)}${opt('name', 'Name', V.sort)}${opt('time', 'Time played', V.sort)}${opt('added', 'Newest here', V.sort)}</select>
    <button data-act="lookupAll" data-key="lk">Find info</button>
    <button data-act="addGames" data-key="add">Add games</button>` : ''}
    <button data-act="settings" data-key="set">Settings</button></div>
    <div class="wall" data-scroll="wall">${rows()}</div></div>`
}

const TABS = { about: 'About', saves: 'Saves', sprites: 'Other graphics', edit: 'Edit' }

function stagePage(g) {
  return `<div class="holder" style="${toneStyle(g)}">${cube(g, true)}</div><div class="shade"></div>
  <div class="hands"><button data-act="flip" data-key="flip">Turn over</button><button data-act="straight" data-key="straight">Straighten</button></div>`
}
function gamePage(g) {
  return `<main class="paper" data-scroll="paper${V.tab}"><div class="crumb"><button data-act="back" data-key="back">Put it back</button><button data-act="favorite" data-key="fav">${g.favorite ? 'Remove favorite' : 'Favorite'}</button><button data-act="gameFolder" data-key="gf">Open folder</button></div>
    <h1>${esc(g.title)}</h1>
    <p class="sub">${[g.developer && `By ${esc(g.developer)}`, esc(g.status), `${time(g.playSeconds)}${g.playSeconds < 60 ? ' played' : ' of play'}`, g.lastPlayed ? `last played ${day(g.lastPlayed)}` : ''].filter(Boolean).join(', ')}</p>
    <div class="hero"><button class="play" data-act="play" data-key="play" ${g.running || g.missing ? 'disabled' : ''}>${g.running ? 'Playing now' : g.missing ? 'Game not found' : 'Play'}</button>
    <button class="dexbtn" data-act="openDex" data-key="dexbtn"><i class="lens"></i>Pokédex</button></div>
    <div class="tabs" role="tablist">${Object.entries(TABS).map(([k, v]) => `<button role="tab" aria-selected="${V.tab === k}" data-act="tab" data-tab="${k}" data-key="t${k}">${v}</button>`).join('')}</div>
    ${{ about, saves: savesTab, sprites: spritesTab, edit }[V.tab](g)}</main>`
}

function about(g) {
  return `${g.synopsis ? `<p class="synopsis">${esc(g.synopsis)}</p>` : '<p class="sub">No synopsis yet. Look the game up, or write your own under Edit.</p>'}
  <div class="bar"><button data-act="lookupOne" data-key="l1">Look it up automatically</button><button data-act="browse" data-key="br">Find its page myself</button>${g.sourceUrl ? '<button data-act="source" data-key="src">Open web page</button>' : ''}</div>
  <h2>Pictures</h2>${g.shots.length ? `<div class="shots">${g.shots.map((p, i) => `<button data-act="shot" data-i="${i}" data-key="s${i}" aria-label="Picture ${i + 1}"><img loading="lazy" src="${media(p)}" alt=""></button>`).join('')}</div>` : '<p class="sub">Pictures from the game\'s page and its opening screens collect here.</p>'}
  <div class="bar"><button data-act="capture" data-key="cap" ${g.running || g.missing ? 'disabled' : ''}>Play and capture the title screen</button><button data-act="addShots" data-key="as">Add pictures</button></div>
  ${g.notes ? `<h2>Your notes</h2><p class="synopsis">${esc(g.notes)}</p>` : ''}`
}

function edit(g) {
  return `<form class="form" id="editForm"><label>Title<input name="title" id="f-title" required value="${esc(g.title)}"></label>
  <div class="two"><label>Developer<input name="developer" id="f-dev" value="${esc(g.developer)}"></label><label>Status<select name="status" id="f-status">${STATUS.map(s => opt(s, s || 'None', g.status)).join('')}</select></label></div>
  <label>Synopsis<textarea name="synopsis" id="f-syn" rows="8">${esc(g.synopsis)}</textarea></label>
  <label>Web page<input name="sourceUrl" id="f-url" type="url" value="${esc(g.sourceUrl)}"></label>
  <label>Notes<textarea name="notes" id="f-notes">${esc(g.notes)}</textarea></label>
  <button class="red">Save changes</button></form>
  <h2>Box art</h2><p class="sub">Without your own art, the box is made from the game's title picture.</p>
  <div class="bar"><button data-act="pickCover" data-key="pc">Choose box art</button>${g.cover ? '<button data-act="clearCover" data-key="cc">Go back to the made box</button>' : ''}</div>
  <h2>Location</h2><p><code>${esc(g.dir)}</code></p><div class="bar"><button data-act="moveIn" data-key="mv" ${g.running || g.missing ? 'disabled' : ''}>Move to my library folder</button></div>
  <h2>Remove</h2><p class="sub">This takes the box off the shelf. The game and its saves stay on your computer.</p><div class="bar"><button data-act="remove" data-key="rm">Remove from shelf</button></div>`
}

function savesTab() {
  const d = saveData
  if (!d) return '<p class="sub">Reading saves</p>'
  const cards = d.list.map((s, i) => {
    const n = s.info
    if (!n) return `<div class="save"><h3>${esc(s.file)}</h3><p class="facts">This save can't be read (${esc(s.error)}), but you can still back it up.</p><div class="bar"><button data-act="saveBackup" data-i="${i}" data-key="sb${i}">Back up</button></div></div>`
    return `<div class="save"><h3>${esc(n.name || s.file)}</h3><div class="facts"><span>${esc(s.file)}</span><span>Saved ${moment(s.mtime)}</span>${n.seconds != null ? `<span>${time(n.seconds)} played</span>` : ''}${n.mapName ? `<span>${esc(n.mapName)}</span>` : ''}<span>${plural(n.badges, 'badge')}</span>${n.money != null ? `<span>$${n.money.toLocaleString()}</span>` : ''}</div>
    <div class="party">${n.party.map(p => `<div class="mon"><i>${p.icon ? `<img src="${media(p.icon)}" alt="">` : ''}</i><div><b>${esc(p.egg ? 'Egg' : p.name || monName(p))}</b><span>${[p.level && `Lv. ${p.level}`, p.name && !p.egg && monName(p), p.shiny && 'Shiny'].filter(Boolean).map(esc).join(', ')}</span></div></div>`).join('')}</div>
    <div class="bar" style="margin:0"><button data-act="saveEdit" data-i="${i}" data-key="se${i}">Edit</button><button data-act="saveBackup" data-i="${i}" data-key="sb${i}">Back up</button><button data-act="saveExport" data-i="${i}" data-key="sx${i}">Export</button><button data-act="saveDelete" data-i="${i}" data-key="sd${i}">Delete</button></div></div>`
  }).join('')
  const kinds = { auto: 'Before playing', manual: 'By you', edited: 'Before an edit', replaced: 'Before a restore', deleted: 'Before deleting' }
  return `${d.dir ? cards || '<p class="sub">The save folder is empty.</p>' : '<p class="sub">No saves found yet. They show up after you save in the game, or you can point to the folder yourself.</p>'}
  <div class="bar">${d.dir ? '<button data-act="saveImport" data-key="si">Import a save</button><button data-act="saveDir" data-key="so">Open save folder</button>' : ''}<button data-act="saveDirPick" data-key="sp">Choose save folder</button></div>
  <h2>Backups</h2>${d.backups.length ? `<div class="lines">${d.backups.map((b, i) => `<div><span>${moment(b.when)}, ${esc(b.file)}<br><span class="sub">${kinds[b.kind] || ''}</span></span><button data-act="restore" data-i="${i}" data-key="r${i}">Restore</button><button data-act="dropBackup" data-i="${i}" data-key="d${i}">Delete</button></div>`).join('')}</div>` : '<p class="sub">None yet. A backup is made each time you press Play.</p>'}`
}
const monName = p => p.speciesName || (typeof p.species === 'number' ? `No. ${p.species}` : nice(p.species))

// 2 caught, 1 seen, 0 neither
function dexState() {
  const use = dexData.saves.filter(s => !V.dexSave || s.file === V.dexSave)
  const seen = new Set(use.flatMap(s => s.seen)), owned = new Set(use.flatMap(s => s.owned))
  const has = (set, e) => set.has(e.key) || set.has(e.internal)
  return e => (has(owned, e) ? 2 : has(seen, e) ? 1 : 0)
}
const dexPic = p => (p.packed ? `shelf://packed/${V.id}/${encodeURIComponent(p.packed)}` : media(p.path, spriteVersion))
function dexGrid(g) {
  const st = dexState(), q = V.dexFind.trim().toLowerCase()
  const cards = dexData.entries.map((e, i) => {
    const s = st(e), open = g.spoilers || s > 0 || shown.has(e.key), name = open ? e.name : '???'
    if (V.dexShow && s !== Number(V.dexShow)) return ''
    if (q && !name.toLowerCase().includes(q) && String(e.num) !== q) return ''
    const p = e.pics[e.main]
    return `<button class="mono ${open ? '' : 'hid'}" data-act="dexMon" data-i="${i}" data-key="x${i}" aria-current="${i === V.dexSel}" aria-label="No. ${e.num} ${esc(open ? name : 'not seen yet')}${s === 2 ? ', caught' : ''}"><span class="num">${String(e.num).padStart(3, '0')}</span>${s === 2 ? '<i class="ball"></i>' : ''}<span class="frame">${p ? `<img loading="lazy" src="${dexPic(p)}" alt="">` : '<em>?</em>'}</span><b>${esc(name)}</b></button>`
  }).join('')
  return cards || '<p class="sub">Nothing matches.</p>'
}
const DEVICE = `<div class="device">
  <section class="half left"><div class="bezel"><i class="lens"></i><i class="led"></i><i class="led two"></i><i class="led three"></i><div id="dexTally"></div></div>
    <div class="screen"><div id="dexGrid" class="scrolls" data-scroll="dex"></div><div class="boot"><b>Pokédex</b><span class="load"><i></i></span><span id="bootText">Starting</span></div></div>
    <div class="deck" id="dexDeck"></div></section>
  <section class="half lid"><div class="inner"><div class="screen"><div id="dexInfo" class="scrolls"></div><div class="boot"></div></div><div class="deck end" id="dexKeys"></div></div>
    <div class="outer"><i class="mark"></i></div></section></div>`

function dexDetail(g) {
  const e = dexData.entries[V.dexSel]
  if (!e) return '<div class="hint">Choose a Pokémon to see its sprites.</div>'
  const s = dexState()(e), big = e.pics[e.main]
  if (!s && !g.spoilers && !shown.has(e.key)) {
    return `<h2>No. ${e.num}</h2><p>Not seen yet in this game.</p><div class="mystery">${big ? `<img src="${dexPic(big)}" alt="">` : '?'}</div><button data-act="reveal" data-key="reveal">Show it anyway</button>`
  }
  const packed = e.pics.some(p => p.packed)
  return `<h2>${esc(e.name)}</h2><p>No. ${e.num}. ${s === 2 ? 'Caught' : s ? 'Seen, not caught' : 'Not seen yet'}.</p>${packed ? '<p>This game keeps its sprites in a packed file, so they can be viewed but not replaced.</p>' : ''}
  <div class="variants">${e.pics.map((p, i) => `<figure><div class="frame"><img loading="lazy" src="${dexPic(p)}" alt=""></div><figcaption>${esc(p.label)}${p.changed ? ' (changed)' : ''}</figcaption>${p.packed ? '' : `<button data-act="swap" data-i="${i}" data-key="sw${i}">Replace</button>${p.changed ? `<button data-act="unswap" data-i="${i}" data-key="us${i}">Put original back</button>` : ''}<button data-act="takeOut" data-i="${i}" data-key="to${i}">Export</button>`}</figure>`).join('')}</div>${e.pics.length ? '' : '<p>No sprites were found for this Pokémon.</p>'}`
}

function drawDex() {
  const g = game(), d = dexData
  if (!V.dex || !g || !$('#dexGrid')) return
  setHTML($('#dexKeys'), `<button data-act="spoilers" data-key="spo" aria-pressed="${!!g.spoilers}">${g.spoilers ? 'Spoiler mode is on' : 'Spoiler mode is off'}</button><button data-act="closeDex" data-key="cdx">Close</button>`)
  if (!d) return
  if (!d.entries.length) {
    setHTML($('#dexGrid'), '<div class="hint">This game\'s Pokémon list could not be read. It may store its data in its own way.</div>')
    return
  }
  const st = dexState(), n = [0, 0, 0]
  d.entries.forEach(e => n[st(e)]++)
  setHTML($('#dexTally'), `<b>${n[2]}</b> caught, <b>${n[1] + n[2]}</b> seen of ${d.entries.length}${d.saves.length ? '' : '. No readable save yet'}`)
  setHTML($('#dexDeck'), `<input id="dexFind" type="search" placeholder="Name or number" aria-label="Search the Pokédex" data-key="dexFind">
  <select id="dexShow" aria-label="Show" data-key="dexShow">${opt('', 'Show all', V.dexShow)}${opt('2', 'Caught', V.dexShow)}${opt('1', 'Seen, not caught', V.dexShow)}${opt('0', 'Not seen', V.dexShow)}</select>
  ${d.saves.length > 1 ? `<select id="dexSave" aria-label="Save" data-key="dexSave">${opt('', 'All saves', V.dexSave)}${d.saves.map(x => opt(x.file, `${x.name || 'Save'} (${x.file})`, V.dexSave)).join('')}</select>` : ''}`)
  if ($('#dexFind').value !== V.dexFind) $('#dexFind').value = V.dexFind
  setHTML($('#dexGrid'), dexGrid(g))
  setHTML($('#dexInfo'), dexDetail(g))
}

const pause = ms => new Promise(r => setTimeout(r, ms))
async function openDex() {
  if (V.dex) return
  V.dex = true
  delete scrolls.dex
  const loading = dexData ? Promise.resolve() : loadDex()
  loading.catch(() => {})
  dexEl.innerHTML = DEVICE; parts.clear()
  dexEl.hidden = false; dexEl.dataset.phase = 'off'
  render()
  if (Scene.isCalm()) { await loading.catch(() => {}); dexEl.dataset.phase = 'on'; drawDex() } else {
    let skip = false
    const hurry = () => { skip = true }
    dexEl.addEventListener('pointerdown', hurry, { once: true })
    const step = async (phase, ms) => {
      if (!V.dex) return
      dexEl.dataset.phase = phase
      for (let t = 0; t < ms && !skip; t += 40) await pause(40)
    }
    dexEl.getBoundingClientRect() // settle the starting position before moving
    await step('fly', 850); await step('open', 800); await step('boot', 500)
    $('#bootText') && ($('#bootText').textContent = 'Reading the game')
    await loading.catch(() => {})
    if (!V.dex) return
    $('#bootText').textContent = dexData ? plural(dexData.entries.length, 'entry').replace('entrys', 'entries') + ' found' : 'Could not read this game'
    drawDex()
    await step('boot', 650)
    if (V.dex) dexEl.dataset.phase = 'on'
  }
  (app.querySelector('#dexGrid .mono') || $('#dexKeys button:last-child'))?.focus({ preventScroll: true })
}
async function closeDex() {
  if (!V.dex) return
  V.dex = false
  if (!Scene.isCalm()) { dexEl.dataset.phase = 'shut'; await pause(420); dexEl.dataset.phase = 'off'; await pause(480) }
  if (V.dex) return
  dexEl.hidden = true; dexEl.innerHTML = ''; render()
  $('.dexbtn')?.focus({ preventScroll: true })
}
const pic = i => dexData.entries[V.dexSel].pics[i]
async function afterSwap() { spriteVersion++; await loadDex() }

function spritesTab(g) {
  if (!folderData) return '<p class="sub">Reading pictures</p>'
  if (!folderData.length) return `<p class="sub">${g.packed ? 'This game keeps its pictures inside a packed file (Game.rgssad), so its sprites can\'t be changed here.' : 'No pictures were found in this game.'}</p>`
  const q = V.find.toLowerCase()
  const hits = (spriteData || []).filter(s => !q || s.name.toLowerCase().includes(q))
  return `<div class="sprites"><nav class="folders" data-scroll="folders" aria-label="Picture folders">${folderData.map((f, i) => `<button data-act="folder" data-i="${i}" data-key="f${i}" aria-current="${f.dir === V.folder}"><span>${esc(f.dir)}</span><span>${f.count}</span></button>`).join('')}</nav>
  <div><input id="find" type="search" placeholder="Search this folder" aria-label="Search this folder" data-key="find" value="${esc(V.find)}">
  <div class="grid">${hits.slice(0, V.limit).map(s => `<button class="${s.changed ? 'changed' : ''}" data-act="sprite" data-rel="${esc(s.rel)}" data-key="p${esc(s.rel)}"><img loading="lazy" src="${media(s.path, spriteVersion)}" alt=""><span>${esc(s.name)}</span>${s.changed ? '<span>Changed</span>' : ''}</button>`).join('')}</div>
  ${hits.length > V.limit ? `<div class="bar"><button data-act="more" data-key="more">Show more (${hits.length - V.limit} left)</button></div>` : ''}${spriteData && !hits.length ? '<p class="sub">Nothing matches.</p>' : ''}</div></div>`
}

function settingsPage() {
  const s = S.settings
  const names = [...new Set([...FONTS, ...S.fonts.map(f => f.name)])]
  const fontSel = (k, label) => `<label>${label}<select data-set="${k}" id="set-${k}" data-key="${k}">${names.map(n => opt(n, n, s[k])).join('')}${
    systemFonts ? `<optgroup label="On this computer">${systemFonts.filter(n => !names.includes(n)).map(n => opt(n, n, s[k])).join('')}</optgroup>` : names.includes(s[k]) ? '' : opt(s[k], s[k], s[k])}</select></label>`
  const check = (k, label) => `<label class="check"><input type="checkbox" data-set="${k}" id="set-${k}" data-key="${k}" ${s[k] ? 'checked' : ''}><span>${label}</span></label>`
  return `<main class="paper" data-scroll="settings"><div class="crumb"><button data-act="back" data-key="back">Back to shelf</button><button data-act="fullscreen" data-key="fs">Full screen</button><button data-act="quit" data-key="quit">Quit</button></div>
  <h1>Settings</h1><p class="sub">${plural(S.games.length, 'game')} on the shelf, version ${esc(S.version)}</p><div class="form"><h2>Fonts</h2>
  <div class="two">${fontSel('headingFont', 'Titles')}${fontSel('bodyFont', 'Everything else')}</div>
  <label>Text size<select data-set="textScale" id="set-textScale" data-key="textScale">${[85, 100, 115, 130, 150].map(n => `<option value="${n}" ${n === s.textScale ? 'selected' : ''}>${n}%</option>`).join('')}</select></label>
  <div class="sample"><h3>Pokémon Harbor Light</h3><p>A quiet town, a missing lighthouse keeper, and 120 Pokémon to find.</p></div>
  <div class="bar"><button data-act="importFont" data-key="if">Add a font file</button>${systemFonts ? '' : '<button data-act="localFonts" data-key="lf">Show fonts on this computer</button>'}<button data-act="resetFonts" data-key="rf">Reset fonts</button></div>
  ${S.fonts.length ? `<div class="lines">${S.fonts.map((f, i) => `<div><span>${esc(f.name)}</span><button data-act="removeFont" data-i="${i}" data-key="xf${i}">Remove</button></div>`).join('')}</div>` : ''}
  <h2>Shelf</h2><div class="walls">${Object.entries(WALLS).map(([k, v]) => `<button data-wall="${k}" data-act="wall" data-key="w${k}" aria-pressed="${s.wall === k}" aria-label="${v}"><span style="background:#fff;color:#17302f;border-radius:.3rem;padding:0 .5rem;margin-bottom:2rem">${v}</span></button>`).join('')}</div>
  <label style="margin-top:1.1rem">Box shape<select data-set="boxShape" id="set-boxShape" data-key="boxShape">${Object.entries(SHAPES).map(([k, v]) => opt(k, v[0], s.boxShape)).join('')}</select></label>
  ${check('motion', '3D animations')}
  <h2>Playing</h2><label>When a game starts<select data-set="onLaunch" id="set-onLaunch" data-key="onLaunch">${opt('minimize', 'Minimize the shelf, and bring it back after', s.onLaunch)}${opt('stay', 'Leave the shelf open', s.onLaunch)}</select></label>
  ${check('backupBeforePlay', 'Back up saves before every session (keeps the last 10 for each save)')}
  ${check('startFullscreen', 'Open in full screen')}${check('onlineLookup', 'Allow automatic lookups on Eevee Expo')}
  <h2>Library folder</h2><p class="sub">Archives are unpacked here, and games you move go here.</p><p style="margin-top:.5rem"><code>${esc(S.installDir)}</code></p><div class="bar"><button data-act="pickInstallDir" data-key="pid">Change</button><button data-act="openInstallDir" data-key="oid">Open it</button></div>
  <h2>Folders to check for games</h2><div class="lines">${S.folders.map((f, i) => `<div><code>${esc(f)}</code><button data-act="dropFolder" data-i="${i}" data-key="df${i}">Forget</button></div>`).join('')}</div>
  <div class="bar"><button data-act="addFolder" data-key="add">Add a folder</button>${S.folders.length ? '<button data-act="rescan" data-key="rs">Check for new games</button>' : ''}</div>
  <h2>Add to Steam</h2><ol><li>In Steam, open the Games menu and choose "Add a Non-Steam Game to My Library".</li><li>Tick Fangame Shelf in the list, or press Browse and pick the file below.</li><li>Press "Add Selected Programs".</li></ol>
  <p><code>${esc(S.exe)}</code></p><div class="bar"><button data-act="copyExe" data-key="ce">Copy the path</button><button data-act="showExe" data-key="sh">Show the file</button></div>
  <h2>Controller and keyboard</h2><p class="sub">Move with the stick, D-pad or arrow keys. A or Enter opens, B or Escape goes back, Start plays the open game. Drag the box or use the right stick to turn it, and scroll to zoom. F11 toggles full screen.</p></div></main>`
}

const scrolls = {}
const parts = new Map()
function setHTML(el, html) { // leave a part alone when nothing in it changed
  if (parts.get(el.id) === html) return false
  parts.set(el.id, html)
  el.querySelectorAll('[data-scroll]').forEach(e => { scrolls[e.dataset.scroll] = e.scrollTop })
  const a = document.activeElement, key = el.contains(a) ? a.dataset.key : null, sel = key && a.type === 'search' ? a.selectionStart : null
  const top = el.dataset.scroll ? el.scrollTop : null
  el.innerHTML = html
  if (top != null) el.scrollTop = top
  el.querySelectorAll('[data-scroll]').forEach(e => { e.scrollTop = scrolls[e.dataset.scroll] || 0 })
  if (key) {
    const n = el.querySelector(`[data-key="${CSS.escape(key)}"]`)
    n?.focus({ preventScroll: true })
    if (n && sel != null) n.setSelectionRange(sel, sel)
  }
  return true
}
const slot = id => shelfEl.querySelector(`.slot[data-id="${id}"]`)
function render() {
  dress()
  if (V.page === 'game' && !game()) { V.page = 'shelf'; V.dex = false; dexEl.hidden = true }
  const g = V.page === 'game' ? game() : null
  setHTML(shelfEl, shelfPage())
  shelfEl.querySelectorAll('.slot.out').forEach(e => e.classList.remove('out'))
  if (g) slot(g.id)?.classList.add('out')
  if (setHTML(stage, g ? stagePage(g) : '')) Scene.hold(stage.querySelector('.cube'), stage.dataset.id !== V.id)
  stage.dataset.id = g ? V.id : ''
  if (V.page !== 'shelf') setHTML(panel, g ? gamePage(g) : settingsPage())
  app.dataset.page = V.page
  shelfEl.inert = V.page !== 'shelf'; panel.inert = V.page === 'shelf' || V.dex; stage.inert = V.page !== 'game' || V.dex
  drawDex()
}

// Do not wipe a half-written form when something changes in the background.
let dirty = false
function refresh() { if (V.page === 'game' && V.tab === 'edit' && dirty) return; render() }

function go(page, extra = {}) {
  dirty = false
  Object.assign(V, { page }, extra)
  render()
}
async function loadSaves() { const id = V.id; saveData = null; const d = await call('saves', id); if (V.id === id) { saveData = d; if (V.tab === 'saves') refresh() } }
async function loadDex() { const id = V.id; const d = await call('dex', id); if (V.id === id) { dexData = d; if (dexEl.dataset.phase === 'on') drawDex() } }
async function loadFolder(dir) { V.folder = dir; V.find = ''; V.limit = 120; spriteData = null; const d = await call('sprites', V.id, dir); if (V.folder === dir) { spriteData = d; refresh() } }
async function reloadSprites() { spriteVersion++; spriteData = await call('sprites', V.id, V.folder); refresh() }

// ---- dialogs ---------------------------------------------------------------
function show(html, wide) {
  dlg.className = wide ? 'wide' : ''
  dlg.innerHTML = `<form method="dialog">${html}</form>`
  dlg.returnValue = ''
  dlg.showModal()
  return new Promise(r => dlg.addEventListener('close', () => r(dlg.returnValue ? { choice: dlg.returnValue, form: new FormData(dlg.firstChild), root: dlg.firstChild } : null), { once: true }))
}
const ask = async (title, text, yes) => !!(await show(`<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="end"><button value="" formnovalidate>Cancel</button><button class="red" value="yes" autofocus>${esc(yes)}</button></div>`))

async function editSave(i) {
  const s = saveData.list[i], n = s.info
  const F = { name: 'Trainer name', money: 'Money', coins: 'Coins', battlePoints: 'Battle points' }
  const inp = (name, label, v, isNum, max) => `<label>${esc(label)}<input name="${name}" id="e-${name}" value="${esc(v)}" ${isNum ? `type="number" min="0" max="${max}" step="1"` : 'maxlength="12"'} required></label>`
  const max = { money: 999999, coins: 99999, battlePoints: 9999 }
  const r = await show(`<h2>Edit ${esc(s.file)}</h2><p class="sub">The save is backed up before anything changes.</p>
  <div class="two">${n.editable.map(k => inp(k, F[k], n[k], k !== 'name', max[k])).join('')}</div>
  ${n.party.map((p, j) => (p.canRename || p.canCheer ? `<div class="two">${p.canRename ? inp(`n${j}`, `${monName(p)}: nickname`, p.name) : `<p style="font-weight:600">${esc(monName(p))}</p>`}${p.canCheer ? inp(`h${j}`, 'Happiness', p.happiness, true, 255) : ''}</div>` : '')).join('')}
  <div class="end"><button value="" formnovalidate>Cancel</button><button class="red" value="save">Save changes</button></div>`)
  if (!r) return
  const ch = {}, party = []
  for (const k of n.editable) { const v = r.form.get(k); if (v !== String(n[k])) ch[k] = k === 'name' ? v : Number(v) }
  n.party.forEach((p, j) => {
    const e = { index: j }
    if (r.form.has(`n${j}`) && r.form.get(`n${j}`) !== p.name) e.name = r.form.get(`n${j}`)
    if (r.form.has(`h${j}`) && Number(r.form.get(`h${j}`)) !== p.happiness) e.happiness = Number(r.form.get(`h${j}`))
    if (Object.keys(e).length > 1) party.push(e)
  })
  if (party.length) ch.party = party
  if (!Object.keys(ch).length) return
  try { await call('editSave', V.id, s.file, ch); toast('Save updated') } finally { loadSaves() }
}

async function browse() {
  const id = V.id
  const page = await call('browse', id)
  if (!page) return
  const r = await show(`<h2>${esc(page.title || 'This page')}</h2><label>Synopsis<textarea name="synopsis" id="b-syn" rows="8">${esc(page.synopsis)}</textarea></label>
  ${page.images.length ? `<p class="sub">Tick the pictures to keep. "Box" uses one as the box art.</p><div class="picks">${page.images.map((m, i) => `<figure><img src="${esc(m.url)}" alt="" referrerpolicy="no-referrer"><label><input type="checkbox" name="shot" value="${i}" ${i < 6 ? 'checked' : ''}>Keep</label><label><input type="radio" name="cover" value="${i}">Box</label></figure>`).join('')}</div>` : '<p class="sub">No pictures were found on this page.</p>'}
  <div class="end"><button value="" formnovalidate>Cancel</button><button class="red" value="ok">Add to game</button></div>`, true)
  if (!r) return
  toast('Saving pictures')
  const url = i => page.images[Number(i)]?.url
  const out = await call('applyPage', id, page, { synopsis: r.form.get('synopsis'), shots: r.form.getAll('shot').map(url), cover: r.form.has('cover') ? url(r.form.get('cover')) : null })
  toast(out.failed ? `Added, but ${plural(out.failed, 'picture')} could not be downloaded` : 'Added to the game')
}

async function shot(i) {
  const g = game(), p = g.shots[i]
  const r = await show(`<img class="big shot" src="${media(p)}" alt=""><div class="end"><button value="remove">Remove</button><button value="cover">Use as full box art</button><button value="art">Use as title picture</button><button class="red" value="">Close</button></div>`, true)
  if (r?.choice === 'remove') await call('removeShot', g.id, p)
  else if (r) { await call('useImage', g.id, p, r.choice); toast('Box updated') }
}

async function sprite(rel) {
  const s = spriteData.find(x => x.rel === rel)
  const r = await show(`<h2>${esc(s.name)}</h2><img class="big" id="big" src="${media(s.path, spriteVersion)}" alt=""><p class="sub" id="dims" style="text-align:center"></p>
  <div class="end">${s.changed ? '<button value="restore">Put original back</button>' : ''}<button value="export">Export</button><button value="reveal">Show file</button><button value="art">Use on the box</button><button value="replace">Replace</button><button class="red" value="">Close</button></div>`)
  if (!r) return
  const c = r.choice
  if (c === 'restore') { await call('restoreSprite', V.id, rel); toast('Original restored'); await reloadSprites() }
  if (c === 'export' && await call('exportSprite', V.id, rel)) toast('Exported')
  if (c === 'reveal') await call('revealSprite', V.id, rel)
  if (c === 'art') { await call('useImage', V.id, s.path, 'art'); toast('Box updated') }
  if (c === 'replace') {
    const out = await call('replaceSprite', V.id, rel)
    if (!out) return
    tellSwap(out)
    await reloadSprites()
  }
}
dlg.addEventListener('load', e => { if (e.target.id === 'big') $('#dims').textContent = `${e.target.naturalWidth} × ${e.target.naturalHeight} pixels` }, true)

function tellSwap(out) {
  if (out) toast(out.sameSize ? 'Sprite replaced. The original is kept safe' : `Replaced, but the size differs (${out.old.w}×${out.old.h} before, ${out.now.w}×${out.now.h} now), so it may look off in the game`, !out.sameSize)
}

// ---- adding games ------------------------------------------------------------
async function takeIn(paths) {
  if (!paths.length) return
  const r = await call('sort', paths)
  if (r.unknown.length && !r.archives.length && !r.games.length && !r.others.length) return toast(`No RPG Maker XP game was found in ${r.unknown.join(', ')}`, true)
  const done = []
  for (const file of r.archives) {
    try {
      let out = await call('installArchive', file)
      while (out.password) {
        const a = await show(`<h2>This archive has a password</h2><p>${out.wrong ? 'That password did not work. ' : ''}${esc(file.split(/[\\/]/).pop())}</p><label>Password<input name="pw" id="pw" autofocus required></label><div class="end"><button value="" formnovalidate>Skip</button><button class="red" value="ok">Unpack</button></div>`)
        if (!a) break
        out = await call('installArchive', file, a.form.get('pw'))
      }
      done.push(...out.titles || [])
    } catch {}
  }
  const fresh = r.games.filter(g => !(g.shelved && g.inLibrary)), others = r.others.filter(g => !g.shelved)
  if (fresh.length || others.length) {
    const row = (g, on) => `<label class="check"><input type="checkbox" name="g" value="${esc(g.dir)}" ${on ? 'checked' : ''}><span>${esc(g.title)}<br><code>${esc(g.dir)}</code></span></label>`
    const a = await show(`<h2>${plural(fresh.length + others.length, 'game')} found</h2>${fresh.map(g => row(g, true)).join('')}${others.length ? `<p>These are RPG Maker XP games, but don't look like Pokémon Essentials:</p>${others.map(g => row(g, false)).join('')}` : ''}
    <p class="sub">Moving puts each game's folder in ${esc(S.installDir)}, saves included.</p><div class="end"><button value="">Cancel</button><button value="stay">Leave them where they are</button><button class="red" value="move">Move to my library</button></div>`)
    if (a) {
      const dirs = a.form.getAll('g')
      const out = await call('addGames', dirs, a.choice === 'move')
      if (out.kept.length) return toast(`Copied, but the old folder could not be removed: ${out.kept.join(', ')}`, true)
      done.push(...[...fresh, ...others].filter(g => dirs.includes(g.dir)).map(g => g.title))
    }
  } else if (r.games.length && !r.archives.length) toast('Already on the shelf')
  if (done.length) toast(`Added ${done.length > 3 ? plural(done.length, 'game') : done.join(', ')}`)
}
async function addGames() {
  const r = await show(`<h2>Add games</h2><p>You can also drop archives or folders straight onto the shelf.</p><div class="bar"><button class="red" value="zip" autofocus>Install from .zip, .rar or .7z</button><button value="folder">Add a folder</button></div><p class="sub">Games are installed in ${esc(S.installDir)}. You can change that in Settings.</p><div class="end"><button value="">Cancel</button></div>`)
  if (r) await takeIn(await call(r.choice === 'zip' ? 'pickArchives' : 'pickFolder'))
}

async function addFolder(dir) {
  const r = await call('addFolder', dir)
  if (!r) return
  if (r.others.length) {
    const a = await show(`<h2>${r.added ? `Added ${plural(r.added, 'game')}` : 'Is one of these yours?'}</h2><p>These are RPG Maker XP games, but they don't look like Pokémon Essentials. Tick any that belong on the shelf.</p>
    ${r.others.map((o, i) => `<label class="check"><input type="checkbox" name="o" value="${i}"><span>${esc(o.title)}<br><code>${esc(o.dir)}</code></span></label>`).join('')}<div class="end"><button value="">Skip</button><button class="red" value="ok">Add ticked</button></div>`)
    if (a) await call('addOthers', a.form.getAll('o').map(i => r.others[i]))
    return
  }
  toast(r.added ? `Added ${plural(r.added, 'game')}` : r.found ? 'Those games are already on the shelf' : 'No RPG Maker XP games were found in that folder', !r.found)
}

// ---- what buttons do ---------------------------------------------------------
const backup = i => saveData.backups[i]
const act = {
  addFolder: () => addFolder(),
  settings: () => { scrolls.settings = 0; go('settings') },
  async back() {
    const id = V.id, was = V.page
    if (was === 'game') {
      app.dataset.page = 'leaving'
      slot(id)?.scrollIntoView({ block: 'nearest' })
      await Scene.fly(slot(id)?.querySelector('.cube').getBoundingClientRect(), false)
    }
    go('shelf')
    ;(was === 'game' ? slot(id) : app.querySelector('[data-key=set]'))?.focus({ preventScroll: true })
  },
  open: d => { dexData = saveData = folderData = spriteData = null; Object.assign(V, { dexSave: '', dexShow: '', dexFind: '', dex: false, dexSel: null }); shown.clear(); for (const k in scrolls) if (k.startsWith('paper')) scrolls[k] = 0; 
    const from = slot(d.id)?.querySelector('.cube').getBoundingClientRect()
    go('game', { id: d.id, tab: 'about' }); app.querySelector('.play')?.focus({ preventScroll: true }); return Scene.fly(from, true) },
  async tab(d) {
    dirty = false; V.tab = d.tab; render()
    if (d.tab === 'saves') await loadSaves()
    if (d.tab === 'sprites' && !folderData) {
      folderData = (await call('spriteFolders', V.id)).filter(f => !/^Pokemon\/(Front|Back|Icons)/i.test(f.dir))
      if (folderData.length) await loadFolder((folderData.find(f => /^(Trainers|Characters)$/i.test(f.dir)) || folderData[0]).dir); else refresh()
    }
  },
  play: () => call('launch', V.id),
  addGames, openDex, closeDex, flip: Scene.flip, straight: Scene.reset,
  dexMon(d) { V.dexSel = Number(d.i); drawDex(); $('#dexInfo').scrollTop = 0; if (padding) ($('#dexInfo button') || document.activeElement).focus() },
  reveal() { shown.add(dexData.entries[V.dexSel].key); drawDex() },
  async swap(d) { const out = await call('replaceSprite', V.id, pic(d.i).rel); if (out) { tellSwap(out); await afterSwap() } },
  async unswap(d) { await call('restoreSprite', V.id, pic(d.i).rel); toast('Original restored'); await afterSwap() },
  async takeOut(d) { if (await call('exportSprite', V.id, pic(d.i).rel)) toast('Exported') },
  spoilers: () => call('updateGame', V.id, { spoilers: !game().spoilers }),
  async moveIn() { const k = await call('moveGame', V.id); toast(k ? `Copied, but the old folder could not be removed: ${k}` : 'Moved to your library', !!k) },
  pickInstallDir: () => call('pickInstallDir'), openInstallDir: () => call('openInstallDir'),
  async capture() { await call('launch', V.id, true); toast('Let the game reach its title screen. Pictures are taken over the first 30 seconds.') },
  favorite: () => call('updateGame', V.id, { favorite: !game().favorite }),
  gameFolder: () => call('openGameFolder', V.id),
  source: () => call('openSource', V.id),
  browse, shot: d => shot(d.i), addShots: () => call('addShots', V.id),
  async lookupOne() {
    const r = await call('lookup', [V.id])
    if (r.found) toast('Found it on Eevee Expo')
    else toast('No clear match on Eevee Expo. Try "Find its page myself"', true)
  },
  async lookupAll() {
    const r = await call('lookup')
    if (!r.found && !r.missed.length) return toast('Every game already has a synopsis')
    await show(`<h2>Found ${plural(r.found, 'game')}</h2>${r.missed.length ? `<p>These had no clear match. Open one and use "Find its page myself".</p><ul>${r.missed.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}<div class="end"><button class="red" value="">Done</button></div>`)
  },
  pickCover: () => call('pickCover', V.id), clearCover: () => call('clearCover', V.id),
  async remove() { if (await ask('Remove this game from the shelf?', 'The game and its saves stay on your computer.', 'Remove')) { await call('removeGame', V.id); go('shelf') } },
  saveEdit: d => editSave(d.i),
  async saveBackup(d) { await call('backupSave', V.id, saveData.list[d.i].file); toast('Backed up'); loadSaves() },
  async saveExport(d) { if (await call('exportSave', V.id, saveData.list[d.i].file)) toast('Exported') },
  async saveDelete(d) { const f = saveData.list[d.i].file; if (await ask(`Delete ${f}?`, 'It goes to the Recycle Bin, and a backup is kept here.', 'Delete')) { await call('deleteSave', V.id, f); loadSaves() } },
  async saveImport() { if (await call('importSave', V.id)) { toast('Imported'); loadSaves() } },
  saveDir: () => call('openSaveDir', V.id),
  async saveDirPick() { await call('pickSaveDir', V.id); loadSaves() },
  async restore(d) { const b = backup(d.i); if (await ask('Restore this backup?', `${b.file} goes back to how it was on ${moment(b.when)}. The current one is backed up first.`, 'Restore')) { await call('restoreSave', V.id, b.id); toast('Restored'); loadSaves() } },
  async dropBackup(d) { const b = backup(d.i); if (await ask('Delete this backup?', 'It goes to the Recycle Bin.', 'Delete')) { await call('deleteBackup', V.id, b.id); loadSaves() } },
  folder: d => loadFolder(folderData[d.i].dir), sprite: d => sprite(d.rel), more: () => { V.limit += 240; render() },
  importFont: async () => { const n = await call('importFont'); if (n) toast(`${n} is now in the font lists`) },
  async localFonts() {
    try { systemFonts = [...new Set((await queryLocalFonts()).map(f => f.family))].sort() } catch { systemFonts = [] }
    if (!systemFonts.length) { systemFonts = null; return toast('Windows did not share its font list. Add a font file instead', true) }
    render(); $('#set-headingFont').focus()
  },
  resetFonts: () => call('resetFonts'), removeFont: d => call('removeFont', S.fonts[d.i].name),
  wall: d => call('settings', { wall: d.wall }),
  dropFolder: d => call('dropFolder', S.folders[d.i]),
  async rescan() { const n = await call('rescan'); toast(n ? `Added ${plural(n, 'game')}` : 'No new games') },
  async copyExe() { await navigator.clipboard.writeText(S.exe); toast('Copied') },
  showExe: () => call('showExe'), fullscreen: () => call('fullscreen'), quit: () => call('quit')
}

const busy = new Set()
app.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]')
  if (!b || b.disabled || busy.has(b.dataset.act)) return
  busy.add(b.dataset.act)
  try { await act[b.dataset.act]({ ...b.dataset }) } catch (err) { console.warn(err.message) } finally { busy.delete(b.dataset.act) }
})
app.addEventListener('input', e => {
  if (e.target.id === 'q') { V.q = e.target.value; $('.wall').innerHTML = rows(); parts.delete('shelf') }
  if (e.target.id === 'dexFind') { V.dexFind = e.target.value; setHTML($('#dexGrid'), dexGrid(game())) }
  if (e.target.id === 'find') { V.find = e.target.value; V.limit = 120; render() }
  if (e.target.closest('#editForm')) dirty = true
})
app.addEventListener('change', e => {
  const t = e.target
  if (['sort', 'only', 'dexShow', 'dexSave'].includes(t.id)) { V[t.id] = t.value; render() }
  if (t.dataset.set) call('settings', { [t.dataset.set]: t.type === 'checkbox' ? t.checked : t.dataset.set === 'textScale' ? Number(t.value) : t.value }).catch(() => {})
})
app.addEventListener('submit', async e => {
  e.preventDefault()
  if (e.target.id !== 'editForm') return
  dirty = false
  await call('updateGame', V.id, Object.fromEntries(new FormData(e.target)))
  toast('Saved')
})
addEventListener('dragover', e => { e.preventDefault(); if (e.dataTransfer.types.includes('Files')) document.body.classList.add('drop') })
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drop') })
addEventListener('drop', e => {
  e.preventDefault()
  document.body.classList.remove('drop')
  const paths = [...e.dataTransfer.files].map(shelf.pathOf).filter(Boolean)
  if (paths.length && !dlg.open) { if (V.dex) return; if (V.page !== 'shelf') go('shelf'); takeIn(paths).catch(() => {}) }
})
let sizing
addEventListener('resize', () => { clearTimeout(sizing); sizing = setTimeout(() => { if (V.page === 'shelf') render() }, 80) })

// ---- arrows and controller -----------------------------------------------------
function move(dx, dy) {
  const scope = dlg.open ? dlg : app
  const all = [...scope.querySelectorAll('button,input,select,textarea')].filter(e => !e.disabled && e.offsetParent && !e.closest('[inert]'))
  const cur = document.activeElement
  if (!all.includes(cur)) return ((V.page === 'shelf' ? scope.querySelector('.slot,.red') : null) || all[0])?.focus()
  const c = cur.getBoundingClientRect()
  let best = null, score = Infinity
  for (const e of all) {
    if (e === cur) continue
    const r = e.getBoundingClientRect()
    const along = dx ? (dx > 0 ? r.left - c.right : c.left - r.right) : (dy > 0 ? r.top - c.bottom : c.top - r.bottom)
    if (along < -6) continue
    const off = dx ? Math.max(0, r.top - c.bottom, c.top - r.bottom) : Math.max(0, r.left - c.right, c.left - r.right)
    const mid = dx ? Math.abs(r.top + r.height / 2 - c.top - c.height / 2) : Math.abs(r.left + r.width / 2 - c.left - c.width / 2)
    if (dx && off > 0) continue
    const s = Math.max(0, along) + off * 4 + mid * 0.3
    if (s < score) { score = s; best = e }
  }
  best?.focus(); best?.scrollIntoView({ block: 'nearest' })
}
function back() { if (dlg.open) dlg.close(''); else if (V.dex) closeDex(); else if (V.page !== 'shelf' && !busy.has('back')) { busy.add('back'); act.back().finally(() => busy.delete('back')) } }
addEventListener('keydown', e => {
  if (e.key === 'F11') { e.preventDefault(); call('fullscreen'); return }
  const t = document.activeElement
  if (e.key === 'Escape' && !dlg.open) { back(); return }
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
  if (!d || e.altKey || e.ctrlKey) return
  if (/^(SELECT|TEXTAREA)$/.test(t.tagName) || (t.tagName === 'INPUT' && t.type !== 'checkbox' && (d[0] || t.type === 'number'))) return
  e.preventDefault(); move(...d)
})
const held = {}
let padding = false // true once a controller is in use
function pad(now) {
  requestAnimationFrame(pad)
  if (!document.hasFocus()) { for (const k in held) held[k] = Infinity; return }
  const g = [...navigator.getGamepads()].find(Boolean)
  if (!g) return
  const b = i => g.buttons[i]?.pressed
  const hit = (k, on, fn, repeat) => {
    if (!on) { held[k] = 0; return }
    if (!held[k]) { held[k] = now + (repeat ? 380 : Infinity); fn() } else if (now > held[k]) { held[k] = now + 130; fn() }
  }
  const [x, y, rx = 0, ry = 0] = g.axes
  if (g.buttons.some(q => q.pressed)) padding = true
  if (V.page === 'game' && !V.dex && Math.hypot(rx, ry) > 0.2) Scene.spin(rx * 4, -ry * 3)
  hit('l', b(14) || x < -0.6, () => move(-1, 0), true); hit('r', b(15) || x > 0.6, () => move(1, 0), true)
  hit('u', b(12) || y < -0.6, () => move(0, -1), true); hit('d', b(13) || y > 0.6, () => move(0, 1), true)
  hit('a', b(0), () => { const t = document.activeElement; if (t.tagName === 'SELECT') { t.selectedIndex = (t.selectedIndex + 1) % t.options.length; t.dispatchEvent(new Event('change', { bubbles: true })) } else t.click() })
  hit('b', b(1), back)
  hit('s', b(9), () => { if (V.page === 'game' && !V.dex && !dlg.open) $('.play')?.click() })
}
requestAnimationFrame(pad)

// The shelf shifts a little with the pointer, like leaning to look at it.
let lean = 0
shelfEl.addEventListener('pointermove', e => {
  if (lean || Scene.isCalm()) return
  lean = requestAnimationFrame(() => { lean = 0; shelfEl.style.setProperty('--lean', `${((e.clientX / innerWidth - 0.5) * 30).toFixed(1)}%`) })
})
Scene.bind(stage)

shelf.on(m => {
  if (m.type === 'state') { S = m.state; refresh() }
  if (m.type === 'progress') { const p = $('#progress'); p.hidden = !m.text; p.textContent = m.text || ''
    if (m.cancel) { const b = document.createElement('button'); b.textContent = 'Cancel'; b.onclick = () => call('cancelUnpack'); p.append(b) } }
})
call('state').then(s => { S = s; render() })
