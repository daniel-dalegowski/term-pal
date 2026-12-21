// Derives every color of a palette from a small base palette, such as one from lospec.com.
//
// The palette's own colors are the design: how light each one is and what hue it has say what it is
// for. Each is replaced by the base's answer for the same job. References are left alone, so the
// structure (roles, components) stays as it was.
import { contrast, fromOklch, mix, toOklab, toOklch } from './color.mjs'
import { entries, get, HEX, resolve, set } from './palette.mjs'

// paint.net palette: ';' comments, then one AARRGGBB color per line. Alpha is ignored.
export function parseBase(text, fallbackName = 'base') {
  const colors = []
  let name = fallbackName
  for (const [i, raw] of text.split('\n').entries()) {
    const line = raw.replace(/^﻿/, '').trim()
    if (!line) continue
    if (line.startsWith(';')) {
      name = line.match(/^;\s*Palette Name:\s*(.+)$/i)?.[1] ?? name
      continue
    }
    const match = line.match(/^(?:[0-9a-f]{2})?([0-9a-f]{6})$/i)
    if (!match) throw new Error(`line ${i + 1} is not a color: ${line.slice(0, 20)}`)
    colors.push(`#${match[1].toLowerCase()}`)
  }
  const unique = [...new Set(colors)]
  if (unique.length < 2) throw new Error('a base palette needs at least two different colors')
  return { name, colors: unique }
}

export const DEFAULTS = { background: 0, rotate: 0, strict: false }

const lightness = hex => toOklab(hex)[0]
const apart = (a, b) => Math.abs(((a - b + 540) % 360) - 180)

// The base's darkest colors, any of which can serve as the background.
export function backgrounds(colors) {
  const sorted = [...colors].sort((a, b) => lightness(a) - lightness(b))
  const dark = sorted.filter(c => lightness(c) < 0.45)
  return dark.length ? dark : sorted.slice(0, 1)
}

// Move 'color' toward white or black until it has the wanted contrast against 'on'.
function readable(color, on, wanted, toward = '#ffffff') {
  let result = color
  for (let amount = 0.1; contrast(result, on) < wanted && amount <= 1.001; amount += 0.1) result = mix(color, toward, amount)
  return result
}

// A function from a design color to its replacement.
export function deriver(base, options, design) {
  const { colors } = base
  const { background, rotate, strict } = { ...DEFAULTS, ...options }
  const dark = backgrounds(colors)
  const bg = dark[background % dark.length]
  const lightest = [...colors].sort((a, b) => lightness(b) - lightness(a))[0]
  const fg = readable(lightest, bg, 9)

  const [oldBgL, , oldBgHue] = toOklch(design.background)
  const oldFgL = lightness(design.foreground)
  const span = oldFgL - oldBgL || 1

  const chromatic = colors.filter(c => c !== bg && toOklch(c)[1] >= 0.05 && lightness(c) >= lightness(bg) + 0.15)
  const typical = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]
  const chroma = Math.max(0.08, typical(chromatic.map(c => toOklch(c)[1])) ?? 0.1)

  // The base color closest in hue, then in lightness. Where the hue carries a meaning (what the
  // terminal calls red, green and yellow) and the base lacks it, it is made up in the base's
  // chroma, so that errors stay red and added lines green; 'strict' takes the nearest instead.
  const signals = (design.signals ?? []).map(c => toOklch(c)[2])
  function accent(L, hue, meant) {
    const wanted = (hue + rotate) % 360
    const score = c => apart(toOklch(c)[2], wanted) / 45 + Math.abs(lightness(c) - L) * 2
    const pool = chromatic.length ? chromatic : colors.filter(c => c !== bg)
    const best = [...pool].sort((a, b) => score(a) - score(b))[0]
    const [, bestChroma, bestHue] = toOklch(best)
    // A near-grey has a hue on paper only.
    if (strict || !meant || bestChroma >= 0.05 && apart(bestHue, wanted) <= 45) return best
    return fromOklch([L, chroma, wanted])
  }

  return old => {
    if (old === design.background) return bg
    const [L, C, hue] = toOklch(old)
    // The cursor color is the design's accent, not a warning, even if its hue is close to red.
    const meant = signals.some(s => apart(hue, s) <= 20) && (old !== design.cursor || design.signals.includes(old))
    // 0 is the design's background, 1 its foreground.
    const t = Math.max(0, Math.min(1.2, (L - oldBgL) / span))
    const neutral = C < 0.035 || apart(hue, oldBgHue) < 30 && (C < 0.09 || t < 0.35)
    if (neutral) {
      const shade = t > 1 ? mix(fg, '#ffffff', (t - 1) * 3 > 1 ? 1 : (t - 1) * 3) : mix(bg, fg, t)
      // Text stays readable; surfaces and borders stay subtle.
      return t > 0.5 ? readable(shade, bg, Math.min(4, contrast(old, design.background))) : shade
    }
    // Dark colored surfaces, such as diff backgrounds: the background tinted with the hue.
    if (t < 0.35) return mix(bg, accent(0.7, hue, meant), Math.max(0.12, Math.min(0.35, t + 0.05)))
    return readable(accent(L, hue, meant), bg, Math.min(4.5, contrast(old, design.background)))
  }
}

// The base block kept in a palette:
//   { name, colors, options, design: { "colors.pink": "#ff87af" }, pinned: [paths] }
// 'design' holds the colors from before any base, so that switching bases never drifts.
// Paths are kept as one string each. Names may contain dots themselves, so those are escaped.
export const pathKey = path => path.map(part => part.replace(/[\\.]/g, '\\$&')).join('.')
export const keyPath = key => (key.match(/(?:\\.|[^.\\])+/g) ?? []).map(part => part.replace(/\\(.)/g, '$1'))

export function applyBase(palette, base, options = {}) {
  const previous = palette.base
  const literal = entries(palette).filter(e => HEX.test(get(palette, e.path)))
  const design = previous?.design ?? Object.fromEntries(literal.map(e => [pathKey(e.path), get(palette, e.path)]))
  const pinned = previous?.pinned ?? []
  const paths = entries(palette).filter(e => Object.hasOwn(design, pathKey(e.path))
    // A color since pointed at a name, or set by hand, is the user's.
    && !pinned.includes(pathKey(e.path)) && HEX.test(get(palette, e.path))).map(e => e.path)

  let original = palette
  for (const [path, hex] of Object.entries(design)) {
    const parts = keyPath(path)
    if (get(original, parts) !== undefined && HEX.test(get(original, parts))) original = set(original, parts, hex)
  }
  const derive = deriver(base, options, {
    background: resolve(original, 'terminal.background'),
    foreground: resolve(original, 'terminal.foreground'),
    cursor: resolve(original, original.terminal.cursor ?? 'terminal.foreground'),
    signals: ['red', 'green', 'yellow'].filter(n => original.terminal.ansi?.[n]).map(n => resolve(original, `ansi.${n}`)),
  })

  let result = palette
  for (const path of paths) result = set(result, path, derive(design[pathKey(path)].toLowerCase()))
  return { ...result, base: { name: base.name, colors: base.colors, options: { ...DEFAULTS, ...options }, design, pinned } }
}

// Back to the design. Colors set by hand stay.
export function removeBase(palette) {
  if (!palette.base) return palette
  const { base, ...result } = palette
  let restored = result
  for (const [path, hex] of Object.entries(base.design)) {
    const parts = keyPath(path)
    const current = get(restored, parts)
    if (!base.pinned.includes(path) && current !== undefined && HEX.test(current)) restored = set(restored, parts, hex)
  }
  return restored
}

export function pin(palette, path, on = true) {
  if (!palette.base) return palette
  const pinned = palette.base.pinned.filter(p => p !== pathKey(path))
  return { ...palette, base: { ...palette.base, pinned: on ? [...pinned, pathKey(path)] : pinned } }
}
