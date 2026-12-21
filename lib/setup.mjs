// The first screen: which palette, where to save, and which base palettes.
import { existsSync } from 'node:fs'
import { open } from './document.mjs'
import { library, readBase } from './library.mjs'
import { picker, tilde } from './paths.mjs'
import { personalFile } from './settings.mjs'
import { clip, keyHelp } from './terminal.mjs'

const FIELDS = [
  { id: 'palette', label: 'Project palette', empty: 'choose a palette.json', extension: '.json',
    help: "The project's palette.json: what is colored, and its default colors." },
  { id: 'override', label: 'Save changes to', empty: 'the project palette itself', extension: '.json', create: true, optional: true,
    help: 'Your own file: only what differs is saved, and the project is left alone.' },
  { id: 'base', label: 'Base palettes', empty: 'none', extension: '.txt', folders: true, optional: true,
    help: 'Optional. A paint.net .txt palette, or a folder of them to flip through (lospec.com).' },
]

// The document for these choices. A single base file is applied when it was just chosen
// ('applyBase'), not when only remembered: what was saved since then takes precedence.
export function prepare({ palette, override, base, applyBase }) {
  if (!palette) throw new Error('choose a project palette first')
  const doc = open(palette, override)
  if (base && applyBase) {
    const { files, index } = library(base)
    if (index >= 0) doc.useBase(readBase(files[index]), doc.value.base?.options)
  }
  return doc
}

// Calls done({ settings, doc }) to open the editor, or done() to quit.
export function setupView(initial, done, message = '') {
  const settings = { ...initial }
  let row = settings.palette ? FIELDS.length : 0
  let picking = null

  function choose(field, path) {
    settings[field.id] = path
    if (field.id === 'base') settings.applyBase = true
    // Suggest the usual personal file, so the project's own is not overwritten by accident.
    if (field.id === 'palette') settings.override = personalFile(path)
    row = field.id === 'palette' ? FIELDS.length : row
  }

  function start() {
    try {
      done({ settings, doc: prepare(settings) })
    } catch (error) {
      message = error.message.split('\n')[0]
    }
  }

  return {
    key(text, key) {
      if (picking) {
        const result = picking.widget.key(text, key)
        if (result?.path) choose(picking.field, result.path)
        if (result) picking = null
        return
      }
      message = ''
      const field = FIELDS[row]
      if (text === 'q' || key.name === 'escape' || key.ctrl && key.name === 'c') done()
      else if (key.name === 'up' || text === 'k') row = (row + FIELDS.length) % (FIELDS.length + 1)
      else if (key.name === 'down' || key.name === 'tab' || text === 'j') row = (row + 1) % (FIELDS.length + 1)
      else if (key.name === 'return') {
        if (!field) return start()
        const value = settings[field.id] ?? (field.id === 'override' ? personalFile(settings.palette) : undefined)
        picking = { field, widget: picker({ title: field.label, value, ...field }) }
      } else if ((key.name === 'delete' || key.name === 'backspace') && field?.optional) settings[field.id] = undefined
    },
    draw(width, height) {
      if (picking) return picking.widget.draw(width, height)
      const rows = FIELDS.map((field, i) => {
        const path = settings[field.id]
        const shown = path ? tilde(path) + (field.id === 'override' && !existsSync(path) ? '  (new)' : '') : field.empty
        const line = `  ${field.label.padEnd(18)}${shown}`
        return `${i === row ? '\x1b[7m' : path ? '' : '\x1b[2m'}${clip(line, width)}`
      })
      return [
        `\x1b[1m${clip('term-pal', width)}`,
        '',
        ...rows,
        '',
        `${row === FIELDS.length ? '\x1b[7m' : '\x1b[1m'}${clip('  ▶ Open the editor', Math.min(width, 24))}`,
        '',
        `\x1b[2m${clip(`  ${FIELDS[row]?.help ?? 'Edit colors with live previews. Press m there to come back here.'}`, width)}`,
        clip(message && `  ${message}`, width),
        '',
        ...keyHelp([['', [['↑ ↓', 'move'], ['enter', 'choose or open'], ['del', 'clear'], ['q', 'quit']]]], width - 2)
          .map(line => `  ${line}`),
      ]
    },
  }
}
