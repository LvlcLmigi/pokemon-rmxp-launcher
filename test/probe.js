'use strict'
// Run with Electron. Reads the real game lists once and shows what the lookup makes of them.
const { app } = require('electron')
const web = require('../src/lib/web')
const { match, norm } = require('../src/lib/scrape')
// Names as people's copies of these games give them (window title, or folder)
const NAMES = ['Pokemon Reborn', 'Pokemon Rejuvenation', 'Pokemon Insurgence', 'Pokemon Uranium', 'Pokemon Empyrean', 'Pokemon Desolation', 'Pokemon Infinite Fusion', 'infinitefusion', 'infinitefusion-hoenn', 'Pokemon Xenoverse', 'Pokemon Fire Ash', 'Pokemon Splice', 'Pokemon Flux', 'Pokemon Opalo', 'Pokemon Phoenix Rising', 'Pokemon Soulstones', 'Pokemon Soulstones 2', 'Pokemon Realidea System', 'Pokemon Bushido', 'Pokemon Ethereal Gates', 'Pokemon Vanguard', 'Pokemon Zeta', 'Pokemon Sage', 'Pokemon Pathways', 'PokemonLegendsJohto', 'Pokemon Plasma', 'Pokemon Beyond']
app.on('window-all-closed', () => {})
app.whenReady().then(async () => {
  const t = Date.now()
  const { index, missed } = await web.lookup([], { items: [] }, s => console.log(Math.round((Date.now() - t) / 1000), s), () => {})
  console.log('games listed', index.items.length, 'complete', !!index.at, 'seconds', Math.round((Date.now() - t) / 1000), missed.length)
  for (const n of NAMES) {
    const w = norm(n).split(' ')
    console.log(n, '=>', match(n, index.items)?.title || 'NOTHING', '| close:', index.items.filter(i => w.some(x => x.length > 4 && norm(i.title).includes(x))).slice(0, 4).map(i => i.title).join(' ; '))
  }
  app.quit()
}).catch(e => { console.log('failed', e); app.exit(1) })
