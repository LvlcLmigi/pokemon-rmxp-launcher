'use strict'
// A tiny Nostr relay for tests: keeps nothing, passes events to whoever asked for them.
const { WebSocketServer } = require('ws')
module.exports = (port = 0) => new Promise(done => {
  const s = new WebSocketServer({ host: '127.0.0.1', port }), subs = new Map()
  const fits = (f, e) => (!f.kinds || f.kinds.includes(e.kind)) && (!f.authors || f.authors.includes(e.pubkey)) && (!f.since || e.created_at >= f.since) &&
    Object.entries(f).every(([k, v]) => k[0] !== '#' || e.tags.some(t => t[0] === k.slice(1) && v.includes(t[1])))
  s.on('connection', w => {
    subs.set(w, new Map()); w.on('close', () => subs.delete(w))
    w.on('message', raw => {
      const [t, a, ...rest] = JSON.parse(raw)
      if (t === 'REQ') { subs.get(w).set(a, rest); w.send(JSON.stringify(['EOSE', a])) }
      if (t === 'CLOSE') subs.get(w).delete(a)
      if (t === 'EVENT') {
        w.send(JSON.stringify(['OK', a.id, true, '']))
        for (const [c, m] of subs) for (const [id, fs] of m) if (fs.some(f => fits(f, a))) c.send(JSON.stringify(['EVENT', id, a]))
      }
    })
  })
  s.on('listening', () => done({ url: `ws://127.0.0.1:${s.address().port}`, close: () => s.close() }))
})
