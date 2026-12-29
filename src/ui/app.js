'use strict'
const $ = s => document.querySelector(s)
const shelfEl = $('#shelf'), stage = $('#stage'), panel = $('#panel'), dexEl = $('#dex'), linkEl = $('#link'), playEl = $('#playing')
const shown = new Set() // Pokemon revealed one at a time
const app = $('#app'), dlg = $('#dialog')
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const media = (p, v = '') => `shelf://media/${encodeURIComponent(p)}${v ? `?v=${v}` : ''}`

let S = null, threeD = false
const V = { page: 'shelf', id: null, tab: 'about', q: '', sort: 'recent', only: '', folder: null, find: '', limit: 120, dexSave: '', dexShow: '', dexFind: '', dex: false, dexSel: null, fuse: null, link: false, view: 'far' }
let dexData = null, saveData = null, folderData = null, spriteData = null, spriteVersion = 1, systemFonts = null

const WALLS = { lagoon: 'Lagoon', berry: 'Berry', sky: 'Sky', plaster: 'Plaster', night: 'Night' }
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

// Only drawn when 3D graphics are not available.
const flatBox = g => `<span class="flatbox" style="${toneStyle(g)}">${g.cover || g.art ? `<img src="${media(g.cover || g.art)}" alt="">` : ''}${g.cover ? '' : `<b>${esc(g.title)}</b>`}</span>`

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
  r.style.setProperty('--scale', s.textScale / 100); r.style.setProperty('--glass', `rgba(6,8,11,${Math.min(90, Math.max(0, s.glass)) / 100})`)
  document.body.dataset.wall = s.wall
  const calm = !s.motion || matchMedia('(prefers-reduced-motion: reduce)').matches
  document.body.classList.toggle('calm', calm); document.body.classList.toggle('flat', !threeD)
  Room.setCalm(calm); Room.sounds = s.sounds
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

// The buttons that lie over the boxes in the room. Room says where each one goes.
function rows() {
  const list = visibleGames()
  if (!S.games.length) {
    return `<div class="empty glass"><h2>Your shelf is ready</h2><p>Drop a downloaded game here (.zip, .rar or .7z), a ROM, or a folder that already has games in it. Each game gets its own box.</p><button class="red" data-act="addGames" data-key="add">Add games</button></div>`
  }
  if (!list.length) return '<div class="empty glass"><h2>Nothing matches</h2><p>Try a different search or filter.</p></div>'
  return list.map(g => `<button class="slot ${g.missing ? 'gone' : ''}" data-act="open" data-id="${g.id}" data-key="g${g.id}" aria-label="${esc(g.title)}">${
    g.running ? '<span class="tag">Playing now</span>' : g.missing ? '<span class="tag">Missing</span>' : g.favorite ? '<span class="tag fav">Favorite</span>' : ''}${threeD ? '' : flatBox(g)}<span class="plate">${esc(g.title)}</span></button>`).join('')
}
function placeSlots(rects) {
  for (const [id, x, y, w, h] of rects) { const e = slot(id); if (e) e.style.cssText = `transform:translate(${x.toFixed(1)}px,${y.toFixed(1)}px);width:${w.toFixed(1)}px;height:${h.toFixed(1)}px` }
  placeSol()
  const n = $('#cases'); if (n) n.innerHTML = Room.cases > 1 ? `<button data-act="caseLeft" ${Room.at ? '' : 'disabled'} tabindex="-1" aria-label="Previous bookcase">‹</button><span>Bookcase ${Room.at + 1} of ${Room.cases}</span><button data-act="caseRight" ${Room.at < Room.cases - 1 ? '' : 'disabled'} tabindex="-1" aria-label="Next bookcase">›</button>` : ''
}
const forRoom = g => ({ id: g.id, title: g.title, band: system(g)?.short, kind: system(g) && `For ${system(g).name}`, developer: g.developer, synopsis: g.synopsis, missing: g.missing, tone: tone(g), art: g.art && media(g.art), cover: g.cover && media(g.cover), shots: g.shots.slice(0, 3).map(p => media(p)) })
let roomKey = ''
function furnish() {
  if (!threeD) return
  const list = visibleGames().map(forRoom)
  if (V.id && V.page !== 'shelf' && !list.some(g => g.id === V.id) && game()) list.push(forRoom(game()))
  const s = S.settings, key = JSON.stringify([list, s.wall, s.room, s.clock, s.dayMinutes, S.settings.headingFont, S.settings.bodyFont, S.fonts])
  if (key === roomKey) return
  roomKey = key
  const { headingFont: h, bodyFont: b, wall } = S.settings
  Room.setGames(list, { wall, room: s.room, clock: s.clock, minutes: s.dayMinutes, fonts: { head: `"${h}", Fredoka, sans-serif`, body: `"${b}", Figtree, sans-serif` }, onMove: placeSlots })
}

const opt = (v, label, cur) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(label)}</option>`

function shelfPage() {
  return `<div class="shelfpage"><div class="top"><h1>Pokemon Essentials Launcher</h1>${S.games.length ? `
    <input id="q" type="search" placeholder="Search" aria-label="Search games" value="${esc(V.q)}" data-key="q">
    <select id="only" aria-label="Show" data-key="only">${opt('', 'All games', V.only)}${opt('fav', 'Favorites', V.only)}${STATUS.slice(1).map(s => opt(s, s, V.only)).join('')}</select>
    <select id="sort" aria-label="Sort" data-key="sort">${opt('recent', 'Last played', V.sort)}${opt('name', 'Name', V.sort)}${opt('time', 'Time played', V.sort)}${opt('added', 'Newest here', V.sort)}</select>
    <button data-act="openOnline" data-key="net">Trade online</button>
    <button data-act="lookupAll" data-key="lk">Find info</button>
    <button data-act="addGames" data-key="add">Add games</button>` : ''}
    <button data-act="skins" data-key="skins">Handheld</button>
    <button data-act="room" data-key="room">Room</button>
    <button data-act="settings" data-key="set">Settings</button></div>
    <div class="wall" data-scroll="wall">${rows()}</div>${threeD && solLook().portrait === 'on' ? '<button class="solSpot" data-act="trainer" data-key="trainer" aria-label="Change Sol’s look"><span class="plate">Change Sol’s look</span></button>' : ''}<div id="cases"></div></div>`
}

const TABS = { about: 'About', saves: 'Saves', sprites: 'Other graphics', edit: 'Edit' }

const stagePage = g => `${threeD ? '' : flatBox(g)}<div class="hands"><button data-act="flip" data-key="flip">Turn over</button><button data-act="straight" data-key="straight">Straighten</button></div>`
function gamePage(g) {
  const sys = system(g), need = sys?.app && !S.emulators[sys.app.id], tabs = Object.entries(TABS).filter(([k]) => !sys || k !== 'sprites')
  return `<main class="paper" data-scroll="paper${V.tab}"><div class="crumb"><button data-act="back" data-key="back">Put it back</button><button data-act="favorite" data-key="fav" aria-pressed="${!!g.favorite}">Favorite</button><button data-act="gameFolder" data-key="gf">Folder</button></div>
    <h1>${esc(g.title)}</h1>
    <p class="sub">${[sys && esc(sys.name), g.developer && `By ${esc(g.developer)}`, esc(g.status), `${time(g.playSeconds)}${g.playSeconds < 60 ? ' played' : ' of play'}`, g.lastPlayed ? `last played ${day(g.lastPlayed)}` : ''].filter(Boolean).join(', ')}</p>
    <div class="hero ${sys && !sys.reads ? 'few' : ''}"><button class="play" data-act="play" data-key="play" ${g.running || g.missing || need ? 'disabled' : ''}>${g.running ? 'Playing now' : g.missing ? 'Game not found' : 'Play'}</button>
    ${sys && !sys.reads ? '' : `<button class="dexbtn" data-act="openDex" data-key="dexbtn"><i class="lens"></i>Pokédex</button><button class="dexbtn" data-act="openLink" data-key="linkbtn" ${g.missing ? 'disabled' : ''}><i class="swap" aria-hidden="true">⇄</i>Trade</button>`}<button class="dexbtn" data-act="openBadges" data-key="bdg"><i class="medal"></i>Badges</button></div>
    ${sys?.app ? `<p class="sub" style="margin-top:.9rem">${esc(sys.name)} games play in ${esc(sys.app.name)}, a free emulator that you install yourself. ${need ? 'Get it, then choose its program here.' : 'Its window is shown on the handheld\'s screen.'}</p><div class="bar">${need ? `<button data-act="emuSite" data-key="es">Get ${esc(sys.app.name)}</button>` : ''}<button ${need ? 'class="red"' : ''} data-act="emuPick" data-key="ep">${need ? 'Choose its program' : `Change the ${esc(sys.app.name)} program`}</button></div>` : ''}
    <div class="tabs" role="tablist">${tabs.map(([k, v]) => `<button role="tab" aria-selected="${V.tab === k}" data-act="tab" data-tab="${k}" data-key="t${k}">${v}</button>`).join('')}</div>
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

const KINDS = { auto: 'Before playing', manual: 'By you', edited: 'Before an edit', traded: 'Before a trade', replaced: 'Before a restore', deleted: 'Before deleting' }
const size = n => (n < 1e6 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`)
function romSaves(g, d) {
  if (system(g).app) return `<p class="sub">${esc(system(g).app.name)} keeps the saves of this game in its own folder.</p>`
  const main = d.list.find(f => f.file === 'game.sav'), quick = d.list.find(f => f.file === 'quick.state')
  const row = (f, name, more) => `<div class="save"><h3>${name}</h3><div class="facts"><span>Saved ${moment(f.mtime)}</span><span>${size(f.size)}</span></div>${more}</div>`
  return `${main ? row(main, 'Cartridge save', '<div class="bar" style="margin:0"><button data-act="romBackup" data-key="rb">Back up</button><button data-act="romExport" data-key="rx">Export</button></div>') : '<p class="sub">No save yet. It shows up after you save in the game.</p>'}${quick ? row(quick, 'Quick save', '<p class="sub">Load it with "Quick load" while you play.</p>') : ''}
  <div class="bar"><button data-act="romImport" data-key="ri" ${g.running ? 'disabled' : ''}>Import a save</button></div><p class="sub">A .sav or .srm file from another emulator works too.</p>
  <h2>Backups</h2>${d.backups.length ? `<div class="lines">${d.backups.map((b, i) => `<div><span>${moment(b.when)}<br><span class="sub">${KINDS[b.kind] || ''}</span></span><button data-act="romRestore" data-i="${i}" data-key="r${i}">Restore</button><button data-act="dropBackup" data-i="${i}" data-key="d${i}">Delete</button></div>`).join('')}</div>` : '<p class="sub">None yet. A backup is made each time you press Play.</p>'}`
}
function savesTab(g) {
  const d = saveData
  if (!d) return '<p class="sub">Reading saves</p>'
  if (d.rom) return romSaves(g, d)
  const cards = d.list.map((s, i) => {
    const n = s.info
    if (!n) return `<div class="save"><h3>${esc(s.file)}</h3><p class="facts">This save can't be read (${esc(s.error)}), but you can still back it up.</p><div class="bar"><button data-act="saveBackup" data-i="${i}" data-key="sb${i}">Back up</button></div></div>`
    return `<div class="save"><h3>${esc(n.name || s.file)}</h3><div class="facts"><span>${esc(s.file)}</span><span>Saved ${moment(s.mtime)}</span>${n.seconds != null ? `<span>${time(n.seconds)} played</span>` : ''}${n.mapName ? `<span>${esc(n.mapName)}</span>` : ''}<span>${plural(n.badges, 'badge')}</span>${n.money != null ? `<span>$${n.money.toLocaleString()}</span>` : ''}</div>
    <div class="party">${n.party.map(p => `<div class="mon"><i>${p.icon ? `<img data-anim crossorigin="anonymous" src="${media(p.icon)}" alt="">` : ''}</i><div><b>${esc(p.egg ? 'Egg' : p.name || monName(p))}</b><span>${[p.level && `Lv. ${p.level}`, p.name && !p.egg && monName(p), p.shiny && 'Shiny'].filter(Boolean).map(esc).join(', ')}</span></div></div>`).join('')}</div>
    <div class="bar" style="margin:0"><button data-act="saveEdit" data-i="${i}" data-key="se${i}">Edit</button><button data-act="saveBackup" data-i="${i}" data-key="sb${i}">Back up</button><button data-act="saveExport" data-i="${i}" data-key="sx${i}">Export</button><button data-act="saveDelete" data-i="${i}" data-key="sd${i}">Delete</button></div></div>`
  }).join('')
  return `${d.dir ? cards || '<p class="sub">The save folder is empty.</p>' : '<p class="sub">No saves found yet. They show up after you save in the game, or you can point to the folder yourself.</p>'}
  <div class="bar">${d.dir ? '<button data-act="saveImport" data-key="si">Import a save</button><button data-act="saveDir" data-key="so">Open save folder</button>' : ''}<button data-act="saveDirPick" data-key="sp">Choose save folder</button></div>
  <h2>Backups</h2>${d.backups.length ? `<div class="lines">${d.backups.map((b, i) => `<div><span>${moment(b.when)}, ${esc(b.file)}<br><span class="sub">${KINDS[b.kind] || ''}</span></span><button data-act="restore" data-i="${i}" data-key="r${i}">Restore</button><button data-act="dropBackup" data-i="${i}" data-key="d${i}">Delete</button></div>`).join('')}</div>` : '<p class="sub">None yet. A backup is made each time you press Play.</p>'}`
}
const monName = p => p.speciesName || (typeof p.species === 'number' ? `No. ${p.species}` : nice(p.species))

// 2 caught, 1 seen, 0 neither
function dexState() {
  const use = dexData.saves.filter(s => !V.dexSave || s.file === V.dexSave)
  const seen = new Set(use.flatMap(s => s.seen)), owned = new Set(use.flatMap(s => s.owned))
  const has = (set, e) => set.has(e.key) || set.has(e.internal)
  return e => (has(owned, e) ? 2 : has(seen, e) ? 1 : 0)
}
const crop = p => (p.cell ? ` style="object-view-box:xywh(${p.cell.x}px ${p.cell.y}px ${p.cell.size}px ${p.cell.size}px)"` : '')
const art = (p, more = 'loading="lazy"') => `<img ${more} ${p.cell ? '' : 'data-anim crossorigin="anonymous"'} src="${dexPic(p)}"${crop(p)} alt="">`
const dexPic = p => (p.mon ? `shelf://mon/${p.mon}` : p.packed ? `shelf://packed/${V.id}/${encodeURIComponent(p.packed)}` : media(p.path, spriteVersion))
function dexGrid(g) {
  if (V.dexShow === 'fused') return fusedGrid()
  const st = dexState(), q = V.dexFind.trim().toLowerCase()
  const cards = dexData.entries.map((e, i) => {
    const s = st(e), open = g.spoilers || s > 0 || shown.has(e.key), name = open ? e.name : '???'
    if (V.dexShow && s !== Number(V.dexShow)) return ''
    if (q && !name.toLowerCase().includes(q) && String(e.num) !== q) return ''
    const p = e.pics[e.main]
    return `<button class="mono ${open ? '' : 'hid'}" data-act="dexMon" data-i="${i}" data-key="x${i}" aria-current="${i === V.dexSel}" aria-label="No. ${e.num} ${esc(open ? name : 'not seen yet')}${s === 2 ? ', caught' : ''}"><span class="num">${String(e.num).padStart(3, '0')}</span>${s === 2 ? '<i class="ball"></i>' : ''}<span class="frame">${p ? art(p) : '<em>?</em>'}</span><b>${esc(name)}</b></button>`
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
  if (V.fuse) return fuseMaker(g)
  const e = dexData.entries[V.dexSel]
  if (!e) return '<div class="hint">Choose a Pokémon to see its sprites.</div>'
  const s = dexState()(e), big = e.pics[e.main]
  if (!s && !g.spoilers && !shown.has(e.key)) {
    return `<h2>No. ${e.num}</h2><p>Not seen yet in this game.</p><div class="mystery">${big ? art(big, '') : '?'}</div><button data-act="reveal" data-key="reveal">Show it anyway</button>`
  }
  const packed = e.pics.some(p => p.packed)
  return `<h2>${esc(e.name)}</h2><p>No. ${e.num}. ${s === 2 ? 'Caught' : s ? 'Seen, not caught' : 'Not seen yet'}.</p>${packed ? '<p>This game keeps its sprites in a packed file, so they can be viewed but not replaced.</p>' : ''}
  <div class="variants">${e.pics.map((p, i) => `<figure><div class="frame">${art(p)}</div><figcaption>${esc(p.label)}${p.changed ? ' (changed)' : ''}</figcaption>${p.packed || p.mon ? '' : `<button data-act="swap" data-i="${i}" data-key="sw${i}">Replace</button>${p.changed ? `<button data-act="unswap" data-i="${i}" data-key="us${i}">Put original back</button>` : ''}<button data-act="takeOut" data-i="${i}" data-key="to${i}">Export</button>`}</figure>`).join('')}</div>${e.pics.length ? '' : '<p>No sprites were found for this Pokémon.</p>'}`
}

function drawDex() {
  const g = game(), d = dexData
  if (!V.dex || !g || !$('#dexGrid')) return
  setHTML($('#dexKeys'), `${d?.fusion ? `<button data-act="fuseMode" data-key="fm" aria-pressed="${!!V.fuse}">${V.fuse ? 'Leave the fusion lab' : 'Fuse two Pokémon'}</button>` : ''}<button data-act="spoilers" data-key="spo" aria-pressed="${!!g.spoilers}">${g.spoilers ? 'Spoiler mode is on' : 'Spoiler mode is off'}</button><button data-act="closeDex" data-key="cdx">Close</button>`)
  if (!d) return
  if (!d.entries.length) {
    setHTML($('#dexGrid'), `<div class="hint">${esc(d.problem ? d.problem + '.' : 'This game\'s Pokémon list could not be read. It may store its data in its own way.')}</div>`)
    return
  }
  const st = dexState(), n = [0, 0, 0]
  d.entries.forEach(e => n[st(e)]++)
  setHTML($('#dexTally'), `<b>${n[2]}</b> caught, <b>${n[1] + n[2]}</b> seen of ${d.entries.length}${d.saves.length ? '' : '. No readable save yet'}`)
  setHTML($('#dexDeck'), `<input id="dexFind" type="search" placeholder="Name or number" aria-label="Search the Pokédex" data-key="dexFind">
  <select id="dexShow" aria-label="Show" data-key="dexShow">${opt('', 'Show all', V.dexShow)}${opt('2', 'Caught', V.dexShow)}${opt('1', 'Seen, not caught', V.dexShow)}${opt('0', 'Not seen', V.dexShow)}${d.fusion ? opt('fused', 'Fusions met', V.dexShow) : ''}</select>
  ${d.saves.length > 1 ? `<select id="dexSave" aria-label="Save" data-key="dexSave">${opt('', 'All saves', V.dexSave)}${d.saves.map(x => opt(x.file, `${x.name || 'Save'} (${x.file})`, V.dexSave)).join('')}</select>` : ''}`)
  if ($('#dexFind').value !== V.dexFind) $('#dexFind').value = V.dexFind
  setHTML($('#dexGrid'), dexGrid(g))
  if (setHTML($('#dexInfo'), dexDetail(g))) mixNow()
}

// ---- the fusion lab (Infinite Fusion only) -----------------------------------------

let fusedList = null, fusing = 0
const fusedSets = () => { const use = dexData.saves.filter(s => !V.dexSave || s.file === V.dexSave); return { seen: new Set(use.flatMap(s => s.fusedSeen || [])), owned: new Set(use.flatMap(s => s.fusedOwned || [])) } }
function fusedGrid() {
  const { seen, owned } = fusedSets(), keys = [...new Set([...owned, ...seen])], mark = keys.join()
  if (!keys.length) return '<p class="sub hint">No fusions yet in this save. Any that you see or catch show up here.</p>'
  if (fusedList?.mark !== mark) {
    fusedList = { mark, all: null }
    call('fusions', V.id, keys).then(all => { fusedList = { mark, all }; drawDex() }, () => {})
  }
  const q = V.dexFind.trim().toLowerCase()
  if (!fusedList.all) return '<p class="sub hint">Reading fusions</p>'
  return fusedList.all.filter(f => !q || f.name.toLowerCase().includes(q)).map(f => `<button class="mono" data-act="fusePick" data-head="${f.head}" data-body="${f.body}" data-key="${f.key}">${owned.has(f.key) ? '<i class="ball"></i>' : ''}<span class="frame">${f.pic ? art(f.pic) : '<em>?</em>'}</span><b>${esc(f.name)}</b></button>`).join('') || '<p class="sub">Nothing matches.</p>'
}
const byNum = n => dexData.entries.find(e => e.num === n)
const knownMon = e => game().spoilers || shown.has(e.key) || dexState()(e) > 0
function fuseMaker(g) {
  const F = V.fuse, R = F.result, half = (k, label) => { const e = F[k] && byNum(F[k]); return `<button class="half-pick ${e && !knownMon(e) ? 'hid' : ''}" data-act="fuseSlot" data-slot="${k}" data-key="fs${k}" aria-pressed="${F.slot === k}"><span class="frame">${e?.pics[e.main] ? art(e.pics[e.main], '') : '<em>+</em>'}</span><b>${e ? esc(knownMon(e) ? e.name : '???') : `Choose the ${label}`}</b><small>${label === 'head' ? 'Head' : 'Body'}</small></button>` }
  const STAT = { HP: 'HP', ATTACK: 'Attack', DEFENSE: 'Defense', SPECIAL_ATTACK: 'Sp. Atk', SPECIAL_DEFENSE: 'Sp. Def', SPEED: 'Speed' }
  const met = R && fusedSets(), open = R && (g.spoilers || met.seen.has(R.key) || met.owned.has(R.key) || shown.has(R.key) || [byNum(R.head), byNum(R.body)].every(knownMon))
  const total = R?.base && Object.values(R.base).reduce((a, b) => a + b, 0)
  return `<div class="lab"><h2>Fusion lab</h2><p>Pick two Pokémon from the list. The head gives the face, and the body gives the shape.</p>
  <div class="pair">${half('head', 'head')}<button data-act="fuseSwap" data-key="fsw" aria-label="Swap head and body" ${F.head && F.body ? '' : 'disabled'}>⇄</button>${half('body', 'body')}</div>
  ${R ? `<div class="mix" data-run="${F.run}"><i class="from">${byNum(R.head)?.pics[0] ? art(byNum(R.head).pics[byNum(R.head).main], '') : ''}</i><i class="from to">${byNum(R.body)?.pics[0] ? art(byNum(R.body).pics[byNum(R.body).main], '') : ''}</i><i class="flash"></i><i class="born ${open ? '' : 'hid'}">${R.pics[F.pic || 0] ? art(R.pics[F.pic || 0], '') : '<em>?</em>'}</i></div>
  <div class="about"><h2>${open ? esc(R.name) : '???'}</h2><p>${met.owned.has(R.key) ? 'Caught in this game' : met.seen.has(R.key) ? 'Seen, not caught' : 'Not met yet'}. Fusion ${R.head}.${R.body}</p>
  ${open ? `<p class="types">${R.types.map(t => `<span data-type="${esc(t)}">${esc(nice(t))}</span>`).join('')}</p>
  ${R.base ? `<div class="stats">${Object.entries(STAT).map(([k, l]) => `<span>${l}</span><meter min="0" max="180" value="${R.base[k]}"></meter><b>${R.base[k]}</b>`).join('')}<span>Total</span><i></i><b>${total}</b></div>` : ''}
  ${R.abilities.length ? `<p>Possible abilities: ${R.abilities.map(a => esc(nice(a))).join(', ')}</p>` : ''}
  <div class="variants">${R.pics.map((p, i) => `<figure><div class="frame">${art(p)}</div><figcaption>${esc(p.label)}</figcaption>${i === (F.pic || 0) ? '' : `<button data-act="fuseShow" data-i="${i}" data-key="fv${i}">Show</button>`}<button data-act="fuseOut" data-i="${i}" data-key="fo${i}">Export</button>${p.kind === 'local' ? `<button data-act="fuseDrop" data-i="${i}" data-key="fd${i}">Remove</button>` : ''}</figure>`).join('')}</div>
  ${R.pics.length ? '' : '<p>The game has not downloaded a picture for this fusion yet.</p>'}${R.missing ? `<p>${plural(R.missing, 'more drawing')} of this fusion will appear once the game downloads ${R.missing > 1 ? 'them' : 'it'}.</p>` : ''}
  <button data-act="fuseDraw" data-key="fdr">Use my own picture</button>` : '<button data-act="fuseReveal" data-key="frv">Show it anyway</button>'}</div>` : ''}</div>`
}
function mixNow() { // plays the merge once for each new pair
  const m = $('.mix')
  if (!m || fusing === Number(m.dataset.run) || Room.isCalm()) return
  fusing = Number(m.dataset.run); m.classList.add('go')
}
async function fuseNow() {
  const F = V.fuse
  if (!F?.head || !F.body) return drawDex()
  drawDex()
  const r = await call('fuse', V.id, F.head, F.body)
  if (V.fuse !== F || F.head !== r.head || F.body !== r.body) return
  Object.assign(F, { result: r, pic: 0, run: (F.run || fusing) + 1 }); drawDex(); $('#dexInfo').scrollTop = 0
}

const pause = ms => new Promise(r => setTimeout(r, ms))
// The room holds still behind a full-screen device, so the graphics card can rest.
const restRoom = () => { if (threeD) Room.pause(true) }
document.addEventListener('error', e => { if (e.target.src?.startsWith('shelf://mon/')) e.target.style.visibility = 'hidden' }, true) // offline, or no such picture
async function openDex() {
  if (V.dex) return
  V.dex = true; restRoom()
  delete scrolls.dex
  if (dexData?.rom) dexData = null // its save may have changed since
  const loading = dexData ? Promise.resolve() : loadDex()
  loading.catch(() => {})
  dexEl.innerHTML = DEVICE; parts.clear()
  dexEl.hidden = false; dexEl.dataset.phase = 'off'
  render()
  if (Room.isCalm()) { await loading.catch(() => {}); dexEl.dataset.phase = 'on'; drawDex() } else {
    let skip = false
    const hurry = () => { skip = true }
    dexEl.addEventListener('pointerdown', hurry, { once: true })
    const step = async (phase, ms) => {
      if (!V.dex) return
      dexEl.dataset.phase = phase
      for (const end = performance.now() + ms; performance.now() < end && !skip;) await pause(40)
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
  ;(app.querySelector('#dexGrid .mono') || $('#dexKeys button:last-child'))?.focus({ preventScroll: true })
}
async function closeDex() {
  if (!V.dex) return
  V.dex = false; V.fuse = null; Room.pause(false)
  if (!Room.isCalm()) { dexEl.dataset.phase = 'shut'; await pause(420); dexEl.dataset.phase = 'off'; await pause(480) }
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
  <h2>Room</h2><div class="bar"><button data-act="room" data-key="room2">Change the room</button></div>
  <label style="margin-top:1.1rem">Menu background<select data-set="glass" id="set-glass" data-key="glass">${[[10, 'Almost clear'], [24, 'See-through'], [48, 'Darker'], [85, 'Nearly solid']].map(([n, l]) => `<option value="${n}" ${n === s.glass ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
  <label>Graphics<select data-set="graphics" id="set-graphics" data-key="graphics">${opt('high', 'Full', s.graphics)}${opt('light', 'Lighter, for slower computers', s.graphics)}</select></label>
  ${check('motion', 'Animations')}${check('sounds', 'Sounds')}
  <h2>Playing</h2><label>Games play<select data-set="playIn" id="set-playIn" data-key="playIn">${opt('handheld', 'Inside the handheld', s.playIn)}${opt('window', 'In their own window', s.playIn)}</select></label>
  <label>When a game starts in its own window<select data-set="onLaunch" id="set-onLaunch" data-key="onLaunch">${opt('minimize', 'Minimize the shelf, and bring it back after', s.onLaunch)}${opt('stay', 'Leave the shelf open', s.onLaunch)}</select></label>
  ${check('backupBeforePlay', 'Back up saves before every session (keeps the last 10 for each save)')}
  <label>Nintendo 64 games run in<select data-set="n64core" id="set-n64core" data-key="n64core">${opt('mupen64plus_next', 'Mupen64Plus-Next', s.n64core)}${opt('parallel_n64', 'ParaLLEl N64, if a game looks wrong in the other', s.n64core)}</select></label>
  ${check('fadeButtons', 'Fade the buttons away while playing, until you point at them')}
  ${check('startFullscreen', 'Open in full screen')}${check('onlineLookup', 'Look up new games online: get the game list, and read the page of each game you add')}
  <div class="bar"><button data-act="skins" data-key="skins2">Change how the handheld looks</button></div>
  ${Object.entries(Object.fromEntries(Object.values(S.systems).filter(x => x.app).map(x => [x.app.id, x]))).map(([k, x]) => `<div class="lines"><div><span>${esc(x.app.name)}, for ${esc(Object.values(S.systems).filter(y => y.app?.id === k).map(y => y.name).join(' and '))}<br><code>${esc(S.emulators[k] || 'Not chosen yet')}</code></span><button data-act="emuPick" data-app="${k}" data-key="ep${k}">Choose</button><button data-act="emuSite" data-app="${k}" data-key="es${k}">Website</button></div></div>`).join('')}
  <h2>Library folder</h2><p class="sub">Archives are unpacked here, and games you move go here.</p><p style="margin-top:.5rem"><code>${esc(S.installDir)}</code></p><div class="bar"><button data-act="pickInstallDir" data-key="pid">Change</button><button data-act="openInstallDir" data-key="oid">Open it</button></div>
  <h2>Folders to check for games</h2><div class="lines">${S.folders.map((f, i) => `<div><code>${esc(f)}</code><button data-act="dropFolder" data-i="${i}" data-key="df${i}">Forget</button></div>`).join('')}</div>
  <div class="bar"><button data-act="addFolder" data-key="add">Add a folder</button>${S.folders.length ? '<button data-act="rescan" data-key="rs">Check for new games</button>' : ''}</div>
  <h2>Add to Steam</h2><ol><li>In Steam, open the Games menu and choose "Add a Non-Steam Game to My Library".</li><li>Tick Pokemon Essentials Launcher in the list, or press Browse and pick the file below.</li><li>Press "Add Selected Programs".</li></ol>
  <p><code>${esc(S.exe)}</code></p><div class="bar"><button data-act="copyExe" data-key="ce">Copy the path</button><button data-act="showExe" data-key="sh">Show the file</button></div>
  <h2>Controller and keyboard</h2><p class="sub">Move with the stick, D-pad or arrow keys. A or Enter opens, B or Escape goes back, Start plays the open game. Drag the box or use the right stick to turn it, and scroll to zoom. On the shelf, scrolling moves to the next bookcase. F11 toggles full screen.</p><p class="sub" style="margin-top:.6rem">ROMs start with the arrow keys, Z for A, X for B, A for X, S for Y, Q and E for L and R, Enter for Start and V for Select. Change them with "Set buttons" while you play. On a controller, hold Start and Select for a second to take the cartridge out.</p></div></main>`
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
const SIDE = ['game', 'settings', 'skin', 'room', 'trainer'] // pages with a menu at the right
const slot = id => shelfEl.querySelector(`.slot[data-id="${id}"]`)
function render() {
  dress()
  if (V.page === 'game' && !game()) { V.page = 'shelf'; V.dex = V.badges = false; dexEl.hidden = badgesEl.hidden = true }
  const g = V.page === 'game' ? game() : null
  setHTML(shelfEl, shelfPage())
  furnish(); if (threeD) placeSlots(Room.rects())
  setHTML(stage, g ? stagePage(g) : V.page === 'skin' && threeD ? '<div class="hands"><button data-act="straight" data-key="straight">Straighten</button></div>' : '')
  if (SIDE.includes(V.page)) setHTML(panel, g ? gamePage(g) : { skin: skinPage, room: roomPage, trainer: trainerPage, settings: settingsPage }[V.page]())
  if (V.page !== 'skin' && shownSkin) hideSkin()
  if (V.page === 'skin') showSkin()
  app.dataset.page = V.page
  showSol()
  shelfEl.inert = V.page !== 'shelf' || V.link; panel.inert = !SIDE.includes(V.page) || V.dex || V.link || V.badges; stage.inert = !['game', 'skin'].includes(V.page) || V.dex || V.link || V.badges
  drawDex(); drawLink(); drawAwards()
}

// Do not wipe a half-written form when something changes in the background.
let dirty = false
function refresh() { if (V.page === 'game' && V.tab === 'edit' && dirty) return; render() }

function go(page, extra = {}) {
  dirty = false
  Object.assign(V, { page }, extra)
  render()
}
async function loadSaves() { const id = V.id; saveData = null; const d = await call(game().system ? 'romSaves' : 'saves', id); if (V.id === id) { saveData = d; if (V.tab === 'saves') refresh() } }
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
  const before = new Set(S.games.map(g => g.id))
  const r = await call('sort', paths)
  if (r.unknown.length && !r.archives.length && !r.games.length && !r.others.length) return toast(`No RPG Maker XP game or ROM was found in ${r.unknown.join(', ')}`, true)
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
    const row = (g, on) => `<label class="check"><input type="checkbox" name="g" value="${esc(g.system ? g.exe : g.dir)}" ${on ? 'checked' : ''}><span>${esc(g.title)}<br><code>${esc(g.system ? `${system(g).name}, ${g.exe}` : g.dir)}</code></span></label>`
    const a = await show(`<h2>${plural(fresh.length + others.length, 'game')} found</h2>${fresh.map(g => row(g, true)).join('')}${others.length ? `<p>These are RPG Maker XP games, but don't look like Pokémon Essentials:</p>${others.map(g => row(g, false)).join('')}` : ''}
    <p class="sub">Moving puts each game in ${esc(S.installDir)}, saves included.</p><div class="end"><button value="">Cancel</button><button value="stay">Leave them where they are</button><button class="red" value="move">Move to my library</button></div>`)
    if (a) {
      const dirs = a.form.getAll('g')
      const out = await call('addGames', dirs, a.choice === 'move')
      if (out.kept.length) return toast(`Copied, but the old folder could not be removed: ${out.kept.join(', ')}`, true)
      done.push(...[...fresh, ...others].filter(g => dirs.includes(g.system ? g.exe : g.dir)).map(g => g.title))
    }
  } else if (r.games.length && !r.archives.length) toast('Already on the shelf')
  if (done.length) toast(`Added ${done.length > 3 ? plural(done.length, 'game') : done.join(', ')}`)
  await lookUpNew(before)
}
async function addGames() {
  const r = await show(`<h2>Add games</h2><p>You can also drop archives, ROMs or folders straight onto the shelf. ROMs can be for Game Boy, Game Boy Color, Game Boy Advance, DS, Nintendo 64, 3DS, GameCube and Wii.</p><div class="bar"><button class="red" value="zip" autofocus>Choose a .zip, .rar, .7z or ROM</button><button value="folder">Add a folder</button></div><p class="sub">Games are installed in ${esc(S.installDir)}. You can change that in Settings.</p><div class="end"><button value="">Cancel</button></div>`)
  if (r) await takeIn(await call(r.choice === 'zip' ? 'pickArchives' : 'pickFolder'))
}

async function addFolder(dir) {
  const before = new Set(S.games.map(g => g.id))
  const r = await call('addFolder', dir)
  if (!r) return
  if (r.others.length) {
    const a = await show(`<h2>${r.added ? `Added ${plural(r.added, 'game')}` : 'Is one of these yours?'}</h2><p>These are RPG Maker XP games, but they don't look like Pokémon Essentials. Tick any that belong on the shelf.</p>
    ${r.others.map((o, i) => `<label class="check"><input type="checkbox" name="o" value="${i}"><span>${esc(o.title)}<br><code>${esc(o.dir)}</code></span></label>`).join('')}<div class="end"><button value="">Skip</button><button class="red" value="ok">Add ticked</button></div>`)
    if (a) await call('addOthers', a.form.getAll('o').map(i => r.others[i]))
    return lookUpNew(before)
  }
  toast(r.added ? `Added ${plural(r.added, 'game')}` : r.found ? 'Those games are already on the shelf' : 'No RPG Maker XP games or ROMs were found in that folder', !r.found)
  await lookUpNew(before)
}

// ---- what buttons do ---------------------------------------------------------
const backup = i => saveData.backups[i]
const act = {
  addFolder: () => addFolder(),
  settings: () => { scrolls.settings = 0; go('settings'); Room.haze(0.8) },
  async back() {
    const id = V.id, was = V.page
    if (was === 'game') { app.dataset.page = 'leaving'; if (threeD) await Room.putBack() } else Room.haze(0)
    if (was === 'trainer') {
      if (threeD) Room.solClose(0)
      if (V.trainerFrom === 'room') {
        go('room'); if (threeD) { Room.haze(0); Room.aside(1) }
        $('[data-key=roomTrainer]')?.focus({ preventScroll: true })
      } else {
        go('shelf')
        ;($('[data-key=trainer]') || $('[data-key=room]'))?.focus({ preventScroll: true })
      }
      return
    }
    if (was === 'room') Room.aside(0)
    if (was === 'skin' && V.from === 'settings') { V.from = ''; Room.haze(0.8); return go('settings') }
    go('shelf')
    ;(was === 'game' ? slot(id) : app.querySelector({ skin: '[data-key=skins]', room: '[data-key=room]' }[was] || '[data-key=set]'))?.focus({ preventScroll: true })
  },
  async open(d) {
    dexData = saveData = folderData = spriteData = fusedList = null; Object.assign(V, { dexSave: '', dexShow: '', dexFind: '', dex: false, badges: false, dexSel: null, fuse: null, link: false }); shown.clear(); for (const k in scrolls) if (k.startsWith('paper')) scrolls[k] = 0
    go('game', { id: d.id, tab: 'about' }); app.querySelector('.play')?.focus({ preventScroll: true })
    if (threeD) { share(); await Room.take(d.id) }
  },
  caseLeft: () => { Room.goCase(Room.at - 1) }, caseRight: () => { Room.goCase(Room.at + 1) },
  async tab(d) {
    dirty = false; V.tab = d.tab; render()
    if (d.tab === 'saves') await loadSaves()
    if (d.tab === 'sprites' && !folderData) {
      folderData = (await call('spriteFolders', V.id)).filter(f => !/^Pokemon\/(Front|Back|Icons)/i.test(f.dir))
      if (folderData.length) await loadFolder((folderData.find(f => /^(Trainers|Characters)$/i.test(f.dir)) || folderData[0]).dir); else refresh()
    }
  },
  play: () => (isRom(game()) || (threeD && S.settings.playIn === 'handheld') ? playInside() : call('launch', V.id)),
  ...playActs, ...skinActs, ...roomActs, ...trainerActs, ...badgeActs,
  emuSite: d => call('emulatorSite', d.app || system(game()).app.id), emuPick: d => call('pickEmulator', d.app || system(game()).app.id),
  async romBackup() { await call('romBackup', V.id); toast('Backed up'); loadSaves() },
  async romExport() { if (await call('romExport', V.id)) toast('Exported') },
  async romImport() { if (await call('romImport', V.id)) { toast('Imported'); loadSaves() } },
  async romRestore(d) { const b = backup(d.i); if (await ask('Restore this backup?', `The save goes back to how it was on ${moment(b.when)}. The current one is backed up first.`, 'Restore')) { await call('romRestore', V.id, b.id); toast('Restored'); loadSaves() } },
  addGames, openDex, closeDex, openLink, closeLink, flip: () => Room.flip(), straight: () => Room.straight(),
  ...netActs, openOnline: () => openLink(true), linkOnline: async () => { await closeLink(); await openLink(true) },
  linkMon: d => pickLink(d), linkGo: () => doTrade(), linkAgain: () => linkAgain(),
  fuseMode() { V.fuse = V.fuse ? null : { slot: 'head' }; if (V.fuse && V.dexSel != null && byNum(dexData.entries[V.dexSel].num)?.num <= dexData.fusion.max) Object.assign(V.fuse, { head: dexData.entries[V.dexSel].num, slot: 'body' }); drawDex() },
  fuseSlot(d) { V.fuse.slot = d.slot; drawDex() },
  fuseSwap() { const F = V.fuse; [F.head, F.body] = [F.body, F.head]; return fuseNow() },
  fusePick(d) { V.fuse = { slot: 'head', head: Number(d.head), body: Number(d.body), run: fusing }; return fuseNow() },
  fuseShow(d) { V.fuse.pic = Number(d.i); drawDex(); $('#dexInfo').scrollTop = 0 },
  fuseReveal() { shown.add(V.fuse.result.key); drawDex() },
  async fuseOut(d) { const R = V.fuse.result, p = R.pics[d.i]; if (await call('exportSprite', V.id, p.rel, p.cell, `${R.name} ${p.label}`)) toast('Exported') },
  async fuseDraw() { const out = await call('drawFusion', V.id, V.fuse.result.head, V.fuse.result.body); if (out) { spriteVersion++; toast(out.sameSize ? 'Added. The game uses your picture for this fusion' : 'Added. Pictures that are 96 or 288 pixels square look best', !out.sameSize); await fuseNow() } },
  async fuseDrop(d) { await call('removeFusionDrawing', V.id, V.fuse.result.pics[d.i].rel); toast('Removed. It is in the Recycle Bin'); await fuseNow() },
  dexMon(d) {
    if (V.fuse) {
      const F = V.fuse, e = dexData.entries[d.i]
      if (e.num > dexData.fusion.max) return toast('Triple fusions can\'t be fused again', true)
      F[F.slot] = e.num; F.slot = F.slot === 'head' ? 'body' : 'head'; return fuseNow()
    }
    V.dexSel = Number(d.i); drawDex(); $('#dexInfo').scrollTop = 0; if (padding) ($('#dexInfo button') || document.activeElement).focus() },
  reveal() { shown.add(dexData.entries[V.dexSel].key); drawDex() },
  async swap(d) { const out = await call('replaceSprite', V.id, pic(d.i).rel, null, pic(d.i).cell); if (out) { tellSwap(out); await afterSwap() } },
  async unswap(d) { await call('restoreSprite', V.id, pic(d.i).rel); toast('Original restored'); await afterSwap() },
  async takeOut(d) { if (await call('exportSprite', V.id, pic(d.i).rel, pic(d.i).cell, `${dexData.entries[V.dexSel].name} ${pic(d.i).label}`)) toast('Exported') },
  spoilers: () => call('updateGame', V.id, { spoilers: !game().spoilers }),
  async moveIn() { const k = await call('moveGame', V.id); toast(k ? `Copied, but the old folder could not be removed: ${k}` : 'Moved to your library', !!k) },
  pickInstallDir: () => call('pickInstallDir'), openInstallDir: () => call('openInstallDir'),
  async capture() { if (isRom(game()) || (threeD && S.settings.playIn === 'handheld')) return playInside(true); await call('launch', V.id, true); toast('Let the game reach its title screen. Pictures are taken over the first 30 seconds.') },
  favorite: () => call('updateGame', V.id, { favorite: !game().favorite }),
  gameFolder: () => call('openGameFolder', V.id),
  source: () => call('openSource', V.id),
  browse, shot: d => shot(d.i), addShots: () => call('addShots', V.id),
  async lookupOne() {
    const id = V.id, r = await lookUp([id])
    if (r.found) toast('Found it, and read its page')
    else if (r.failed.length) toast('Its page could not be read just now. "Open web page" shows it in your browser', true)
    else if (V.page === 'game' && V.id === id) { toast('It is not in the game list yet, so here is a web search'); await browse() }
  },
  async lookupAll() {
    const any = S.games.some(g => !g.synopsis)
    if (!any) return toast('Every game already has a synopsis')
    const r = await lookUp(), names = ids => ids.map(i => `<li>${esc(S.games.find(g => g.id === i)?.title)}</li>`).join('')
    await show(`<h2>Found ${plural(r.found, 'game')}</h2>${r.missed.length ? `<p>These are not in the game list yet. Open one and use "Find its page myself", and the shelf remembers the page.</p><ul>${names(r.missed)}</ul>` : ''}${r.failed.length ? `<p>The pages of these could not be read just now:</p><ul>${names(r.failed)}</ul>` : ''}<div class="end"><button class="red" value="">Done</button></div>`)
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
  async rescan() { const before = new Set(S.games.map(g => g.id)), n = await call('rescan'); toast(n ? `Added ${plural(n, 'game')}` : 'No new games'); await lookUpNew(before) },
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
  if (e.target.dataset.net && e.target.type !== 'checkbox') return netInput(e.target)
  if (e.target.id === 'q') { V.q = e.target.value; $('.wall').innerHTML = rows(); parts.delete('shelf'); furnish(); if (threeD) placeSlots(Room.rects()) }
  if (e.target.id === 'dexFind') { V.dexFind = e.target.value; setHTML($('#dexGrid'), dexGrid(game())) }
  if (e.target.id === 'find') { V.find = e.target.value; V.limit = 120; render() }
  if (e.target.closest('#editForm')) dirty = true
})
app.addEventListener('change', e => {
  const t = e.target
  if (t.dataset.link) return changeLink(t)
  if (t.dataset.net) return netChange(t).catch(() => {})
  if (['sort', 'only', 'dexShow', 'dexSave'].includes(t.id)) { V[t.id] = t.value; render() }
  if (t.dataset.set === 'graphics') toast('The new graphics setting is used the next time the shelf opens')
  if (t.dataset.set) call('settings', { [t.dataset.set]: t.type === 'checkbox' ? t.checked : ['textScale', 'glass', 'dayMinutes'].includes(t.dataset.set) ? Number(t.value) : t.value }).catch(() => {})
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
  if (paths.length && !dlg.open) { if (V.dex || V.badges || V.link || V.page === 'playing') return; if (V.page !== 'shelf') { Room.drop(); Room.relax(); Room.aside(0); go('shelf') }; takeIn(paths).catch(() => {}) }
})
let sizing
addEventListener('resize', () => { clearTimeout(sizing); sizing = setTimeout(() => { if (V.page === 'playing') seatAgain(false); else share() }, 80) })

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
function back() { if (dlg.open) dlg.close(''); else if (V.dex) closeDex(); else if (V.badges) closeBadges(); else if (V.link) closeLink(); else if (V.page === 'playing') { if (V.view === 'full' && seat?.state === 'on') setPlayView(smaller()); else takeCart() } else if (V.page !== 'shelf' && !busy.has('back')) { busy.add('back'); act.back().finally(() => busy.delete('back')) } }
addEventListener('keydown', e => {
  if (e.key === 'F11') { e.preventDefault(); if (V.page === 'playing') { if (seat?.state === 'on') act.viewFull() } else call('fullscreen'); return }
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
  if (seat?.frame && !dlg.open) { // the game has the controller, except for Start and Select held together
    for (const k in held) held[k] = Infinity
    if (!(b(8) && b(9))) seat.hold = 0; else if (!seat.hold) seat.hold = now; else if (now - seat.hold > 900) { seat.hold = Infinity; takeCart() }
    return
  }
  const hit = (k, on, fn, repeat) => {
    if (!on) { held[k] = 0; return }
    if (!held[k]) { held[k] = now + (repeat ? 380 : Infinity); fn() } else if (now > held[k]) { held[k] = now + 130; fn() }
  }
  const [x, y, rx = 0, ry = 0] = g.axes
  if (g.buttons.some(q => q.pressed)) padding = true
  if (V.page === 'game' && !V.dex && !V.badges && !V.link && Math.hypot(rx, ry) > 0.2) Room.spin(rx * 0.07, ry * 0.05)
  hit('l', b(14) || x < -0.6, () => move(-1, 0), true); hit('r', b(15) || x > 0.6, () => move(1, 0), true)
  hit('u', b(12) || y < -0.6, () => move(0, -1), true); hit('d', b(13) || y > 0.6, () => move(0, 1), true)
  hit('a', b(0), () => { const t = document.activeElement; if (t.tagName === 'SELECT') { t.selectedIndex = (t.selectedIndex + 1) % t.options.length; t.dispatchEvent(new Event('change', { bubbles: true })) } else t.click() })
  hit('b', b(1), back)
  hit('s', b(9), () => { if (V.page === 'game' && !V.dex && !V.badges && !V.link && !dlg.open) $('.play')?.click() })
}
requestAnimationFrame(pad)

// Your head moves a little with the pointer, and the box can be turned by hand.
const share = () => { if (V.page === 'skin') { shownSkin = ''; return showSkin() } return Room.settle(V.page === 'game' ? panel.offsetWidth / innerWidth : 0) }
addEventListener('pointermove', e => { if (V.page !== 'playing') Room.leanTo(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight * 2 - 1)) })
shelfEl.addEventListener('pointerover', e => Room.focus(e.target.closest('.slot')?.dataset.id || null))
shelfEl.addEventListener('focusin', e => { if (e.target.matches('.slot')) Room.focus(e.target.dataset.id, true) })
shelfEl.addEventListener('focusout', () => Room.focus(null))
let rolled = 0
shelfEl.addEventListener('wheel', e => { if (V.page === 'shelf' && e.timeStamp - rolled > 420 && Room.goCase(Room.at + Math.sign(e.deltaY || e.deltaX))) rolled = e.timeStamp }, { passive: true })
let grab = null
stage.addEventListener('pointerdown', e => { if (e.button || e.target.closest('button')) return; stage.setPointerCapture(e.pointerId); grab = { x: e.clientX, y: e.clientY, t: e.timeStamp, far: 0, vx: 0, vy: 0 }; Room.hold(true); stage.classList.add('held') })
stage.addEventListener('pointermove', e => {
  if (!grab) return
  const dx = (e.clientX - grab.x) * 0.0078, dy = (e.clientY - grab.y) * 0.006, dt = Math.max(8, e.timeStamp - grab.t)
  Room.spin(dx, dy); Object.assign(grab, { x: e.clientX, y: e.clientY, t: e.timeStamp, far: grab.far + Math.abs(dx) + Math.abs(dy), vx: dx * 16.7 / dt, vy: dy * 16.7 / dt })
})
const letGo = e => { if (!grab) return; Room.hold(false); if (grab.far < 0.04 && e.type === 'pointerup' && V.page === 'game') Room.flip(); else if (!Room.isCalm() && e.timeStamp - grab.t < 80) Room.throw(grab.vx, grab.vy); grab = null; stage.classList.remove('held') }
stage.addEventListener('pointerup', letGo); stage.addEventListener('pointercancel', letGo)
stage.addEventListener('wheel', e => Room.zoom(e.deltaY < 0 ? 1.08 : 1 / 1.08), { passive: true })

shelf.on(m => {
  if (seat && m.id === seat.id) {
    if (m.type === 'seat') { seat.found = m; if (seat.ready && !seat.leaving) sit() }
    if (m.type === 'closed') { seat.gone = true; if (seat.ready) cartOut() }
  }
  if (m.type === 'state') { S = m.state; refresh() }
  if (m.type === 'awards') { toast(m.names.length > 2 ? `${m.names.length} new badges for ${S.games.find(g => g.id === m.id)?.title}` : `New badge: ${m.names.join(' and ')}`); Room.chime() }
  if (m.type === 'screen' && !m.full && seat?.state === 'on' && V.view === 'full') setPlayView(smaller())
  if (m.type === 'closing') { if (seat?.frame) seat.leaving = true; (seat?.frame ? unplug(seat) : Promise.resolve()).finally(() => call('quit', true)) }
  if (m.type === 'progress') { const p = $('#progress'); p.hidden = !m.text; p.textContent = m.text || ''
    if (m.cancel) { const b = document.createElement('button'); b.textContent = 'Cancel'; b.onclick = () => call('cancelUnpack'); p.append(b) } }
})
call('state').then(async s => {
  S = s
  // A graphics driver that keeps giving up gets the flat shelf instead.
  const lost = Number(sessionStorage.lost || 0)
  threeD = lost < 4 && Room.init($('#room canvas'), { quality: s.settings.graphics, onLost: () => { sessionStorage.lost = lost + 1; if (V.link) V.reload = true; else location.reload() } })
  await Promise.all([document.fonts.load('600 20px Fredoka'), document.fonts.load('400 20px Figtree')]).catch(() => {})
  render(); if (threeD) Room.enter()
  if (s.settings.friendsOnline) netReady().then(friendLines).catch(() => {})
})
