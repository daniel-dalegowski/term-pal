#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { open } from '../lib/document.mjs'
import { library, readBase } from '../lib/library.mjs'
import { expand } from '../lib/paths.mjs'
import { renderPreview } from '../lib/render.mjs'
import { findPalette, load, personalFile, remember } from '../lib/settings.mjs'
import { prepare, setupView } from '../lib/setup.mjs'
import { show } from '../lib/terminal.mjs'
import { clean } from '../lib/text.mjs'
import { run } from '../lib/tui.mjs'

const HELP = `Usage: term-pal
       term-pal PALETTE.json [--override FILE] [--base PATH]

Edit a palette in the terminal with live previews of what it colors. Without a
palette, a setup screen asks for the files and remembers them.

  --override FILE  read FILE on top of PALETTE and save only the differences to it
  --base PATH      derive the colors from a paint.net .txt palette (lospec.com has
                   many), or step through a folder of them with < and >
  --save           with --base: save the result and exit
  --print NAME     print one preview, or 'all', and exit
  --check          check that every color and preview resolves, and exit
  --256            use 256 colors (the default without COLORTERM=truecolor)
  --version        print the version`

async function main() {
  const { values: opt, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean' },
      override: { type: 'string' },
      base: { type: 'string' },
      save: { type: 'boolean' },
      print: { type: 'string' },
      check: { type: 'boolean' },
      256: { type: 'boolean' },
    },
  })
  if (opt.help) return console.log(HELP)
  if (opt.version) return console.log(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version)
  const truecolor = !opt[256] && ['truecolor', '24bit'].includes(process.env.COLORTERM)
  const scripted = opt.print || opt.check || opt.save
  if (positionals.length > 1 || scripted && !positionals.length) throw new Error(`give one palette file\n\n${HELP}`)
  if (!scripted) return interactive(positionals[0], opt, truecolor)
  const doc = open(positionals[0], opt.override)

  if (opt.save && !opt.base) throw new Error('--save goes with --base')
  if (opt.base) {
    const { files, index } = library(opt.base)
    // A folder is only browsed; the editor starts on the palette as it is.
    if (index >= 0) doc.useBase(readBase(files[index]), doc.value.base?.options)
    else if (opt.save || opt.print || opt.check) throw new Error('give --base one file here, not a folder')
  }
  if (opt.save) {
    doc.save()
    return console.log(clean(`saved ${doc.target}`))
  }

  if (opt.print || opt.check) {
    const unreadable = []
    const previews = doc.previews(unreadable)
    const names = !opt.print || opt.print === 'all' ? Object.keys(previews) : [opt.print]
    const problems = []
    for (const name of names) {
      if (!Object.hasOwn(previews, name)) throw new Error(`no preview '${name}'; there are: ${Object.keys(previews).join(', ')}`)
      const found = []
      const lines = renderPreview(doc.value, name, previews[name], { width: process.stdout.columns || 90, truecolor, problems: found })
      problems.push(...found.map(p => `${name}: ${p}`), ...unreadable.filter(p => p.startsWith(`${name}: `)))
      if (opt.print) console.log(lines.join('\n'))
    }
    if (problems.length) throw new Error([...new Set(problems)].join('\n'))
    if (opt.check) console.log('ok')
    return
  }
}

// The editor, with the setup screen before it when no palette was named, and behind 'm'.
async function interactive(palette, opt, truecolor) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('the editor needs a terminal; try --print all')
  const given = Object.fromEntries(Object.entries({ palette, override: opt.override, base: opt.base })
    .filter(([, value]) => value).map(([key, value]) => [key, expand(value)]))
  let settings = palette ? given : { ...load(), ...given }
  settings.applyBase = Boolean(given.base)
  if (!settings.palette) {
    settings.palette = findPalette()
    if (settings.palette) settings.override ??= personalFile(settings.palette)
  }
  let doc = palette && prepare(settings)
  for (;;) {
    if (!doc) {
      const chosen = await show(done => setupView(settings, done))
      if (!chosen) return
      ;({ settings, doc } = chosen)
      delete settings.applyBase // it has had its effect
    }
    delete settings.applyBase
    remember(settings)
    const next = await run(doc, truecolor, {
      basePath: settings.base,
      onBase: base => remember(settings = { ...settings, base }),
    })
    if (next === 'quit') return
    doc = null
  }
}

main().catch(error => {
  console.error(`term-pal: ${error.message.split('\n').map(clean).join('\n')}`)
  process.exitCode = 1
})
