import { useEffect, useMemo, useState } from 'react'
import { Search, Copy, Check } from 'lucide-react'
import { getAdminOrders, setOrderStatus } from '../lib/admin'
import { STATUS_LABEL } from '../components/Profile'
import { Modal, Flash, fmt, fmtDate, METHOD_LABEL } from './shared'

const FILTERS = [['all', 'Бүгд'], ['pending', 'Хүлээгдэж буй'], ['paid', 'Төлөгдсөн'], ['processing', 'Боловсруулж буй'], ['completed', 'Дууссан'], ['cancelled', 'Цуцлагдсан']]

// Одоогийн төлвөөс шилжих боломжтой дараагийн төлвүүд
const NEXT = {
  pending: [['paid', 'Төлбөр баталгаажуулах', 'primary'], ['cancelled', 'Цуцлах', 'danger']],
  paid: [['processing', 'Боловсруулж эхлэх', 'primary'], ['completed', 'Дуусгах'], ['refunded', 'Буцаах', 'danger'], ['cancelled', 'Цуцлах', 'danger']],
  processing: [['completed', 'Дуусгах (илгээсэн)', 'primary'], ['refunded', 'Буцаах', 'danger'], ['cancelled', 'Цуцлах', 'danger']],
  completed: [['refunded', 'Буцаах', 'danger']],
  cancelled: [], refunded: [],
}

export default function Orders() {
  const [orders, setOrders] = useState(null)
  const [filter, setFilter] = useState('all')
  const [q, setQ] = useState('')
  const [openId, setOpenId] = useState(null)
  const [msg, setMsg] = useState({ text: '', error: false })
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)

  const load = () => getAdminOrders().then(setOrders).catch(e => { setOrders([]); setMsg({ text: e.message, error: true }) })
  useEffect(() => { load() }, [])

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    return (orders || []).filter(o =>
      (filter === 'all' || o.status === filter || (filter === 'cancelled' && o.status === 'refunded')) &&
      (!t || o.id.toLowerCase().includes(t) || (o.customer?.email || '').toLowerCase().includes(t)))
  }, [orders, filter, q])

  const open = (orders || []).find(o => o.id === openId)

  async function change(o, status) {
    if (['cancelled', 'refunded'].includes(status) && !confirm(`Захиалга #${o.id.slice(0, 8)}-г "${STATUS_LABEL[status]}" болгох уу? Сток буцаан нэмэгдэнэ.`)) return
    setBusy(true); setMsg({ text: '', error: false })
    try { await setOrderStatus(o.id, status); await load(); setMsg({ text: `Төлөв "${STATUS_LABEL[status]}" боллоо.`, error: false }) }
    catch (e) { setMsg({ text: e.message, error: true }) } finally { setBusy(false) }
  }

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* ignore */ }
  }

  const counts = (id) => id === 'all' ? orders?.length : (orders || []).filter(o => o.status === id || (id === 'cancelled' && o.status === 'refunded')).length

  return (
    <section className="panel">
      <div className="stock-header">
        <h3>Захиалгууд ({shown.length})</h3>
        <div className="stock-controls">
          <label className="search compact"><Search size={15} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="ID эсвэл имэйл..." /></label>
        </div>
      </div>
      <div className="filters compact tabs-row">
        {FILTERS.map(([id, l]) => <button key={id} type="button" className={filter === id ? 'active' : ''} onClick={() => setFilter(id)}>{l} <i>{counts(id) ?? ''}</i></button>)}
      </div>
      <Flash msg={msg} />
      {!orders ? <div className="state">Ачаалж байна...</div> : (
        <div className="table-wrap">
          <table className="clickable">
            <thead><tr><th>ID</th><th>Хэрэглэгч</th><th>Төлбөр</th><th>Төлөв</th><th>Дүн</th><th>Огноо</th></tr></thead>
            <tbody>
              {shown.map(o => (
                <tr key={o.id} onClick={() => setOpenId(o.id)}>
                  <td className="mono">#{o.id.slice(0, 8)}</td>
                  <td>{o.customer?.email || '—'}</td>
                  <td>{METHOD_LABEL[o.payment_method] || o.payment_method}{o.promo_code ? ` · ${o.promo_code}` : ''}</td>
                  <td><span className={`badge ${o.status}`}>{STATUS_LABEL[o.status] || o.status}</span></td>
                  <td>{fmt(o.total_mnt)}</td>
                  <td>{fmtDate(o.created_at)}</td>
                </tr>
              ))}
              {!shown.length && <tr><td colSpan="6" className="empty-cell">Захиалга олдсонгүй.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {open && (
        <Modal title={`Захиалга #${open.id.slice(0, 8)}`} onClose={() => setOpenId(null)} wide>
          <div className="detail-grid">
            <div><small>Төлөв</small><span className={`badge ${open.status}`}>{STATUS_LABEL[open.status]}</span></div>
            <div><small>Огноо</small><b>{fmtDate(open.created_at)}</b></div>
            <div><small>Хэрэглэгч</small><b>{open.customer?.email || '—'}</b></div>
            <div><small>Төлбөр</small><b>{METHOD_LABEL[open.payment_method] || open.payment_method}</b></div>
          </div>
          <div className="trade-box">
            <small>Steam Trade URL</small>
            {open.trade_url ? <div className="trade-row"><code>{open.trade_url}</code><button className="icon-btn" onClick={() => copy(open.trade_url)} title="Хуулах">{copied ? <Check size={14} /> : <Copy size={14} />}</button></div>
              : <span className="warn-text">Хэрэглэгч Trade URL оруулаагүй байна.</span>}
          </div>
          <ul className="detail-items">
            {open.order_items?.map(it => <li key={it.id}><span>{it.product_name} × {it.quantity}</span><b>{fmt(it.unit_price_mnt * it.quantity)}</b></li>)}
            {open.discount_mnt > 0 && <li className="disc"><span>Хөнгөлөлт {open.promo_code ? `(${open.promo_code})` : ''}</span><b>-{fmt(open.discount_mnt)}</b></li>}
            <li className="sum"><span>Нийт</span><strong>{fmt(open.total_mnt)}</strong></li>
          </ul>
          <Flash msg={msg} />
          <div className="status-actions">
            {(NEXT[open.status] || []).map(([s, label, kind]) => <button key={s} disabled={busy} className={`btn small ${kind || ''}`} onClick={() => change(open, s)}>{label}</button>)}
            {!(NEXT[open.status] || []).length && <small className="muted-note">Энэ захиалгын төлөвийг өөрчлөх боломжгүй.</small>}
          </div>
        </Modal>
      )}
    </section>
  )
}
