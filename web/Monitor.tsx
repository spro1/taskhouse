// Admin → Overview, laid out as Pagehouse's: server health (refreshed every 15 s), storage, backups, usage and projects.
import { useEffect, useState } from 'react'
import { api } from './api.ts'
import { Link } from './App.tsx'
import { t } from './i18n.ts'

export function bytes(n: number) {
  if (n < 1024) return `${n} B`
  const u = ['KB', 'MB', 'GB', 'TB']
  let i = -1
  do { n /= 1024; i++ } while (n >= 1024 && i < u.length - 1)
  return `${n.toFixed(n < 10 ? 1 : 0)} ${u[i]}`
}
const duration = (s: number) => (s < 3600 ? t('mon.minutes', { n: Math.floor(s / 60) }) : s < 86400 ? t('mon.hours', { n: Math.floor(s / 3600) }) : t('mon.days', { n: Math.floor(s / 86400) }))

type Health = {
  db: { latencyMs: number; connections: number; waiting: number }
  process: { uptimeSeconds: number; rssBytes: number; heapUsedBytes: number; loopDelayP99Ms: number }
  recent: { minutes: number; requests: number; serverErrors: number; slow: number; errors: { at: string; method: string; path: string; message: string }[] }
  live: { connections: number }
  jobs: { pending: number; retrying: number; failed24h: number }
  mail: { enabled: boolean; backlog: number; failed: number }
  backup: { lastAt: string | null; overdue: boolean } | null
}

export function Monitor() {
  const [h, setH] = useState<Health>()
  const [s, setS] = useState<any>()
  const load = () => { api<Health>('GET', '/api/admin/health').then(setH, () => {}); api('GET', '/api/admin/stats').then(setS, () => {}) }
  useEffect(() => {
    load()
    const timer = setInterval(() => api<Health>('GET', '/api/admin/health').then(setH, () => {}), 15_000)
    return () => clearInterval(timer)
  }, [])
  if (!h || !s) return null
  const st = s.storage
  const used = st.dbBytes + st.fileBytes
  const cap = st.limitBytes ?? (st.disk ? used + st.disk.free : used)
  const maxDay = Math.max(1, ...s.activity.map((a: any) => Math.max(a.created, a.resolved)))
  const c = s.counts
  return (
    <div className="monitor">
      <HealthBox h={h} />

      <section>
        <div className="box-head">
          <h3>{t('mon.storage')}</h3>
          <button className="ghost" onClick={load}>{t('mon.refresh')}</button>
        </div>
        <div className="usage-line">
          <b>{t('mon.used', { used: bytes(used) })}</b>
          <span className="muted">{st.limitBytes ? t('mon.ofLimit', { limit: bytes(st.limitBytes) }) : t('mon.noLimit')}</span>
        </div>
        <div className="meter" role="meter" aria-valuenow={cap ? Math.round((used / cap) * 100) : 0} aria-valuemin={0} aria-valuemax={100}>
          <span className="seg db" style={{ width: `${cap ? (st.dbBytes / cap) * 100 : 0}%` }} />
          <span className="seg files" style={{ width: `${cap ? (st.fileBytes / cap) * 100 : 0}%` }} />
        </div>
        <div className="legend">
          <span><i className="dot db" /> {t('mon.db')} {bytes(st.dbBytes)}</span>
          <span><i className="dot files" /> {t('mon.files')} {bytes(st.fileBytes)}</span>
          {st.disk && <span className="muted">{t('mon.disk', { free: bytes(st.disk.free), total: bytes(st.disk.total) })}</span>}
        </div>
        {st.fileBytesBeforeDedup > st.fileBytes && <p className="muted small">{t('mon.dedup', { saved: bytes(st.fileBytesBeforeDedup - st.fileBytes) })}</p>}
      </section>

      <div className="grid-2">
        <section>
          <h3>{t('mon.backups')}</h3>
          {!s.backups ? <p className="muted small">{t('mon.backups.none')}</p> : (
            <>
              <p className={h.backup?.overdue ? 'error' : ''}>{s.backups.lastAutoAt ? t('mon.backups.last', { at: new Date(s.backups.lastAutoAt).toLocaleString() }) : t('mon.backups.never')}</p>
              <p className="muted small">{t('mon.backups.count', { n: s.backups.count, hours: s.backupIntervalHours })}</p>
              {h.backup?.overdue && <p className="error small">{t('mon.p.backup')}</p>}
            </>
          )}
        </section>
        <section>
          <h3>{t('mon.system')}</h3>
          <p>Taskhouse {s.system.version} <span className="muted small">· {t('mon.uptime', { t: duration(s.system.uptimeSeconds) })}</span></p>
          <p className="muted small">Node {s.system.node} · PostgreSQL {s.system.postgres}</p>
        </section>
      </div>

      <section>
        <h3>{t('mon.usage')}</h3>
        <div className="stats">
          {([
            [t('mon.c.users'), c.activeUsers, t('mon.c.usersNote', { admins: c.admins, disabled: c.disabledUsers })],
            [t('mon.c.active'), c.activePeople30d],
            [t('mon.c.projects'), c.projects, t('mon.c.sprints', { n: c.activeSprints })],
            [t('mon.c.open'), c.openIssues, t('mon.c.done', { n: c.doneIssues })],
            [t('mon.c.comments'), c.comments], [t('mon.c.attachments'), c.attachments], [t('mon.c.tokens'), c.apiTokens],
          ] as [string, number, string?][]).map(([label, n, note]) => (
            <div key={label} className="stat" title={note}><b>{Number(n).toLocaleString()}</b><span>{label}</span></div>
          ))}
        </div>
        <h3 className="sub">{t('mon.activity')}</h3>
        <div className="bars" role="img" aria-label={t('mon.activity')}>
          {s.activity.map((a: any) => (
            <div key={a.day} className="bar" title={t('mon.activityDay', { day: a.day, created: a.created, resolved: a.resolved })}>
              <div className="pair">
                <span className="made" style={{ height: `${(a.created / maxDay) * 100}%` }} />
                <span className="fixed" style={{ height: `${(a.resolved / maxDay) * 100}%` }} />
              </div>
              <small>{a.day.slice(8)}</small>
            </div>
          ))}
        </div>
        <div className="legend"><span><i className="dot db" /> {t('mon.created')}</span><span><i className="dot ok" /> {t('mon.resolved')}</span></div>
      </section>

      <section>
        <h3>{t('home.projects')}</h3>
        <div className="table-scroll">
          <table className="grid">
            <thead><tr><th>{t('auth.name')}</th><th>{t('mon.open')}</th><th>{t('mon.doneCol')}</th><th>{t('mon.lastUpdate')}</th></tr></thead>
            <tbody>
              {s.projects.map((p: any) => (
                <tr key={p.id}><td><Link to={`/p/${p.key}`}>{p.name}</Link> <span className="muted small">{p.key}</span></td><td>{p.open}</td><td>{p.done}</td>
                  <td className="muted">{p.lastUpdate ? new Date(p.lastUpdate).toLocaleString() : '—'}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {s.largestFiles.length > 0 && (
        <section>
          <h3>{t('mon.largest')}</h3>
          <div className="table-scroll">
            <table className="grid">
              <tbody>
                {s.largestFiles.map((f: any) => <tr key={f.id}><td className="ellipsis" style={{ maxWidth: 360 }}>{f.name}</td><td><Link to={`/browse/${f.issue}`}>{f.issue}</Link></td><td>{bytes(f.size)}</td></tr>)}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}

/** This instance's health, as in Pagehouse: problems first, then the numbers behind them. */
function HealthBox({ h }: { h: Health }) {
  const problems = [
    h.recent.serverErrors > 0 && t('mon.p.errors', { n: h.recent.serverErrors }),
    h.jobs.failed24h > 0 && t('mon.p.webhooks', { n: h.jobs.failed24h }),
    h.mail.backlog > 0 && t('mon.p.mail', { n: h.mail.backlog }),
    h.backup?.overdue && t('mon.p.backup'),
    h.db.waiting > 0 && t('mon.p.pool', { n: h.db.waiting }),
  ].filter(Boolean) as string[]
  const tile = (label: string, value: string, bad = false, note?: string) => (
    <div className={`health-tile${bad ? ' bad' : ''}`} title={note}><span className="muted small">{label}</span><b>{value}</b></div>
  )
  return (
    <section className="health">
      <div className="box-head">
        <h3>{t('health.title')}</h3>
        <span className={`tag ${problems.length ? 'warn-tag' : ''}`}>{problems.length ? t('health.issues', { n: problems.length }) : t('mon.allGood')}</span>
      </div>
      {problems.length > 0 && <ul className="health-problems">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
      <div className="health-grid">
        {tile(t('mon.dbLatency'), `${h.db.latencyMs} ms`, h.db.latencyMs > 200, t('mon.pool', { n: h.db.connections, w: h.db.waiting }))}
        {tile(t('mon.memory'), bytes(h.process.rssBytes))}
        {tile(t('health.loop'), `${h.process.loopDelayP99Ms} ms`, h.process.loopDelayP99Ms > 200)}
        {tile(t('health.requests', { m: h.recent.minutes }), h.recent.requests.toLocaleString())}
        {tile(t('mon.serverErrors'), String(h.recent.serverErrors), h.recent.serverErrors > 0)}
        {tile(t('mon.slow'), String(h.recent.slow))}
        {tile(t('mon.live'), String(h.live.connections))}
        {tile(t('health.backlog'), `${h.mail.enabled ? h.mail.backlog : t('mon.off')} / ${h.jobs.pending}`, h.mail.backlog + h.jobs.failed24h > 0)}
      </div>
      <p className="muted small">{t('health.note', { up: duration(h.process.uptimeSeconds) })}</p>
      {h.recent.errors.length > 0 && (
        <details>
          <summary className="small">{t('health.recentErrors', { n: h.recent.errors.length })}</summary>
          <ul className="health-errors">
            {h.recent.errors.map((e, i) => <li key={i}><span className="muted">{new Date(e.at).toLocaleTimeString()}</span> <code>{e.method} {e.path}</code> {e.message}</li>)}
          </ul>
        </details>
      )}
    </section>
  )
}
