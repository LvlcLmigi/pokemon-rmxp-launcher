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
  trail: ['Trail jacket', '#e94029', '#ffe3b5'],
  hoodie: ['Hoodie', '#6f8f86', '#ffe3b5'],
  sweater: ['Knit sweater', '#f0dfc4', '#c9694b'],
  cardigan: ['Cardigan', '#c98a6b', '#fff3e0'],
  pajamas: ['Pajamas', '#5b74b8', '#fff1c9'],
  varsity: ['Varsity jacket', '#24406e', '#f7ead2'],
  overalls: ['Overalls', '#4a6fa5', '#e8a33d'],
  winter: ['Winter coat', '#b5804e', '#c8433a'],
  robe: ['Bathrobe', '#8fa9c4', '#f6efe0'],
  critter: ['Critter onesie', '#c98f5a', '#fbeed3'],
  bigtee: ['Big tee', '#e8b64c', '#3d4a66'],
  henley: ['Plaid pants', '#e9dcc3', '#a63d3d'],
  fleece: ['Fuzzy fleece', '#d9cdb4', '#3f6f6a'],
  lounge: ['Lounge set', '#b9a3b8', '#f0e4d8'],
  track: ['Tracksuit', '#2f5d8c', '#f5efe2'],
  jinbei: ['Jinbei', '#2f4a73', '#dfe8ef'],
  vest: ['Knit vest', '#7a8f5a', '#f3ead8'],
  denim: ['Denim jacket', '#5b83b3', '#e7e0d2'],
  flannel: ['Flannel shirt', '#b5423c', '#2e4a5e'],
  puffer: ['Puffer vest', '#e07a3a', '#5f6e7d'],
  rain: ['Raincoat', '#f2c230', '#3b6ea5'],
  blazer: ['Blazer', '#37415e', '#b5443f'],
  trench: ['Trench coat', '#c9a878', '#7c3b3f'],
  skirt: ['Plaid skirt', '#5d7a63', '#efe3cc'],
  jersey: ['Team jersey', '#2f8f6b', '#f4f0e4'],
  braces: ['Suspenders', '#6b5a49', '#8fb0c9'],
  bomber: ['Bomber jacket', '#5e6b46', '#e59a3a'],
  dress: ['Dotted dress', '#3f6f9c', '#f1dfb6'],
  lab: ['Professor', '#4d8a86', '#e9c46a'],
  ranger: ['Ranger', '#b04a35', '#e8c860'],
  cloak: ['Traveler', '#3e6150', '#d8c39a'],
  gym: ['Gym leader', '#8c2f39', '#e6b450'],
  breeder: ['Breeder', '#4f7a5b', '#d98b5f'],
  wizard: ['Stargazer', '#3c3a78', '#e8c766']
}
// The long lists are sorted under tabs, and the tab with the current choice opens first.
const solTabs = {
  outfit: {
    'At home': 'hoodie sweater cardigan pajamas robe critter bigtee henley fleece lounge track jinbei vest',
    'Going out': 'varsity overalls winter denim flannel puffer rain blazer trench skirt jersey braces bomber dress',
    Adventure: 'trail lab ranger cloak gym breeder wizard'
  },
  cut: {
    Short: 'crop bob pixie tousled swept', Long: 'long wavy hime halfup',
    'Tied up': 'ponytail lowpony sidepony twintails braid braids topbun lowbun buns', Curls: 'curly locs afro puffs'
  }
}
const solOptions = {
  outfit: ['Outfit', Object.fromEntries(Object.entries(solOutfits).map(([k, v]) => [k, v[0]]))],
  body: ['Body type', { classic: 'Classic', slim: 'Slim', athletic: 'Athletic', broad: 'Broad', soft: 'Soft', round: 'Round', tall: 'Tall', short: 'Short' }],
  cut: ['Hairstyle', {
    crop: 'Short', bob: 'Bob', pixie: 'Pixie', tousled: 'Tousled', swept: 'Swept over', long: 'Long', wavy: 'Wavy', hime: 'Extra long', halfup: 'Half up',
    ponytail: 'Ponytail', lowpony: 'Low ponytail', sidepony: 'Side ponytail', twintails: 'Twin tails', braid: 'Side braid', braids: 'Two braids', topbun: 'Top bun', lowbun: 'Low bun', buns: 'Space buns',
    curly: 'Curly', locs: 'Locs', afro: 'Afro', puffs: 'Puffs'
  }],
  expression: ['Expression', { smile: 'Smile', focus: 'Focused', wink: 'Wink' }],
  pin: ['Hairpin', { on: 'On', off: 'Off' }],
  ear: ['Earring', { on: 'On', off: 'Off' }],
  specs: ['Glasses', { on: 'On', off: 'Off' }],
  portrait: ['In the room', { on: 'On', off: 'Off' }]
}
function solPalette(name) {
  return Object.fromEntries(Object.keys(solColors).map((key, i) => [key, solPresets[name][i]]))
}
const solDefault = { ...solPalette('sunrise'), outfit: 'trail', body: 'classic', cut: 'bob', expression: 'smile', pin: 'on', ear: 'on', specs: 'off', portrait: 'on' }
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
  for (const key of Object.keys(solColors)) {
    const own = key === 'jacket' || key === 'lining'
    if (own) look[key] = solOutfits[look.outfit][key === 'jacket' ? 1 : 2]
    const v = saved[own ? solOwn(look.outfit, key) : key]
    if (/^#[0-9a-f]{6}$/i.test(v)) look[key] = v
  }
  return look
}

function solLink() {
  return threeD ? '<button class="solLink" data-act="trainer" data-key="roomTrainer">Sol and their outfits</button>' : ''
}
function trainerPage() {
  const look = solLook()
  const select = (key, name, values, active) => `<div class="solGroup" role="group" aria-label="${name}"><h3>${name}</h3><div class="chips">${Object.entries(values).map(([v, label]) => `<button data-act="solChoice" data-part="${key}" data-v="${v}" data-key="sol-${key}-${v}" aria-pressed="${v === active}">${label}</button>`).join('')}</div></div>`
  const field = k => select(k, ...solOptions[k], look[k])
  const tabbed = part => {
    const [name, all] = solOptions[part], tabs = Object.entries(solTabs[part]).map(([t, l]) => [t, l.split(' ')])
    const open = Math.max(0, V.solTab?.[part] ?? tabs.findIndex(([, l]) => l.includes(look[part])))
    return `<h2>${name}</h2><div class="tabs">${tabs.map(([t], i) => `<button data-act="solTab" data-part="${part}" data-v="${i}" data-key="sol-tab-${part}-${i}" aria-pressed="${i === open}">${t}</button>`).join('')}</div>${select(part, tabs[open][0], Object.fromEntries(tabs[open][1].map(k => [k, all[k]])), look[part])}`
  }
  const match = Object.keys(solPresets).find(n => Object.entries(solPalette(n)).every(([k, v]) => look[k] === v))
  return `<main class="paper solEditor" data-scroll="trainer">
    <div class="crumb"><button data-act="back" data-key="back">Done</button><button data-act="solReset" data-key="sol-reset">Reset look</button></div>
    <h1>Sol</h1><p class="sub">Drag to turn them round. Changes are kept as you make them.</p>
    <div class="chips solView">${['Whole figure', 'Face'].map((n, i) => `<button data-act="solView" data-v="${i}" data-key="sol-view-${i}" aria-pressed="${(V.solFace || 0) === i}">${n}</button>`).join('')}</div>
    <div class="solMany">${tabbed('outfit')}</div>
    ${select('palette', 'Color presets', {sunrise:'Sunrise', cove:'Cove', dusk:'Dusk'}, match)}
    <div class="solColors">${Object.entries(solColors).map(([key, label])=>paint('sol-color', key, label, look[key])).join('')}</div>
    <div class="solMany">${tabbed('cut')}${field('body')}</div>${field('expression')}
    <div class="solAccessories">${field('pin')}${field('ear')}${field('specs')}${field('portrait')}</div>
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
  if (!Object.hasOwn(solColors, key)) return
  S.settings.trainer = solChange({ [key]: e.target.value })
  showSol()
})
addEventListener('change', e => {
  const key = e.target.dataset.solColor
  if (Object.hasOwn(solColors, key)) saveSol({ [key]: e.target.value }).catch(() => {})
})
const trainerActs = {
  trainer() {
    scrolls.trainer = 0
    go('trainer', { trainerFrom: V.page, solFace: 0, solTab: {} })
    if (threeD) { Room.haze(0); Room.aside(0); Room.solClose(1, panel.offsetWidth / innerWidth).then(() => Room.greet()) }
    $('[data-key=back]')?.focus({ preventScroll: true })
  },
  solView({ v }) { V.solFace = Number(v); Room.solFace(V.solFace); render() },
  solTab({ part, v }) { V.solTab = { ...V.solTab, [part]: Number(v) }; render() },
  solChoice({part, v}) {
    if (part === 'palette') return saveSol(solPalette(v))
    return saveSol({ [part]: v })
  },
  async solReset() {
    const { portrait } = solLook()
    if (await ask('Reset trainer?', 'Restore Sol’s original outfit, colors, body type, hair and accessories?', 'Reset look')) {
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
