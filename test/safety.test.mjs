import assert from 'node:assert/strict'
import { chmodSync, lstatSync, mkdtempSync, readdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { open } from '../lib/document.mjs'
import { renderPreview } from '../lib/render.mjs'
import { applyBase, keyPath, pathKey, removeBase } from '../lib/scheme.mjs'
import { prepare } from '../lib/setup.mjs'
import { onlyColors } from '../lib/text.mjs'

const palette = {
  palette: 1,
  roles: { accent: '#ff87af', bg: '#221428', fg: '#ecdff2' },
  terminal: { background: 'bg', foreground: 'fg' },
  components: { demo: { tokens: { 'syntax.keyword': '#87afff' } } },
}
const base = { name: 'b', colors: ['#000010', '#eeeeff', '#3070e0', '#40b050'] }
const project = () => {
  const dir = mkdtempSync(join(tmpdir(), 'term-pal-'))
  writeFileSync(join(dir, 'palette.json'), JSON.stringify(palette))
  return { dir, file: join(dir, 'palette.json') }
}
const read = file => JSON.parse(readFileSync(file, 'utf8'))

test('an override that is the palette itself keeps the whole palette', () => {
  const { dir, file } = project()
  symlinkSync(file, join(dir, 'link.json'))
  for (const override of [file, join(dir, 'link.json')]) {
    const doc = open(file, override)
    doc.change(['roles', 'accent'], '#123456')
    doc.save()
    assert.deepEqual(read(file).terminal, palette.terminal)
    assert.equal(read(file).roles.accent, '#123456')
  }
})

test('saving never writes through a planted temporary file, and leaves none', () => {
  const { dir, file } = project()
  writeFileSync(join(dir, 'victim'), 'keep me')
  symlinkSync('victim', `${file}.tmp`)
  open(file).save()
  assert.equal(readFileSync(join(dir, 'victim'), 'utf8'), 'keep me')
  assert.ok(lstatSync(file).isFile())
  assert.deepEqual(readdirSync(dir).filter(f => /\.[0-9a-f]{12}\.tmp$/.test(f)), [])
})

test('a symlinked file stays a link, and keeps its permissions', () => {
  const { dir, file } = project()
  const real = join(dir, 'dotfiles.json')
  writeFileSync(real, '{}')
  chmodSync(real, 0o600)
  symlinkSync('dotfiles.json', join(dir, 'mine.json'))
  const doc = open(file, join(dir, 'mine.json'))
  doc.change(['roles', 'accent'], '#123456')
  doc.save()
  assert.ok(lstatSync(join(dir, 'mine.json')).isSymbolicLink())
  assert.equal(read(real).roles.accent, '#123456')
  assert.equal(statSync(real).mode & 0o777, 0o600)
})

test('changes made elsewhere are not overwritten unasked', () => {
  const { dir, file } = project()
  for (const override of [undefined, join(dir, 'mine.json')]) {
    const doc = open(file, override)
    doc.change(['roles', 'accent'], '#123456')
    writeFileSync(override ?? file, JSON.stringify(override ? { about: {} } : { ...palette, about: {} }))
    assert.throws(() => doc.save(), { code: 'CHANGED' })
    writeFileSync(file, 'half writ')
    assert.throws(() => doc.reload(), /cannot read/)
    assert.throws(() => doc.save(), { code: 'CHANGED' })
    doc.save({ overwrite: true })
    doc.save()
    writeFileSync(file, JSON.stringify(palette))
  }
})

test('names with dots get their original colors back', () => {
  for (const path of [['roles', 'a'], ['components', 'x.y', 'tokens', 'a\\.b']]) assert.deepEqual(keyPath(pathKey(path)), path)
  const derived = applyBase(palette, base)
  assert.notEqual(derived.components.demo.tokens['syntax.keyword'], '#87afff')
  assert.deepEqual(removeBase(derived), palette)
  const { dir, file } = project()
  const doc = open(file, join(dir, 'mine.json'))
  doc.useBase(base)
  doc.save()
  assert.ok(read(join(dir, 'mine.json')).components.demo.tokens['syntax.keyword'])
})

test('a remembered base file does not replace what was saved since', () => {
  const { dir, file } = project()
  writeFileSync(join(dir, 'base.txt'), 'FF000000\nFFFFFFFF\nFF3070E0\n')
  const settings = { palette: file, base: join(dir, 'base.txt') }
  const chosen = prepare({ ...settings, applyBase: true })
  assert.equal(chosen.value.base.name, 'base')
  chosen.useBase(base)
  chosen.save()
  const again = prepare(settings)
  assert.equal(again.value.base.name, 'b')
  assert.equal(again.dirty, false)
})

test('control characters from untrusted text do not reach the terminal', () => {
  const hostile = '{{bold}}a\x1b]52;c;aGk=\x07b\x9b2Jc\r\nnext\r\n'
  const lines = renderPreview(palette, 'demo', hostile, { width: 40 })
  assert.equal(lines.length, 2)
  for (const line of lines) assert.doesNotMatch(line.replace(/\x1b\[[0-9;]*m/g, ''), /[\x00-\x1f\x7f-\x9f]/)
  assert.equal(onlyColors('\x1b[1mx\x1b[0m\x1b]0;t\x07\x1b[2Jy'), '\x1b[1mx\x1b[0m]0;t[2Jy')
})
