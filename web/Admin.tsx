// Site admin: overview (monitoring), people (invite, disable, admin, reset link, temporary password), single sign-on,
// the audit log and branding.
import { useEffect, useRef, useState } from 'react'
import { api, message } from './api.ts'
import { Link, toast, type Me } from './App.tsx'
import { Monitor } from './Monitor.tsx'
import { hasKey, t, type Key } from './i18n.ts'
import { applyBranding, logoUrl, useBranding, type Branding } from './branding.ts'
import { contrastOnWhite } from '../server/brand.ts'

type Person = { id: number; email: string; name: string; isAdmin: boolean; sso: boolean; lastLoginAt: string | null; disabledAt: string | null }
type Entry = { id: number; at: string; action: string; target: string | null; ip: string; ok: boolean; actor: string | null; detail: any }

export type AdminTab = 'overview' | 'people' | 'sso' | 'audit' | 'branding'
const TABS: AdminTab[] = ['overview', 'people', 'sso', 'audit', 'branding']

// Laid out as Pagehouse's admin screen: the same tabs (where Taskhouse has the feature), boxes and table.
export function Admin({ me, tab }: { me: Me; tab: AdminTab }) {
  const [people, setPeople] = useState<Person[]>([])
  const [log, setLog] = useState<Entry[]>([])
  const [shared, setShared] = useState<{ label: string; value: string } | null>(null)
  const [email, setEmail] = useState('')
  const load = () => api<Person[]>('GET', '/api/admin/users').then(setPeople)
  const loadLog = (before?: number) => api<Entry[]>('GET', `/api/admin/audit${before ? `?before=${before}` : ''}`).then((r) => setLog(before ? [...log, ...r] : r))
  useEffect(() => { load(); loadLog() }, [])
  const update = (p: Person, change: object) => api('PATCH', `/api/admin/users/${p.id}`, change).then(() => { load(); loadLog() }, (e) => toast(message(e)))
  const temp = (p: Person) => {
    if (!confirm(t('admin.temp.confirm', { name: p.name }))) return
    api('POST', `/api/admin/users/${p.id}/temp-password`).then((r) => { setShared({ label: t('admin.temp.label', { name: p.name }), value: r.password }); loadLog() }, (x) => toast(message(x)))
  }
  if (!me.isAdmin) return <p>{t('admin.only')}</p>
  return (
    <div className="settings admin">
      <h1>{t('nav.admin')}</h1>
      <nav className="tabs" role="tablist">
        {TABS.map((k) => (
          <Link key={k} to={k === 'overview' ? '/admin' : `/admin/${k}`} className={tab === k ? 'on' : ''}>{t(`admin.tab.${k}`)}</Link>
        ))}
      </nav>
      {tab === 'overview' && <Monitor />}
      {tab === 'sso' && <Sso />}
      {tab === 'branding' && <BrandingSettings />}
      {tab === 'people' && <>
      <section>
        <div className="box-head">
          <div>
            <h3>{t('admin.invite.title')}</h3>
            <p className="muted small">{t('admin.invite.sub')}</p>
          </div>
          <form className="row" onSubmit={(e) => {
            e.preventDefault()
            api('POST', '/api/admin/invites', { email }).then((r) => { setShared({ label: t('admin.inviteLink', { email }), value: location.origin + r.url }); setEmail('') }, (x) => toast(message(x)))
          }}>
            <input type="email" required placeholder={t('admin.inviteEmail')} aria-label={t('admin.inviteEmail')} value={email} onChange={(e) => setEmail(e.target.value)} />
            <button>{t('admin.invite')}</button>
          </form>
        </div>
        {shared && <CopyBox label={shared.label} value={shared.value} />}
      </section>
      <section>
        <h3>{t('admin.users', { n: people.length })}</h3>
        <div className="table-scroll">
          <table className="grid">
            <thead>
              <tr><th>{t('auth.name')}</th><th>{t('auth.email')}</th><th>{t('admin.signIn')}</th><th>{t('admin.lastLogin')}</th><th>{t('admin.col.role')}</th><th>{t('admin.col.status')}</th><th /></tr>
            </thead>
            <tbody>
              {people.map((p) => (
                <tr key={p.id} className={p.disabledAt ? 'dim' : ''}>
                  <td>{p.name}{p.id === me.id && <span className="tag">{t('common.me')}</span>}</td>
                  <td>{p.email}</td>
                  <td>{p.sso ? 'SSO' : t('auth.password.title')}</td>
                  <td>{p.lastLoginAt ? new Date(p.lastLoginAt).toLocaleString() : t('common.empty')}</td>
                  <td>
                    <select value={p.isAdmin ? 'admin' : 'member'} disabled={p.id === me.id} aria-label={t('admin.col.role')} onChange={(e) => update(p, { isAdmin: e.target.value === 'admin' })}>
                      <option value="member">{t('admin.role.member')}</option>
                      <option value="admin">{t('admin.role.admin')}</option>
                    </select>
                  </td>
                  <td><span className={`status-dot ${p.disabledAt ? 'off' : 'on'}`} />{p.disabledAt ? t('admin.disabled') : t('admin.active')}</td>
                  <td className="row-actions">
                    {!p.disabledAt && <button className="link small" onClick={() => api('POST', `/api/admin/users/${p.id}/reset-link`).then((r) => setShared({ label: t('admin.resetLink', { name: p.name }), value: location.origin + r.url }), (x) => toast(message(x)))}>{t('admin.reset')}</button>}
                    {!p.disabledAt && p.id !== me.id && <button className="link small" onClick={() => temp(p)}>{t('admin.temp')}</button>}
                    {p.id !== me.id && (
                      <button className={`link small ${p.disabledAt ? '' : 'danger'}`} onClick={() => update(p, { disabled: !p.disabledAt })}>{p.disabledAt ? t('admin.enable') : t('admin.disable')}</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small">{t('admin.disableNote')}</p>
      </section>
      </>}
      {tab === 'audit' && <section>
        <h3>{t('audit.title')}</h3>
        <div className="table-scroll">
          <table className="grid">
            <thead><tr><th>{t('audit.when')}</th><th>{t('audit.who')}</th><th>{t('audit.what')}</th><th>{t('audit.target')}</th><th>IP</th><th>{t('audit.result')}</th></tr></thead>
            <tbody>
              {log.map((e) => (
                <tr key={e.id}>
                  <td className="muted">{new Date(e.at).toLocaleString()}</td>
                  <td>{e.actor ?? '-'}</td>
                  <td>{hasKey(`audit.${e.action}`) ? t(`audit.${e.action}` as Key) : e.action}</td>
                  <td>{e.target ?? ''}</td>
                  <td className="muted">{e.ip}</td>
                  <td>{e.ok ? t('audit.ok') : <span className="error">{t('audit.failed')}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {log.length > 0 && log.length % 100 === 0 && <button onClick={() => loadLog(log.at(-1)!.id)}>{t('common.more')}</button>}
      </section>}
    </div>
  )
}

function CopyBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="copybox">
      <span className="small muted">{label}</span>
      <div className="row">
        <input readOnly value={value} onFocus={(e) => e.target.select()} aria-label={label} />
        <button className="primary" onClick={() => navigator.clipboard?.writeText(value).then(() => toast(t('common.copied')), () => {})}>{t('common.copy')}</button>
      </div>
    </div>
  )
}

type SsoView = {
  source: 'env' | 'admin'; enabled: boolean; issuer: string; clientId: string; hasSecret: boolean; label: string; groupsClaim: string
  adminGroup: string; passwordLogin: boolean; autoCreate: boolean; trustEmail: boolean; redirectUri: string; encrypted: boolean
}

// Single sign-on (OpenID Connect). Read-only when the server sets it with OIDC_* environment variables.
function Sso() {
  const [v, setV] = useState<SsoView>()
  const [f, setF] = useState({ issuer: '', clientId: '', clientSecret: '', label: '', groupsClaim: 'groups', adminGroup: '', passwordLogin: true, autoCreate: true, trustEmail: false })
  const [test, setTest] = useState('')
  const apply = (s: SsoView) => {
    setV(s)
    setF({ issuer: s.issuer, clientId: s.clientId, clientSecret: '', label: s.label, groupsClaim: s.groupsClaim, adminGroup: s.adminGroup,
      passwordLogin: s.passwordLogin, autoCreate: s.autoCreate, trustEmail: s.trustEmail })
  }
  useEffect(() => { api<SsoView>('GET', '/api/admin/sso').then(apply) }, [])
  if (!v) return null
  const env = v.source === 'env'
  const save = (enabled: boolean) => api<SsoView>('PUT', '/api/admin/sso', { ...f, enabled }).then((s) => { apply(s); toast(t(enabled ? 'sso.saved.on' : 'sso.saved.off')) }, (x) => toast(message(x)))
  const text = (k: 'issuer' | 'clientId' | 'clientSecret' | 'label' | 'groupsClaim' | 'adminGroup', label: string, extra: object = {}) => (
    <label>{label}<input value={f[k]} disabled={env} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...extra} /></label>
  )
  return (
    <section className="sso">
      <h3>{t('sso.title')} <span className={`pill ${v.enabled ? 'c2' : 'c0'}`}>{v.enabled ? t('sso.on') : t('sso.off')}</span></h3>
      {env && <p className="muted">{t('sso.env')}</p>}
      <label>{t('sso.redirect')}<input readOnly value={v.redirectUri} onFocus={(e) => e.target.select()} /></label>
      <p className="muted small">{t('sso.redirect.hint')}</p>
      <div className="inline">
        {text('issuer', t('sso.issuer'), { placeholder: 'https://sso.example.com/realms/company', type: 'url' })}
        {!env && <button type="button" onClick={() => api('POST', '/api/admin/sso/test', { issuer: f.issuer }).then((r) => setTest(r.ok ? t('sso.test.ok', { issuer: r.issuer }) : t('sso.test.fail', { error: r.error })))}>{t('sso.test')}</button>}
      </div>
      {test && <p className="muted small" role="status">{test}</p>}
      {text('clientId', t('sso.clientId'))}
      {!env && text('clientSecret', t('sso.secret'), { type: 'password', placeholder: v.hasSecret ? t('sso.secret.kept') : '', autoComplete: 'new-password' })}
      {!env && !v.encrypted && v.hasSecret && <p className="error small">{t('sso.plain')}</p>}
      {text('label', t('sso.label'), { placeholder: 'SSO' })}
      {text('groupsClaim', t('sso.groupsClaim'))}
      {text('adminGroup', t('sso.adminGroup'))}
      {(['autoCreate', 'passwordLogin', 'trustEmail'] as const).map((k) => (
        <div key={k}>
          <label className="check">
            <input type="checkbox" checked={f[k]} disabled={env} onChange={(e) => setF({ ...f, [k]: e.target.checked })} />{t(`sso.${k}`)}
          </label>
          <p className="muted small">{t(`sso.${k}.hint`)}</p>
        </div>
      ))}
      {!env && (
        <div className="inline">
          <button className="primary" onClick={() => save(true)}>{t(v.enabled ? 'common.save' : 'sso.enable')}</button>
          {v.enabled && <button onClick={() => save(false)}>{t('sso.disable')}</button>}
        </div>
      )}
    </section>
  )
}

const DEFAULT_ACCENT = '#2f6feb'

/** The name (tab title, mail subjects), logo (sidebar, favicon) and accent color everyone sees, as in Pagehouse. */
function BrandingSettings() {
  const b = useBranding()
  const [name, setName] = useState(b.name ?? '')
  useEffect(() => setName(b.name ?? ''), [b.name])
  const [accent, setAccent] = useState(b.accent ?? DEFAULT_ACCENT)
  useEffect(() => setAccent(b.accent ?? DEFAULT_ACCENT), [b.accent])
  const ratio = contrastOnWhite(accent)
  const pick = useRef<HTMLInputElement>(null)
  const run = (p: Promise<Partial<Branding>>) => p.then((r) => { applyBranding({ ...b, ...r }); toast(t('common.saved')) }, (x) => toast(message(x)))
  return (
    <section>
      <h3>{t('brand.title')}</h3>
      <p className="muted small">{t('brand.sub')}</p>
      <div className="brand-form">
        <form onSubmit={(e) => { e.preventDefault(); run(api('PUT', '/api/admin/branding', { name })) }}>
          <label>{t('brand.name')}
            <div className="row">
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Taskhouse" />
              <button className="primary" disabled={name.trim() === (b.name ?? '')}>{t('common.save')}</button>
            </div>
          </label>
        </form>
        <form onSubmit={(e) => { e.preventDefault(); run(api('PUT', '/api/admin/branding', { accent })) }}>
          <label>{t('brand.accent')}
            <div className="row">
              <input type="color" className="color-pick" value={accent} onChange={(e) => setAccent(e.target.value)} />
              <code className="small">{accent}</code>
              <button className="primary" disabled={accent === (b.accent ?? DEFAULT_ACCENT)}>{t('common.save')}</button>
              {b.accent && <button type="button" className="link small danger" onClick={() => run(api('PUT', '/api/admin/branding', { accent: null }))}>{t('brand.reset')}</button>}
            </div>
          </label>
        </form>
        {ratio < 4.5
          ? <p className="error small" role="status">{t('brand.accent.low', { r: ratio.toFixed(1) })}</p>
          : <p className="muted small">{t('brand.accent.hint')}</p>}
        <div className="field">{t('brand.logo')}
          <div className="row">
            {b.logo ? <img className="logo img" src={logoUrl(b.logo)} alt="" /> : <span className="logo">T</span>}
            <button type="button" className="link small" onClick={() => pick.current?.click()}>{t('brand.logo.change')}</button>
            {b.logo && <button type="button" className="link small danger" onClick={() => run(api('DELETE', '/api/admin/branding/logo'))}>{t('brand.reset')}</button>}
          </div>
        </div>
        <p className="muted small">{t('brand.logo.hint')}</p>
      </div>
      <input ref={pick} type="file" hidden accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => {
        const f = e.target.files?.[0]
        e.target.value = ''
        if (!f) return
        if (f.size > 512 * 1024) return toast(t('brand.logo.tooLarge'))
        const form = new FormData()
        form.append('file', f)
        run(api('PUT', '/api/admin/branding/logo', form))
      }} />
    </section>
  )
}
