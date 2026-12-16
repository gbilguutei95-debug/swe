import { useMemo, useState } from 'react'
import { Gamepad2, Loader2, RefreshCw, X, BadgeDollarSign, Search } from 'lucide-react'
import { getSteamInventory, createSellRequest } from '../lib/trade'
import { money } from './tradeUi'

// Профайл дээрх "Миний Steam inventory": ачаалж → skin сонгож → зарах хүсэлт илгээнэ.
export default function SteamInventory({ isSteam }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(null)
  const [price, setPrice] = useState('')
  const [busy, setBusy] = useState(false)
  const [sentIds, setSentIds] = useState([])

  async function load() {
    setLoading(true); setErr(''); setMsg('')
    try { setData(await getSteamInventory()) } catch (e) { setErr(e.message) } finally { setLoading(false) }
  }

  const items = useMemo(() => {
    const s = q.trim().toLowerCase()
    return (data?.items || []).filter(i => !s || i.name.toLowerCase().includes(s))
  }, [data, q])

  function open(it) { setSel(it); setPrice(it.price_mnt ? String(it.price_mnt) : ''); setErr('') }

  async function send() {
    if (!(Number(price) >= 1000)) return setErr('Үнэ хамгийн багадаа 1,000 ₮ байна.')
    setBusy(true); setErr('')
    try {
      await createSellRequest({ name: sel.name, category: sel.category, wear: sel.wear, float: '', image_url: sel.image_url, link: '', price })
      setSentIds(x => [...x, sel.asset_id])
      setMsg(`«${sel.name}» зарах хүсэлт илгээгдлээ. Админ баталгаажуулмагц мөнгө дансанд орно.`)
      setSel(null)
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  return (
    <section className="pf-card steam-inv">
      <div className="pf-card-head">
        <h2><Gamepad2 size={17} /> Миний Steam inventory</h2>
        {data && <button className="btn small" onClick={load} disabled={loading}><RefreshCw size={13} /> Шинэчлэх</button>}
      </div>
      {!isSteam && <div className="pf-warn">Steam inventory харахын тулд <b>Steam-ээр нэвтэрсэн</b> байх ёстой.</div>}
      {isSteam && !data && (
        <>
          <p className="pf-sub">CS2 skin-үүдээ ачаалж, зарах хүсэлт илгээнэ. Steam inventory <b>Public</b> байх ёстой.</p>
          <button className="btn primary" onClick={load} disabled={loading}>
            {loading ? <><Loader2 size={15} className="spin" /> Ачаалж байна...</> : 'Inventory ачаалах'}
          </button>
        </>
      )}
      {err && !sel && <div className="pf-warn" role="alert">{err}</div>}
      {msg && <div className="inv-ok" role="status">{msg}</div>}

      {data && (
        <>
          <div className="si-meta">
            <span>1 USD ≈ <b>{Math.round(data.rate).toLocaleString('mn-MN')} ₮</b></span>
            <span>Үнэ = ханшаар хөрвүүлсэн + <b>{money(data.markup)}</b></span>
            <label className="si-search"><Search size={14} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Хайх..." /></label>
          </div>
          {!data.priced && <div className="pf-warn">Зах зээлийн үнэ түр авч чадсангүй. Үнээ өөрөө оруулна уу.</div>}
          {items.length === 0 && <div className="state">Зарж болох skin олдсонгүй.</div>}
          <div className="si-grid">
            {items.map(it => (
              <article key={it.asset_id} className="si-card">
                <div className="si-img">{it.image_url ? <img src={it.image_url} alt={it.name} loading="lazy" /> : <span>✦</span>}</div>
                <h4>{it.name}</h4>
                <div className="si-price">{it.price_mnt ? money(it.price_mnt) : 'Үнэ олдсонгүй'}{it.price_usd ? <small> · ${it.price_usd.toFixed(2)}</small> : null}</div>
                {sentIds.includes(it.asset_id)
                  ? <button className="btn small" disabled>Илгээсэн</button>
                  : <button className="btn small primary" disabled={!it.tradable} onClick={() => open(it)} title={it.tradable ? '' : 'Trade-lock байна'}>
                      <BadgeDollarSign size={14} /> {it.tradable ? 'Зарах' : 'Түгжээтэй'}
                    </button>}
              </article>
            ))}
          </div>
        </>
      )}

      {sel && (
        <div className="modal-backdrop" onClick={() => !busy && setSel(null)}>
          <div className="modal" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
            <button className="modal-close" aria-label="Хаах" onClick={() => setSel(null)}><X size={18} /></button>
            <h2>Skin зарах</h2>
            <p className="modal-sub">{sel.name}</p>
            <div className="modal-receipt">
              <div><span>Зах зээлийн үнэ (хөрвүүлсэн)</span><b>{sel.base_mnt ? money(sel.base_mnt) : '—'}</b></div>
              <div><span>Нэмэгдэл</span><b>{money(data.markup)}</b></div>
            </div>
            <label>Хүссэн үнэ (₮)<input type="number" min="1000" value={price} onChange={e => setPrice(e.target.value)} /></label>
            {err && <div className="pf-warn" role="alert">{err}</div>}
            <div className="modal-warn">Хүсэлт илгээсний дараа админ шалгаж, skin-ийг хүлээн авсан үед мөнгө таны дансанд орно. Дүнг админ өөрчилж болно.</div>
            <div className="modal-actions">
              <button className="btn primary" disabled={busy} onClick={send}>{busy ? 'Илгээж байна...' : 'Хүсэлт илгээх'}</button>
              <button className="btn" disabled={busy} onClick={() => setSel(null)}>Болих</button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}