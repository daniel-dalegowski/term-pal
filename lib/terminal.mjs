// Full-screen session for one view: { draw() → lines, key(text, key), tick?() }.
// The view ends it by calling the 'done' it was made with.
import { emitKeypressEvents } from 'node:readline'
import { clean, onlyColors } from './text.mjs'

export const clip = (text, width) => [...clean(text)].slice(0, Math.max(0, width)).join('').padEnd(Math.max(0, width))

// Key help on a grid: groups of [label, [[key, effect], ...]], as many columns as fit, up to three.
// Keys and effects get different colors. These are the terminal's own, so they suit any theme.
const KEY = 6
const EFFECT = 17

export function keyHelp(groups, width) {
  const labelWidth = Math.max(0, ...groups.map(([label]) => label.length && label.length + 2))
  const columns = Math.max(1, Math.min(3, Math.floor((width - labelWidth) / (KEY + EFFECT))))
  return groups.flatMap(([label, keys]) => Array.from({ length: Math.ceil(keys.length / columns) }, (_, row) => {
    let room = width
    const put = (text, size, style) => {
      const shown = clip(text, Math.min(size, room))
      room -= [...shown].length
      return shown && `\x1b[${style}m${shown}\x1b[0m`
    }
    return put(row ? '' : label, labelWidth, '1') + keys.slice(row * columns, (row + 1) * columns)
      .map(([key, effect]) => put(key, KEY, '1;36') + put(effect, EFFECT, '0')).join('')
  }))
}

export function show(makeView) {
  const { stdin, stdout } = process
  return new Promise((resolve, reject) => {
    let over = false
    const restore = () => stdout.write('\x1b[?25h\x1b[?1049l')
    const close = () => {
      over = true
      clearInterval(timer)
      stdin.off('keypress', onKey)
      stdin.setRawMode(false)
      stdin.pause()
      stdout.off('resize', draw)
      process.off('exit', restore)
      restore()
    }
    const view = makeView(result => {
      close()
      resolve(result)
    })
    const draw = () => {
      if (over) return
      const lines = view.draw(stdout.columns || 80, stdout.rows || 24)
      stdout.write('\x1b[H' + lines.slice(0, stdout.rows || 24).map(l => `${onlyColors(l)}\x1b[0m\x1b[K`).join('\n') + '\x1b[J')
    }
    const guard = action => {
      try {
        action()
        draw()
      } catch (error) {
        close()
        reject(error)
      }
    }
    const onKey = (text, key = {}) => guard(() => view.key(text, key))
    const timer = setInterval(() => view.tick?.() && guard(() => {}), 500)

    stdout.write('\x1b[?1049h\x1b[?25l')
    process.on('exit', restore)
    emitKeypressEvents(stdin)
    stdin.setRawMode(true)
    stdin.on('keypress', onKey)
    stdin.resume()
    stdout.on('resize', draw)
    guard(() => {})
  })
}
