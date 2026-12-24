import { useEffect, useState, type ReactNode } from 'react'
import { logoUrl, useBranding } from './branding.ts'
import { api, PRIORITIES, type Issue } from './api.ts'
import { Avatar, PriorityIcon, TypeIcon } from './icons.tsx'
import { applyTheme, theme as currentTheme, type Theme } from './theme.ts'
import { lang, setLang, t, type Lang } from './i18n.ts'
import { Invite, MustChangePassword, SignIn } from './Auth.tsx'
import { Shell } from './Shell.tsx'

export type Me = { id: number; name: string; email: string; isAdmin: boolean; locale: Lang | null; theme: Theme | null; mustChangePassword: boolean; pagehouseUrl: string | null }

export const nav = (to: string) => {
  history.pushState(null, '', to)
  dispatchEvent(new PopStateEvent('popstate'))
}
export const Link = ({ to, children, className, title }: { to: string; children: ReactNode; className?: string; title?: string }) => (
  <a href={to} className={className} title={title} onClick={(e) => { if (!e.metaKey && !e.ctrlKey) { e.preventDefault(); nav(to) } }}>{children}</a>
)
function usePath() {
  const [path, setPath] = useState(location.pathname)
  useEffect(() => {
    const f = () => setPath(location.pathname)
    addEventListener('popstate', f)
    return () => removeEventListener('popstate', f)
  }, [])
  return path
}

// One line at the bottom for errors and confirmations, optionally with one action (e.g. open what was just created).
type ToastAction = { label: string; run: () => void }
let showToast: (s: string, action?: ToastAction) => void = () => {}
export const toast = (s: string, action?: ToastAction) => showToast(s, action)
function Toast() {
  const [msg, setMsg] = useState<{ text: string; action?: ToastAction } | null>(null)
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>
    showToast = (text, action) => { setMsg({ text, action }); clearTimeout(t); t = setTimeout(() => setMsg(null), action ? 6000 : 4000) }
  }, [])
  if (!msg) return null
  return (
    <div className="toast" role="status">
      {msg.text}
      {msg.action && <button className="toast-action" onClick={() => { msg.action!.run(); setMsg(null) }}>{msg.action.label}</button>}
    </div>
  )
}

export function Logo() {
  const b = useBranding()
  return <>{b.logo ? <img className="logo img" src={logoUrl(b.logo)} alt="" /> : <span className="logo">T</span>}{b.name || 'Taskhouse'}</>
}
export const Brand = () => <span className="brand"><Logo /></span>
// A project's colour comes from its id, the same everywhere it's shown.
const PROJECT_COLORS = ['#2f6feb', '#6b5cf0', '#0d9488', '#d6409f', '#f76b15', '#30a46c', '#e5484d', '#8d6e63']
export const ProjectBadge = ({ p, lg }: { p: { id: number; key: string; name: string }; lg?: boolean }) => (
  <span className={`project-badge ${lg ? 'lg' : ''}`} style={{ background: PROJECT_COLORS[p.id % PROJECT_COLORS.length] }} aria-hidden="true">{p.name.slice(0, 1).toUpperCase()}</span>
)

export function App() {
  const path = usePath()
  const [me, setMe] = useState<Me | null | undefined>(undefined)
  const load = () => api<Me>('GET', '/api/me').then((m) => {
    // The account's language follows it to every device (switching reloads the app).
    if (m.locale && m.locale !== lang) return setLang(m.locale)
    // The theme follows the account too (as in Pagehouse); this browser's copy only avoids a flash at load.
    if (m.theme && m.theme !== currentTheme) applyTheme(m.theme)
    setMe(m)
  }, () => setMe(null))
  useEffect(() => { load() }, [])
  const invite = path.match(/^\/invite\/([\w-]+)$/)?.[1]
  if (invite) return <><Invite token={invite} onDone={() => { load(); nav('/') }} /><Toast /></>
  const reset = path.match(/^\/reset\/([\w-]+)$/)?.[1]
  if (reset) return <><Invite token={reset} reset onDone={() => { load(); nav('/') }} /><Toast /></>
  if (me === undefined) return null
  if (me === null) return <><SignIn onDone={load} /><Toast /></>
  if (me.mustChangePassword) return <><MustChangePassword me={me} onDone={load} /><Toast /></>
  return <><Shell me={me} path={path} /><Toast /></>
}

export function IssueList({ issues }: { issues: Issue[] }) {
  if (!issues.length) return <p className="muted">{t('common.none')}</p>
  return (
    <ul className="list boxed grid-rows short">
      {issues.map((i) => (
        <li key={i.id}>
          <TypeIcon type={i.type} />
          <span className="key">{i.key}</span>
          <span className="title-cell"><Link to={`/browse/${i.key}`} title={i.title}>{i.title}</Link></span>
          <span><span className={`lozenge c${i.status.category}`}>{i.status.name}</span></span>
          <PriorityIcon priority={i.priority} label={PRIORITIES[i.priority]} />
          <Avatar user={i.assignee} />
        </li>
      ))}
    </ul>
  )
}
