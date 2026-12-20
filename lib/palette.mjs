// The palette format (see README.md). Nothing here knows about any particular project.
export const HEX = /^#[0-9a-f]{6}$/i
export const SPECIAL = ['background', 'foreground', 'cursor', 'selection']
const BASE = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white']
export const ANSI = [...BASE, ...BASE.map(name => `bright_${name}`)]

export const isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x)

// An override replaces single values and keeps everything it does not mention.
export const merge = (base, over) => (isObject(base) && isObject(over)
  ? Object.fromEntries([...new Set([...Object.keys(base), ...Object.keys(over)])]
    .map(k => [k, k in over ? merge(base[k], over[k]) : base[k]]))
  : over)

// What an override has to say to turn 'base' into 'value'; undefined if nothing.
export function difference(base, value) {
  if (!isObject(base) || !isObject(value)) return base === value ? undefined : value
  const entries = Object.keys(value).map(k => [k, difference(base[k], value[k])]).filter(([, v]) => v !== undefined)
  return entries.length ? Object.fromEntries(entries) : undefined
}

// A color is '#rrggbb', 'terminal.NAME', 'ansi.NAME', or the name of a role or a color.
export function resolve(palette, ref, seen = []) {
  if (typeof ref !== 'string') throw new Error(`not a color: ${JSON.stringify(ref)}`)
  if (HEX.test(ref)) return ref.toLowerCase()
  if (seen.includes(ref)) throw new Error(`color refers to itself: ${[...seen, ref].join(' -> ')}`)
  const [head, name] = ref.split('.')
  const table = name && head === 'terminal' ? palette.terminal
    : name && head === 'ansi' ? palette.terminal?.ansi
      : Object.hasOwn(palette.roles ?? {}, ref) ? palette.roles : palette.colors
  const next = table?.[name ?? ref]
  if (next === undefined) throw new Error(`unknown color '${ref}'`)
  return resolve(palette, next, [...seen, ref])
}

// Every editable color, as { section, key, path }.
export function entries(palette) {
  const list = (section, table, path) => Object.keys(table ?? {})
    .filter(key => typeof table[key] === 'string')
    .map(key => ({ section, key, path: [...path, key] }))
  return [
    ...list('colors', palette.colors, ['colors']),
    ...list('roles', palette.roles, ['roles']),
    ...list('terminal', palette.terminal, ['terminal']),
    ...list('terminal', palette.terminal?.ansi, ['terminal', 'ansi']),
    ...Object.entries(palette.components ?? {})
      .flatMap(([name, c]) => list(name, c.tokens, ['components', name, 'tokens'])),
  ]
}

export const get = (object, path) => path.reduce((o, k) => o?.[k], object)

export function set(object, path, value) {
  const copy = structuredClone(object)
  get(copy, path.slice(0, -1))[path.at(-1)] = value
  return copy
}

// Returns a list of problems; empty when every color resolves.
export function check(palette) {
  if (palette?.palette !== 1) return ['not a palette file: expected "palette": 1']
  const problems = []
  for (const { section, key, path } of entries(palette)) {
    try {
      resolve(palette, get(palette, path))
    } catch (error) {
      problems.push(`${section}.${key}: ${error.message}`)
    }
  }
  return problems
}
