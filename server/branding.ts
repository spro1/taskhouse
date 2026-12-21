// Admin → Branding, as in Pagehouse: a name (tab title, mail subjects), a logo (sidebar, favicon) and an accent color.
// Kept in this product's own settings: with shared accounts, each product still has its own branding.
import type { Hono } from 'hono'
import { existsSync, mkdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Db } from './db.ts'
import { audit, fail, sha256, type Env } from './http.ts'
import { brandCss, isColor } from './brand.ts'

export type Branding = { name: string | null; logo: string | null; accent: string | null }
const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] // no SVG: served from this origin it could run script

// Read on every page load, so kept for a short while. Other app instances see a change within 30 s.
let cache: { at: number; value: Branding } | null = null
export async function branding(db: Db): Promise<Branding> {
  if (cache && Date.now() - cache.at < 30_000) return cache.value
  const v = (await db.query(`SELECT value FROM settings WHERE key = 'branding'`)).rows[0]?.value ?? {}
  cache = { at: Date.now(), value: { name: v.name || null, logo: v.logo || null, accent: v.accent || null } }
  return cache.value
}
async function save(db: Db, patch: Partial<Branding>) {
  await db.query(`INSERT INTO settings (key, value) VALUES ('branding', $1) ON CONFLICT (key) DO UPDATE SET value = settings.value || EXCLUDED.value, updated_at = now()`, [JSON.stringify(patch)])
  cache = null
}
export const brandName = async (db: Db) => (await branding(db)).name ?? 'Taskhouse'

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
/** The HTML shell with the name, logo and color, so the tab and favicon show them before any script runs. */
export function brandHtml(html: string, b: Branding) {
  if (b.name) {
    const name = escapeHtml(b.name)
    html = html.replace(/<title>[^<]*<\/title>/, () => `<title>${name}</title>`).replace(/<meta property="og:title" content="[^"]*"/, () => `<meta property="og:title" content="${name}"`)
  }
  // The default icon stays in data-default, for when an admin removes the logo without a reload.
  if (b.logo) html = html.replace(/<link rel="icon" href="([^"]*)"/, (_, d) => `<link rel="icon" data-default="${d}" href="/api/auth/branding/logo?v=${b.logo!.split(':')[0]}"`)
  if (b.accent) html = html.replace('</head>', () => `<style id="brand-css">${brandCss(b.accent!)}</style></head>`)
  return html
}

export function registerBranding(app: Hono<Env>, db: Db, filesDir: string) {
  mkdirSync(filesDir, { recursive: true })
  // Under /api/auth/ so the sign-in screen shows it too.
  app.get('/api/auth/branding', async (c) => {
    const b = await branding(db)
    return c.json({ name: b.name, logo: b.logo?.split(':')[0] ?? null, accent: b.accent })
  })
  app.get('/api/auth/branding/logo', async (c) => {
    const logo = (await branding(db)).logo
    const [hash, mime] = logo?.split(':') ?? []
    const path = hash ? join(filesDir, hash) : ''
    if (!logo || !/^[0-9a-f]{64}$/.test(hash) || !existsSync(path)) return c.body(null, 404)
    // The client asks with ?v=<hash>, so a new logo is a new URL.
    return c.body(readFileSync(path), 200, { 'Content-Type': mime, 'Cache-Control': 'public, max-age=31536000, immutable' })
  })
  app.put('/api/admin/branding', async (c) => {
    const b = await c.req.json<any>().catch(() => ({}))
    // Each field is optional; null brings back the default.
    const patch: { name?: string | null; accent?: string | null } = {}
    if ('name' in b) {
      if (b.name !== null && typeof b.name !== 'string') return fail(c, 400, 'bad_request')
      patch.name = b.name?.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 60) || null
    }
    if ('accent' in b) {
      // Goes into a <style> on every page: nothing but #rrggbb.
      if (b.accent !== null && !isColor(b.accent)) return fail(c, 400, 'bad_request')
      patch.accent = b.accent?.toLowerCase() ?? null
    }
    if (!Object.keys(patch).length) return fail(c, 400, 'bad_request')
    await save(db, patch)
    await audit(db, c, 'settings.branding', null, true, patch)
    return c.json(patch)
  })
  app.put('/api/admin/branding/logo', async (c) => {
    const file = (await c.req.parseBody()).file
    if (!(file instanceof File) || !LOGO_TYPES.includes(file.type)) return fail(c, 400, 'bad_request')
    if (file.size > 512 * 1024) return fail(c, 413, 'file_too_large')
    const buf = Buffer.from(await file.arrayBuffer())
    const hash = sha256(buf)
    const path = join(filesDir, hash)
    // Touched when it already exists, so the unused-file cleanup (an hour's grace) never races this upload.
    if (existsSync(path)) utimesSync(path, new Date(), new Date())
    else writeFileSync(path, buf)
    await save(db, { logo: `${hash}:${file.type}` })
    await audit(db, c, 'settings.branding', null, true, { logo: hash })
    return c.json({ logo: hash })
  })
  app.delete('/api/admin/branding/logo', async (c) => {
    await save(db, { logo: null })
    await audit(db, c, 'settings.branding', null, true, { logo: null })
    return c.json({ logo: null })
  })
}
