// What was chosen last time, so that plain 'term-pal' carries on from there.
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { readText } from './files.mjs'

const file = () => join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'term-pal', 'settings.json')

export function load() {
  try {
    const { palette, override, base } = JSON.parse(readText(file()))
    return Object.fromEntries(Object.entries({ palette, override, base }).filter(([, value]) => typeof value === 'string'))
  } catch {
    return {}
  }
}

// Losing the memory is not worth stopping for.
export function remember(settings) {
  try {
    mkdirSync(dirname(file()), { recursive: true })
    writeFileSync(file(), JSON.stringify(settings, null, 2) + '\n')
  } catch {}
}

// A palette.json in this folder or one or two levels below, to start from.
export function findPalette(from = process.cwd(), depth = 2) {
  const here = join(from, 'palette.json')
  if (existsSync(here)) return resolve(here)
  if (!depth) return
  let folders = []
  try {
    folders = readdirSync(from, { withFileTypes: true })
      .filter(d => d.isDirectory() && !d.name.startsWith('.') && d.name !== 'node_modules')
  } catch {}
  for (const folder of folders.sort((a, b) => a.name.localeCompare(b.name))) {
    const found = findPalette(join(from, folder.name), depth - 1)
    if (found) return found
  }
}

// Where a user's own colors for this project usually go.
export function personalFile(palette) {
  try {
    const { name } = JSON.parse(readText(palette))
    if (/^[\w.-]+$/.test(name) && !name.startsWith('.'))
      return join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), name, 'palette.json')
  } catch {}
}
