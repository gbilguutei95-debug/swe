import { useEffect, useState } from 'react'
import { Plus, Trash2, Eye, EyeOff } from 'lucide-react'
import { getPromos, savePromo, setPromoActive, deletePromo } from '../lib/admin'
import { Flash, fmt } from './shared'

export default function Promos() {
  const [list, setList] = useState(null)
  const [form, setForm] = useState({ code: '', discount_type: 'percent', discount_value: '' })
  const [msg, setMsg] = useState({ text: '', error: false })
  const load = () => getPromos().then(setList).catch(e => { setList([]); setMsg({ text: e.message, error: true }) })
  useEffect(() => { load() }, [])
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }))

  async function act(fn, ok) {
    setMsg({ text: '', error: false })
    try { await fn(); await load(); if (ok) setMsg({ text: ok, error: false }) } catch (e) { setMsg({ text: e.message, error: true }) }
  }

  function submit(e) {
    e.preventDefault()
    const v = Number(form.discount_value)
    if (form.discount_type === 'percent' && (v < 1 || v > 100)) return setMsg({ text: 'Хувь 1–100 хооронд байна.', error: true })
    act(async () => { await savePromo(form); setForm({ code: '', discount_type: 'percent', discount_value: '' }) }, 'Promo code хадгалагдлаа.')
  }

  return (
    <>
      <section className="panel">
        <div className="panel-head"><h3>Шинэ promo code</h3></div>
        <form className="admin-form promo-form" onSubmit={submit}>
          <label>Код<input required value={form.code} onChange={set('code')} placeholder="SUMMER15" style={{ textTransform: 'uppercase' }} /></label>
          <label>Төрөл<select value={form.discount_type} onChange={set('discount_type')}><option value="percent">Хувь (%)</option><option value="flat">Тогтмол дүн (₮)</option></select></label>
          <label>Хэмжээ<input required type="number" min="1" step="1" value={form.discount_value} onChange={set('discount_value')} placeholder={form.discount_type === 'percent' ? '10' : '5000'} /></label>
          <button className="btn primary"><Plus size={16} /> Нэмэх</button>
        </form>
        <Flash msg={msg} />
      </section>
      <section className="panel">
        <div className="panel-head"><h3>Promo кодууд</h3></div>
        {!list ? <div className="state">Ачаалж байна...</div> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Код</th><th>Хөнгөлөлт</th><th>Төлөв</th><th>Үйлдэл</th></tr></thead>
              <tbody>
                {list.map(p => (
                  <tr key={p.code} className={p.is_active ? '' : 'inactive'}>
                    <td><b className="mono">{p.code}</b></td>
                    <td>{p.discount_type === 'percent' ? `${p.discount_value}%` : fmt(p.discount_value)}</td>
                    <td>{p.is_active ? 'Идэвхтэй' : 'Идэвхгүй'}</td>
                    <td><div className="row-actions">
                      <button className="icon-btn" title="Идэвхжүүлэх/унтраах" onClick={() => act(() => setPromoActive(p.code, !p.is_active))}>{p.is_active ? <EyeOff size={14} /> : <Eye size={14} />}</button>
                      <button className="icon-btn danger" title="Устгах" onClick={() => confirm(`${p.code} устгах уу?`) && act(() => deletePromo(p.code), 'Устгагдлаа.')}><Trash2 size={14} /></button>
                    </div></td>
                  </tr>
                ))}
                {!list.length && <tr><td colSpan="4" className="empty-cell">Promo code байхгүй.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  )
}
