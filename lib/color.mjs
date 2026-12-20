export const channels = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
const toHex = rgb => '#' + rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')

export function toHsl(hex) {
  const [r, g, b] = channels(hex).map(v => v / 255)
  const max = Math.max(r, g, b)
  const d = max - Math.min(r, g, b)
  const l = max - d / 2
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, s, l]
}

export function fromHsl([h, s, l]) {
  const a = s * Math.min(l, 1 - l)
  return toHex([0, 8, 4].map(n => {
    const k = (n + h / 30) % 12
    return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))
  }))
}

// Turn the hue (degrees) or move saturation or lightness (fractions).
export function adjust(hex, dh, ds, dl) {
  const [h, s, l] = toHsl(hex)
  const clamp = v => Math.max(0, Math.min(1, v))
  return fromHsl([(h + dh + 360) % 360, clamp(s + ds), clamp(l + dl)])
}

// WCAG contrast ratio, 1 to 21.
export function contrast(a, b) {
  const luminance = hex => {
    const [r, g, bl] = channels(hex).map(v => v / 255)
      .map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl
  }
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

export function sgr(hex, background, truecolor) {
  const rgb = channels(hex)
  if (truecolor) return `${background ? 48 : 38};2;${rgb.join(';')}`
  const [r, g, b] = rgb.map(v => (v < 48 ? 0 : v < 115 ? 1 : Math.floor((v - 35) / 40)))
  return `${background ? 48 : 38};5;${16 + 36 * r + 6 * g + b}`
}
