#!/usr/bin/env bash
# Builds term-pal.deb in the repo root. Needs only dpkg-deb.
set -euo pipefail
cd "$(dirname "$0")/.."
root="$(mktemp -d)"
trap 'rm -rf "$root"' EXIT

version="$(sed -n 's/^ *"version": *"\([^"]*\)".*/\1/p' package.json)"
data="$root/usr/share/term-pal"
mkdir -p "$data" "$root/usr/bin" "$root/DEBIAN"
cp -r bin lib package.json "$data/"
# Node follows the symlink, so term-pal finds its files.
ln -s ../share/term-pal/bin/term-pal.mjs "$root/usr/bin/term-pal"
install -Dm644 completions/term-pal.bash "$root/usr/share/bash-completion/completions/term-pal"
install -Dm644 completions/_term-pal "$root/usr/share/zsh/vendor-completions/_term-pal"
install -Dm644 LICENSE "$root/usr/share/doc/term-pal/copyright"

cat > "$root/DEBIAN/control" <<CONTROL
Package: term-pal
Version: $version
Architecture: all
Maintainer: Daniel Dalegowski <daniel-dalegowski@users.noreply.github.com>
Section: utils
Priority: optional
Homepage: https://github.com/daniel-dalegowski/term-pal
Depends: nodejs (>= 18)
Recommends: bash-completion
Description: terminal color palette editor with live previews
 Edits a project's JSON color palette, previews what it colors, and derives
 the colors from a paint.net palette such as those on lospec.com.
CONTROL

# The builder's umask must not decide who can read the installed files.
chmod -R u=rwX,go=rX "$root"
chmod 755 "$data/bin/term-pal.mjs"
dpkg-deb --root-owner-group --build "$root" term-pal.deb
