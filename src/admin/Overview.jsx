import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Wallet, ShoppingBag, Clock, Boxes, AlertTriangle } from 'lucide-react'
import { getAllProducts, getAdminOrders, getPendingTradeCount } from '../lib/admin'
import { STATUS_LABEL } from '../components/Profile'
import { fmt, fmtDate, REVENUE_STATUSES } from './shared'

export default function Overview() {
  const [orders, setOrders] = useState(null)
  const [products, setProducts] = useState([])
  const [err, setErr] = useState('')
  const [trade, setTrade] = useState({ sell: 0, withdraw: 0 })

  useEffect(() => { getPendingTradeCount().then(setTrade) }, [])

  useEffect(() => {
    Promise.all([getAdminOrders(), getAllProducts()])
      .then(([o, p]) => { setOrders(o); setProducts(p) })
      .catch(e => { setErr(e.message); setOrders([]) })
  }, [])

  if (!orders) return <div className="state">Ачаалж байна...</div>

  const revenue = orders.filter(o => REVENUE_STATUSES.includes(o.status)).reduce((s, o) => s + Number(o.total_mnt), 0)
  const pending = orders.filter(o => o.status === 'pending').length
  const units = products.filter(p => p.is_active).reduce((s, p) => s + (Number(p.stock) || 0), 0)
  const low = products.filter(p => p.is_active && p.stock <= 2).sort((a, b) => a.stock - b.stock).slice(0, 6)
  const today = new Date().toDateString()
  const todayCount = orders.filter(o => new Date(o.created_at).toDateString() === today).length

  return (
    <>
      {err && <p className="error">{err}</p>}
      <div className="kpis">
        <div className="kpi"><Wallet size={18} /><small>Баталгаажсан орлого</small><b>{fmt(revenue)}</b></div>
        <div className="kpi"><ShoppingBag size={18} /><small>Нийт захиалга</small><b>{orders.length}</b><em>өнөөдөр +{todayCount}</em></div>
        <div className="kpi warn"><Clock size={18} /><small>Төлбөр хүлээгдэж буй</small><b>{pending}</b>{pending > 0 && <Link to="/admin/orders">Харах →</Link>}</div>
        <div className="kpi warn"><Clock size={18} /><small>Зарах / татах хүсэлт</small><b>{trade.sell + trade.withdraw}</b>{trade.sell + trade.withdraw > 0 && <Link to="/admin/trades">Харах →</Link>}</div>
        <div className="kpi"><Boxes size={18} /><small>Сток дахь skin</small><b>{units} ш</b><em>{products.filter(p => p.is_active).length} төрөл</em></div>
      </div>

      <div className="admin-two">
        <section className="panel">
          <div className="panel-head"><h3>Сүүлийн захиалгууд</h3><Link to="/admin/orders">Бүгдийг үзэх →</Link></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>ID</th><th>Хэрэглэгч</th><th>Төлөв</th><th>Дүн</th><th>Огноо</th></tr></thead>
              <tbody>
                {orders.slice(0, 6).map(o => (
                  <tr key={o.id}>
                    <td className="mono">#{o.id.slice(0, 8)}</td>
                    <td>{o.customer?.email || '—'}</td>
                    <td><span className={`badge ${o.status}`}>{STATUS_LABEL[o.status]}</span></td>
                    <td>{fmt(o.total_mnt)}</td>
                    <td>{fmtDate(o.created_at)}</td>
                  </tr>
                ))}
                {!orders.length && <tr><td colSpan="5" className="empty-cell">Одоогоор захиалга байхгүй.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head"><h3><AlertTriangle size={15} /> Сток бага</h3><Link to="/admin/products">Бараа →</Link></div>
          {low.length ? <ul className="low-list">{low.map(p => <li key={p.id}><span>{p.name}</span><b className={p.stock === 0 ? 'zero' : ''}>{p.stock === 0 ? 'Дууссан' : `${p.stock} ш`}</b></li>)}</ul>
            : <p className="muted-note">Бүх бараа хангалттай нөөцтэй байна.</p>}
        </section>
      </div>
    </>
  )
}
