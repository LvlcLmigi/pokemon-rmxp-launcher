'use strict'
// Installs 0.5.0, uses it, installs this version over it, and checks that nothing is lost.
const { _electron } = require('playwright-core')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')
const work = path.resolve('smoke/upgrade'), local = path.join(process.env.LOCALAPPDATA, 'Programs')
fs.mkdirSync(work, { recursive: true })
execFileSync('ruby', [path.join(__dirname, 'make-games.rb'), work])
const setup = dir => execFileSync(path.resolve(dir, fs.readdirSync(dir).find(f => /setup.*\.exe$/i.test(f))), ['/S'], { stdio: 'inherit' })
const find = name => { for (const d of fs.readdirSync(local)) { const f = path.join(local, d, name); if (fs.existsSync(f)) return f } }
const entries = () => execFileSync('powershell', ['-NoProfile', '-Command', "Get-ItemProperty HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\* | Where-Object { $_.DisplayName -match 'Fangame Shelf|Essentials Launcher' } | ForEach-Object { $_.DisplayName }"]).toString().trim().split(/\r?\n/).filter(Boolean)
const open = async exe => { const app = await _electron.launch({ executablePath: exe, args: ['--enable-unsafe-swiftshader'] }), p = await app.firstWindow(); p.setDefaultTimeout(60000); return { app, p } }
;(async () => {
  setup('old'); const before = find('Pokemon Essentials Launcher.exe'); console.log('old', before, entries()); assert.ok(before)
  let { app, p } = await open(before)
  await p.waitForSelector('.empty')
  const home = await p.evaluate(() => S.installDir)
  const adding = p.evaluate(f => takeIn([f]), path.join(work, 'games/Harbor Light')); await p.click('button[value=move]'); await adding
  await p.evaluate(() => call('settings', { wall: 'berry', onlineLookup: false, player: { shell: '#12848c', shape: 'slab', name: 'KEEP ME' } }))
  const id = await p.evaluate(() => S.games[0].id), dir = await p.evaluate(() => S.games[0].dir)
  await p.evaluate(id => call('updateGame', id, { synopsis: 'Still here.' }), id); await p.waitForTimeout(1200); await app.close()

  setup('new'); const after = find('Pokemon Essentials Launcher.exe'); console.log('new', after, entries()); assert.ok(after)
  assert.equal(find('Fangame Shelf.exe'), undefined, 'the old program is still there'); assert.equal(entries().length, 1)
  ;({ app, p } = await open(after))
  await p.waitForSelector('.slot'); await p.waitForTimeout(2500)
  const now = await p.evaluate(() => ({ g: S.games, s: S.settings, i: S.installDir })); await p.screenshot({ path: 'smoke/upgraded.png' })
  console.log(home, now.i, dir)
  assert.equal(now.g.length, 1); assert.equal(now.g[0].id, id); assert.equal(now.g[0].dir, dir); assert.ok(fs.existsSync(dir)); assert.equal(now.g[0].synopsis, 'Still here.')
  assert.equal(now.s.wall, 'berry'); assert.equal(now.s.player.name, 'KEEP ME'); assert.equal(now.s.player.shape, 'slab'); assert.equal(now.i, home)
  await app.close(); console.log('upgrade test passed')
})().catch(e => { console.error(e); process.exit(1) })
