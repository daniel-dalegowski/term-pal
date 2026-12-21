// Palettes, preview templates and file names can come from other people. A control character in
// them could make the terminal do things, such as set the clipboard, so none reaches it.
export const clean = text => String(text).replace(/\t/g, ' ').replace(/[\x00-\x1f\x7f-\x9f]/g, '')

// The backstop for a finished screen line: the only escape left is the one that sets colors.
export const onlyColors = line => line.split(/(\x1b\[[0-9;]*m)/).map((part, i) => (i % 2 ? part : clean(part))).join('')
