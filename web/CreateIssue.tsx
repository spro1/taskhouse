import { lazy, Suspense, useEffect, useState } from 'react'
import { api, message, PRIORITIES, type Issue, type Project, type Ref } from './api.ts'
import { Avatar, PriorityIcon, TypeIcon } from './icons.tsx'
import { t } from './i18n.ts'
import { Select } from './Select.tsx'
import { Modal } from './Modal.tsx'
import { nav, ProjectBadge, toast } from './App.tsx'

// The rich-text editor is a separate chunk; the create dialog loads it when opened.
const Editor = lazy(() => import('./Editor.tsx').then((m) => ({ default: m.Editor })))

export function CreateIssue({ projects, current, onClose }: { projects: Project[]; current?: string; onClose: () => void }) {
  const last = (() => { try { return localStorage.getItem('th:lastProject') } catch { return null } })()
  const pick = [current, last].find((k) => projects.some((p) => p.key === k)) ?? projects[0]?.key ?? ''
  const [pkey, setPkey] = useState(pick)
  const [project, setProject] = useState<Project>()
  const [users, setUsers] = useState<Ref[]>([])
  const [f, setF] = useState({ type: '', title: '', assignee: '', priority: 2 })
  const [doc, setDoc] = useState<any>(null)
  const [again, setAgain] = useState(false)
  const [round, setRound] = useState(0)
  const [busy, setBusy] = useState(false)
  useEffect(() => { api<Ref[]>('GET', '/api/users').then(setUsers, (e) => toast(message(e))) }, [])
  useEffect(() => {
    if (!pkey) return
    let stale = false // a slower answer for the project picked before must not win
    api<Project>('GET', `/api/projects/${pkey}`).then((p) => {
      if (stale) return
      setProject(p)
      const types = p.types.filter((x) => x.level < 2)
      setF((v) => ({ ...v, type: types.some((x) => String(x.id) === v.type) ? v.type : String((types.find((x) => x.level === 1) ?? types[0])?.id ?? '') }))
    }, (e) => toast(message(e)))
    return () => { stale = true }
  }, [pkey])
  if (!projects.length) return (
    <Modal title={t('create.title')} onClose={onClose} onSubmit={onClose} foot={<button className="primary">{t('common.cancel')}</button>}>
      <p>{t('create.noProject')}</p>
    </Modal>
  )
  const submit = async () => {
    if (!f.title.trim() || busy) return
    setBusy(true)
    try {
      const body: Record<string, unknown> = { title: f.title, type: Number(f.type), priority: f.priority }
      if (f.assignee) body.assignee = Number(f.assignee)
      if (doc?.content?.some((n: any) => n.content?.length)) body.doc = doc
      const r = await api<Issue>('POST', `/api/projects/${pkey}/issues`, body)
      try { localStorage.setItem('th:lastProject', pkey) } catch {}
      toast(t('create.done', { key: r.key }), { label: t('create.view'), run: () => nav(`/browse/${r.key}`) })
      if (!again) return onClose()
      setF({ ...f, title: '' }); setDoc(null); setRound(round + 1)
    } catch (e) { toast(message(e)) } finally { setBusy(false) }
  }
  return (
    <Modal title={t('create.title')} onClose={onClose} onSubmit={submit} foot={<>
      <label className="check"><input type="checkbox" checked={again} onChange={(e) => setAgain(e.target.checked)} />{t('create.another')}</label>
      <button type="button" onClick={onClose}>{t('common.cancel')}</button>
      <button className="primary" disabled={busy || !f.title.trim()}>{t('common.create')}</button>
    </>}>
      <div className="two">
        <label>{t('create.project')}
          <Select label={t('create.project')} value={pkey} onChange={setPkey} options={projects.map((p) => ({ value: p.key, label: p.name, hint: p.key, icon: <ProjectBadge p={p} /> }))} />
        </label>
        <label>{t('field.type')}
          <Select label={t('field.type')} value={f.type} onChange={(v) => setF({ ...f, type: v })}
            options={(project?.types ?? []).filter((x) => x.level < 2).map((x) => ({ value: String(x.id), label: x.name, icon: <TypeIcon type={x} /> }))} />
        </label>
      </div>
      <label>{t('create.summary')}
        <input autoFocus required maxLength={255} value={f.title} key={round} onChange={(e) => setF({ ...f, title: e.target.value })} />
      </label>
      <label>{t('field.description')}
        <Suspense fallback={null}><Editor key={`${pkey}${round}`} bare onChange={setDoc} placeholder={t('field.description')} onSubmit={submit} /></Suspense>
      </label>
      <div className="two">
        <label>{t('field.assignee')}
          <Select label={t('field.assignee')} value={f.assignee} onChange={(v) => setF({ ...f, assignee: v })}
            options={[{ value: '', label: t('board.unassigned'), icon: <Avatar user={null} size="sm" /> }, ...users.map((u) => ({ value: String(u.id), label: u.name, icon: <Avatar user={u} size="sm" /> }))]} />
        </label>
        <label>{t('field.priority')}
          <Select label={t('field.priority')} value={f.priority} onChange={(v) => setF({ ...f, priority: v })}
            options={PRIORITIES.map((x, i) => ({ value: i, label: x, icon: <PriorityIcon priority={i} label={x} /> }))} />
        </label>
      </div>
    </Modal>
  )
}
