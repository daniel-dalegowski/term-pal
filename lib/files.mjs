// Writing palette files without losing anything.
import { randomBytes } from 'node:crypto'
import { chmodSync, lstatSync, mkdirSync, readFileSync, readlinkSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

export function sameFile(a, b) {
  if (resolve(a) === resolve(b)) return true
  const [x, y] = [a, b].map(path => statSync(path, { throwIfNoEntry: false }))
  return Boolean(x && y && x.dev === y.dev && x.ino === y.ino)
}

// Only ordinary files of a sensible size: a pipe or /dev/zero would hang the program.
export function readText(path, limit = 1024 * 1024) {
  const stat = statSync(path)
  if (!stat.isFile()) throw new Error(`not a file: ${path}`)
  if (stat.size > limit) throw new Error(`too large: ${path}`)
  return readFileSync(path, 'utf8')
}

// The contents, or null for a file that is not there.
export function contents(path) {
  try {
    return readText(path)
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

// A symlinked file, say one kept with dotfiles, stays a link: the file it points at is written.
function followLinks(path) {
  let target = resolve(path)
  for (let hops = 0; lstatSync(target, { throwIfNoEntry: false })?.isSymbolicLink(); hops++) {
    if (hops === 40) throw new Error(`too many symlinks: ${path}`)
    target = resolve(dirname(target), readlinkSync(target))
  }
  return target
}

// Replace a file in one step, keeping its permissions.
export function replaceFile(path, text) {
  const target = followLinks(path)
  mkdirSync(dirname(target), { recursive: true })
  const mode = statSync(target, { throwIfNoEntry: false })?.mode
  // A name nobody can guess, and 'wx' refuses one that exists: a planted link is never written through.
  const temporary = `${target}.${randomBytes(6).toString('hex')}.tmp`
  try {
    writeFileSync(temporary, text, { flag: 'wx' })
    if (mode !== undefined) chmodSync(temporary, mode & 0o777)
    renameSync(temporary, target)
  } finally {
    rmSync(temporary, { force: true })
  }
}
