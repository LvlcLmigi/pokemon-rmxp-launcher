'use strict'
// Sol, who stands in the room. The look has its own settings, so resetting the room leaves it alone.
const solColors = {
  complexion: 'Skin', hairDye: 'Hair', iris: 'Eyes', jacket: 'Outfit', lining: 'Accent', trimColor: 'Metal'
}
const solPresets = {
  sunrise: ['#ffcfb0', '#783e31', '#10c7c0', '#e94029', '#ffe3b5', '#f5a52b'],
  cove: ['#ca865d', '#282033', '#52abec', '#16877e', '#fff3d6', '#fadb79'],
  dusk: ['#f4b492', '#482549', '#aa82ff', '#6746ab', '#e9daff', '#d4e4ff']
}
// Each outfit comes with its own two colors and remembers the ones you give it.
const solOutfits = {
  layers: ['Mix & match', '#f5e4c6', '#dd5147'],
  bigtee: ['Star tee', '#374578', '#f7db82'],
  henley: ['Henley', '#bf7653', '#794747'],
  fleece: ['Fleece', '#d9c399', '#516377'],
  lounge: ['Rib knit', '#be7b83', '#ffe4cf'],
  track: ['Track suit', '#166c77', '#f9e1be'],
  jinbei: ['Jinbei', '#344d80', '#edc26d'],
  vest: ['Knit vest', '#6b8b72', '#f6e4ca'],
  denim: ['Denim', '#496f9f', '#f9e9d6'],
  flannel: ['Flannel', '#ca4e42', '#ffcc69'],
  puffer: ['Puffer vest', '#e67734', '#354466'],
  rain: ['Raincoat', '#f5b634', '#365878'],
  blazer: ['Blazer', '#354062', '#be3754'],
  trench: ['Trench', '#c39a69', '#824131'],
  skirt: ['Pleated skirt', '#ac4e51', '#f7e5c9'],
  jersey: ['Jersey', '#3561ad', '#efc153'],
  braces: ['Braces', '#697979', '#cc4039'],
  bomber: ['Bomber', '#486853', '#e3a541'],
  dress: ['Dot dress', '#aa4261', '#fff0cc'],
  robe: ['Bathrobe', '#a47caa', '#ffdbd3'],
  critter: ['Onesie', '#e39747', '#fff2cd'],
  lab: ['Professor', '#eee9df', '#38887b'],
  ranger: ['Ranger', '#758b50', '#e85334'],
  cloak: ['Traveler', '#347a80', '#f7cd83'],
  gym: ['Leader', '#832957', '#efbf61'],
  breeder: ['Apron', '#cb7448', '#abc8bc'],
  wizard: ['Star robes', '#544685', '#f7c768'],
  trail: ['Trail jacket', '#e94029', '#ffe3b5'],
  hoodie: ['Hoodie', '#6f8f86', '#ffe3b5'],
  sweater: ['Knit sweater', '#f0dfc4', '#c9694b'],
  cardigan: ['Cardigan', '#c98a6b', '#fff3e0'],
  pajamas: ['Pajamas', '#5b74b8', '#fff1c9'],
  varsity: ['Varsity jacket', '#24406e', '#f7ead2'],
  overalls: ['Overalls', '#4a6fa5', '#e8a33d'],
  winter: ['Winter coat', '#b5804e', '#c8433a']
}
const solOptions = {
  outfit: ['Outfit', Object.fromEntries(Object.entries(solOutfits).map(([k, v]) => [k, v[0]]))],
  cut: ['Hairstyle', {
    crop:'Short', bob:'Bob', long:'Long', pixie:'Pixie', tousled:'Tousled', swept:'Swept',
    wavy:'Wavy', hime:'Hime', halfup:'Half up', ponytail:'High pony', lowpony:'Low pony',
    sidepony:'Side pony', twintails:'Twin tails', braid:'Braid', braids:'Braids', topbun:'Top knot',
    lowbun:'Low bun', buns:'Twin buns', curly:'Curls', locs:'Locs', afro:'Afro', puffs:'Puffs'
  }],
  body: ['Build', {classic:'Classic', slim:'Slim', athletic:'Athletic', broad:'Broad', soft:'Soft', round:'Round', tall:'Tall', short:'Short'}],
  top: ['Top or dress', {tee:'Star tee', sailor:'Striped tee', roll:'Roll neck', daydress:'Star dress', sundress:'Sun dress'}],
  outer: ['Outer layer', {none:'None', denim:'Jacket', cardi:'Cardigan', gilet:'Vest'}],
  bottom: ['Bottoms', {jeans:'Jeans', shorts:'Shorts', joggers:'Joggers', pleats:'Skirt'}],
  shoes: ['Footwear', {sneakers:'Sneakers', high:'High tops', boots:'Boots'}],
  activity: ['Idle rotation', {varied:'All gestures', quiet:'Quiet', rest:'Breathing'}],
  expression: ['Expression', { smile: 'Smile', focus: 'Focused', wink: 'Wink' }],
  pin: ['Hairpin', { on: 'On', off: 'Off' }],
  ear: ['Earring', { on: 'On', off: 'Off' }],
  specs: ['Glasses', { on: 'On', off: 'Off' }],
  portrait: ['In the room', { on: 'On', off: 'Off' }]
}
function solPalette(name) {
  return Object.fromEntries(Object.keys(solColors).map((key, i) => [key, solPresets[name][i]]))
}
const solMoves = {
  wave:'Wave', nod:'Nod', listen:'Listen', bow:'Bow', heart:'Thanks', think:'Think',
  search:'Look around', sky:'Stargaze', tap:'Toe tap', rhythm:'Dance', sway:'Sway',
  balance:'Balance', shrug:'Shrug', reach:'Side stretch', stretch:'Stretch', yawn:'Yawn', cheer:'Cheer'
}
const solDyes = {...solColors, coatDye:'Outer', legDye:'Bottoms', shoeDye:'Shoes'}
const solDefault = {
  top:'tee', outer:'none', bottom:'jeans', shoes:'sneakers', activity:'varied', body:'classic',
  coatDye:'#366887', legDye:'#384568', shoeDye:'#a43432', ...solPalette('sunrise'), outfit: 'trail', cut: 'bob', expression: 'smile', pin: 'on', ear: 'on', specs: 'off', portrait: 'on' }
// where an outfit keeps its colors; the trail jacket has the plain names
const solOwn = (outfit, key) => (outfit === 'trail' ? key : key + outfit[0].toUpperCase() + outfit.slice(1))
function solChange(change) {
  const { outfit } = solLook(), out = { ...S.settings.trainer }
  for (const [k, v] of Object.entries(change)) out[k === 'jacket' || k === 'lining' ? solOwn(outfit, k) : k] = v
  return out
}
function solLook() {
  const saved = S.settings.trainer || S.settings.room || {}
  const look = { ...solDefault }
  for (const key of Object.keys(solOptions)) if (Object.hasOwn(solOptions[key][1], saved[key])) look[key] = saved[key]
  for (const key of Object.keys(solDyes)) {
    const own = key === 'jacket' || key === 'lining'
    if (own) look[key] = solOutfits[look.outfit][key === 'jacket' ? 1 : 2]
    const v = saved[own ? solOwn(look.outfit, key) : key]
    if (/^#[0-9a-f]{6}$/i.test(v)) look[key] = v
  }
  return look
}

function solLink() {
  return threeD ? '<button class="solLink" data-act="trainer" data-key="roomTrainer">Customize Sol</button>' : ''
}
function trainerPage() {
  const look = solLook()
  const select = (key, name, values, active) => `<div class="solGroup" role="group" aria-label="${name}"><h3>${name}</h3><div class="chips">${Object.entries(values).map(([v, label]) => `<button data-act="solChoice" data-part="${key}" data-v="${v}" data-key="sol-${key}-${v}" aria-pressed="${v === active}">${label}</button>`).join('')}</div></div>`
  const dyes = labels => `<div class="solColors">${Object.entries(labels).map(([k,label])=>paint('sol-color',k,label,look[k])).join('')}</div>`
  const field = k => select(k, ...solOptions[k], look[k])
  const match = Object.keys(solPresets).find(n => Object.entries(solPalette(n)).every(([k, v]) => look[k] === v))
  return `<main class="paper solEditor" data-scroll="trainer">
    <div class="crumb"><button data-act="back" data-key="back">Done</button><button data-act="solReset" data-key="sol-reset">Reset look</button></div>
    <h1>Sol</h1><p class="sub">Drag to turn them round. Changes are kept as you make them.</p>
    <div class="chips solView">${['Whole figure', 'Face'].map((n, i) => `<button data-act="solView" data-v="${i}" data-key="sol-view-${i}" aria-pressed="${(V.solFace || 0) === i}">${n}</button>`).join('')}</div>
    <nav class="solNav" aria-label="Trainer sections">
      ${['Clothes','Layers','Hair','Motion'].map((n,i)=>`<button data-key="jump${i}" data-act="solJump" data-v="${i}">${n}</button>`).join('')}
    </nav>
    <div class="solOutfit">
      <section id="sol0">
        ${select('palette', 'Color presets', {sunrise:'Sunrise', cove:'Cove', dusk:'Dusk'}, match)}
        ${dyes({jacket:'Outfit', lining:'Accent', trimColor:'Metal'})}
        ${field('outfit')}
      </section>
      <section id="sol1">
        <h2>Mix &amp; match</h2>
        <p class="sub">Choosing a piece switches to layers. Dresses replace the top and bottoms.</p>
        ${field('top')}${field('outer')}
        ${look.top.endsWith('dress') ? '' : field('bottom')}
        ${field('shoes')}
        ${look.outfit === 'layers' ? dyes({...(look.outer === 'none' ? {} : {coatDye:'Outer'}),...(look.top.endsWith('dress') ? {} : {legDye:'Bottoms'}),shoeDye:'Shoes'}) : ''}
      </section>
      <section id="sol2">
        ${field('cut')}
        ${dyes({complexion:'Skin',hairDye:'Hair',iris:'Eyes'})}
        ${field('body')}${field('expression')}
        <div class="solAccessories">${field('pin')}${field('ear')}${field('specs')}${field('portrait')}</div>
      </section>
      <section id="sol3">
        ${field('activity')}
        <h3>Preview a gesture</h3>
        ${Room.isCalm() ? '<p class="sub">Animations are off. Check launcher and system motion settings.</p>' :
          `<div class="chips">${Object.entries(solMoves).map(([id,name])=>`<button data-key="move-${id}" data-act="solMove" data-v="${id}">${name}</button>`).join('')}</div>`}
      </section>
    </div>
    </main>`
}

function showSol() { // puts the saved look on Sol; while the look is being changed they are always there
  if (threeD) Room.sol(solLook().portrait === 'on' || V.page === 'trainer' ? solLook() : null).then(placeSol)
}
function placeSol() {
  const e = $('.solSpot'), r = e && Room.solRect(); if (e) e.hidden = !r; if (r) e.style.cssText = `left:${r[0].toFixed(1)}px;top:${r[1].toFixed(1)}px;width:${r[2].toFixed(1)}px;height:${r[3].toFixed(1)}px`
}

function saveSol(change) {
  S.settings.trainer = solChange(change)
  return call('settings', { trainer: S.settings.trainer })
}
addEventListener('input', e => {
  const key = e.target.dataset.solColor
  if (!Object.hasOwn(solDyes, key)) return
  S.settings.trainer = solChange({ [key]: e.target.value })
  showSol()
})
addEventListener('change', e => {
  const key = e.target.dataset.solColor
  if (Object.hasOwn(solDyes, key)) saveSol({ [key]: e.target.value }).catch(() => {})
})
const trainerActs = {
  trainer() {
    scrolls.trainer = 0
    go('trainer', { trainerFrom: V.page, solFace: 0 })
    if (threeD) { Room.haze(0); Room.aside(0); Room.solClose(1, panel.offsetWidth / innerWidth).then(() => Room.greet()) }
    $('[data-key=back]')?.focus({ preventScroll: true })
  },
  solView({ v }) { V.solFace = Number(v); Room.solFace(V.solFace); render() },
  solJump({ v }) {
    const section = document.getElementById('sol' + v)
    const editor = section.closest('main')
    const offset = parseFloat(getComputedStyle(section).scrollMarginTop)
    editor.scrollTop += section.getBoundingClientRect().top - editor.getBoundingClientRect().top - offset
    section.querySelector('button')?.focus({preventScroll:true})
  },
  solMove({ v }) { Room.solPreview(v) },
  solChoice({part, v}) {
    if (['top','outer','bottom','shoes'].includes(part)) return saveSol({outfit:'layers', [part]:v})
    if (part === 'palette') return saveSol(solPalette(v))
    return saveSol({ [part]: v })
  },
  async solReset() {
    const { portrait } = solLook()
    if (await ask('Reset trainer?', 'Restore Sol’s original outfit, colors, hair and accessories?', 'Reset look')) {
      S.settings.trainer = {}
      await saveSol({ ...solDefault, portrait })
    }
  }
}
addEventListener('pointerover', e => { if (e.target.closest?.('.solSpot') && !e.relatedTarget?.closest?.('.solSpot')) Room.greet() })
let solGrab = null
addEventListener('pointerdown', e => { solGrab = V.page === 'trainer' && !e.button && !e.target.closest('#panel, dialog') ? e.clientX : null })
addEventListener('pointermove', e => { if (solGrab !== null) { Room.solTurn((e.clientX - solGrab) * 0.01); solGrab = e.clientX } })
addEventListener('pointerup', () => { solGrab = null })
