import type { FormEvent, ReactNode } from 'react'
import { Icon } from './icons.tsx'
import { t } from './i18n.ts'

export function Modal({ title, onClose, children, foot, onSubmit }: { title: string; onClose: () => void; children: ReactNode; foot: ReactNode; onSubmit: (e: FormEvent) => void }) {
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <form className="modal" role="dialog" aria-modal="true" aria-label={title} onSubmit={(e) => { e.preventDefault(); onSubmit(e) }}>
        <div className="modal-head"><h2>{title}</h2><button type="button" className="ghost icon sm" aria-label={t('common.cancel')} onClick={onClose}><Icon name="x" /></button></div>
        <div className="modal-body">{children}</div>
        <div className="modal-foot">{foot}</div>
      </form>
    </div>
  )
}
