// The palette being edited: the project's file, an optional override on top, and undo.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, resolve as absolute } from 'node:path'
import { check, difference, get, merge, set } from './palette.mjs'

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    throw new Error(`cannot read ${file}: ${error.message}`)
  }
}

export function open(file, overrideFile) {
  const load = () => {
    const base = readJson(file)
    const value = overrideFile && existsSync(overrideFile) ? merge(base, readJson(overrideFile)) : base
    const problems = check(value)
    if (problems.length) throw new Error(problems.join('\n'))
    return { base, value }
  }
  let { base, value } = load()
  let saved = value
  const history = []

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
    // Refuses changes that would leave a color unresolvable, such as a loop.
    change(path, ref) {
      const next = set(value, path, ref)
      const problems = check(next)
      if (problems.length) throw new Error(problems[0])
      history.push(value)
      value = next
    },
    undo() {
      if (history.length) value = history.pop()
    },
    save() {
      const target = overrideFile ?? file
      const content = overrideFile ? difference(base, value) ?? {} : value
      mkdirSync(dirname(absolute(target)), { recursive: true })
      writeFileSync(`${target}.tmp`, JSON.stringify(content, null, 2) + '\n')
      renameSync(`${target}.tmp`, target)
      saved = value
      if (!overrideFile) base = value
    },
    reload() {
      ({ base, value } = load())
      saved = value
      history.length = 0
    },
  }
}
