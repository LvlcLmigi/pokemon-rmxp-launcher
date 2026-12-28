'use strict'
// Two running copies of the launcher trade with each other: a normal trade, a
// trade cut off at the worst moment, and one refused. `--public` uses the real
// public meeting points in place of a relay on this computer, and `--roms` lets two
// ROMs trade in place of two RPG Maker games.
const { _electron } = require('playwright-core')
const assert = require('node:assert/strict')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { execFileSync } = require('child_process')
const T = require('../src/lib/trade')
const D = require('../src/lib/gamedata')
const R = require('../src/lib/romsaves')
const K = require('./make-saves')
const relay = require('./relay')

const real = process.argv.includes('--public'), carts = process.argv.includes('--roms'), win = process.platform === 'win32'
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'online-'))
const setUp = (who, game) => {
  const root = path.join(work, who), dir = path.join(root, game), data = path.join(root, 'data')
  fs.mkdirSync(data, { recursive: true })
  execFileSync('ruby', [path.join(__dirname, 'make-trades.rb'), root])
  fs.writeFileSync(path.join(dir, 'Game.exe'), '')
  fs.writeFileSync(path.join(data, 'library.json'), JSON.stringify({ version: 1, folders: [], fonts: [], settings: { motion: false, sounds: false, graphics: 'light' }, games: [{ id: who, title: `Pokemon ${who}`, dir, exe: path.join(dir, 'Game.exe'), saveDir: dir, shots: [], added: 1, playSeconds: 0, sessions: 0 }] }))
  return { who, dir, data, file: path.join(dir, 'Game.rxdata') }
}
const cartridge = async (who, i) => { // Ana has a stand-in for Emerald, Bo one for Red
  const root = path.join(work, who), data = path.join(root, 'data'), file = path.join(data, 'roms', who, 'game.sav'), { mon, gba } = K
  const exe = require('./make-roms').named(root)[i], [game, list] = [['E', ['PIKACHU', 'EEVEE', 'MEW']], ['RD', ['SQUIRTLE', 'CUBONE', 'JYNX']]][i]
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, await R.blank({ game, save: i ? undefined : gba('E').toString('base64'), party: list.map(x => mon(x)), box: [mon('ABRA')] }))
  fs.writeFileSync(path.join(data, 'library.json'), JSON.stringify({ version: 1, folders: [], fonts: [], settings: { motion: false, sounds: false, graphics: 'light', onlineLookup: false }, games: [{ id: who, ...(await require('../src/lib/roms').inspect(exe)), title: `Pokemon ${who}`, shots: [], added: 1, playSeconds: 0, sessions: 0 }] }))
  return { who, data, file }
}
const party = async s => { if (carts) return (await R.view(fs.readFileSync(s.file))).party.map(m => m.species);  const d = await D.load({ dir: s.dir }); return T.view(T.open(fs.readFileSync(s.file)), d).party.map(m => m.species) }

;(async () => {
  const r = real ? null : await relay()
  const start = async s => {
    const app = await _electron.launch({
      ...(win ? { executablePath: path.resolve('dist/win-unpacked/Pokemon Essentials Launcher.exe'), args: ['--enable-unsafe-swiftshader'] } : { args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', path.join(__dirname, '..')] }),
      env: { ...process.env, SHELF_DATA: s.data, ...(r && { SHELF_RELAYS: r.url }) }
    })
    const p = await app.firstWindow(); p.setDefaultTimeout(real ? 120000 : 40000)
    p.on('pageerror', e => { console.log(s.who, 'page error', e.stack); process.exitCode = 1 })
    p.on('console', m => { if (m.type() === 'error' || real) console.log(s.who, m.text().slice(0, 200)) })
    if (process.env.TALK) p.on('framenavigated', f => console.log(s.who, 'nav', f.url()))
    await p.waitForSelector('.slot')
    await p.evaluate(() => { act.openOnline() }); await p.waitForFunction(() => N.me && document.querySelector('#link').dataset.phase === 'on')
    return Object.assign(s, { app, p })
  }
  const [a, b] = await Promise.all([start(carts ? await cartridge('Ana', 0) : setUp('Ana', 'new')), start(carts ? await cartridge('Bo', 1) : setUp('Bo', 'old'))])
  const both = f => Promise.all([a, b].map(f))
  const bar = s => s.p.textContent('#linkBar')
  const meet = async () => {
    const t = Date.now()
    await a.p.click('[data-act=netOpen]'); const code = await a.p.textContent('#gbs-b code')
    await b.p.fill('[data-net=code]', code); await b.p.click('[data-act=netJoin]')
    await both(s => s.p.waitForFunction(() => X)); console.log('met after', (Date.now() - t) / 1000, 's')
  }
  const choose = (s, n) => s.p.click(`#gbs-a .link-mon[data-slot="${n}"]`)
  const agree = async () => { await both(s => s.p.waitForSelector('[data-act=netReady]')); await both(s => s.p.click('[data-act=netReady]')) }
  const leave = async () => { for (const s of [a, b]) if (await s.p.isVisible('[data-act=netLeave]')) await s.p.click('[data-act=netLeave]') }
  try {
    const before = await both(party); console.log('before', JSON.stringify(before))
    await meet(); await both(s => choose(s, 0)); await agree()
    await both(s => s.p.waitForSelector('[data-act=linkAgain]')); console.log(await bar(a), '/', await bar(b))
    const after = await both(party); console.log('after', JSON.stringify(after))
    assert.equal(after[0][0], before[1][0]); assert.notEqual(after[1][0], before[1][0])
    await leave()

    if (!real) {
      const n = await both(s => s.p.evaluate(() => N.me)), [lead, other] = n[0] < n[1] ? [a, b] : [b, a]
      for (const [what, who, word] of [['the leader finished', lead, 'done'], ['nobody finished', other, 'prepared']]) {
        const was = await both(party)
        await meet(); await both(s => choose(s, 1))
        await who.p.evaluate(w => { const l = X.line, send = l.send; l.send = m => (m.t === w ? l.leave() : send(m)) }, word)
        await agree(); await other.p.waitForFunction(() => /dropped|Nothing|cut off/.test(document.querySelector('#linkBar').textContent) || N.note)
        await other.p.waitForFunction(() => N.pending); console.log(what, '|', await bar(other))
        await both(s => s.p.waitForFunction(() => !L.busy)); await leave()
        const mid = await both(party); assert.deepEqual(mid[other === a ? 0 : 1], was[other === a ? 0 : 1])
        await meet(); await other.p.waitForFunction(() => !N.pending); await other.p.waitForTimeout(800); console.log('  met again |', await other.p.evaluate(() => N.note)); await leave()
        const end = await both(party), changed = end.map((x, i) => JSON.stringify(x) !== JSON.stringify(was[i]))
        assert.deepEqual(changed, word === 'done' ? [true, true] : [false, false], what)
      }
      await meet(); await choose(a, 0); await choose(b, 0)
      await both(s => s.p.waitForFunction(() => X.fits && X.verdict)); console.log('checked |', await bar(a)); await leave()
    }
    assert.ok(!process.exitCode); console.log('online test passed')
  } catch (e) { console.log('failed:', e.stack, '\n', await bar(a).catch(() => ''), '|', await bar(b).catch(() => '')); process.exitCode = 1 } finally {
    await both(s => s.app.close().catch(() => {})); r?.close(); process.exit()
  }
})()
