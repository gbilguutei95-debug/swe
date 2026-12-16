import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'

// Дүнг хуучнаас шинэ рүү "гүйлгэж" харуулна (дансны үлдэгдэл шууд өөрчлөгдсөнийг мэдрүүлнэ)
function useCountUp(from, to, ms = 900) {
  const [v, setV] = useState(from)
  useEffect(() => {
    if (from === to || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setV(to); return }
    let raf, t0
    const tick = (t) => {
      t0 ??= t
      const k = Math.min(1, (t - t0) / ms)
      setV(Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))))
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [from, to, ms])
  return v
}

/** Амжилттай болсон үйлдлийн pop-up. rows: [[шошго, утга]], balance: { from, to } */
export default function SuccessPopup({ title, subtitle, rows = [], balance, actions, onClose }) {
  const closeRef = useRef(null)
  const shown = useCountUp(balance?.from ?? 0, balance?.to ?? 0)

  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev }
  }, [onClose])

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal success-pop" role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()}>
        <button ref={closeRef} className="modal-close" aria-label="Хаах" onClick={onClose}><X size={18} /></button>
        <svg className="check-anim" viewBox="0 0 52 52" aria-hidden="true">
          <circle cx="26" cy="26" r="24" />
          <path d="M14 27l8 8 16-17" />
        </svg>
        <h2>{title}</h2>
        {subtitle && <p className="modal-sub">{subtitle}</p>}
        {rows.length > 0 && (
          <div className="modal-receipt">
            {rows.map(([k, v, cls]) => <div key={k} className={cls || ''}><span>{k}</span><b>{v}</b></div>)}
          </div>
        )}
        {balance && (
          <div className="balance-reveal">
            <span>Дансны шинэ үлдэгдэл</span>
            <strong>{Number(shown).toLocaleString('mn-MN')} ₮</strong>
          </div>
        )}
        <div className="modal-actions">
          {actions}
          <button className="btn" onClick={onClose}>Хаах</button>
        </div>
      </div>
    </div>
  )
}
