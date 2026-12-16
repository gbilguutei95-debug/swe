import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Send, Loader2, ClipboardCheck, BadgeCheck, Wallet, Undo2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { createSellRequest, getMySellRequests, cancelSellRequest, CATEGORIES, WEARS } from '../lib/trade'
import { Tag, REQ_LABEL, REQ_KIND, money, dateShort } from './tradeUi'

const EMPTY = { name: '', category: 'Буу', wear: 'Factory New', float: '', price: '', image_url: '', link: '' }

export default function Sell({ user, balance, onBalance }) {
  const [f, setF] = useState(EMPTY)
  const [reqs, setReqs] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const set = (k) => (e) => setF(o => ({ ...o, [k]: e.target.value }))

  const load = useCallback(() => getMySellRequests().then(setReqs).catch(e => { setErr(e.message); setReqs([]) }), [])
  useEffect(() => { if (supabase && user) { load(); onBalance?.() } }, [user, load]) // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(e) {
    e.preventDefault()
    setErr(''); setMsg('')
    if (!f.name.trim()) return setErr('Skin-ийн нэрийг оруулна уу.')
    if (!(Number(f.price) >= 1000)) return setErr('Үнэ хамгийн багадаа 1,000 ₮ байна.')
    setBusy(true)
    try {
      await createSellRequest(f)
      setMsg('Хүсэлт илгээгдлээ. Админ шалгаж баталгаажуулмагц мөнгө таны дансанд орно.')
      setF(EMPTY); load()
    } catch (e2) { setErr(e2.message) } finally { setBusy(false) }
  }

  async function cancel(r) {
    if (!confirm(`"${r.name}" хүсэлтийг цуцлах уу?`)) return
    setErr(''); setMsg('')
    try { await cancelSellRequest(r.id); load() } catch (e) { setErr(e.message) }
  }

  if (!supabase) return <main className="container narrow"><div className="state">Demo горимд «Skin зарах» ажиллахгүй (Supabase холбогдоогүй).</div></main>
  if (!user) return <main className="container narrow"><div className="state">Skin зарахын тулд <Link to="/auth">нэвтэрнэ үү →</Link></div></main>

  return (
    <main className="container">
      <div className="page-heading">
        <span className="eyebrow">SELL TO US</span>
        <h1>Skin зарах</h1>
        <p className="page-sub">Өөрийн CS2 skin-ээ манайд зарж, төгрөгөө шууд дансандаа аваарай. Дансны үлдэгдлээр сайтаас дурын skin авч, <b>upgrade</b> хийх боломжтой.</p>
      </div>

      <div className="sell-steps">
        <div><ClipboardCheck size={20} /><b>1. Хүсэлт илгээх</b><span>Skin-ийн мэдээлэл, хүсэх үнээ оруулна.</span></div>
        <div><BadgeCheck size={20} /><b>2. Админ шалгана</b><span>Skin-ийг шалгаж, үнийг баталгаажуулна.</span></div>
        <div><Wallet size={20} /><b>3. Мөнгө дансанд</b><span>Батлагдмагц дүн дансанд орно, skin зах зээлд гарна.</span></div>
      </div>

      <div className="sell-layout">
        <form className="form-card" onSubmit={submit}>
          <h3 className="card-title">Шинэ хүсэлт</h3>
          <label>Skin-ийн нэр
            <input value={f.name} onChange={set('name')} placeholder="Жишээ: AK-47 | Redline" maxLength={120} required />
          </label>
          <div className="two-col">
            <label>Төрөл
              <select value={f.category} onChange={set('category')}>{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select>
            </label>
            <label>Төлөв (wear)
              <select value={f.wear} onChange={set('wear')}>{WEARS.map(w => <option key={w}>{w}</option>)}</select>
            </label>
          </div>
          <div className="two-col">
            <label>Float (заавал биш)
              <input type="number" min="0" max="1" step="0.000001" value={f.float} onChange={set('float')} placeholder="0.0630" />
            </label>
            <label>Хүсэх үнэ (₮)
              <input type="number" min="1000" step="100" value={f.price} onChange={set('price')} placeholder="250000" required />
            </label>
          </div>
          <label>Зургийн холбоос (заавал биш)
            <input type="url" value={f.image_url} onChange={set('image_url')} placeholder="https://..." />
          </label>
          <label>Steam inspect / market холбоос (заавал биш)
            <input type="url" value={f.link} onChange={set('link')} placeholder="https://steamcommunity.com/..." />
          </label>
          {err && <p className="error" role="alert">{err}</p>}
          {msg && <p className="form-message" role="status">{msg}</p>}
          <button className="btn primary full" type="submit" disabled={busy}>
            {busy ? <><Loader2 className="spin" size={15} /> Илгээж байна...</> : <><Send size={15} /> Хүсэлт илгээх</>}
          </button>
          <small className="muted-note">Одоогийн үлдэгдэл: <b>{money(balance)}</b></small>
        </form>

        <section className="panel">
          <div className="panel-head"><h3>Миний хүсэлтүүд</h3></div>
          {!reqs ? <div className="state"><Loader2 className="spin" size={16} /> Ачаалж байна...</div>
            : !reqs.length ? <p className="muted-note">Хүсэлт илгээгээгүй байна.</p>
            : (
              <ul className="req-list">
                {reqs.map(r => (
                  <li key={r.id} className="req-row">
                    <div className="req-main">
                      <b>{r.name}{r.quantity > 1 ? ` × ${r.quantity}` : ''}</b>
                      <small>{r.source === 'purchase' ? 'Манайхаас авсан · буцаан зарах' : 'Өөрийн skin'} · {dateShort(r.created_at)}</small>
                      {r.admin_note && <small className="req-note">Админ: {r.admin_note}</small>}
                    </div>
                    <div className="req-side">
                      <Tag kind={REQ_KIND[r.status]}>{REQ_LABEL[r.status]}</Tag>
                      <b>{r.status === 'approved' ? `+${money(r.payout_mnt)}` : money(r.asking_price_mnt)}</b>
                      {r.status === 'pending' && <button className="icon-btn" title="Цуцлах" onClick={() => cancel(r)}><Undo2 size={14} /></button>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
        </section>
      </div>
    </main>
  )
}
