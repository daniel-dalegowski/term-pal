// Preview templates: plain text with {{style}} tags. A tag is
//   {{[bold] [dim] [italic] [underline] [reverse] [FG] [on BG]}}
// and replaces the whole style; {{}} returns to the canvas colors. FG and BG are a token of the
// component, or any color reference. {{fill}} pads the line with the current style.
import { sgr } from './color.mjs'
import { resolve } from './palette.mjs'
import { clean } from './text.mjs'

const ATTRIBUTES = { bold: 1, dim: 2, italic: 3, underline: 4, reverse: 7 }

export function canvas(palette, component) {
  const color = (name, fallback) => {
    const ref = component.canvas?.[name]
    return ref === undefined ? resolve(palette, fallback) : lookup(palette, component, ref)
  }
  return { fg: color('foreground', 'terminal.foreground'), bg: color('background', 'terminal.background') }
}

function lookup(palette, component, name) {
  const tokens = component.tokens ?? {}
  return resolve(palette, Object.hasOwn(tokens, name) ? tokens[name] : name)
}

// One line of template to [{ text, style }] spans. Problems are collected, not thrown.
export function parseLine(palette, component, line, base, problems = []) {
  const spans = []
  let style = { ...base, attributes: [] }
  for (const [i, part] of line.split(/\{\{(.*?)\}\}/).entries()) {
    if (i % 2 === 0) {
      if (part) spans.push({ text: part, style })
      continue
    }
    if (part === 'fill') {
      spans.push({ fill: true, style })
      continue
    }
    style = { ...base, attributes: [] }
    let on = false
    for (const word of part.split(' ').filter(Boolean)) {
      if (word === 'on') on = true
      else if (Object.hasOwn(ATTRIBUTES, word)) style.attributes.push(ATTRIBUTES[word])
      else {
        try {
          style[on ? 'bg' : 'fg'] = lookup(palette, component, word)
        } catch (error) {
          problems.push(error.message)
        }
        on = false
      }
    }
  }
  return spans
}

// Exactly 'width' columns of ANSI text. Assumes one column per character (no CJK or emoji).
export function paint(spans, width, base, truecolor) {
  let out = ''
  let used = 0
  const put = (text, style) => {
    const chars = [...clean(text)].slice(0, width - used)
    used += chars.length
    if (chars.length)
      out += `\x1b[0;${[...style.attributes, sgr(style.fg, false, truecolor), sgr(style.bg, true, truecolor)].join(';')}m${chars.join('')}`
  }
  for (const span of spans) put(span.fill ? ' '.repeat(Math.max(0, width - used)) : span.text, span.style)
  put(' '.repeat(width - used), { ...base, attributes: [] })
  return out + '\x1b[0m'
}

export function renderPreview(palette, name, template, { width = 90, height, truecolor = true, problems } = {}) {
  const component = palette.components[name]
  const base = canvas(palette, component)
  const lines = template.replace(/\r?\n$/, '').split(/\r?\n/)
  while (height && lines.length < height) lines.push('')
  return lines.slice(0, height).map(line => paint(parseLine(palette, component, line, base, problems), width, base, truecolor))
}
