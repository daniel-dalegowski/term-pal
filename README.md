# term-pal

Edit a project's color palette in the terminal, with live previews of what it colors. Needs Node 20 or later and nothing else.

```sh
bin/term-pal.mjs ../parrock/parrock/palette.json
bin/term-pal.mjs ../parrock/parrock/palette.json --override ~/.config/parrock/palette.json
bin/term-pal.mjs ../parrock/parrock/palette.json --print all
bin/term-pal.mjs ../parrock/parrock/palette.json --check
```

In the editor, `tab` moves between sections, the arrows pick a color, `h s l` (and shifted) change hue, saturation and lightness, `[ ]` point it at another named color, `e` types a value, `u` undoes, `w` saves and `q` quits. Changing a color through `h s l` or `e` sets that entry only; to change everything that shares it, edit the named color or role. Previews are drawn inside the editor, so your terminal's own colors are not touched. They are mock-ups of each program, not the program itself.

## Palette format

```json
{
  "palette": 1,
  "name": "example",
  "colors": { "pink": "#ff87af", "night": "#221428" },
  "roles": { "accent": "pink", "background": "night", "foreground": "#ecdff2" },
  "terminal": {
    "apply": true,
    "background": "background", "foreground": "foreground", "cursor": "accent", "selection": "#5f4773",
    "ansi": { "black": "#3b2646", "red": "#ff5f87" }
  },
  "components": {
    "status": {
      "title": "Status line",
      "preview": "previews/status.txt",
      "canvas": { "background": "background", "foreground": "foreground" },
      "tokens": { "label": "accent", "bar": "#3b2646" }
    }
  }
}
```

- `colors` names colors, `roles` says what they are for, `terminal` is what a terminal shows, and each entry in `components` is one part of your application.
- A color is `#rrggbb`, `terminal.NAME`, `ansi.NAME`, or a role or color name.
- `tokens` are whatever your program needs. Your build reads them; term-pal only edits and previews them.
- `preview` is a path relative to the palette file. `canvas` is optional and defaults to the terminal's colors.
- A full `ansi` table has `black red green yellow blue magenta cyan white` and the same with `bright_` in front.

An override file has the same shape and holds only what differs.

## Preview templates

Plain text, with tags that set the style of what follows:

```
{{bold label}}Build{{}} passed   {{label on bar}} main {{fill}}
```

A tag is any of `bold dim italic underline reverse`, a foreground, and `on` a background, each a token of the component or any color. It replaces the whole style; `{{}}` returns to the canvas colors. `{{fill}}` pads to the edge. Use one-column characters only (no emoji or CJK).

## Test

```sh
npm test
```
