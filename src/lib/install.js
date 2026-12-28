'use strict'
// Unpacks downloaded games and moves existing ones into the library folder.
const fs = require('fs/promises')
const fss = require('fs')
const path = require('path')
const { spawn } = require('child_process')
const detect = require('./detect')
const roms = require('./roms')
const { inside } = require('./library')

const ARCHIVE = /\.(zip|rar|7z)$|\.(zip|7z)\.001$/i
const wait = ms => new Promise(r => setTimeout(r, ms))

function sevenZip() {
  if (process.platform === 'win32') {
    const packed = path.join(process.resourcesPath || '', '7z', '7z.exe')
    return fss.existsSync(packed) ? packed : path.join(__dirname, '../../node_modules/7z-bin/bin/win', process.arch, '7z.exe')
  }
  return path.join(__dirname, '../../node_modules/7z-bin/bin', process.platform === 'darwin' ? 'mac' : 'linux', process.arch, '7zz')
}

function failure(text, code) { return Object.assign(new Error(text), { code }) }

function run(args, onText, signal) {
  return new Promise((yes, no) => {
    const p = spawn(sevenZip(), args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    let out = '', err = ''
    p.stdout.on('data', d => { if (onText) onText(d.toString('utf8')); else out += d })
    p.stderr.on('data', d => { err = (err + d).slice(-8000) })
    const stop = () => p.kill()
    signal?.addEventListener('abort', stop, { once: true })
    p.on('error', e => no(failure(`The unpacker could not start (${e.code})`)))
    p.on('close', code => {
      signal?.removeEventListener('abort', stop)
      if (signal?.aborted) return no(failure('Cancelled', 'CANCELLED'))
      if (code === 0 || code === 1) return yes(out)
      const all = out + err
      if (/password|encrypted/i.test(all)) return no(failure('This archive needs a password', 'PASSWORD'))
      if (/missing volume|unexpected end/i.test(all)) return no(failure('The archive is incomplete. If it came in several parts, keep them all in one folder'))
      if (/not enough space|no space/i.test(all)) return no(failure('There is not enough free space'))
      no(failure('The archive is damaged or is not a type that can be opened'))
    })
  })
}

async function listing(file, password, signal) {
  const text = await run(['l', '-slt', '-ba', '-sccUTF-8', `-p${password || ''}`, '--', file], null, signal)
  let size = 0
  for (const m of text.matchAll(/^Path = (.*?)\r?$/gm)) {
    if (/^([\\/]|[a-z]:)/i.test(m[1]) || m[1].split(/[\\/]/).includes('..')) throw failure('This archive tries to write outside its own folder, so it was not opened')
  }
  for (const m of text.matchAll(/^Size = (\d+)/gm)) size += Number(m[1])
  return size
}

const clean = s => s.replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').replace(/[. ]+$/, '').trim().slice(0, 80) || 'Game'

function freeName(root, name) {
  let p = path.join(root, clean(name))
  for (let i = 2; fss.existsSync(p); i++) p = path.join(root, `${clean(name)} (${i})`)
  return p
}

// Virus scanners often hold freshly written files for a moment.
async function rename(from, to) {
  for (let i = 0; ; i++) {
    try { return await fs.rename(from, to) } catch (e) {
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(e.code) || i >= 6) throw e
      await wait(300 * (i + 1))
    }
  }
}

async function unpack(file, root, { password, onProgress, signal } = {}) {
  if (!ARCHIVE.test(file)) throw failure('Choose a .zip, .rar or .7z file')
  const size = await listing(file, password, signal)
  await fs.mkdir(root, { recursive: true })
  const disk = await fs.statfs(root)
  if (disk.bavail * disk.bsize < size * 1.02) throw failure(`This game needs ${(size / 1e9).toFixed(1)} GB, and the library drive does not have that much free`)
  const stage = await fs.mkdtemp(path.join(root, '.unpacking-'))
  try {
    await run(['x', '-y', '-bsp1', '-bso0', '-sccUTF-8', `-p${password || ''}`, `-o${stage}`, '--', file], t => {
      const m = [...t.matchAll(/(\d{1,3})%/g)].pop()
      if (m) onProgress?.(Number(m[1]))
    }, signal)
    let top = stage // step past folders that only wrap another folder
    while (!(await detect.inspect(top))) {
      const inner = await fs.readdir(top, { withFileTypes: true })
      if (inner.length !== 1 || !inner[0].isDirectory()) break
      top = path.join(top, inner[0].name)
    }
    let look = detect.scan, found = await look(top)
    if (!found.length) found = await (look = roms.scan)(top)
    if (!found.length) throw failure('No RPG Maker XP game or ROM was found inside that archive')
    const name = found.length === 1 ? found[0].title : path.basename(file).replace(ARCHIVE, '')
    const target = freeName(root, name)
    await rename(top, target)
    return look(target)
  } finally {
    await fs.rm(stage, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }).catch(() => {})
  }
}

async function measure(dir) {
  let files = 0, bytes = 0
  for (const e of await fs.readdir(dir, { withFileTypes: true, recursive: true })) {
    if (!e.isFile()) continue
    files++
    bytes += (await fs.stat(path.join(e.parentPath, e.name))).size
  }
  return { files, bytes }
}

// Moves one game folder. On another drive it copies, checks the copy, and only
// then hands the old folder to `discard` (the Recycle Bin).
async function move(dir, title, root, { discard, onProgress, forceCopy } = {}) {
  if (inside(root, dir)) return { dir, kept: null }
  if (inside(dir, root)) throw failure('The library folder is inside this game\'s folder. Choose a different library folder')
  await fs.mkdir(root, { recursive: true })
  const target = freeName(root, title)
  if (!forceCopy) {
    try { await rename(dir, target); return { dir: target, kept: null } } catch (e) {
      if (e.code !== 'EXDEV') throw failure(`The folder could not be moved (${e.code}). Close anything that is using it and try again`)
    }
  }
  const want = await measure(dir)
  const disk = await fs.statfs(root)
  if (disk.bavail * disk.bsize < want.bytes * 1.02) throw failure('There is not enough free space on the library drive')
  try {
    onProgress?.('Copying to the library drive')
    await fs.cp(dir, target, { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true })
    const got = await measure(target)
    if (got.files !== want.files || got.bytes !== want.bytes) throw failure('The copy did not match the original, so nothing was moved')
  } catch (e) {
    await fs.rm(target, { recursive: true, force: true }).catch(() => {})
    throw e
  }
  let kept = null
  try { await discard(dir) } catch { kept = dir }
  return { dir: target, kept }
}

// A ROM is one file, so it gets a folder of its own to move into.
async function moveFile(file, title, root, { discard } = {}) {
  const target = freeName(root, title), to = path.join(target, path.basename(file))
  await fs.mkdir(target, { recursive: true })
  try { await rename(file, to); return { file: to, kept: null } } catch (e) {
    if (e.code !== 'EXDEV') { await fs.rmdir(target).catch(() => {}); throw failure(`The file could not be moved (${e.code}). Close anything that is using it and try again`) }
  }
  try {
    await fs.copyFile(file, to, fss.constants.COPYFILE_EXCL)
    if ((await fs.stat(to)).size !== (await fs.stat(file)).size) throw failure('The copy did not match the original, so nothing was moved')
  } catch (e) { await fs.rm(target, { recursive: true, force: true }).catch(() => {}); throw e }
  let kept = null
  try { await discard(file) } catch { kept = file }
  return { file: to, kept }
}

module.exports = { moveFile, sevenZip, unpack, move, ARCHIVE, clean }
