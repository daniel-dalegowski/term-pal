// Base palettes on disk: one .txt file, or every .txt file in a directory.
import { readdirSync, statSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { readText } from './files.mjs'
import { parseBase } from './scheme.mjs'

export function readBase(file) {
  try {
    return parseBase(readText(file, 64 * 1024), basename(file, '.txt'))
  } catch (error) {
    throw new Error(`${file}: ${error.message}`)
  }
}

// The files to step through and where to start: a file brings its neighbours along.
export function library(path) {
  const directory = statSync(path).isDirectory()
  const dir = directory ? path : dirname(path)
  const files = readdirSync(dir).filter(f => f.endsWith('.txt')).sort().map(f => join(dir, f))
  if (!directory && !files.includes(join(path))) files.push(join(path))
  if (!files.length) throw new Error(`no .txt palettes in ${path}`)
  return { files, index: directory ? -1 : files.indexOf(join(path)) }
}
