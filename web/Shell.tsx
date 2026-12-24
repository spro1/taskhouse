// The signed-in app: sidebar, routing between pages, and the overlays opened from the sidebar.
import { lazy, Suspense, useEffect, useState } from 'react'
import { api, ApiError, message, type Issue, type Project } from './api.ts'
import { Avatar, Icon, TypeIcon } from './icons.tsx'
import { applyTheme, theme as currentTheme, type Theme } from './theme.ts'
import { t, type Key } from './i18n.ts'
import { Select } from './Select.tsx'
import { Board, Backlog } from './Board.tsx'
// The issue screen carries the rich-text editor; it loads when first opened.
const IssueView = lazy(() => import('./Issue.tsx').then((m) => ({ default: m.IssueView })))
import { MySettings, Settings } from './Settings.tsx'
import { Search } from './Search.tsx'
import { Admin } from './Admin.tsx'
import { Modal } from './Modal.tsx'
import { CreateIssue } from './CreateIssue.tsx'
import { IssueList, Link, Logo, nav, ProjectBadge, toast, type Me } from './App.tsx'

// Typing in a field must never trigger a single-key shortcut.
const typing = (e: KeyboardEvent) => {
  const el = e.target as HTMLElement
  return el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)
}

export function Shell({ me, path }: { me: Me; path: string }) {
  const [quick, setQuick] = useState(false)
  const [unread, setUnread] = useState(0)
  const [showNotes, setShowNotes] = useState(false)
  const [creating, setCreating] = useState(false)
  const [newProject, setNewProject] = useState(false)
  const [projects, setProjects] = useState<Project[]>()
  const loadProjects = () => api<Project[]>('GET', '/api/projects').then(setProjects, () => {})
  useEffect(() => { loadProjects() }, [])
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); setQuick(true) }
      else if (e.key === 'c' && !e.metaKey && !e.ctrlKey && !e.altKey && !typing(e) && !document.querySelector('.overlay')) { e.preventDefault(); setCreating(true) }
    }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [])
  // shortcut: the unread count polls every 30 s (live updates are per project); a per-user channel would make it instant.
  useEffect(() => {
    const f = () => api<any[]>('GET', '/api/notifications?unread=1').then((n) => setUnread(n.length), () => {})
    f()
    const t = setInterval(f, 30_000)
    return () => clearInterval(t)
  }, [path])
  const m = path.match(/^\/p\/([A-Z0-9]+)(?:\/(\w+))?/)
  const browse = path.match(/^\/browse\/([A-Z0-9]+-\d+)$/)?.[1]
  const current = m?.[1] ?? browse?.split('-')[0]
  return (
    <div className="layout">
      <Sidebar me={me} path={path} tab={m ? m[2] ?? 'board' : ''} projects={projects ?? []} current={current} unread={unread}
        onCreate={() => setCreating(true)} onQuick={() => setQuick(true)} onNotes={() => setShowNotes(true)} onNewProject={() => setNewProject(true)} />
      <main>
        <div className="page">
          <Suspense fallback={null}>
            {path === '/me' ? <MySettings me={me} /> : path.startsWith('/admin') ? <Admin me={me} tab={(['people', 'sso', 'audit', 'branding'] as const).find((k) => path === `/admin/${k}`) ?? 'overview'} /> : path === '/search' ? <Search />
              : browse ? <IssueView issueKey={browse} me={me} /> : m ? <ProjectPage pkey={m[1]} tab={m[2] ?? 'board'} me={me} />
              : <Home me={me} projects={projects} onNewProject={() => setNewProject(true)} />}
          </Suspense>
        </div>
      </main>
      {showNotes && <Notifications onClose={() => { setShowNotes(false); setUnread(0) }} />}
      {quick && <QuickSearch onClose={() => setQuick(false)} />}
      {creating && <CreateIssue projects={(projects ?? []).filter((p) => p.level >= 2)} current={current} onClose={() => setCreating(false)} />}
      {newProject && <NewProject onClose={() => setNewProject(false)} onDone={(key) => { setNewProject(false); loadProjects(); nav(`/p/${key}`) }} />}
    </div>
  )
}

function Sidebar(p: { me: Me; path: string; tab: string; projects: Project[]; current?: string; unread: number
  onCreate: () => void; onQuick: () => void; onNotes: () => void; onNewProject: () => void }) {
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform)
  const [photo, setPhoto] = useState(0)
  useEffect(() => {
    const on = () => setPhoto(Date.now())
    addEventListener('th:avatar', on)
    return () => removeEventListener('th:avatar', on)
  }, [])
  return (
    <nav className="sidebar" aria-label={t('nav.label')}>
      <div className="sidebar-top">
        <Link to="/" className="brand"><Logo /></Link>
        <button className="ghost icon bell" title={t('nav.notifications')} aria-label={t('nav.notifications')} onClick={p.onNotes}>
          <Icon name="bell" />{p.unread ? <span className="badge">{p.unread}</span> : null}
        </button>
      </div>
      <button className="primary create-btn" onClick={p.onCreate}><Icon name="plus" /> {t('nav.create')}<kbd>C</kbd></button>
      <button className="nav-item search-trigger" onClick={p.onQuick}>
        <Icon name="search" /><span className="grow ellipsis">{t('nav.quick')}</span><kbd>{isMac ? '⌘K' : 'Ctrl K'}</kbd>
      </button>
      <Link to="/" className={`nav-item ${p.path === '/' ? 'on' : ''}`}><Icon name="home" /> {t('nav.home')}</Link>
      <Link to="/search" className={`nav-item ${p.path === '/search' ? 'on' : ''}`}><Icon name="filter" /> {t('nav.search')}</Link>
      {/* set when Pagehouse shares this install's accounts */}
      {p.me.pagehouseUrl && <a href={p.me.pagehouseUrl} className="nav-item"><Icon name="link" /> Pagehouse</a>}

      <div className="tree-head">
        <span>{t('home.projects')}</span>
        <button className="ghost icon sm" title={t('project.create')} aria-label={t('project.create')} onClick={p.onNewProject}><Icon name="plus" size={14} /></button>
      </div>
      {p.projects.map((x) => (
        <div key={x.id}>
          <Link to={`/p/${x.key}`} className={`nav-item ${x.key === p.current ? 'current' : ''}`} title={`${x.name} (${x.key})`}>
            <ProjectBadge p={x} /><span className="grow ellipsis">{x.name}</span>
          </Link>
          {x.key === p.current && (
            <>
              <Link to={`/p/${x.key}`} className={`nav-item sub ${p.tab === 'board' ? 'on' : ''}`}><Icon name="board" /> {t('project.board')}</Link>
              <Link to={`/p/${x.key}/backlog`} className={`nav-item sub ${p.tab === 'backlog' ? 'on' : ''}`}><Icon name="backlog" /> {t('project.backlog')}</Link>
              {x.level >= 4 && <Link to={`/p/${x.key}/settings`} className={`nav-item sub ${p.tab === 'settings' ? 'on' : ''}`}><Icon name="settings" /> {t('project.settings')}</Link>}
            </>
          )}
        </div>
      ))}
      {!p.projects.length && <p className="muted small" style={{ padding: '4px 10px' }}>{t('home.noProjects')}</p>}

      <div className="sidebar-foot">
        {p.me.isAdmin && <Link to="/admin" className={`nav-item ${p.path.startsWith('/admin') ? 'on' : ''}`}><Icon name="settings" /> {t('nav.admin')}</Link>}
        <div className="me">
          <Avatar key={photo} user={p.me} />
          <Link to="/me" className="me-name" title={t('me.title')}>{p.me.name}</Link>
          <ThemeButton />
          <button className="ghost icon" title={t('nav.logout')} aria-label={t('nav.logout')}
            onClick={() => api('POST', '/api/auth/logout').then((r) => location.assign(r.redirect ?? '/'))}><Icon name="logout" /></button>
        </div>
      </div>
    </nav>
  )
}

function ThemeButton() {
  const [th, setTh] = useState<Theme>(currentTheme)
  const next: Theme = th === 'system' ? 'light' : th === 'light' ? 'dark' : 'system'
  const label = t('theme.toggle', { mode: t(`theme.${th}`) })
  return (
    <button className="ghost icon" title={label} aria-label={label} onClick={() => { applyTheme(next); setTh(next); api('PATCH', '/api/me', { theme: next }).catch(() => {}) }}>
      <Icon name={th === 'system' ? 'monitor' : th === 'light' ? 'sun' : 'moon'} />
    </button>
  )
}

function NewProject({ onClose, onDone }: { onClose: () => void; onDone: (key: string) => void }) {
  const [f, setF] = useState({ key: '', name: '', visibility: 'private' })
  return (
    <Modal title={t('project.create')} onClose={onClose} onSubmit={() => api('POST', '/api/projects', f).then(() => onDone(f.key), (x) => toast(message(x)))}
      foot={<><button type="button" onClick={onClose}>{t('common.cancel')}</button><button className="primary">{t('common.create')}</button></>}>
      <label>{t('auth.name')}<input autoFocus required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
      <label>{t('home.key')}
        <input required pattern="[A-Za-z][A-Za-z0-9]{1,9}" value={f.key} onChange={(e) => setF({ ...f, key: e.target.value.toUpperCase() })} />
        <span className="hint">{t('project.keyHint')}</span>
      </label>
      <label>{t('settings.visibility')}
        <Select label={t('settings.visibility')} value={f.visibility} onChange={(v) => setF({ ...f, visibility: v })}
          options={(['private', 'view', 'edit'] as const).map((v) => ({ value: v, label: t(`vis.${v}`) }))} />
      </label>
    </Modal>
  )
}

function Home({ me, projects, onNewProject }: { me: Me; projects?: Project[]; onNewProject: () => void }) {
  const [mine, setMine] = useState<Issue[]>()
  useEffect(() => {
    api('POST', '/api/search', { query: { and: [{ field: 'assignee', value: 'me' }, { field: 'statusCategory', op: '!=', value: 'done' }] }, sort: ['priority asc', 'updated desc'] })
      .then((r) => setMine(r.issues), (e) => toast(message(e)))
  }, [])
  return (
    <>
      <div className="page-head"><h1>{t('nav.home')}</h1><button onClick={onNewProject}><Icon name="plus" /> {t('project.create')}</button></div>
      <h4>{t('home.projects')}</h4>
      {projects?.length === 0 && <p className="muted">{t('home.noProjects')}</p>}
      {projects && projects.length > 0 && (
        <table className="results projects">
          <thead><tr><th>{t('auth.name')}</th><th>{t('col.key')}</th><th>{t('settings.visibility')}</th><th>{t('home.myRole')}</th><th></th></tr></thead>
          <tbody>
            {projects.map((p) => (
              <tr key={p.id}>
                <td><Link to={`/p/${p.key}`} className="project-name"><ProjectBadge p={p} /> {p.name}</Link></td>
                <td className="key">{p.key}</td>
                <td className="muted">{t(`vis.${p.visibility}` as Key)}</td>
                <td className="muted">{t(`role.${p.role}` as Key)}</td>
                <td className="links"><Link to={`/p/${p.key}`}>{t('project.board')}</Link><Link to={`/p/${p.key}/backlog`}>{t('project.backlog')}</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <h4>{t('home.mine', { name: me.name })}</h4>
      {mine && <IssueList issues={mine} />}
    </>
  )
}

function ProjectPage({ pkey, tab, me }: { pkey: string; tab: string; me: Me }) {
  const [project, setProject] = useState<Project | null>()
  // The issue open in the side panel; kept in the URL (?issue=KEY) so it survives a reload and can be shared.
  const [peek, setPeek] = useState(() => new URLSearchParams(location.search).get('issue') ?? undefined)
  const open = (key?: string) => {
    setPeek(key)
    history.replaceState(null, '', key ? `${location.pathname}?issue=${key}` : location.pathname)
  }
  const load = () => api<Project>('GET', `/api/projects/${pkey}`).then(setProject, (e) => setProject(e instanceof ApiError && e.status === 404 ? null : undefined))
  useEffect(() => { load() }, [pkey])
  useEffect(() => {
    if (!peek) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !typing(e) && !document.querySelector('.overlay') && open(undefined)
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [peek])
  if (project === null) return <p>{t('project.notFound')}</p>
  if (!project) return null
  return (
    <div className={peek && tab !== 'settings' ? 'with-panel' : ''}>
      <div className="crumbs"><Link to="/">{t('home.projects')}</Link><i>/</i><span>{project.name}</span></div>
      <div className="page-head">
        <h1>{tab === 'backlog' ? t('project.backlog') : tab === 'settings' ? t('project.settings') : t('project.board')}</h1>
      </div>
      {tab === 'backlog' ? <Backlog project={project} reload={load} onOpen={open} selected={peek} />
        : tab === 'settings' ? <Settings project={project} reload={load} me={me} />
        : <Board project={project} me={me} onOpen={open} selected={peek} />}
      {peek && tab !== 'settings' && (
        <aside className="issue-panel" aria-label={peek}>
          <div className="panel-bar">
            <Link to={`/browse/${peek}`} className="button sm"><Icon name="chevron" size={14} /> {t('panel.open')}</Link>
            <span className="grow" />
            <button className="ghost icon sm" aria-label={t('panel.close')} title={`${t('panel.close')} (Esc)`} onClick={() => open(undefined)}><Icon name="x" /></button>
          </div>
          <Suspense fallback={null}><IssueView key={peek} issueKey={peek} me={me} panel /></Suspense>
        </aside>
      )}
    </div>
  )
}

function QuickSearch({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<Issue[]>([])
  useEffect(() => {
    if (!q.trim()) return setHits([])
    let stale = false // an answer for an earlier query must not replace a newer one
    const t = setTimeout(() => api('GET', `/api/quick?q=${encodeURIComponent(q)}`).then((r) => stale || setHits(r.issues), () => {}), 150)
    return () => { stale = true; clearTimeout(t) }
  }, [q])
  const go = (key: string) => { onClose(); nav(`/browse/${key}`) }
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="quick" role="dialog" aria-label={t('nav.quick')}>
        <input autoFocus placeholder={t('quick.placeholder')} aria-label={t('nav.quick')} value={q} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') onClose(); if (e.key === 'Enter' && hits[0]) go(hits[0].key) }} />
        <ul className="list">
          {hits.map((i) => (
            <li key={i.id}>
              <TypeIcon type={i.type} /><span className="key">{i.key}</span>
              <a href={`/browse/${i.key}`} onClick={(e) => { e.preventDefault(); go(i.key) }}>{i.title}</a>
              <span className={`lozenge c${i.status.category}`}>{i.status.name}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

function Notifications({ onClose }: { onClose: () => void }) {
  const [list, setList] = useState<any[]>([])
  useEffect(() => { api<any[]>('GET', '/api/notifications').then(setList, (e) => toast(message(e))); api('POST', '/api/notifications/read', {}).catch(() => {}) }, [])
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="notes" role="dialog" aria-label={t('nav.notifications')}>
        <h2>{t('nav.notifications')}</h2>
        {!list.length && <p className="muted" style={{ padding: '0 8px' }}>{t('notes.none')}</p>}
        {list.map((n) => (
          <a key={n.id} href={`/browse/${n.data.key}`} className={n.readAt ? '' : 'unread'} onClick={(e) => { e.preventDefault(); onClose(); nav(`/browse/${n.data.key}`) }}>
            {t(`notes.${n.kind}` as Key, { actor: n.actor?.name ?? t('common.system'), key: n.data.key })}
            <div className="muted small">{n.data.title}{n.data.text ? ` — ${n.data.text}` : ''}</div>
          </a>
        ))}
      </div>
    </div>
  )
}
