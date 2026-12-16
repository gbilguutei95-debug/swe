import { useEffect, useMemo, useState } from 'react'
import { Search, ShieldCheck, Wallet } from 'lucide-react'
import { getUsers, updateUser } from '../lib/admin'
import { Modal, Flash, fmt, fmtDate } from './shared'

export default function Users({ me }) {
  const [users, setUsers] = useState(null)
  const [q, setQ] = useState('')
  const [msg, setMsg] = useState({ text: '', error: false })
  const [wallet, setWallet] = useState(null)
  const [delta, setDelta] = useState('')

  const load = () => getUsers().then(setUsers).catch(e => { setUsers([]); setMsg({ text: e.message, error: true }) })
  useEffect(() => { load() }, [])

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    return (users || []).filter(u => !t || (u.email || '').toLowerCase().includes(t) || (u.display_name || '').toLowerCase().includes(t))
  }, [users, q])

  async function act(fn, ok) {
    setMsg({ text: '', error: false })
    try { await fn(); await load(); setMsg({ text: ok, error: false }); setWallet(null); setDelta('') }
    catch (e) { setMsg({ text: e.message, error: true }) }
  }

  const toggleRole = (u) => {
    const next = u.role === 'admin' ? 'customer' : 'admin'
    if (confirm(`${u.email || 'Хэрэглэгч'}-ийг "${next === 'admin' ? 'Админ' : 'Хэрэглэгч'}" болгох уу?`)) act(() => updateUser(u.id, { role: next }), 'Эрх шинэчлэгдлээ.')
  }

  return (
    <section className="panel">
      <div className="stock-header">
        <h3>Хэрэглэгчид ({shown.length})</h3>
        <label className="search compact"><Search size={15} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Имэйл хайх..." /></label>
      </div>
      <Flash msg={msg} />
      {!users ? <div className="state">Ачаалж байна...</div> : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Имэйл</th><th>Эрх</th><th>Үлдэгдэл</th><th>Trade URL</th><th>Бүртгүүлсэн</th><th>Үйлдэл</th></tr></thead>
            <tbody>
              {shown.map(u => (
                <tr key={u.id}>
                  <td><b>{u.email || u.display_name || u.id.slice(0, 8)}</b></td>
                  <td><span className={`badge ${u.role === 'admin' ? 'completed' : 'pending'}`}>{u.role === 'admin' ? 'Админ' : 'Хэрэглэгч'}</span></td>
                  <td>{fmt(u.balance_mnt)}</td>
                  <td>{u.trade_url ? '✓' : <span className="muted-note">—</span>}</td>
                  <td>{fmtDate(u.created_at)}</td>
                  <td>
                    <div className="row-actions">
                      <button className="btn small" onClick={() => setWallet(u)}><Wallet size={13} /> Данс</button>
                      {u.id !== me?.id && <button className="btn small" onClick={() => toggleRole(u)}><ShieldCheck size={13} /> {u.role === 'admin' ? 'Админ хасах' : 'Админ болгох'}</button>}
                    </div>
                  </td>
                </tr>
              ))}
              {!shown.length && <tr><td colSpan="6" className="empty-cell">Хэрэглэгч олдсонгүй.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      {wallet && (
        <Modal title="Дансны үлдэгдэл тохируулах" onClose={() => { setWallet(null); setDelta('') }}>
          <p className="modal-sub">{wallet.email} · одоогийн үлдэгдэл <b>{fmt(wallet.balance_mnt)}</b></p>
          <form className="admin-form" onSubmit={e => { e.preventDefault(); const d = Math.round(Number(delta)); if (!d) return; act(() => updateUser(wallet.id, { balanceDelta: d }), 'Дансны үлдэгдэл шинэчлэгдлээ.') }}>
            <label>Нэмэх (+) эсвэл хасах (−) дүн, ₮<input type="number" step="1" required autoFocus value={delta} onChange={e => setDelta(e.target.value)} placeholder="+50000 эсвэл -10000" /></label>
            <button className="btn primary">Хадгалах</button>
          </form>
        </Modal>
      )}
    </section>
  )
}
