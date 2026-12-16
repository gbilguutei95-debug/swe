import { useEffect } from 'react'
import { X } from 'lucide-react'

export const fmt = (n) => Number(n || 0).toLocaleString('mn-MN') + ' ₮'
export const fmtDate = (d) => new Date(d).toLocaleString('mn-MN', { dateStyle: 'short', timeStyle: 'short' })
export const REVENUE_STATUSES = ['paid', 'processing', 'completed']
export const METHOD_LABEL = { qpay: 'QPay', card: 'Карт', balance: 'Хэтэвч' }

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className={`modal admin-modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()}>
        <button className="modal-close" aria-label="Хаах" onClick={onClose}><X size={18} /></button>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  )
}

export function Flash({ msg }) {
  if (!msg?.text) return null
  return <p className={msg.error ? 'error' : 'form-message'} role="status">{msg.text}</p>
}
