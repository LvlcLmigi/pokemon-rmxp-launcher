'use strict'
// Drives the packaged app on Windows: install, Pokedex, play, capture, save detection.
const { _electron } = require('playwright-core')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')
const installer = require('../src/lib/install')

const out = path.resolve('smoke'), work = path.join(out, 'work')
fs.rmSync(out, { recursive: true, force: true })
fs.mkdirSync(work, { recursive: true })
execFileSync('ruby', [path.join(__dirname, 'make-games.rb'), work])
const moss = path.join(work, 'games/Moss Hollow'), harbor = path.join(work, 'games/Harbor Light')
const compile = (dir, title, ...more) => {
  fs.rmSync(path.join(dir, 'Game.exe'))
  execFileSync(path.join(process.env.WINDIR, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'), ['/nologo', '/target:winexe', ...more, `/out:${path.join(dir, 'Game.exe')}`, path.join(__dirname, 'Game.cs')], { stdio: 'inherit' })
  fs.writeFileSync(path.join(dir, 'title.txt'), title)
  fs.copyFileSync(path.join(work, 'appdata/Pokémon Harbor Light/Game.rxdata'), path.join(dir, 'seed.dat'))
}
compile(moss, 'Pokemon Moss Hollow'); compile(harbor, 'Pokemon Harbor Light', '/define:FIXED')
const archive = path.join(work, 'Harbor.7z')
execFileSync(installer.sevenZip(), ['a', archive, harbor], { stdio: 'ignore' })

;(async () => {
  const app = await _electron.launch({ executablePath: path.resolve('dist/win-unpacked/Fangame Shelf.exe'), args: ['--enable-unsafe-swiftshader'], env: { ...process.env, SHELF_DATA: path.join(work, 'data') } })
  const p = await app.firstWindow()
  p.setDefaultTimeout(120000)
  const errors = []
  p.on('pageerror', e => { errors.push(e.message); console.log('page error:', e.stack) })
  p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.log('page:', m.text().slice(0, 300)) })
  app.process().stderr.on('data', d => { const t = String(d).trim(); if (!/gpu|DevTools|viz/i.test(t)) console.log('app:', t.slice(0, 400)) })
  const shot = n => p.screenshot({ path: path.join(out, `${n}.png`) })
  // The whole desktop, since a game's window is not part of the page.
  const desktop = n => execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $i=New-Object System.Drawing.Bitmap $b.Width,$b.Height; [System.Drawing.Graphics]::FromImage($i).CopyFromScreen($b.Location,[System.Drawing.Point]::Empty,$b.Size); $i.Save('${path.join(out, `${n}.png`)}')`])
  const report = () => app.evaluate(() => [...global.shelfSeats.values()][0]?.report())
  const seated = async what => { // waits until the game sits exactly on the handheld's screen
    await p.waitForFunction(() => seat?.state === 'on' && !Room.busy)
    let r
    for (let i = 0; i < 40; i++) {
      r = await report()
      if (r?.goal && ['x', 'y', 'w', 'h'].every(k => Math.abs(r.goal[k] - r.now[k]) <= 2)) break
      await p.waitForTimeout(250)
    }
    console.log(what, JSON.stringify(r))
    for (const k of ['x', 'y', 'w', 'h']) assert.ok(Math.abs(r.goal[k] - r.now[k]) <= 2, `${what}: ${k} is off`)
    assert.equal(r.own, false)
    return r
  }
  const opened = async () => { await p.waitForFunction(() => V.page === 'game' && !Room.busy); await p.waitForTimeout(300) }
  try {
    await p.waitForSelector('.empty')
    assert.equal(await p.evaluate(() => threeD), true, 'the 3D room did not start')
    const lib = path.join(work, 'library')
    await app.evaluate(({ dialog }, dir) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] }) }, lib)
    await p.evaluate(() => call('pickInstallDir'))
    await p.evaluate(f => takeIn([f]), archive)
    assert.equal(await p.evaluate(() => S.games[0].dir), path.join(lib, 'Pokémon Harbor Light'))
    const adding = p.evaluate(f => takeIn([f]), moss)
    await p.click('button[value=move]'); await adding
    assert.equal(fs.existsSync(moss), false)
    await p.waitForTimeout(600); await p.waitForFunction(() => !Room.busy); await shot('shelf')
    console.log('seconds for ten frames', await p.evaluate(async () => { const t = performance.now(); for (let i = 0; i < 10; i++) { Room.leanTo(i % 2, 0); await new Promise(requestAnimationFrame) } return (performance.now() - t) / 1000 }))
    await p.evaluate(() => call('settings', { graphics: 'light' })); await p.reload(); await p.waitForSelector('.slot'); await p.waitForFunction(() => !Room.busy)

    await p.click('.slot[aria-label*=Harbor]'); await opened(); await shot('box')
    await p.click('[data-act=openDex]'); await p.waitForSelector('#dex[data-phase=on]'); await p.waitForTimeout(500)
    assert.equal(await p.locator('.mono').count(), 26)
    await shot('pokedex')
    await p.keyboard.press('Escape'); await p.waitForFunction(() => document.querySelector('#dex').hidden)
    await p.evaluate(() => call('settings', { backupBeforePlay: false }))

    // A game that keeps its own size: the handheld fits round it.
    await p.click('.play')
    const f = await seated('fixed size'); desktop('playing-fixed')
    assert.equal(f.fixed, true); assert.deepEqual([f.now.w, f.now.h], [512, 384])
    await p.evaluate(() => { act.takeCart() }); await p.click('button[value=yes], dialog button.red')
    await p.waitForFunction(() => V.page === 'game'); await opened()
    assert.equal(await p.evaluate(() => game().running), false)
    await p.keyboard.press('Escape'); await p.waitForFunction(() => V.page === 'shelf' && !Room.busy)

    await p.click('.slot[aria-label*=Moss]'); await opened()
    await p.click('[data-act=capture]')
    const far = await seated('whole handheld'); desktop('playing')
    assert.equal(far.fixed, false); assert.equal(far.front, true, 'the game does not have the keyboard')
    await p.waitForFunction(() => game().shots.length > 0)
    await p.evaluate(() => { act.viewClose() }); await p.waitForTimeout(800)
    const near = await seated('bigger screen'); desktop('playing-close')
    assert.ok(near.now.w > far.now.w * 1.1)
    await p.evaluate(() => { act.takeCart() }); await p.waitForSelector('dialog[open]'); await p.waitForTimeout(600); desktop('asking')
    await p.click('dialog button.red')
    await p.waitForFunction(() => V.page === 'game'); await opened()
    const g = await p.evaluate(() => game())
    console.log('played', g.playSeconds, 'pictures', g.shots.length, 'saves', g.saveDir)
    assert.ok(g.playSeconds >= 9); assert.equal(g.running, false)
    assert.match(g.saveDir || '', /Oddly Named Saves$/)
    assert.ok(g.shots.length >= 1, 'no title screen was captured')
    await p.click('[data-tab=saves]'); await p.waitForSelector('.party'); await shot('saves')
    fs.copyFileSync(g.shots[0], path.join(out, 'captured.png'))
    assert.deepEqual(errors, [])
    console.log('smoke test passed')
  } catch (e) {
    console.error(e)
    console.log('state', await p.evaluate(() => JSON.stringify({ page: V.page, seat, busy: Room.busy, device: Room.device, calm: Room.isCalm(), toast: document.querySelector('#toast').textContent, running: game()?.running, settings: S.settings })).catch(x => x.message))
    console.log('seats', JSON.stringify(await report().catch(x => x.message)))
    desktop('failed-desktop'); await shot('failed').catch(() => {})
     process.exitCode = 1
  } finally { await app.close() }
})()
