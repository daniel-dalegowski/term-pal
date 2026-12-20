import { statSync } from 'node:fs'
import { emitKeypressEvents } from 'node:readline'
import { adjust, contrast, sgr, toHsl } from './color.mjs'
import { entries, get, HEX, resolve } from './palette.mjs'
import { canvas, paint, renderPreview } from './render.mjs'

const HELP = [
  'tab / shift-tab  section        ↑ ↓   color          p  next preview',
  'h H  hue    s S  saturation     l L   lightness      [ ]  cycle named colors',
  'e    type a value               u     undo           r  revert this color',
  'w    save                       R     reload file    q  quit',
]

export function run(doc, truecolor) {
  const out = process.stdout
  let section = 0
  let row = 0
  let preview = 0
  let input = null // the value being typed
  let message = ''
  let confirmQuit = false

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

  function detail() {
    const entry = current()
    const ref = get(doc.value, entry.path)
    const hex = resolve(doc.value, ref)
    const [h, s, l] = toHsl(hex)
    // How other entries would refer to this one; component tokens cannot be referred to.
    const names = ['colors', 'roles'].includes(entry.section) ? [entry.key]
      : entry.section === 'terminal' ? [`${entry.path.at(-2)}.${entry.key}`] : []
    const users = entries(doc.value).filter(e => names.includes(get(doc.value, e.path))).length
    const ratio = contrast(hex, against(entry))
    const low = ratio < 3 && !/bg|background|black|surface|raised|Bg|selection|border|Border/.test(entry.key + entry.path.join('.'))
    return `${entry.section}.${entry.key} = ${ref} → ${hex}   hsl ${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%` +
      `   contrast ${ratio.toFixed(1)}${low ? ' (low)' : ''}${users ? `   used by ${users}` : ''}`
  }

  function draw() {
    const width = out.columns || 80
    const height = out.rows || 24
    const previews = doc.previews()
    const name = shown(previews)
    const tabs = sections().map((s, i) => (i === section ? `\x1b[7m ${s} \x1b[27m` : ` ${s} `)).join('')
    const title = `term-pal  ${doc.value.name ?? ''}  → ${doc.target}${doc.dirty ? '  [unsaved]' : ''}`
    const footer = [
      clip(detail(), width),
      clip(input === null ? message : `value: ${input}█  (#rrggbb or a name; enter applies, esc cancels)`, width),
      ...HELP.map(line => `\x1b[2m${clip(line, width)}\x1b[0m`),
    ]
    const body = Math.max(3, height - 2 - footer.length)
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
    const lines = [clip(title, width), tabs, ...main, ...footer]
    out.write('\x1b[H' + lines.slice(0, height).map(l => `${l}\x1b[0m\x1b[K`).join('\n') + '\x1b[J')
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
    const names = [...Object.keys(entry.section === 'roles' ? {} : doc.value.roles ?? {}), ...Object.keys(doc.value.colors ?? {})]
    const at = names.indexOf(get(doc.value, entry.path))
    change(names[at < 0 ? (step > 0 ? 0 : names.length - 1) : (at + step + names.length) % names.length])
  }

  const nudge = (dh, ds, dl) => change(adjust(resolve(doc.value, get(doc.value, current().path)), dh, ds, dl))

  function move(to) {
    section = (to + sections().length) % sections().length
    row = 0
  }

  return new Promise(done => {
    let mtime = statSync(doc.file).mtimeMs
    // Pick up edits made in another editor, unless that would lose changes made here.
    const watcher = setInterval(() => {
      const now = statSync(doc.file, { throwIfNoEntry: false })?.mtimeMs
      if (!now || now === mtime || input !== null) return
      mtime = now
      if (doc.dirty) message = 'the file changed on disk; R reloads it and drops your changes'
      else reload()
      draw()
    }, 500)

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

    function stop() {
      clearInterval(watcher)
      process.stdin.off('keypress', onKey)
      process.stdin.setRawMode(false)
      process.stdin.pause()
      out.off('resize', draw)
      process.off('exit', restore)
      restore()
      done()
    }
    const restore = () => out.write('\x1b[?25h\x1b[?1049l')

    function onKey(text, key = {}) {
      if (key.ctrl && key.name === 'c') return stop()
      if (input !== null) {
        if (key.name === 'escape') input = null
        else if (key.name === 'return') {
          const value = input.trim()
          input = null
          if (current().section === 'colors' && !HEX.test(value)) message = 'a named color needs #rrggbb'
          else change(value)
        } else if (key.name === 'backspace') input = input.slice(0, -1)
        else if (text && /^[\w.#]$/.test(text)) input += text
        return draw()
      }
      const quitting = confirmQuit
      confirmQuit = false
      message = ''
      if (text === 'q') {
        if (!doc.dirty || quitting) return stop()
        confirmQuit = true
        message = 'unsaved changes: w saves, q again discards them'
      } else if (key.name === 'tab') move(section + (key.shift ? -1 : 1))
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
      else if (text === 'u') doc.undo()
      else if (text === 'r') change(doc.original(current().path))
      else if (text === 'R') reload()
      else if (text === 'w') {
        try {
          doc.save()
          mtime = statSync(doc.file).mtimeMs
          message = `saved ${doc.target}`
        } catch (error) {
          message = `not saved: ${error.message}`
        }
      }
      draw()
    }

    out.write('\x1b[?1049h\x1b[?25l')
    process.on('exit', restore)
    emitKeypressEvents(process.stdin)
    process.stdin.setRawMode(true)
    process.stdin.on('keypress', onKey)
    process.stdin.resume()
    out.on('resize', draw)
    draw()
  })
}
