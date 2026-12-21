// Preview templates are read on behalf of a palette that may be someone else's, so they have to
// be in its folder: otherwise it could put any file of yours on the screen.
import { realpathSync } from 'node:fs'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { readText } from './files.mjs'

const LIMIT = 256 * 1024

const within = (folder, path) => {
  const way = relative(folder, path)
  return way !== '..' && !way.startsWith(`..${sep}`) && !isAbsolute(way)
}

// Throws if the preview is not a readable file inside the palette's folder.
export function readPreview(paletteFile, preview) {
  // A symlinked palette may keep its previews beside the link or beside the real file.
  const folders = [dirname(resolve(paletteFile)), dirname(realpathSync(paletteFile))].map(f => realpathSync(f))
  let path
  try {
    path = realpathSync(resolve(dirname(paletteFile), preview))
  } catch (error) {
    throw new Error(error.code === 'ENOENT' ? `missing preview file: ${preview}` : `cannot read preview: ${preview} (${error.code})`)
  }
  if (!folders.some(folder => within(folder, path))) throw new Error(`preview is outside the palette's folder: ${preview}`)
  return readText(path, LIMIT)
}
