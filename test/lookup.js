'use strict'
// Adds a few empty stand-ins named like real games and shows what the shelf finds about them online.
const { _electron } = require('playwright-core')
const fs = require('fs')
const path = require('path')
const work = path.resolve('smoke/lookup')
fs.rmSync(work, { recursive: true, force: true })
const game = (dir, title) => { const d = path.join(work, 'games', dir); fs.mkdirSync(path.join(d, 'Data'), { recursive: true }); fs.writeFileSync(path.join(d, 'Game.exe'), 'x'); fs.writeFileSync(path.join(d, 'Game.ini'), `[Game]\nLibrary=RGSS104E.dll\nTitle=${title}\n`); fs.writeFileSync(path.join(d, 'Data/species.dat'), 'x') }
game('Pokemon Reborn 19.5 Windows', 'Game'); game('InfiniteFusion', 'Pokemon Infinite Fusion'); game('Insurgence', 'Pokemon Insurgence'); game('Uranium', 'Pokemon Uranium'); game('Desolaton', 'Pokemon Desolaton')
const made = require('./make-roms')(path.join(work, 'made')); fs.mkdirSync(path.join(work, 'roms'))
fs.copyFileSync(made.find(f => f.endsWith('.gba')), path.join(work, 'roms/Pokemon - Emerald Version (USA, Europe).gba')); fs.copyFileSync(made.find(f => f.endsWith('.nds')), path.join(work, 'roms/Pokemon - Platinum Version (USA) (Rev 1).nds'))
;(async () => {
  const app = await _electron.launch({ executablePath: path.resolve('dist/win-unpacked/Pokemon Essentials Launcher.exe'), args: ['--enable-unsafe-swiftshader'], env: { ...process.env, SHELF_DATA: path.join(work, 'data') } })
  const p = await app.firstWindow(); p.setDefaultTimeout(200000)
  await p.waitForSelector('.empty')
  const done = p.evaluate(async d => { await call('addGames', (await call('sort', d)).games.map(g => (g.system ? g.exe : g.dir)), false); await lookUpNew(new Set()) }, [path.join(work, 'games'), path.join(work, 'roms')])
  await p.waitForSelector('dialog[open] .which'); console.log('asked:', (await p.textContent('dialog')).replace(/\s+/g, ' ')); await p.screenshot({ path: 'smoke/which.png' })
  await p.click('dialog .which button'); await done
  const all = await p.evaluate(() => S.games.map(g => [g.title, g.sourceUrl, g.synopsis.slice(0, 90), g.shots.length]))
  for (const g of all) console.log(JSON.stringify(g))
  await p.waitForTimeout(1500); await p.screenshot({ path: 'smoke/found.png' }); await app.close()
  console.log(all.filter(g => g[2]).length, 'of', all.length, 'found,', all.filter(g => g[3]).length, 'with pictures')
  if (!all.some(g => g[3])) throw new Error('No pictures could be fetched')
})().catch(e => { console.log(e); process.exit(1) })
