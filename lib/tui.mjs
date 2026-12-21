import { statSync } from 'node:fs'
import { adjust, contrast, sgr, toHsl } from './color.mjs'
import { library, readBase } from './library.mjs'
import { entries, get, HEX, resolve } from './palette.mjs'
import { picker, tilde } from './paths.mjs'
import { canvas, renderPreview } from './render.mjs'
import { backgrounds, lightDesign } from './scheme.mjs'
import { clip, keyHelp, show } from './terminal.mjs'
import { clean } from './text.mjs'

const HELP = [
  ['MOVE', [['tab', 'next section'], ['↑ ↓', 'select color'], ['p', 'next preview']]],
  ['BASE', [['< >', 'switch palette'], ['o', 'browse'], ['b', 'background'],
    ['n', 'turn hues'], ['t', 'base hues only'], ['x', 'remove base']]],
  ['COLOR', [['h s l', 'raise'], ['H S L', 'lower'], ['e', 'type a value'],
    ['{ }', 'base colors'], ['[ ]', 'other roles'], ['r', 'revert']]],
  ['FILE', [['w', 'save'], ['u', 'undo'], ['R', 'reload'], ['m', 'setup'], ['q', 'quit']]],
]

// Resolves to 'menu' to go back to the setup screen, or 'quit'.
export function run(doc, truecolor, { basePath, onBase } = {}) {
  return show(done => editorView(doc, truecolor, basePath, onBase, done))
}

function editorView(doc, truecolor, basePath, onBase, done) {
  let section = 0
  let row = 0
  let preview = 0
  let input = null // the value being typed
  let browsing = null // the path prompt for a base palette
  let bases = null
  let message = ''
  let leaving = null // 'quit' or 'menu', while waiting to hear it again
  let clobber = false // whether another 'w' may overwrite changes made elsewhere
  const modified = () => {
    try {
      return statSync(doc.file).mtimeMs
    } catch {}
  }
  let mtime = modified()
  if (basePath) {
    try {
      bases = library(basePath)
      // Carry on from the palette in use, which need not be the file named.
      const inUse = doc.value.base?.name
      const at = inUse ? bases.files.findIndex(f => { try { return readBase(f).name === inUse } catch { return false } }) : -1
      if (at >= 0) bases.index = at
    } catch (error) {
      message = error.message
    }
  }

  const sections = () => [...new Set(entries(doc.value).map(e => e.section))]
  const rows = () => entries(doc.value).filter(e => e.section === sections()[section])
  const current = () => rows()[row]

  // A component's section shows its own preview; the others show the one chosen with 'p'.
  const shown = previews => {
    const names = Object.keys(previews)
    const own = sections()[section]
    return names.includes(own) ? own : names[preview % names.length]
  }

  const swatch = hex => `\x1b[${sgr(hex, true, truecolor)}m  \x1b[0m`
  const clip = (text, width) => [...text].slice(0, width).join('').padEnd(width)

  function listLines(width, height) {
    const all = rows()
    const start = Math.max(0, Math.min(row - Math.floor(height / 2), all.length - height))
    return Array.from({ length: height }, (_, i) => {
      const entry = all[start + i]
      if (!entry) return ' '.repeat(width)
      const ref = get(doc.value, entry.path)
      const hex = resolve(doc.value, ref)
      const changed = ref === doc.original(entry.path) ? ' ' : '*'
      const text = clip(`${changed}${clip(entry.key, 24)} ${ref}`, width - 4)
      const selected = start + i === row
      return `${selected ? '\x1b[7m' : ''}${text}\x1b[0m ${swatch(hex)} `
    })
  }

  // What to compare a color against: the background it is most likely drawn on.
  function against(entry) {
    const component = doc.value.components?.[entry.section]
    return component ? canvas(doc.value, component).bg : resolve(doc.value, 'terminal.background')
  }

  // The entries that point at this one. Component tokens cannot be pointed at.
  function usersOf(entry) {
    const name = ['colors', 'roles'].includes(entry.section) ? entry.key
      : entry.section === 'terminal' ? `${entry.path.at(-2)}.${entry.key}` : null
    return entries(doc.value).filter(e => get(doc.value, e.path) === name).map(e => `${e.section}.${e.key}`)
  }

  // What the color is for: the palette's own description, and what points at it.
  function purpose() {
    const entry = current()
    const about = doc.value.about?.[entry.section === 'roles' ? entry.key : get(doc.value, entry.path)]
    const users = usersOf(entry)
    return [about, users.length && `used by ${users.join(', ')}`].filter(Boolean).join('  —  ')
  }

  function detail() {
    const entry = current()
    const ref = get(doc.value, entry.path)
    const hex = resolve(doc.value, ref)
    const [h, s, l] = toHsl(hex)
    const users = usersOf(entry).length
    const ratio = contrast(hex, against(entry))
    const low = ratio < 3 && !/bg|background|black|surface|raised|Bg|selection|border|Border/.test(entry.key + entry.path.join('.'))
    return `${entry.section}.${entry.key} = ${ref} → ${hex}   hsl ${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%` +
      `   contrast ${ratio.toFixed(1)}${low ? ' (low)' : ''}${users ? `   used by ${users}` : ''}`
  }

  function baseLine(width) {
    const base = doc.value.base
    if (!base) return clip('no base palette: o browses for a paint.net .txt file or a folder of them', width)
    const { background, rotate, strict } = base.options
    const where = bases && bases.index >= 0 ? ` (${bases.index + 1}/${bases.files.length})` : ''
    const notes = [background && `background ${background + 1}`, rotate && `hues +${rotate}°`, strict && 'base hues only',
      base.pinned.length && `${base.pinned.length} pinned`].filter(Boolean).join(', ')
    const label = `base: ${base.name}${where}${notes ? `  [${notes}]` : ''}  `
    const room = Math.max(0, Math.floor((width - label.length) / 2))
    return [...clean(label)].slice(0, width).join('') + base.colors.slice(0, room).map(swatch).join('')
  }

  // Flip to another file, keeping the background and hue choices where they still make sense.
  function flip(step) {
    if (!bases) return (message = 'no palettes to step through: o opens a folder')
    const { files } = bases
    const next = bases.index < 0 ? (step > 0 ? 0 : files.length - 1) : (bases.index + step + files.length) % files.length
    bases.index = next
    attempt(() => doc.useBase(readBase(files[next]), { ...doc.value.base?.options, background: 0 }))
  }

  function openBase(path) {
    attempt(() => {
      const found = library(path)
      if (found.index >= 0) doc.useBase(readBase(found.files[found.index]), doc.value.base?.options)
      bases = found
      onBase?.(path)
      if (found.index < 0) flip(1)
    })
  }

  function attempt(action) {
    try {
      action()
    } catch (error) {
      message = error.message
    }
  }

  function retune(changes) {
    const base = doc.value.base
    if (!base) return (message = 'no base palette yet: o opens one')
    attempt(() => doc.useBase(base, { ...base.options, ...changes(base.options) }))
  }

  // Set the color to the next or previous color of the base palette.
  function pick(step) {
    const colors = doc.value.base?.colors
    if (!colors) return (message = 'no base palette yet: o opens one')
    const at = colors.indexOf(get(doc.value, current().path))
    change(colors[at < 0 ? (step > 0 ? 0 : colors.length - 1) : (at + step + colors.length) % colors.length])
  }

  function draw(width, height) {
    if (browsing) return browsing.draw(width, height)
    const previews = doc.previews()
    const name = shown(previews)
    const tabs = sections().map((s, i) => (i === section ? `\x1b[7m ${clean(s)} \x1b[27m` : ` ${clean(s)} `)).join('')
    const title = `term-pal  ${doc.value.name ?? ''}${doc.dirty ? '  [unsaved]' : ''}  → ${tilde(doc.target)}`
    const footer = [
      clip(detail(), width),
      clip(purpose(), width),
      clip(input === null ? message
        : `value: ${input}█  (#rrggbb or a name; enter applies, esc cancels)`, width),
      ...keyHelp(HELP, width),
    ]
    const body = Math.max(3, height - 3 - footer.length)
    const wide = width >= 100
    const listWidth = wide ? 48 : width
    const listHeight = wide ? body : Math.max(3, Math.floor(body * 0.4))
    const previewWidth = wide ? width - listWidth - 1 : width
    const previewHeight = wide ? body : body - listHeight
    const list = listLines(listWidth, listHeight)
    let view = []
    if (name && previewHeight > 1) {
      const label = `preview: ${doc.value.components[name].title ?? name}`
      view = [`\x1b[1m${clip(label, previewWidth)}\x1b[0m`,
        ...renderPreview(doc.value, name, previews[name], { width: previewWidth, height: previewHeight - 1, truecolor })]
    }
    const main = wide
      ? list.map((line, i) => `${line} ${view[i] ?? ''}`)
      : [...list, ...view]
    const lines = [clip(title, width), baseLine(width), tabs, ...main, ...footer]
    return lines
  }

  const change = ref => {
    try {
      doc.change(current().path, ref)
    } catch (error) {
      message = error.message
    }
  }

  // Named colors an entry may point to. Colors themselves only take hex values, to keep them the base.
  function cycle(step) {
    const entry = current()
    if (entry.section === 'colors') return (message = 'a named color is a value; edit it with h/s/l or e')
    const names = [...Object.keys(doc.value.roles ?? {}), ...Object.keys(doc.value.colors ?? {})]
      .filter(name => entry.section !== 'roles' || name !== entry.key)
    if (!names.length) return (message = 'there are no other names to point to')
    const at = names.indexOf(get(doc.value, entry.path))
    change(names[at < 0 ? (step > 0 ? 0 : names.length - 1) : (at + step + names.length) % names.length])
  }

  const nudge = (dh, ds, dl) => change(adjust(resolve(doc.value, get(doc.value, current().path)), dh, ds, dl))

  function move(to) {
    section = (to + sections().length) % sections().length
    row = 0
  }

  function reload() {
    try {
      doc.reload()
      section = Math.min(section, sections().length - 1)
      row = Math.min(row, rows().length - 1)
      message = 'reloaded'
    } catch (error) {
      message = error.message.split('\n')[0]
    }
  }

  function leave(where, again) {
    if (!doc.dirty || again === where) return done(where)
    leaving = where
    message = `unsaved changes: w saves, ${where === 'quit' ? 'q' : 'm'} again discards them`
  }

  // Pick up edits made in another editor, unless that would lose changes made here.
  function tick() {
    const now = modified()
    if (!now || now === mtime || input !== null || browsing) return false
    mtime = now
    if (doc.dirty) message = 'the file changed on disk; R reloads it and drops your changes'
    else reload()
    return true
  }

  function onKey(text, key) {
    if (browsing) {
      const result = browsing.key(text, key)
      if (result) browsing = null
      if (result?.path) openBase(result.path)
      return
    }
    if (key.ctrl && key.name === 'c') return done('quit')
    if (input !== null) {
      if (key.name === 'escape') input = null
      else if (key.name === 'return') {
        const value = input.trim()
        input = null
        if (current().section === 'colors' && !HEX.test(value)) message = 'a named color needs #rrggbb'
        else change(value)
      } else if (key.name === 'backspace') input = input.slice(0, -1)
      else if (text && /^[\w.#]$/.test(text)) input += text
      return
    }
    const again = leaving
    const overwrite = clobber
    leaving = null
    clobber = false
    message = ''
    if (text === 'q') leave('quit', again)
    else if (text === 'm') leave('menu', again)
    else if (key.name === 'tab') move(section + (key.shift ? -1 : 1))
    else if (key.name === 'right') move(section + 1)
    else if (key.name === 'left') move(section - 1)
    else if (key.name === 'up' || text === 'k') row = (row + rows().length - 1) % rows().length
    else if (key.name === 'down' || text === 'j') row = (row + 1) % rows().length
    else if (text === 'p') preview++
    else if (text === 'h') nudge(5, 0, 0)
    else if (text === 'H') nudge(-5, 0, 0)
    else if (text === 's') nudge(0, 0.05, 0)
    else if (text === 'S') nudge(0, -0.05, 0)
    else if (text === 'l') nudge(0, 0, 0.03)
    else if (text === 'L') nudge(0, 0, -0.03)
    else if (text === '[') cycle(-1)
    else if (text === ']') cycle(1)
    else if (text === 'e') input = ''
    else if (text === 'o') browsing = picker({ title: 'Base palette', value: basePath, extension: '.txt', folders: true })
    else if (text === '<' || text === ',') flip(-1)
    else if (text === '>' || text === '.') flip(1)
    else if (text === 'b') retune(o => ({ background: (o.background + 1) % backgrounds(doc.value.base.colors, lightDesign(doc.value)).length }))
    else if (text === 'n') retune(o => ({ rotate: (o.rotate + 30) % 360 }))
    else if (text === 't') retune(o => ({ strict: !o.strict }))
    else if (text === 'x') attempt(() => doc.dropBase())
    else if (text === '{') pick(-1)
    else if (text === '}') pick(1)
    else if (text === 'u') doc.undo()
    else if (text === 'r') attempt(() => doc.revert(current().path))
    else if (text === 'R') reload()
    else if (text === 'w') {
      try {
        doc.save({ overwrite })
        mtime = modified()
        message = `saved ${doc.target}`
      } catch (error) {
        clobber = error.code === 'CHANGED'
        message = clobber ? `not saved, changed on disk: w again overwrites, R reloads  (${error.message})`
          : `not saved: ${error.message}`
      }
    }
  }

  // Something unforeseen must not take the unsaved work with it.
  return {
    draw(width, height) {
      try {
        return draw(width, height)
      } catch (error) {
        return [clip(`cannot draw: ${error.message}`, width), clip('u undo   w save   q quit', width)]
      }
    },
    key(text, key) {
      try {
        onKey(text, key)
      } catch (error) {
        message = error.message
      }
    },
    tick,
  }
}
