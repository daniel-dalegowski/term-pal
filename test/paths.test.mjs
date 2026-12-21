import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { picker } from '../lib/paths.mjs'
import { setupView } from '../lib/setup.mjs'
import { keyHelp } from '../lib/terminal.mjs'

const root = mkdtempSync(join(tmpdir(), 'term-pal-'))
mkdirSync(join(root, 'palettes'))
mkdirSync(join(root, '.hidden'))
for (const file of ['palettes/one.txt', 'palettes/two.txt', 'notes.md']) writeFileSync(join(root, file), '')
const palette = join(root, 'palette.json')
writeFileSync(palette, JSON.stringify({ palette: 1, name: 'demo', colors: {}, terminal: { background: '#000000', foreground: '#ffffff' } }))

const press = (widget, name, text) => widget.key(text, { name })
const typed = (widget, text) => [...text].map(c => widget.key(c, {}))
const labels = widget => widget.entries().map(e => e.label)

test('lists folders and matching files, hidden ones on request', () => {
  const widget = picker({ value: palette, extension: '.json' })
  assert.deepEqual(labels(widget), ['palettes/', 'palette.json'])
  assert.deepEqual(press(widget, 'return'), { path: palette })
  const other = picker({ value: palette, extension: '.json' })
  typed(other, '.h')
  assert.deepEqual(labels(other), ['.hidden/'])
})

test('tab completes, and a folder of palettes can be chosen', () => {
  const widget = picker({ value: palette, extension: '.txt', folders: true })
  typed(widget, 'pal')
  press(widget, 'tab')
  assert.ok(widget.text.endsWith('/palettes/'))
  assert.match(labels(widget)[0], /use this folder \(2/)
  assert.deepEqual(press(widget, 'return'), { path: join(root, 'palettes') })
})

test('a new file can be named, and escape cancels', () => {
  const widget = picker({ value: palette, extension: '.json', create: true })
  typed(widget, 'mine')
  assert.deepEqual(press(widget, 'return'), { path: join(root, 'mine.json') })
  assert.deepEqual(press(widget, 'escape'), { cancelled: true })
})

test('the setup screen opens a document, and reports what is wrong', () => {
  let result
  const view = setupView({ palette, override: join(root, 'me.json') }, r => (result = r))
  view.key('\r', { name: 'return' })
  assert.equal(result.doc.target, join(root, 'me.json'))
  const broken = setupView({ palette: join(root, 'notes.md') }, () => assert.fail('opened'))
  broken.key('\r', { name: 'return' })
  assert.match(broken.draw(200, 30).join('\n'), /cannot read/)
})

test('key help lines up in columns and never exceeds the width', () => {
  const groups = [['A', [['x', 'one'], ['h s l', 'two'], ['q', 'three'], ['z', 'four']]], ['LONGER', [['k', 'five']]]]
  const plain = width => keyHelp(groups, width).map(line => line.replace(/\x1b\[[0-9;]*m/g, ''))
  const wide = plain(100)
  assert.equal(wide.length, 3)
  assert.equal(wide[0].indexOf('x'), wide[1].indexOf('z'))
  assert.equal(wide[0].indexOf('x'), wide[2].indexOf('k'))
  for (const width of [20, 40, 60]) assert.ok(plain(width).every(line => [...line].length <= width), `${width}`)
})
