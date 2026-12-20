#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { open } from '../lib/document.mjs'
import { renderPreview } from '../lib/render.mjs'
import { run } from '../lib/tui.mjs'

const HELP = `Usage: term-pal PALETTE.json [--override FILE]

Edit a palette in the terminal with live previews of what it colors.

  --override FILE  read FILE on top of PALETTE and save only the differences to it
  --print NAME     print one preview, or 'all', and exit
  --check          check that every color and preview resolves, and exit
  --256            use 256 colors (the default without COLORTERM=truecolor)`

async function main() {
  const { values: opt, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      override: { type: 'string' },
      print: { type: 'string' },
      check: { type: 'boolean' },
      256: { type: 'boolean' },
    },
  })
  if (opt.help) return console.log(HELP)
  if (positionals.length !== 1) throw new Error(`give one palette file\n\n${HELP}`)
  const doc = open(positionals[0], opt.override)
  const truecolor = !opt[256] && ['truecolor', '24bit'].includes(process.env.COLORTERM)

  if (opt.print || opt.check) {
    const previews = doc.previews()
    const names = !opt.print || opt.print === 'all' ? Object.keys(previews) : [opt.print]
    const problems = []
    for (const name of names) {
      if (!Object.hasOwn(previews, name)) throw new Error(`no preview '${name}'; there are: ${Object.keys(previews).join(', ')}`)
      const found = []
      const lines = renderPreview(doc.value, name, previews[name], { width: process.stdout.columns || 90, truecolor, problems: found })
      if (previews[name].startsWith('missing preview file')) found.push(previews[name])
      problems.push(...found.map(p => `${name}: ${p}`))
      if (opt.print) console.log(lines.join('\n'))
    }
    if (problems.length) throw new Error([...new Set(problems)].join('\n'))
    if (opt.check) console.log('ok')
    return
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('the editor needs a terminal; try --print all')
  await run(doc, truecolor)
}

main().catch(error => {
  console.error(`term-pal: ${error.message}`)
  process.exitCode = 1
})
