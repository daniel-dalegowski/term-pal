# term-pal

Edit a project's color palette in the terminal, with live previews of what it colors. Needs Node 18 or later and nothing else.

## Install

**NixOS / home-manager:** import the module by path.

```nix
imports = [ /path/to/term-pal/nix/module.nix ];
programs.term-pal.enable = true;
```

**Debian/Ubuntu:** install the `.deb` from the [latest release](https://github.com/daniel-dalegowski/term-pal/releases/latest). It brings in Node, and tab completion for bash and zsh.

```sh
curl -LO https://github.com/daniel-dalegowski/term-pal/releases/latest/download/term-pal.deb
sudo apt install ./term-pal.deb
```

To build the package yourself, run `./deb/build.sh` in a checkout.

**From a checkout:** with Node 18 or later, run `npm link`, or `bin/term-pal.mjs` directly.

## Use

```sh
term-pal            # setup screen, then the editor
```

The setup screen asks for the project's palette, where to save your changes and, optionally, base palettes. Its path prompt is a file browser: type to filter, `tab` completes, the arrows move through folders, and `.` shows hidden ones. The choices are remembered in `~/.config/term-pal/settings.json`, so next time `enter` is enough. In the editor, `m` returns to the setup screen and `o` browses for another base palette.

The same can be given on the command line, which also serves scripts:

```sh
term-pal ../parrock/parrock/palette.json
term-pal ../parrock/parrock/palette.json --override ~/.config/parrock/palette.json
term-pal ../parrock/parrock/palette.json --print all
term-pal ../parrock/parrock/palette.json --check
```

In the editor, `tab` moves between sections, the arrows pick a color, `h s l` (and shifted) change hue, saturation and lightness, `[ ]` point it at another role or named color, `{ }` set it to a base palette color, `e` types a value, `u` undoes, `w` saves and `q` quits. Changing a color through `h s l` or `e` sets that entry only; to change everything that shares it, edit the named color or role. Previews are drawn inside the editor, so your terminal's own colors are not touched. They are mock-ups of each program, not the program itself.

## Saving safely

- Saving never goes through a symlink planted beside the file. A file that is itself a symlink stays one, and keeps its permissions.
- If a palette file changed on disk since it was read, `w` says so and saves nothing. `w` again overwrites; `R` reloads.
- "Save changes to" set to the palette itself is the same as leaving it empty.
- Control characters in palettes, previews and file names are not passed to the terminal.

## Base palettes

Instead of picking colors one by one, start from a small palette, such as any "PAINT.NET TXT" download from [lospec.com](https://lospec.com/palette-list):

```sh
term-pal ../parrock/parrock/palette.json --override ~/.config/parrock/palette.json --base ~/palettes
term-pal ../parrock/parrock/palette.json --base sweetie-16.txt --save
```

A single file is applied when you choose it, on the setup screen or with `--base`. When it is only remembered from last time, what you saved since then stays.

With a folder, `<` and `>` flip through its palettes, previewing each. `o` browses for another file or folder. `b` picks another of the base's dark colors as the background, `n` turns the hues (which moves the accents to other base colors), and `x` goes back to the original colors. `w` saves.

Every color written out as `#rrggbb` is derived; names and references stay as they are:

- A dark design gets the darkest base color as background and the lightest as text; a light design the reverse. A base with nothing suitable gets its nearest color darkened or lightened.
- Surfaces, borders and muted text are steps between those two.
- Accents take base colors near in hue and lightness. Colors that differ in the design are kept apart, using mixtures when the base has too few.
- What the terminal calls red, green and yellow (errors, successes, warnings) chooses first. If the base has no clear color for one, it is made up, so these stay recognisable; `t` uses only the base's own hues instead. `n` never turns them.
- Tinted surfaces, such as diff backgrounds, are the background mixed with an accent until they stand out about as much as in the design.

Some results are therefore mixes or adjustments and not exact base colors. A color you set yourself (`h s l`, `e`, `{ }`) is pinned and survives switching palettes; `r` unpins it.

The saved file holds hex values, so programs that read it need no changes. It also keeps a `base` block with the palette and the original colors, which is what lets you switch again later without drifting.

## Palette format

```json
{
  "palette": 1,
  "name": "example",
  "roles": { "accent": "#ff87af", "background": "#221428", "text": "#ecdff2" },
  "about": { "accent": "Headings and the cursor" },
  "terminal": {
    "apply": true,
    "background": "background", "foreground": "text", "cursor": "accent", "selection": "#5f4773",
    "ansi": { "black": "#3b2646", "red": "#ff5f87" }
  },
  "components": {
    "status": {
      "title": "Status line",
      "preview": "previews/status.txt",
      "canvas": { "background": "background", "foreground": "text" },
      "tokens": { "label": "accent", "bar": "#3b2646" }
    }
  }
}
```

- `roles` names each color by what it is for. Name them by purpose, not by hue, so the names still make sense after the colors change. `about` optionally describes each role, and the editor shows that along with everything that uses it.
- `colors` is an optional table of named values for roles to point at, `terminal` is what a terminal shows, and each entry in `components` is one part of your application.
- A color is `#rrggbb`, `terminal.NAME`, `ansi.NAME`, or a role or color name.
- `tokens` are whatever your program needs. Your build reads them; term-pal only edits and previews them.
- `preview` is a path relative to the palette file. It has to stay inside that file's folder, symlinks included, and be under 256 KB. `canvas` is optional and defaults to the terminal's colors.
- `terminal.background` and `terminal.foreground` are required; everything else is optional. `--check` reports what is wrong.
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
