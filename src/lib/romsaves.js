'use strict'
// Saves of ROMs are read and changed by a separate program (see /romsaves), one
// request at a time. Pokemon cross over as the same plain facts online trades use.
const fs = require('fs')
const path = require('path')
const { spawn } = require('child_process')

const NAME = process.platform === 'win32' ? 'romsaves.exe' : 'romsaves'
const program = () => [path.join(process.resourcesPath || '', 'romsaves', NAME), path.join(__dirname, '../../romsaves/out', NAME)].find(p => fs.existsSync(p))

function ask(request) {
  return new Promise((done, fail) => {
    const exe = program()
    if (!exe) return fail(new Error('The part of the launcher that reads ROM saves is missing. Install the launcher again'))
    const p = spawn(exe, [], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'], timeout: 60000 }), out = []
    p.stdout.on('data', d => out.push(d)); p.stdin.on('error', () => {})
    p.on('error', e => fail(new Error(`ROM saves can't be read right now (${e.code || e.message})`)))
    p.on('close', () => {
      let r; try { r = JSON.parse(Buffer.concat(out)) } catch { return fail(new Error('This save could not be read')) }
      if (r.error) { if (r.detail) console.error(r.detail); return fail(new Error(r.error)) }
      done(r)
    })
    p.stdin.end(JSON.stringify(request))
  })
}
const b64 = b => Buffer.from(b).toString('base64')
const place = s => ({ save: b64(s.buf), box: s.box, slot: s.slot })

const view = buf => ask({ do: 'view', save: b64(buf) })
const describe = async s => ({ ...await ask({ do: 'describe', ...place(s) }), title: s.title })
const judge = (s, wire) => ask({ do: 'judge', ...place(s), wire })
async function receive(s, wire) { const { save, ...r } = await ask({ do: 'receive', ...place(s), wire }); return { ...r, buf: Buffer.from(save, 'base64') } }
const blank = async q => Buffer.from((await ask({ do: 'blank', ...q })).save, 'base64')

// ---- where a save is -----------------------------------------------------------------

// Azahar keeps 3DS saves by the number of the game, in a copy of the console's memory card.
function titleId(file) {
  const h = fs.openSync(file)
  try {
    const at = (o, n) => { const b = Buffer.alloc(n); fs.readSync(h, b, 0, n, o); return b }
    let ncch = 0
    if (at(0x100, 4).toString('latin1') === 'NCSD') ncch = at(0x120, 4).readUInt32LE() * 0x200
    if (at(ncch + 0x100, 4).toString('latin1') !== 'NCCH') return null
    return at(ncch + 0x118, 8).readBigUInt64LE().toString(16).padStart(16, '0')
  } finally { fs.closeSync(h) }
}
const NONE = '0'.repeat(32)
function azahar(rom, exe, appData) {
  let id; try { id = titleId(rom) } catch { return null }
  if (!id) return null
  const homes = [exe && path.join(path.dirname(exe), 'user'), ...['Azahar', 'Citra', 'Lime3DS'].map(n => path.join(appData, n))].filter(Boolean)
  for (const h of homes) { const f = path.join(h, 'sdmc/Nintendo 3DS', NONE, NONE, 'title', id.slice(0, 8), id.slice(8), 'data/00000001/main'); if (fs.existsSync(f)) return f }
  return null
}

module.exports = { view, describe, judge, receive, blank, azahar, titleId, program }
