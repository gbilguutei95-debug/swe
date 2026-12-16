import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import QpayPayment from './QpayPayment'

// Профайлаас төлөгдөөгүй QPay захиалгыг үргэлжлүүлэн төлөх цонх
export default function QpayModal({ orderId, amount, onPaid, onClose }) {
  const closeRef = useRef(null)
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
      <div className="modal" role="dialog" aria-modal="true" aria-label="QPay төлбөр" onClick={e => e.stopPropagation()}>
        <button ref={closeRef} className="modal-close" aria-label="Хаах" onClick={onClose}><X size={18} /></button>
        <h2>QPay-ээр төлөх</h2>
        <p className="modal-sub">Захиалга <b className="mono">#{String(orderId).slice(0, 8)}</b></p>
        <QpayPayment kind="order" id={orderId} amount={amount} onPaid={onPaid} />
        <div className="modal-actions"><button className="btn" onClick={onClose}>Хаах</button></div>
      </div>
    </div>
  )
}
