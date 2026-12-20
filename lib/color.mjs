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

// OKLab, where distances and mixes match what the eye sees. toOklch gives [lightness, chroma, hue].
const linear = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const gamma = v => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)

export function toOklab(hex) {
  const [r, g, b] = channels(hex).map(v => linear(v / 255))
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

export function fromOklab([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return toHex([
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map(v => 255 * gamma(Math.max(0, Math.min(1, v)))))
}

export function toOklch(hex) {
  const [L, a, b] = toOklab(hex)
  return [L, Math.hypot(a, b), (Math.atan2(b, a) * 180 / Math.PI + 360) % 360]
}

export const fromOklch = ([L, C, h]) => fromOklab([L, C * Math.cos(h * Math.PI / 180), C * Math.sin(h * Math.PI / 180)])

export function mix(a, b, amount) {
  const [x, y] = [toOklab(a), toOklab(b)]
  return fromOklab(x.map((v, i) => v + (y[i] - v) * amount))
}
