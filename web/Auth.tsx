// Screens before the app itself: sign-in and first-run setup, invite and reset links, the forced password change.
import { useEffect, useState, type FormEvent } from 'react'
import { api, message } from './api.ts'
import { lang, LANGS, setLang, t, type Key, type Lang } from './i18n.ts'
import { Select } from './Select.tsx'
import { Brand, toast, type Me } from './App.tsx'

const SSO_ERRORS: Record<string, Key> = {
  unavailable: 'sso.err.unavailable', account_disabled: 'sso.err.account_disabled', email_taken: 'sso.err.email_taken', no_email: 'sso.err.no_email',
  no_account: 'sso.err.no_account',
}

function LangPicker() {
  return (
    <Select className="lang" label="Language" value={lang as string} onChange={(v) => setLang(v as Lang)} placement="end"
      options={Object.entries(LANGS).map(([code, l]) => ({ value: code, label: l.label }))} />
  )
}

// Signed in with a temporary password from an admin: choose your own before anything else.
export function MustChangePassword({ me, onDone }: { me: Me; onDone: () => void }) {
  const [f, setF] = useState({ current: '', password: '' })
  return (
    <main className="auth">
      <form className="card" onSubmit={(e) => { e.preventDefault(); api('POST', '/api/me/password', f).then(onDone, (x) => toast(message(x))) }}>
        <h1>{t('temp.title')}</h1>
        <p className="muted">{t('temp.sub', { name: me.name })}</p>
        <label>{t('temp.current')}<input type="password" required autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} /></label>
        <label>{t('auth.newPassword')}<input type="password" required minLength={8} autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></label>
        <button className="primary">{t('auth.setPassword')}</button>
        <button type="button" className="link" onClick={() => api('POST', '/api/auth/logout').then((r) => location.assign(r.redirect ?? '/'), (x) => toast(message(x)))}>{t('nav.logout')}</button>
      </form>
    </main>
  )
}

export function SignIn({ onDone }: { onDone: () => void }) {
  const [state, setState] = useState<{ setupRequired: boolean; passwordLogin: boolean; forgot: boolean; sso: { label: string } | null }>()
  const [forgot, setForgot] = useState<'' | 'open' | 'sent'>('')
  const [f, setF] = useState({ email: '', password: '', name: '', token: '' })
  const ssoError = new URLSearchParams(location.search).get('sso_error')
  const [err, setErr] = useState(ssoError ? t(SSO_ERRORS[ssoError] ?? 'sso.err.failed') : '')
  // SSO-only servers hide the password form; admins with a password can still open it (IdP outage).
  const [breakGlass, setBreakGlass] = useState(false)
  // If the server can't be reached, show the sign-in form with the error rather than a blank page.
  useEffect(() => { api('GET', '/api/auth/state').then(setState, (x) => { setErr(message(x)); setState({ setupRequired: false, passwordLogin: true, forgot: false, sso: null }) }) }, [])
  if (!state) return null
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    try {
      if (forgot) {
        await api('POST', '/api/auth/forgot', { email: f.email })
        return setForgot('sent')
      }
      await api('POST', state.setupRequired ? '/api/auth/setup' : '/api/auth/login', f)
      onDone()
    } catch (x) {
      // The server answers an SSO-only sign-in like a wrong password (it must not say who is an admin); say why here.
      setErr(message(x) + (!state.setupRequired && !state.passwordLogin && !forgot ? ` ${t('err.sso_only')}` : ''))
    }
  }
  const field = (k: keyof typeof f, label: string, type = 'text') => (
    <label>{label}<input type={type} value={f[k]} required onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>
  )
  if (forgot) return (
    <main className="auth">
      <form onSubmit={submit} className="card">
        <h1>{t('forgot.title')}</h1>
        {forgot === 'sent' ? <p role="status">{t('forgot.sent')}</p> : <>
          <p className="muted">{t('forgot.sub')}</p>
          {field('email', t('auth.email'), 'email')}
          {err && <p className="error" role="alert">{err}</p>}
          <button className="primary">{t('forgot.send')}</button>
        </>}
        <button type="button" className="link" onClick={() => { setForgot(''); setErr('') }}>{t('forgot.back')}</button>
      </form>
    </main>
  )
  return (
    <main className="auth">
      <form onSubmit={submit} className="card">
        <div className="inline-head"><Brand /><LangPicker /></div>
        <h1>{state.setupRequired ? t('setup.submit') : t('auth.login')}</h1>
        {state.setupRequired && <p className="muted">{t('setup.sub')}</p>}
        {state.setupRequired && field('token', t('setup.token'))}
        {state.setupRequired && field('name', t('auth.name'))}
        {(state.setupRequired || state.passwordLogin || breakGlass) && <>{field('email', t('auth.email'), 'email')}{field('password', t('auth.password'), 'password')}</>}
        {err && <p className="error" role="alert">{err}</p>}
        {(state.setupRequired || state.passwordLogin || breakGlass) && <button className="primary">{state.setupRequired ? t('setup.submit') : t('auth.login')}</button>}
        {!state.setupRequired && state.sso && <a className="button" href="/api/auth/oidc/start">{t('auth.sso', { name: state.sso.label })}</a>}
        {!state.setupRequired && !state.passwordLogin && !breakGlass && (
          <button type="button" className="link" onClick={() => setBreakGlass(true)}>{t('auth.breakGlass')}</button>
        )}
        {!state.setupRequired && (state.passwordLogin || breakGlass) && (state.forgot
          ? <button type="button" className="link" onClick={() => { setForgot('open'); setErr('') }}>{t('forgot.link')}</button>
          : <p className="muted small">{t('forgot.askAdmin')}</p>)}
      </form>
    </main>
  )
}

// An invite link (new account) or, with `reset`, a password reset link: both set a password and sign in.
export function Invite({ token, onDone, reset = false }: { token: string; onDone: () => void; reset?: boolean }) {
  const [email, setEmail] = useState<string | null>(null)
  const [f, setF] = useState({ name: '', password: '' })
  const path = `/api/auth/${reset ? 'reset' : 'invite'}/${token}`
  useEffect(() => { api('GET', path).then((r) => setEmail(r.email), () => setEmail('')) }, [token])
  if (email === null) return null
  if (!email) return <main className="auth"><div className="card"><p>{t('link.invalid')}</p></div></main>
  return (
    <main className="auth">
      <form className="card" onSubmit={(e) => { e.preventDefault(); api('POST', path, reset ? { password: f.password } : f).then(onDone, (x) => toast(message(x))) }}>
        <h1>{email}</h1>
        {reset ? <p className="muted">{t('reset.sub')}</p>
          : <label>{t('auth.name')}<input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>}
        <label>{t('auth.password')}<input type="password" required minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></label>
        <button className="primary">{reset ? t('auth.setPassword') : t('invite.submit')}</button>
      </form>
    </main>
  )
}
