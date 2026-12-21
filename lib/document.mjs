// The palette being edited: the project's file, an optional override on top, and undo.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, resolve as absolute } from 'node:path'
import { check, difference, get, HEX, merge, set } from './palette.mjs'
import { applyBase, pin, removeBase } from './scheme.mjs'

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    throw new Error(`cannot read ${file}: ${error.message}`)
  }
}

// What goes in an override file: the differences. Colors derived from a base palette are all
// written, even those that match the project's file today, so that they stay when that file changes.
function personal(shipped, value) {
  const content = structuredClone(difference(shipped, value) ?? {})
  if (value.base) {
    for (const path of Object.keys(value.base.design).map(p => p.split('.'))) {
      if (get(value, path) === undefined) continue
      let at = content
      for (const part of path.slice(0, -1)) at = at[part] ??= {}
      at[path.at(-1)] = get(value, path)
    }
    content.base = value.base
  } else if (shipped.base) content.base = null // removed here, though the project has one
  return content
}

export function open(file, overrideFile) {
  const load = () => {
    const shipped = readJson(file)
    const value = overrideFile && existsSync(overrideFile) ? merge(shipped, readJson(overrideFile)) : shipped
    const problems = check(value)
    if (problems.length) throw new Error(problems.join('\n'))
    return { shipped, value }
  }
  let { shipped, value } = load()
  let saved = value
  const history = []

  const commit = next => {
    const problems = check(next)
    if (problems.length) throw new Error(problems[0])
    history.push(value)
    value = next
  }

  const previews = () => Object.fromEntries(Object.entries(value.components ?? {})
    .filter(([, c]) => c.preview)
    .map(([name, c]) => {
      const path = absolute(dirname(file), c.preview)
      return [name, existsSync(path) ? readFileSync(path, 'utf8') : `missing preview file: ${path}`]
    }))

  return {
    file,
    target: overrideFile ?? file,
    previews,
    get value() { return value },
    get dirty() { return value !== saved },
    original: path => get(saved, path),
    // Refuses changes that would leave a color unresolvable, such as a loop. A color set here is
    // pinned: switching base palettes leaves it alone.
    change(path, ref) {
      commit(pin(set(value, path, ref), path, HEX.test(ref)))
    },
    // Derive the colors from a base palette ({ name, colors }).
    useBase(base, options) {
      const next = applyBase(value, base, options)
      if (JSON.stringify(next) !== JSON.stringify(value)) commit(next)
    },
    dropBase() {
      commit(removeBase(value))
    },
    // Undo hand edits of one color: to what the base gives, or else to the saved value.
    revert(path) {
      const unpinned = pin(value, path, false)
      const derived = value.base?.design[path.join('.')]
      if (derived === undefined) return commit(set(unpinned, path, get(saved, path)))
      commit(applyBase(set(unpinned, path, derived), value.base, value.base.options))
    },
    undo() {
      if (history.length) value = history.pop()
    },
    save() {
      const target = overrideFile ?? file
      const content = overrideFile ? personal(shipped, value) : value
      mkdirSync(dirname(absolute(target)), { recursive: true })
      writeFileSync(`${target}.tmp`, JSON.stringify(content, null, 2) + '\n')
      renameSync(`${target}.tmp`, target)
      saved = value
      if (!overrideFile) shipped = value
    },
    reload() {
      ({ shipped, value } = load())
      saved = value
      history.length = 0
    },
  }
}
