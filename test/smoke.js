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
const romFiles = require('./make-roms')(path.join(work, 'roms'))
compile(moss, 'Pokemon Moss Hollow'); compile(harbor, 'Pokemon Harbor Light', '/define:FIXED')
const archive = path.join(work, 'Harbor.7z')
execFileSync(installer.sevenZip(), ['a', archive, harbor], { stdio: 'ignore' })

;(async () => {
  const app = await _electron.launch({ executablePath: path.resolve('dist/win-unpacked/Pokemon Essentials Launcher.exe'), args: ['--enable-unsafe-swiftshader'], env: { ...process.env, SHELF_DATA: path.join(work, 'data') } })
  const p = await app.firstWindow()
  p.setDefaultTimeout(120000)
  const errors = []
  p.on('pageerror', e => { errors.push(e.message); console.log('page error:', e.stack) })
  p.on('console', m => { if (m.type() === 'error') console.log('page:', m.text().slice(0, 300)) })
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
    await p.evaluate(() => call('settings', { graphics: 'light' }));
     await p.reload(); await p.waitForSelector('.slot'); await p.waitForFunction(() => !Room.busy)

    // Sol stands beside the shelf, keeps each outfit's colors, and stays out when asked.
    await p.waitForFunction(() => Room.solReady && !Room.busy); await p.waitForFunction(() => !document.querySelector('.solSpot').hidden)
    const spot = await p.evaluate(() => Room.solRect()), size = await p.evaluate(() => [innerWidth, innerHeight])
    assert.ok(spot[0] > size[0] * 0.6 && spot[0] + spot[2] <= size[0] + 12 && spot[1] > 0, `Sol is out of view: ${spot}`)
    await p.click('.solSpot'); await p.waitForFunction(() => !Room.busy); await shot('sol')
    const tinted = v => p.waitForFunction(v => document.querySelector('[data-key=sol-colorjacket]').value === v, v)
    const wear = async (tab, o) => { await p.click(`[data-key=sol-tab-outfit-${tab}]`); await p.click(`[data-key=sol-outfit-${o}]`) }
    for (const [tab, o] of [[1, 'overalls'], [1, 'trench'], [2, 'wizard'], [0, 'critter'], [0, 'pajamas']]) {
      await wear(tab, o); await p.waitForSelector(`[data-key=sol-outfit-${o}][aria-pressed=true]`)
      await p.waitForTimeout(300); await shot('sol-' + o)
    }
    await tinted('#5b74b8'); await p.fill('[data-key=sol-colorjacket]', '#b86f8c')
    await p.waitForFunction(() => S.settings.trainer.jacketPajamas === '#b86f8c')
    await wear(2, 'trail'); await tinted('#e94029')
    await wear(0, 'pajamas'); await tinted('#b86f8c')
    await p.click('[data-key=sol-tab-cut-2]'); await p.click('[data-key=sol-cut-ponytail]'); await p.click('[data-key=sol-body-tall]'); await p.waitForFunction(() => S.settings.trainer.cut === 'ponytail' && S.settings.trainer.body === 'tall')
    await p.click('[data-key=sol-view-1]'); await p.waitForFunction(() => !Room.busy); await shot('sol-face')
    await p.click('[data-key=sol-portrait-off]'); await p.waitForSelector('[data-key=sol-portrait-off][aria-pressed=true]')
    await p.keyboard.press('Escape'); await p.waitForFunction(() => V.page === 'shelf'); await p.reload()
    await p.waitForSelector('.slot'); assert.equal(await p.locator('.solSpot').count(), 0)
    await p.click('[data-key=room]'); await p.click('[data-key=roomTrainer]')
    await p.waitForSelector('[data-key=sol-outfit-pajamas][aria-pressed=true]')
    await p.click('[data-key=sol-portrait-on]'); await wear(2, 'trail')
    await p.keyboard.press('Escape'); await p.waitForFunction(() => document.activeElement.dataset.key === 'roomTrainer')
    await p.keyboard.press('Escape'); await p.waitForSelector('.solSpot'); await p.waitForFunction(() => !Room.busy)

    const strip = await p.evaluate(() => { // eight frames side by side, as animated sprites often come
      const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 768; c.height = 96; x.fillStyle = '#c05a2a'
      for (let i = 0; i < 8; i++) { x.beginPath(); x.ellipse(i * 96 + 48, 58 - i % 4, 26, 30 - i % 4, 0, 0, 7); x.fill() }
      return c.toDataURL().split(',')[1]
    })
    fs.writeFileSync(path.join(lib, 'Pokémon Harbor Light/Graphics/Pokemon/Front/EEVEE.png'), Buffer.from(strip, 'base64'))
    await p.click('.slot[aria-label*=Harbor]'); await opened(); await shot('box')
    await p.click('[data-act=openDex]'); await p.waitForSelector('#dex[data-phase=on]'); await p.waitForTimeout(500)
    assert.equal(await p.locator('.mono').count(), 26)
    await p.waitForFunction(() => document.querySelector('#dex img[data-frames="8"]'))
    const frame = () => p.evaluate(() => document.querySelector('#dex img[data-frames="8"]').style.objectViewBox)
    const first = await frame(); await p.waitForFunction(f => document.querySelector('#dex img[data-frames="8"]').style.objectViewBox !== f, first)
    await shot('pokedex')
    await p.keyboard.press('Escape'); await p.waitForFunction(() => document.querySelector('#dex').hidden)
    await p.click('[data-act=openBadges]'); await p.waitForSelector('#badges[data-phase=on]'); await p.waitForTimeout(900); await shot('badges')
    assert.ok(await p.locator('#awardGrid button').count() > 10, 'too few badges')
    await p.click('#awardGrid button >> nth=2'); await p.waitForSelector('#awardGrid button:nth-child(3)[aria-current=true]')
    await p.click('#awardFoot button'); await p.waitForFunction(() => document.querySelector('#badges').hidden)
    await p.evaluate(() => Room.flip()); await p.waitForTimeout(1500); await shot('synopsis')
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
    await p.evaluate(() => { act.viewFull() }); await p.waitForTimeout(2500)
    const full = await seated('full screen'); desktop('playing-full')
    assert.ok(full.now.h > near.now.h); assert.equal(await p.evaluate(() => call('isFullscreen')), true)
    await p.evaluate(() => { act.viewFull() }); await p.waitForTimeout(2500)
    await seated('back from full screen'); assert.equal(await p.evaluate(() => call('isFullscreen')), false)
    await p.evaluate(() => { act.takeCart() }); await p.waitForSelector('dialog[open]'); await p.waitForTimeout(600); desktop('asking')
    await p.click('dialog button.red')
    await p.waitForFunction(() => V.page === 'game'); await opened()
    const g = await p.evaluate(() => game())
    console.log('played', g.playSeconds, 'pictures', g.shots.length, 'saves', g.saveDir)
    assert.ok(g.playSeconds >= 9); assert.equal(g.running, false)
    assert.match(g.saveDir || '', /Oddly Named Saves$/)
    const won = (await p.evaluate(() => call('awards', V.id))).filter(a => a.at).map(a => a.name); console.log('badges', won); assert.ok(won.length >= 1, 'playing earned no badge')
    assert.ok(g.shots.length >= 1, 'no title screen was captured')
    await p.click('[data-tab=saves]'); await p.waitForSelector('.party'); await shot('saves')
    fs.copyFileSync(g.shots[0], path.join(out, 'captured.png'))

    // ROMs: each kind is added, played on the handheld, and keeps its save.
    await p.evaluate(() => call('settings', { onlineLookup: false, view: 'far', n64core: 'parallel_n64', player: { shell: '#12848c', second: '#1fa6a8', pattern: 'waves', name: 'TEST PLAYER' } }))
    await p.keyboard.press('Escape'); await p.waitForFunction(() => V.page === 'shelf' && !Room.busy)
    const taking = p.evaluate(l => takeIn(l), romFiles); await p.click('button[value=move]'); await taking
    assert.equal(await p.evaluate(() => S.games.filter(g => g.system).length), 5); await p.waitForTimeout(500); await shot('roms')
    const color = async (fx, fy) => { // the middle of the game's screen, as it looks on the page
      const r = await p.evaluate(() => { const b = document.querySelector('iframe.rom').getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height } })
      const png = await p.screenshot({ clip: { x: r.x + r.w * fx, y: r.y + r.h * fy, width: 2, height: 2 } })
      return app.evaluate(({ nativeImage }, d) => [...nativeImage.createFromBuffer(Buffer.from(d, 'base64')).toBitmap()].slice(0, 3).reverse(), png.toString('base64'))
    }
    const near2 = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 40)
    for (const [name, want] of [['Advance', [0, 255, 0]], ['Dual', [255, 140, 0]], ['Console', [140, 132, 255]], ['Color', null]]) {
      await p.click(`.slot[aria-label*=${name}]`); await opened(); await p.click('.play')
      await p.waitForFunction(() => seat?.state === 'on' && !Room.busy); await p.waitForTimeout(5500)
      for (const view of name === 'Color' ? ['close', 'far'] : ['far']) { // the row of buttons is in the middle, clear of the game
        await p.evaluate(v => setPlayView(v), view); await p.waitForTimeout(1800)
        const b = await p.evaluate(() => { const k = document.querySelector('.keys').getBoundingClientRect(), g = document.querySelector('iframe.rom').getBoundingClientRect(); return { off: k.x + k.width / 2 - innerWidth / 2, game: g.x + g.width / 2 - innerWidth / 2, clear: k.y - g.bottom } })
        console.log(name, view, b); assert.ok(Math.abs(b.off) < 2 && Math.abs(b.game) < 3 && b.clear >= 0, `the bar sits wrong: ${JSON.stringify(b)}`)
      }
      const c = await color(0.5, 0.1); console.log(name, c); await shot(`rom-${name}`)
      if (want) assert.ok(near2(c, want), `${name} shows ${c}`)
      if (name === 'Dual') assert.ok(near2(await color(0.5, 0.9), [0, 0, 255]))
      if (name === 'Advance') { await p.evaluate(() => { act.viewFull() }); await p.waitForTimeout(3000); assert.ok(near2(await color(0.5, 0.6), [0, 255, 0])); desktop('rom-full'); await p.keyboard.press('Escape'); await p.waitForTimeout(2500); assert.equal(await p.evaluate(() => V.view), 'far') }
      await p.keyboard.press('Escape'); await p.click('dialog button.red'); await p.waitForFunction(() => V.page === 'game'); await opened()
      if (name === 'Advance' || name === 'Color') { await p.click('[data-tab=saves]'); await p.waitForSelector('text=Cartridge save') }
      await p.keyboard.press('Escape'); await p.waitForFunction(() => V.page === 'shelf' && !Room.busy)
    }
    // Official cartridges: their save fills the Pokédex, and they trade over the link cable.
    const taking2 = p.evaluate(l => takeIn(l), require('./make-roms').named(path.join(work, 'named'))); await p.click('button[value=move]'); await taking2
    const pair = await p.evaluate(() => ['Green', 'Red'].map(n => S.games.find(g => g.title.endsWith('Stand-in ' + n)).id)), kept = path.join(await app.evaluate(({ app }) => app.getPath('userData')), 'roms')
    for (const [i, b] of (await require('./make-saves').pair()).entries()) { fs.mkdirSync(path.join(kept, pair[i]), { recursive: true }); fs.writeFileSync(path.join(kept, pair[i], 'game.sav'), b) }
    await p.waitForTimeout(500); await p.click('.slot[aria-label*=Green]'); await opened(); await p.click('[data-key=dexbtn]'); await p.waitForSelector('#dex[data-phase=on]'); await p.waitForFunction(() => /3 caught/.test(document.querySelector('#dex').innerText)); await shot('rom-pokedex')
    await p.keyboard.press('Escape'); await p.waitForFunction(() => document.querySelector('#dex').hidden)
    await p.click('[data-key=linkbtn]'); await p.waitForSelector('#link[data-phase=on]'); await p.selectOption('[data-link=game][data-side=b]', pair[1])
    await p.click('.link-mon[data-side=a][data-slot="0"]'); await p.click('.link-mon[data-side=b][data-slot="0"]'); await p.click('[data-act=linkGo]'); await p.waitForSelector('[data-act=linkAgain]'); await shot('rom-trade')
    const after = []; for (const id of pair) after.push((await require('../src/lib/romsaves').view(fs.readFileSync(path.join(kept, id, 'game.sav')))).party[0].species)
    assert.deepEqual(after, ['ALAKAZAM', 'PIKACHU'])
    await p.click('[data-act=closeLink]'); await p.waitForFunction(() => document.querySelector('#link').hidden); await p.keyboard.press('Escape'); await p.waitForFunction(() => V.page === 'shelf' && !Room.busy)
    await p.click('[data-key=skins]'); await p.waitForTimeout(1500); await shot('skins')
    for (const k of ['PS5', 'GameCube', 'N64']) { await p.click(`[data-key="skinSet${k}"]`); await p.waitForTimeout(900); await shot(`controls-${k}`) }
    assert.equal(await p.evaluate(() => S.settings.player.count), '6'); await p.keyboard.press('Escape'); await p.waitForFunction(() => V.page === 'shelf' && !Room.busy)
    await p.click('[data-key=room]'); await p.click('[data-key=roomClockdusk]'); await p.click('[data-key=roomViewsea]'); await p.click('[data-key=roomLightswarm]'); await p.waitForTimeout(1500); await shot('room')
    await p.keyboard.press('Escape'); await p.waitForFunction(() => V.page === 'shelf' && !Room.busy); await p.waitForTimeout(800)
    await p.reload(); await p.waitForSelector('.slot'); await p.waitForFunction(() => !Room.busy)
    assert.deepEqual(await p.evaluate(() => [S.settings.room.view, S.settings.clock]), ['sea', 'dusk']); await shot('shelf-dusk')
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
