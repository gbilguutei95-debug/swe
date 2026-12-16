import { useEffect, useMemo, useState } from 'react'
import { getMonthlyReport } from '../lib/admin'
import { fmt } from './shared'

const MN = ['1-р сар', '2-р сар', '3-р сар', '4-р сар', '5-р сар', '6-р сар', '7-р сар', '8-р сар', '9-р сар', '10-р сар', '11-р сар', '12-р сар']
const label = (d) => { const [y, m] = d.split('-'); return `${y} · ${MN[Number(m) - 1]}` }

export default function Report() {
  const [months, setMonths] = useState(12)
  const [rows, setRows] = useState(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    setRows(null)
    getMonthlyReport(months).then(setRows).catch(e => { setErr(e.message); setRows([]) })
  }, [months])

  const total = useMemo(() => (rows || []).reduce((t, r) => ({
    sold: t.sold + Number(r.sold_items), soldMnt: t.soldMnt + Number(r.sold_mnt), orders: t.orders + Number(r.sold_orders),
    bought: t.bought + Number(r.bought_items), boughtMnt: t.boughtMnt + Number(r.bought_mnt),
  }), { sold: 0, soldMnt: 0, orders: 0, bought: 0, boughtMnt: 0 }), [rows])
  const max = Math.max(1, ...(rows || []).map(r => Math.max(Number(r.sold_items), Number(r.bought_items))))

  return (
    <>
      <div className="kpis">
        <div className="kpi"><small>Зарагдсан skin ({months} сар)</small><b>{total.sold} ш</b><em>{total.orders} захиалга</em></div>
        <div className="kpi"><small>Борлуулалтын орлого</small><b>{fmt(total.soldMnt)}</b></div>
        <div className="kpi"><small>Хэрэглэгчээс авсан skin</small><b>{total.bought} ш</b></div>
        <div className="kpi warn"><small>Хэрэглэгчид олгосон дүн</small><b>{fmt(total.boughtMnt)}</b></div>
      </div>

      <section className="panel">
        <div className="stock-header">
          <h3>Сарын тайлан</h3>
          <div className="filters compact">
            {[6, 12, 24].map(n => <button key={n} type="button" className={months === n ? 'active' : ''} onClick={() => setMonths(n)}>{n} сар</button>)}
          </div>
        </div>
        {err && <p className="error">{err}</p>}
        {!rows ? <div className="state">Ачаалж байна...</div> : (
          <>
            <div className="report-legend"><span><i className="dot sold" /> Зарагдсан skin</span><span><i className="dot bought" /> Хэрэглэгчээс авсан skin</span></div>
            <div className="report-bars">
              {[...rows].reverse().map(r => (
                <div key={r.month} className="rb-col" title={`${label(r.month)}: зарсан ${r.sold_items} · авсан ${r.bought_items}`}>
                  <div className="rb-bars">
                    <span className="bar-sold" style={{ height: `${(Number(r.sold_items) / max) * 100}%` }}><em>{r.sold_items > 0 ? r.sold_items : ''}</em></span>
                    <span className="bar-bought" style={{ height: `${(Number(r.bought_items) / max) * 100}%` }}><em>{r.bought_items > 0 ? r.bought_items : ''}</em></span>
                  </div>
                  <small>{String(new Date(r.month).getMonth() + 1)}-р сар</small>
                </div>
              ))}
            </div>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>Сар</th><th>Зарагдсан (ш)</th><th>Захиалга</th><th>Орлого</th><th>Авсан (ш)</th><th>Өөрийн skin</th><th>Буцаан авалт</th><th>Олгосон дүн</th></tr>
                </thead>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.month}>
                      <td>{label(r.month)}</td>
                      <td><b>{r.sold_items}</b></td><td>{r.sold_orders}</td><td>{fmt(r.sold_mnt)}</td>
                      <td><b>{r.bought_items}</b></td><td>{r.bought_own_items}</td><td>{r.bought_buyback_items}</td><td>{fmt(r.bought_mnt)}</td>
                    </tr>
                  ))}
                  {!rows.length && <tr><td colSpan="8" className="empty-cell">Мэдээлэл алга.</td></tr>}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </>
  )
}
