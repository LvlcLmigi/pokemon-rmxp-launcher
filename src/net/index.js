// Finds the other player and carries messages between two launchers.
// Public Nostr relays introduce the two sides with encrypted messages; after
// that they talk directly (WebRTC). Nothing received here is trusted: the main
// process checks every Pokemon before it goes anywhere near a save.
import { joinRoom, createUserIdentity, importUserIdentity, exportUserIdentity } from 'trystero'

const APP = 'io.github.lvlclmigi.fangameshelf.trade.1'
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ' // no letters that look like numbers
const LENGTH = 10
let me = null, relays = null

const newCode = () => {
  let out = ''
  while (out.length < LENGTH) { const b = crypto.getRandomValues(new Uint8Array(1))[0]; if (b < 240) out += ALPHABET[b % 30] }
  return out
}
const showCode = c => `${c.slice(0, 5)}-${c.slice(5)}`
const readCode = s => { const c = String(s).toUpperCase().replace(/[^0-9A-Z]/g, ''); return c.length === LENGTH && [...c].every(x => ALPHABET.includes(x)) ? c : null }
const readFriend = s => { const c = String(s).replace(/[\s-]/g, ''); return /^[0-9A-Za-z]{22}$/.test(c) ? c : null }
const digest = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('')

// `key` is the saved identity, or empty the first time. Returns the one to save.
async function start(key, urls) {
  if (me) return { key: exportUserIdentity(me), code: me.userId }
  let id = null
  if (key) id = await importUserIdentity(key).catch(() => null)
  me = id || await createUserIdentity()
  relays = urls?.length ? urls : null
  return { key: exportUserIdentity(me), code: me.userId }
}

// One line to one other player. `friend` (their code) lets only that player in.
async function line({ code, friend, onOpen, onClose, onMessage, onProblem }) {
  const secret = await digest(friend ? `friends:${[me.userId, friend].sort().join(':')}` : `room:${code}`)
  const room = joinRoom({
    appId: APP, password: secret, identity: me, maxUsers: 2, maxReceiveBytes: 65536,
    ...(relays && { relayConfig: { urls: relays, redundancy: relays.length } })
  }, await digest(`name:${secret}`))
  const say = room.makeAction('say')
  let peer = null, shut = false
  room.onPeerJoin(({ peerId, userId }) => {
    if (shut || peer || userId === me.userId || (friend && userId !== friend)) return
    peer = { id: peerId, user: userId }; onOpen?.(userId)
  }, { replay: true })
  room.onPeerLeave(({ peerId }) => {
    if (peer?.id !== peerId) return
    peer = null
    const next = Object.entries(room.getPeers()).find(([, p]) => p.userId !== me.userId && (!friend || p.userId === friend))
    if (!shut) onClose?.()
    if (next && !shut) { peer = { id: next[0], user: next[1].userId }; onOpen?.(peer.user) }
  })
  say.onMessage((m, { peerId }) => { if (!shut && peer?.id === peerId && m && typeof m === 'object' && !Array.isArray(m) && typeof m.t === 'string') onMessage?.(m) })
  room.onError(e => { if (!shut) onProblem?.(e.code) })
  return {
    get open() { return !!peer }, get user() { return peer?.user },
    send: m => (peer ? say.send(m, { target: peer.id }) : Promise.reject(new Error('The other player is not connected'))),
    leave() { shut = true; return room.leave().catch(() => {}) }
  }
}

globalThis.Net = { start, line, newCode, showCode, readCode, readFriend }
