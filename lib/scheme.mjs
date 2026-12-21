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
const distance = (a, b) => {
  const [x, y] = [toOklab(a), toOklab(b)]
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2])
}

// A design whose text is darker than its background is a light one, and stays one.
const isLight = design => lightness(design.background) > lightness(design.foreground)

// The base colors that can serve as the background: its darkest, or its lightest for a light design.
export function backgrounds(colors, light = false) {
  const sorted = [...colors].sort((a, b) => (light ? -1 : 1) * (lightness(a) - lightness(b)))
  const suitable = sorted.filter(c => (light ? lightness(c) > 0.75 : lightness(c) < 0.45))
  return suitable.length ? suitable : sorted.slice(0, 1)
}

// Move 'color' toward white or black until it has the wanted contrast against 'on'.
function readable(color, on, wanted, toward) {
  let result = color
  for (let step = 1; contrast(result, on) < wanted && step <= 10; step++) result = mix(color, toward, step / 10)
  return result
}

// Closer than this, two colors read as the same one.
const ALIKE = 0.08

// The replacement for each of the design's colors, as a Map. design: { background, foreground,
// cursor, signals (what the terminal calls red, green and yellow), colors (all to replace) }.
export function deriveColors(base, options, design) {
  const { colors } = base
  const { background, rotate, strict } = { ...DEFAULTS, ...options }
  const light = isLight(design)
  // What text moves toward to stand out from the background.
  const ink = light ? '#000000' : '#ffffff'
  const paper = light ? '#ffffff' : '#000000'

  const candidates = backgrounds(colors, light)
  let bg = candidates[background % candidates.length]
  // A base without a suitably dark (or light) color gets one made from its nearest.
  for (let step = 1; (light ? lightness(bg) < 0.9 : lightness(bg) > 0.3) && step <= 10; step++) {
    bg = mix(candidates[background % candidates.length], paper, step / 10)
  }
  const extreme = [...colors].sort((a, b) => (light ? 1 : -1) * (lightness(a) - lightness(b)))[0]
  const fg = readable(extreme, bg, 9, ink)

  const [oldBgL, , oldBgHue] = toOklch(design.background)
  const span = lightness(design.foreground) - oldBgL || 1

  const chromatic = colors.filter(c => c !== bg && toOklch(c)[1] >= 0.05 && Math.abs(lightness(c) - lightness(bg)) >= 0.15)
  const plain = chromatic.length ? chromatic : colors.filter(c => c !== bg)
  // Each base color, then mixtures of it, so that a small base can still tell things apart.
  const pool = plain.flatMap(c => [[c, 0], [mix(c, fg, 0.35), 0.4], [mix(c, fg, 0.65), 0.6], [mix(c, bg, 0.3), 0.6]])
  const typical = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]
  const chroma = Math.max(0.1, typical(chromatic.map(c => toOklch(c)[1])) ?? 0.1)

  // The hues that carry a meaning. The cursor color is the design's accent, not a warning, even
  // when its hue is close to red.
  const signals = design.signals.map(c => toOklch(c)[2])
  const meant = old => signals.some(h => apart(toOklch(old)[2], h) <= 20)
    && (old !== design.cursor || design.signals.includes(old))

  const taken = [] // [design color, its replacement]
  const clashes = (old, color) => taken.filter(([was, is]) => distance(was, old) >= ALIKE && distance(is, color) < ALIKE).length

  // A color for an accent: near in hue and lightness, and unlike those already given to others.
  // A meaningful hue the base lacks is made up, so that errors stay red and added lines green;
  // 'strict' stays with the base's own. Only other hues are turned by 'rotate'.
  function accent(old) {
    const [L, C, hue] = toOklch(old)
    const signal = meant(old)
    const wanted = signal ? hue : (hue + rotate) % 360
    const floor = Math.min(4.5, contrast(old, design.background))
    const rank = ([color, cost]) => {
      const shown = readable(color, bg, floor, ink)
      return { color: shown, score: apart(toOklch(color)[2], wanted) / 45 + Math.abs(lightness(shown) - L) * 2 + cost + 4 * clashes(old, shown) }
    }
    let usable = pool
    if (signal && !strict) {
      // A muddy or distant color does not say 'error'.
      usable = pool.filter(([color]) => toOklch(color)[1] >= Math.min(0.09, C * 0.8) && apart(toOklch(color)[2], wanted) <= 35)
      const made = fromOklch([L, Math.max(0.1, Math.min(0.17, C, Math.max(chroma, 0.13))), wanted])
      usable = [...usable, [made, 1.5], [mix(made, fg, 0.4), 1.9], [mix(made, bg, 0.3), 1.9]]
    }
    return usable.map(rank).sort((a, b) => a.score - b.score)[0].color
  }

  // A dark (or pale) colored surface, such as a diff background: the background tinted until it
  // stands out about as much as it did in the design, while text on it stays readable.
  function tint(old) {
    const hue = accent(fromOklch([light ? 0.55 : 0.72, 0.15, toOklch(old)[2]]))
    const wanted = Math.max(0.07, distance(old, design.background))
    let result = mix(bg, hue, 0.1)
    for (let amount = 0.14; distance(result, bg) < wanted && amount <= 0.55; amount += 0.04) {
      const next = mix(bg, hue, amount)
      if (contrast(fg, next) < 4.5) break
      result = next
    }
    return result
  }

  // 0 is the design's background, 1 its foreground.
  const position = old => Math.max(0, Math.min(1.2, (lightness(old) - oldBgL) / span))

  function shade(old) {
    const t = position(old)
    const mixed = t > 1 ? mix(fg, ink, Math.min(1, (t - 1) * 3)) : mix(bg, fg, t)
    // Text stays readable; surfaces and borders stay subtle.
    return t > 0.5 ? readable(mixed, bg, Math.min(4, contrast(old, design.background)), ink) : mixed
  }

  const kind = old => {
    if (old === design.background) return 'background'
    const [, C, hue] = toOklch(old)
    if (C < 0.035 || apart(hue, oldBgHue) < 30 && (C < 0.09 || position(old) < 0.35)) return 'neutral'
    return position(old) < 0.35 ? 'tint' : 'accent'
  }

  const result = new Map()
  const all = [...new Set(design.colors)]
  // Errors, warnings and successes choose first, then the accent, then everything else.
  const priority = old => (design.signals.includes(old) ? 0 : old === design.cursor ? 1 : 2)
  for (const old of all.filter(c => kind(c) === 'accent').sort((a, b) => priority(a) - priority(b))) {
    const color = accent(old)
    taken.push([old, color])
    result.set(old, color)
  }
  for (const old of all) {
    if (result.has(old)) continue
    const what = kind(old)
    result.set(old, what === 'background' ? bg : what === 'neutral' ? shade(old) : tint(old))
  }
  return result
}

// The base block kept in a palette:
//   { name, colors, options, design: { "colors.pink": "#ff87af" }, pinned: [paths] }
// 'design' holds the colors from before any base, so that switching bases never drifts.
// Paths are kept as one string each. Names may contain dots themselves, so those are escaped.
export const pathKey = path => path.map(part => part.replace(/[\\.]/g, '\\$&')).join('.')
export const keyPath = key => (key.match(/(?:\\.|[^.\\])+/g) ?? []).map(part => part.replace(/\\(.)/g, '$1'))

// Whether a palette's background is meant to be light; decides which base colors can be it.
export function lightDesign(palette) {
  const restored = removeBase({ ...palette, base: palette.base && { ...palette.base, pinned: [] } })
  return isLight({ background: resolve(restored, 'terminal.background'), foreground: resolve(restored, 'terminal.foreground') })
}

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
  const wanted = paths.map(path => design[pathKey(path)].toLowerCase())
  const derived = deriveColors(base, options, {
    background: resolve(original, 'terminal.background'),
    foreground: resolve(original, 'terminal.foreground'),
    cursor: resolve(original, original.terminal.cursor ?? 'terminal.foreground'),
    signals: ['red', 'green', 'yellow'].filter(n => original.terminal.ansi?.[n]).map(n => resolve(original, `ansi.${n}`)),
    // Pinned colors take part too, so that pinning one does not move the others.
    colors: Object.values(design).map(c => c.toLowerCase()),
  })

  let result = palette
  for (const [i, path] of paths.entries()) result = set(result, path, derived.get(wanted[i]))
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
