'use strict'
// Opens each page named in catalogue/known.json the way the launcher does, and says what it found there.
// Run with Electron: npx electron tools/check-links.js. ONLY=words looks at the games with those words.
const { app } = require('electron')
const web = require('../src/lib/web')
const { games } = require('../catalogue/known.json')
app.on('window-all-closed', () => {})
app.whenReady().then(async () => {
  const only = new RegExp(process.env.ONLY || '.', 'i'), seen = new Set(), jobs = []
  for (const g of games) for (const u of only.test(g.t) ? [g.u, ...g.m || []] : []) if (!seen.has(u)) { seen.add(u); jobs.push({ urls: [u] }) }
  const failed = await web.read(jobs, null, async (j, p) => {
    let picture = 'no pictures'
    if (p.images[0]) try { const d = await web.download(p.images[0].url, p.url); picture = `${p.images.length} pictures, first ${d.data.length} bytes` } catch (e) { picture = `${p.images.length} pictures, first failed: ${e.message} ${p.images[0].url}` }
    console.log('ok', p.url, JSON.stringify([p.title.slice(0, 50), p.synopsis.length, p.synopsis.slice(0, 80)]), picture)
  })
  for (const j of failed) console.log('NOTHING', j.urls[0])
  console.log(jobs.length - failed.length, 'of', jobs.length, 'pages could be read'); app.exit(0)
})
