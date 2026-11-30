// Accent color helpers, with no Node imports: the web app uses them too (live preview, contrast warning).
export const isColor = (s: unknown): s is string => typeof s === 'string' && /^#[0-9a-f]{6}$/i.test(s)

/** The accent as CSS for both themes; `html:root` outranks the stylesheet's `:root`. Buttons use --primary here. */
export function brandCss(c: string) {
  if (!isColor(c)) return ''
  const mix = (p: number, w: string) => `color-mix(in srgb, ${c} ${p}%, ${w})`
  const light = `--accent:${c};--accent-hover:${mix(85, '#000')};--accent-soft:${mix(10, '#fff')};--accent-ring:${mix(22, 'transparent')};--primary:${c};--primary-hover:${mix(85, '#000')}`
  const dark = `--accent:${mix(65, '#fff')};--accent-hover:${mix(50, '#fff')};--accent-soft:${mix(22, '#1a1a19')};--accent-ring:${mix(30, 'transparent')};--primary:${mix(85, '#fff')};--primary-hover:${mix(75, '#fff')}`
  return `html:root{${light}}@media (prefers-color-scheme: dark){html:root:not([data-theme='light']){${dark}}}html:root[data-theme='dark']{${dark}}`
}

/** WCAG contrast of white text on this color (buttons are white on the accent). */
export function contrastOnWhite(c: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(c.slice(i, i + 2), 16) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05)
}
