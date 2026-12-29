'use strict'
// The portrait uses its own settings, so changing or resetting the room leaves it alone.
const solColors = {
  complexion: 'Skin', hairDye: 'Hair', iris: 'Eyes', jacket: 'Jacket', lining: 'Lining', trimColor: 'Metal'
}
const solPresets = {
  sunrise: ['#ffcfb0', '#783e31', '#10c7c0', '#e94029', '#ffe3b5', '#f5a52b'],
  cove: ['#ca865d', '#282033', '#52abec', '#16877e', '#fff3d6', '#fadb79'],
  dusk: ['#f4b492', '#482549', '#aa82ff', '#6746ab', '#e9daff', '#d4e4ff']
}
const solOptions = {
  cut: ['Hair length', { crop: 'Short', bob: 'Bob', long: 'Long' }],
  expression: ['Expression', { smile: 'Smile', focus: 'Focused', wink: 'Wink' }],
  pin: ['Hairpin', { on: 'On', off: 'Off' }],
  ear: ['Earring', { on: 'On', off: 'Off' }],
  specs: ['Glasses', { on: 'On', off: 'Off' }],
  portrait: ['Show on shelf', { on: 'On', off: 'Off' }]
}
function solPalette(name) {
  return Object.fromEntries(Object.keys(solColors).map((key, i) => [key, solPresets[name][i]]))
}
const solDefault = { ...solPalette('sunrise'), cut: 'bob', expression: 'smile', pin: 'on', ear: 'on', specs: 'off', portrait: 'on' }
function solLook() {
  const saved = S.settings.trainer || S.settings.room || {}
  const look = { ...solDefault }
  for (const key of Object.keys(solOptions)) if (Object.hasOwn(solOptions[key][1], saved[key])) look[key] = saved[key]
  for (const key of Object.keys(solColors)) if (/^#[0-9a-f]{6}$/i.test(saved[key])) look[key] = saved[key]
  return look
}

function solIcon() {
  return '<canvas width="120" height="120" data-sol class="solIcon" aria-hidden="true"></canvas>'
}
function solLink() {
  return `<button class="solLink" data-act="trainer" data-key="roomTrainer">${solIcon()} Customize trainer</button>`
}
function trainerPage() {
  const look = solLook()
  const select = (key, name, values, active) => `<div class="solGroup" role="group" aria-label="${name}"><h3>${name}</h3><div class="chips">${Object.entries(values).map(([v, label]) => `<button data-act="solChoice" data-part="${key}" data-v="${v}" data-key="sol-${key}-${v}" aria-pressed="${v === active}">${label}</button>`).join('')}</div></div>`
  const field = k => select(k, ...solOptions[k], look[k])
  const match = Object.keys(solPresets).find(n => Object.entries(solPalette(n)).every(([k, v]) => look[k] === v))
  return `<main class="paper solEditor" data-scroll="trainer">
    <div class="crumb"><button data-act="back" data-key="back">Done</button><button data-act="solReset" data-key="sol-reset">Reset look</button></div>
    <h1>Your trainer</h1><p class="sub">Changes are saved on this device.</p>
    ${select('palette', 'Color presets', {sunrise:'Sunrise', cove:'Cove', dusk:'Dusk'}, match)}
    <div class="solColors">${Object.entries(solColors).map(([key, label])=>paint('sol-color', key, label, look[key])).join('')}</div>
    ${field('cut')}${field('expression')}
    <div class="solAccessories">${field('pin')}${field('ear')}${field('specs')}${field('portrait')}</div>
    </main>`
}

let solFrame = 0
function refreshSol() {
  cancelAnimationFrame(solFrame)
  solFrame = requestAnimationFrame(async () => {
    const canvas = document.querySelector('#app[data-page=shelf] #shelf [data-sol], #app[data-page=trainer] #solPreview canvas, #app[data-page=room] #panel [data-sol]')
    if (!canvas) return
    const look = solLook()
    // The stock icon is local artwork. Defer GPU setup until opening the editor.
    if (V.page !== 'trainer' && Object.keys(solDefault).every(k => k === 'portrait' || look[k] === solDefault[k])) {
      canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height)
      return
    }
    try {
      await Room.drawTrainer(canvas, look)
      document.querySelector('#solPreview p').hidden = true
    } catch (error) {
      document.querySelector('#solPreview p').hidden = false
      console.warn('Sol preview unavailable', error)
    }
  })
}

function saveSol(change) {
  S.settings.trainer = { ...solLook(), ...change }
  return call('settings', { trainer: S.settings.trainer })
}
addEventListener('input', e => {
  const key = e.target.dataset.solColor
  if (!Object.hasOwn(solColors, key)) return
  S.settings.trainer = { ...solLook(), [key]: e.target.value }
  refreshSol()
})
addEventListener('change', e => {
  const key = e.target.dataset.solColor
  if (Object.hasOwn(solColors, key)) saveSol({ [key]: e.target.value }).catch(() => {})
})
const trainerActs = {
  trainer() {
    scrolls.trainer = 0
    go('trainer', { trainerFrom: V.page })
    if (threeD) Room.haze(.75)
    $('[data-key=back]')?.focus({ preventScroll: true })
  },
  solChoice({part, v}) {
    if (part === 'palette') return saveSol(solPalette(v))
    return saveSol({ [part]: v })
  },
  async solReset() {
    if (await ask('Reset trainer?', 'Restore Sol’s original colors, hair and accessories?', 'Reset look')) {
      await saveSol({ ...solDefault, portrait: solLook().portrait })
    }
  }
}
