import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { contrast, toOklch } from '../lib/color.mjs'
import { open } from '../lib/document.mjs'
import { resolve } from '../lib/palette.mjs'
import { applyBase, parseBase, removeBase } from '../lib/scheme.mjs'

const file = ';paint.net Palette File\r\n;Palette Name: Test\r\nFF101020\r\nFF404060\r\nFFE0E0F0\r\nFF3070E0\r\nFF40B050\r\n'
const other = { name: 'Other', colors: ['#200000', '#ffeedd', '#cc3344', '#ddaa22'] }
const design = {
  palette: 1,
  colors: { night: '#221428', snow: '#ecdff2', red: '#ff5f87', panel: '#2d1c35', removed: '#46182e' },
  roles: { accent: 'red' },
  terminal: { background: 'night', foreground: 'snow', cursor: 'accent', ansi: { red: 'accent' } },
  components: {},
}
const hue = hex => toOklch(hex)[2]

test('reads paint.net files', () => {
  assert.deepEqual(parseBase(file), { name: 'Test', colors: ['#101020', '#404060', '#e0e0f0', '#3070e0', '#40b050'] })
  assert.throws(() => parseBase('FF101020\nnonsense\n'), /line 2/)
  assert.throws(() => parseBase('; nothing\n'), /at least two/)
})

test('derives literals, keeps references, and stays readable', () => {
  const result = applyBase(design, parseBase(file))
  assert.equal(result.colors.night, '#101020')
  assert.equal(result.roles.accent, 'red')
  assert.ok(contrast(result.colors.snow, result.colors.night) >= 7)
  assert.ok(contrast(result.colors.red, result.colors.night) >= 4.4)
  assert.notEqual(result.colors.panel, result.colors.night)
  assert.ok(contrast(result.colors.snow, result.colors.removed) >= 4.5)
})

test('a missing hue is made up, unless only base hues are wanted', () => {
  const near = hex => Math.abs(hue(hex) - hue(design.colors.red)) < 30
  assert.ok(near(applyBase(design, parseBase(file)).colors.red))
  assert.ok(!near(applyBase(design, parseBase(file), { strict: true }).colors.red))
})

test('a missing hue without a meaning comes from the base', () => {
  const violet = { ...design, colors: { ...design.colors, violet: '#af87ff' } }
  const result = applyBase(violet, { name: 'warm', colors: ['#100000', '#ffeedd', '#cc3344', '#ddaa22'] })
  assert.ok([hue('#cc3344'), hue('#ddaa22')].some(h => Math.abs(hue(result.colors.violet) - h) < 10))
})

test('the accent comes from the base even when its hue is close to red', () => {
  const pink = { ...design, colors: { ...design.colors, pink: '#ff87af' }, terminal: { ...design.terminal, cursor: 'pink' } }
  const base = { name: 'cool', colors: ['#000010', '#eeeeff', '#3070e0', '#40b050'] }
  assert.ok([hue('#3070e0'), hue('#40b050')].some(h => Math.abs(hue(applyBase(pink, base).colors.pink) - h) < 10))
})

test('a near-grey does not count as green', () => {
  const green = { ...design, colors: { ...design.colors, green: '#87d787' }, terminal: { ...design.terminal, ansi: { green: 'green' } } }
  const result = applyBase(green, { name: 'mono', colors: ['#222323', '#f0f6f0'] })
  assert.ok(toOklch(result.colors.green)[1] >= 0.05)
})

test('switching bases does not drift, and removing restores the design', () => {
  const base = parseBase(file)
  const there = applyBase(applyBase(design, other), base)
  assert.deepEqual(there.colors, applyBase(design, base).colors)
  assert.deepEqual(removeBase(there), design)
})

test('hand edits survive switching, and revert unpins them', () => {
  const dir = mkdtempSync(join(tmpdir(), 'term-pal-'))
  writeFileSync(join(dir, 'palette.json'), JSON.stringify(design))
  const override = join(dir, 'override.json')
  const doc = open(join(dir, 'palette.json'), override)
  doc.useBase(parseBase(file))
  const derived = doc.value.colors.red
  doc.change(['colors', 'red'], '#123456')
  doc.useBase(other)
  assert.equal(doc.value.colors.red, '#123456')
  doc.useBase(parseBase(file))
  doc.revert(['colors', 'red'])
  assert.equal(doc.value.colors.red, derived)
  doc.save()
  const again = open(join(dir, 'palette.json'), override)
  assert.equal(again.value.colors.red, derived)
  again.dropBase()
  assert.equal(resolve(again.value, 'accent'), design.colors.red)
})

test('a personal file keeps derived colors when the project file changes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'term-pal-'))
  const project = join(dir, 'palette.json')
  const mine = join(dir, 'mine.json')
  // The project already holds the same base, so nothing differs from it.
  writeFileSync(project, JSON.stringify(applyBase(design, other)))
  const doc = open(project, mine)
  doc.useBase(other)
  doc.save()
  const kept = doc.value.colors.night
  writeFileSync(project, JSON.stringify(design))
  assert.equal(open(project, mine).value.colors.night, kept)
})

test('removing a base that the project holds is remembered', () => {
  const dir = mkdtempSync(join(tmpdir(), 'term-pal-'))
  const project = join(dir, 'palette.json')
  writeFileSync(project, JSON.stringify(applyBase(design, other)))
  const doc = open(project, join(dir, 'mine.json'))
  doc.dropBase()
  doc.save()
  const again = open(project, join(dir, 'mine.json'))
  assert.ok(!again.value.base)
  assert.equal(again.value.colors.night, design.colors.night)
})

const parrock = new URL('../../parrock/parrock/', import.meta.url).pathname
test('parrock builds from a derived palette', { skip: !existsSync(parrock) }, async () => {
  const palette = JSON.parse(readFileSync(join(parrock, 'palette.json'), 'utf8'))
  const { build } = await import(join(parrock, 'container-palette.mjs'))
  const files = build(applyBase(palette, parseBase(file)))
  assert.match(files['host.theme'], /^background=#101020$/m)
})
