// Name, logo and color an admin set (Admin → Branding). The tab title, favicon and accent follow them.
import { useEffect, useState } from 'react'
import { brandCss } from '../server/brand.ts'

export type Branding = { name: string | null; logo: string | null; accent: string | null }
let current: Branding = { name: null, logo: null, accent: null }
const iconLink = document.querySelector<HTMLLinkElement>('link[rel=icon]')
const defaultIcon = iconLink?.dataset.default ?? iconLink?.href ?? ''

export const productName = () => current.name || 'Taskhouse'
export const logoUrl = (hash: string) => `/api/auth/branding/logo?v=${hash}`

export function applyBranding(b: Branding) {
  current = b
  document.title = productName()
  const icon = document.querySelector<HTMLLinkElement>('link[rel=icon]')
  if (icon) icon.href = b.logo ? logoUrl(b.logo) : defaultIcon
  document.querySelector('meta[property="og:title"]')?.setAttribute('content', productName())
  // The server already put this in the page; keep it in step when an admin changes the color.
  const css = document.getElementById('brand-css') ?? document.head.appendChild(Object.assign(document.createElement('style'), { id: 'brand-css' }))
  css.textContent = b.accent ? brandCss(b.accent) : ''
  dispatchEvent(new Event('th:branding'))
}
fetch('/api/auth/branding').then((r) => (r.ok ? r.json() : Promise.reject())).then(applyBranding, () => {})

export function useBranding() {
  const [b, setB] = useState(current)
  useEffect(() => {
    const on = () => setB(current)
    on()
    addEventListener('th:branding', on)
    return () => removeEventListener('th:branding', on)
  }, [])
  return b
}
