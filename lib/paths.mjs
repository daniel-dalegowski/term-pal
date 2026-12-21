// A path prompt that is also a file browser: the list follows what is typed.
import { existsSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { clip, keyHelp } from './terminal.mjs'

const HELP = [['', [['type', 'filter the list'], ['tab', 'complete'], ['enter', 'choose'],
  ['↑ ↓', 'select'], ['← →', 'folder up / in'], ['esc', 'cancel'], ['.', 'show hidden']]]]

export const expand = path => resolve(path.replace(/^~(?=$|\/)/, homedir()))
export const tilde = path => (path === homedir() || path.startsWith(homedir() + sep) ? `~${path.slice(homedir().length)}` : path)

function isDirectory(path) {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false // not there, a symlink loop, or not ours to look at
  }
}
const slash = path => (path.endsWith('/') ? path : `${path}/`)

// Options:
//   extension  only show files ending in this
//   folders    a folder holding such files can be chosen too
//   create     a file that does not exist yet can be chosen
export function picker({ title, value, extension, folders = false, create = false }) {
  let text = '' // what is typed; may start with ~
  let selected = 0

  // The typed text splits into the folder being listed and the start of a name in it.
  const parts = () => {
    const at = text.lastIndexOf('/')
    return [text.slice(0, at + 1) || './', text.slice(at + 1)]
  }

  function entries() {
    const [dir, start] = parts()
    let names = []
    try {
      names = readdirSync(expand(dir), { withFileTypes: true })
    } catch {} // not there (yet), or not readable
    const found = names
      .map(d => ({ name: d.name, dir: d.isDirectory() || d.isSymbolicLink() && isDirectory(join(expand(dir), d.name)) }))
      .filter(e => e.name.toLowerCase().startsWith(start.toLowerCase()))
      .filter(e => (start.startsWith('.') || !e.name.startsWith('.')) && (e.dir || e.name.endsWith(extension)))
      .sort((a, b) => b.dir - a.dir || a.name.localeCompare(b.name))
    const rows = found.map(e => ({ kind: e.dir ? 'dir' : 'file', name: e.name, label: e.dir ? `${e.name}/` : e.name }))
    if (folders && !start) {
      const count = found.filter(e => !e.dir).length
      if (count) rows.unshift({ kind: 'folder', label: `✓ use this folder (${count} ${extension} files)` })
    }
    if (create && start && !existsSync(expand(text))) {
      const name = start.endsWith(extension) ? start : start + extension
      rows.unshift({ kind: 'new', name, label: `✓ create ${name}` })
    }
    return rows
  }

  const type = next => {
    text = next
    selected = 0
  }
  const enter = name => type(`${parts()[0]}${name}/`)
  const up = () => {
    const full = expand(parts()[0])
    const from = basename(full)
    type(slash(tilde(dirname(full))))
    selected = Math.max(0, entries().findIndex(e => e.name === from))
  }

  // Fill in as much as all the matches share; if that adds nothing, move to the next one.
  function complete() {
    const [dir, start] = parts()
    const matches = entries().filter(e => e.kind === 'dir' || e.kind === 'file')
    if (!matches.length) return
    if (matches.length === 1) return matches[0].kind === 'dir' ? enter(matches[0].name) : type(dir + matches[0].name)
    let common = matches[0].name
    for (const { name } of matches) while (!name.startsWith(common)) common = common.slice(0, -1)
    if (common.length > start.length) return type(dir + common)
    selected = (selected + 1) % entries().length
  }

  // Start in the folder of the current value, with it highlighted.
  const current = value ? expand(value) : null
  if (!current) type(slash(tilde(process.cwd())))
  else if (create && !existsSync(current)) type(tilde(current))
  else if (isDirectory(current) && folders) type(slash(tilde(current)))
  else {
    type(slash(tilde(dirname(current))))
    selected = Math.max(0, entries().findIndex(e => e.name === basename(current)))
  }

  return {
    get text() { return text },
    entries,
    // Returns undefined while choosing, then { path } or { cancelled: true }.
    key(input, key = {}) {
      const rows = entries()
      const row = rows[selected]
      if (key.name === 'escape' || key.ctrl && key.name === 'c') return { cancelled: true }
      if (key.name === 'return') {
        if (row?.kind === 'dir') enter(row.name)
        else if (row?.kind === 'file') return { path: expand(parts()[0] + row.name) }
        else if (row?.kind === 'folder') return { path: expand(parts()[0]) }
        else if (row?.kind === 'new') return { path: expand(parts()[0] + row.name) }
      } else if (key.name === 'tab') complete()
      else if (key.name === 'up') selected = (selected + rows.length - 1) % (rows.length || 1)
      else if (key.name === 'down') selected = (selected + 1) % (rows.length || 1)
      else if (key.name === 'left') up()
      else if (key.name === 'right') row?.kind === 'dir' && enter(row.name)
      else if (key.name === 'backspace') type(text.slice(0, -1))
      else if (key.ctrl && key.name === 'u') type('')
      else if (input && !key.ctrl && !key.meta && input >= ' ' && input !== '\x7f') {
        // Starting over with an absolute or home path replaces what was there.
        type(text.endsWith('/') && (input === '~' || input === '/') ? input : text + input)
      }
    },
    draw(width, height) {
      const rows = entries()
      const help = keyHelp(HELP, width)
      const room = Math.max(1, height - 3 - help.length)
      const start = Math.max(0, Math.min(selected - Math.floor(room / 2), rows.length - room))
      const list = rows.slice(start, start + room).map((row, i) => {
        const line = clip(`  ${row.label}`, width)
        return start + i === selected ? `\x1b[7m${line}` : row.kind === 'dir' ? `\x1b[1m${line}` : line
      })
      if (!rows.length) list.push('\x1b[2m  nothing here matches')
      while (list.length < room) list.push('')
      // Keep the end of a long path in view: that is where the typing is.
      const typed = [...text].slice(-(width - 4)).join('')
      return [
        `\x1b[1m${clip(title, width)}`,
        `> ${typed}█`,
        '',
        ...list,
        ...help,
      ]
    },
  }
}
