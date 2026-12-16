import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, X, Clock, Wallet, Tag } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { getUserProfile } from '../lib/data'
import QpayPayment from './QpayPayment'

const METHOD = { qpay: 'QPay', card: 'Карт', balance: 'Хэтэвч' }

// Захиалга амжилттай бүртгэгдсэний дараа гарах pop-up
export default function OrderModal({ result, onClose }) {
  const [needsTrade, setNeedsTrade] = useState(false)
  const [qpayPaid, setQpayPaid] = useState(false)
  const closeRef = useRef(null)

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getUser()
      .then(({ data }) => data.user && getUserProfile(data.user.id))
      .then(p => setNeedsTrade(!!p && !p.trade_url))
      .catch(() => {})
  }, [])

  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev }
  }, [onClose])

  if (!result) return null
  const paid = result.status === 'paid' || qpayPaid
  const needsQpay = result.payment_method === 'qpay' && result.status === 'pending' && !result.demo && !qpayPaid

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="order-modal-title" onClick={e => e.stopPropagation()}>
        <button ref={closeRef} className="modal-close" aria-label="Хаах" onClick={onClose}><X size={18} /></button>
        <div className="modal-badge"><CheckCircle2 size={44} /></div>
        <h2 id="order-modal-title">{needsQpay ? 'Захиалга бүртгэгдлээ — QPay-ээр төлнө үү' : paid ? 'Төлбөр амжилттай!' : 'Захиалга амжилттай бүртгэгдлээ!'}</h2>
        <p className="modal-sub">Захиалгын дугаар: <b className="mono">#{String(result.order_id || '').slice(0, 8)}</b></p>

        <div className="modal-receipt">
          <div><span>Төлбөрийн төрөл</span><b>{METHOD[result.payment_method] || 'QPay'}{result.card_last4 ? ` •••• ${result.card_last4}` : ''}</b></div>
          {result.discount_mnt > 0 && <div className="disc"><span><Tag size={12} /> Хөнгөлөлт</span><b>-{Number(result.discount_mnt).toLocaleString('mn-MN')} ₮</b></div>}
          <div className="total"><span>Нийт дүн</span><strong>{Number(result.total_mnt || 0).toLocaleString('mn-MN')} ₮</strong></div>
        </div>

        {needsQpay && <QpayPayment kind="order" id={result.order_id} amount={result.total_mnt} onPaid={() => setQpayPaid(true)} />}
        <div className={`modal-state ${paid ? 'ok' : 'wait'}`}>
          {paid ? <Wallet size={16} /> : <Clock size={16} />}
          {paid ? (qpayPaid ? 'QPay төлбөр баталгаажлаа. Skin тун удахгүй илгээгдэнэ.' : 'Хэтэвчнээс төлөгдлөө. Skin тун удахгүй илгээгдэнэ.') : needsQpay ? 'Төлбөр орох хүртэл захиалга хүлээгдэж буй төлөвт байна. Цонхыг хааж болно — профайлаасаа дараа төлж болно.' : result.demo ? 'Demo горим: Supabase холбогдоогүй тул QPay нэхэмжлэх үүсэхгүй.' : result.payment_method === 'card' ? 'Картын мэдээлэл бүртгэгдлээ. Төлбөр баталгаажсаны дараа захиалгын төлөв шинэчлэгдэнэ.' : 'Төлбөр баталгаажсаны дараа захиалгын төлөв шинэчлэгдэнэ.'}
        </div>

        {needsTrade && <div className="modal-warn">Skin хүлээн авахын тулд профайлдаа <b>Steam Trade URL</b>-аа оруулна уу.</div>}
        <div className="modal-actions">
          {paid && !result.demo && <Link className="btn primary" to="/inventory" onClick={onClose}>Skin-ээ татах / зарах</Link>}
          <Link className={paid && !result.demo ? 'btn' : 'btn primary'} to="/profile" onClick={onClose}>Захиалгаа харах</Link>
          <button className="btn" onClick={onClose}>Хаах</button>
        </div>
      </div>
    </div>
  )
}
