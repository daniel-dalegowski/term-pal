import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { adjust, contrast, fromHsl, toHsl } from '../lib/color.mjs'
import { open } from '../lib/document.mjs'
import { check, resolve } from '../lib/palette.mjs'
import { renderPreview } from '../lib/render.mjs'

const palette = {
  palette: 1,
  colors: { pink: '#ff87af', night: '#000000' },
  roles: { accent: 'pink' },
  terminal: { background: 'night', foreground: '#ffffff', ansi: { red: 'accent' } },
  components: { demo: { preview: 'demo.txt', tokens: { title: 'ansi.red' } } },
}
const project = () => {
  const dir = mkdtempSync(join(tmpdir(), 'term-pal-'))
  writeFileSync(join(dir, 'palette.json'), JSON.stringify(palette))
  writeFileSync(join(dir, 'demo.txt'), '{{bold title}}hi{{}} there\n')
  return dir
}
const plain = line => line.replace(/\x1b\[[0-9;]*m/g, '')

test('colors survive the trip through HSL', () => {
  for (const hex of ['#000000', '#ffffff', '#ff87af', '#00d7d7', '#221428']) assert.equal(fromHsl(toHsl(hex)), hex)
  assert.equal(adjust('#ff0000', 120, 0, 0), '#00ff00')
  assert.equal(contrast('#000000', '#ffffff'), 21)
})

test('references resolve through roles, colors and the terminal', () => {
  assert.equal(resolve(palette, 'ansi.red'), '#ff87af')
  assert.throws(() => resolve(palette, 'nope'), /unknown color/)
  assert.throws(() => resolve({ roles: { a: 'b', b: 'a' } }, 'a'), /refers to itself/)
  assert.deepEqual(check(palette), [])
})

test('previews are padded, cut to width, and report unknown names', () => {
  const problems = []
  const [line] = renderPreview(palette, 'demo', '{{title}}hi{{nothing}} there{{fill}}', { width: 10, problems })
  assert.equal(plain(line), 'hi there  ')
  assert.match(line, /38;2;255;135;175/)
  assert.equal(problems.length, 1)
  assert.equal(plain(renderPreview(palette, 'demo', 'abcdef', { width: 3 })[0]), 'abc')
})

test('saving with an override writes only the differences', () => {
  const dir = project()
  const override = join(dir, 'mine', 'palette.json')
  const before = readFileSync(join(dir, 'palette.json'), 'utf8')
  const doc = open(join(dir, 'palette.json'), override)
  doc.change(['roles', 'accent'], '#123456')
  doc.save()
  assert.deepEqual(JSON.parse(readFileSync(override, 'utf8')), { roles: { accent: '#123456' } })
  assert.equal(readFileSync(join(dir, 'palette.json'), 'utf8'), before)
  assert.equal(open(join(dir, 'palette.json'), override).value.roles.accent, '#123456')
})

test('a change that would break a reference is refused, and undo works', () => {
  const doc = open(join(project(), 'palette.json'))
  assert.throws(() => doc.change(['roles', 'accent'], 'ansi.red'), /refers to itself/)
  assert.equal(doc.dirty, false)
  doc.change(['roles', 'accent'], 'night')
  doc.undo()
  assert.equal(doc.value.roles.accent, 'pink')
})

// The sibling checkout, when there is one: parrock has its own copy of the color rules.
const parrock = new URL('../../parrock/parrock/', import.meta.url).pathname
test('parrock: previews are clean and its builder agrees', { skip: !existsSync(parrock) }, async () => {
  const doc = open(join(parrock, 'palette.json'))
  const problems = []
  for (const [name, template] of Object.entries(doc.previews())) renderPreview(doc.value, name, template, { problems })
  assert.deepEqual(problems, [])
  const builder = await import(join(parrock, 'container-palette.mjs'))
  const files = builder.build(doc.value)
  const theme = JSON.parse(files['opencode.json']).theme
  for (const [token, ref] of Object.entries(doc.value.components.opencode.tokens))
    assert.equal(theme[token], resolve(doc.value, ref), token)
  assert.match(files['host.theme'], /^(?:(?:[a-z0-9_]+=#[0-9a-f]{6}|apply=[01])\n)+$/)
})
