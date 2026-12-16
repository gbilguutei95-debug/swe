import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { PackageOpen, Download, BadgeDollarSign, AlertTriangle, Loader2, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { getUserProfile } from '../lib/data'
import { getMyInventory, requestWithdraw, requestSellback, buybackQuote, BUYBACK_PERCENT } from '../lib/trade'
import { Tag, FUL_LABEL, FUL_KIND, money, dateShort } from './tradeUi'

const FILTERS = [['all', 'Бүгд'], ['owned', 'Надад'], ['pending', 'Хүлээгдэж буй'], ['done', 'Түүх']]
const PENDING = ['withdraw_requested', 'sell_pending']
const DONE = ['withdrawn', 'sold_back']

export default function Inventory({ user, onBalance }) {
  const [items, setItems] = useState(null)
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const [filter, setFilter] = useState('all')
  const [tradeUrl, setTradeUrl] = useState(undefined)
  const [confirm, setConfirm] = useState(null) // { item, action: 'withdraw' | 'sell' }
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    getMyInventory().then(setItems).catch(e => { setErr(e.message); setItems([]) })
  }, [])

  useEffect(() => {
    if (!supabase || !user) return
    load()
    getUserProfile(user.id).then(p => setTradeUrl(p?.trade_url || null)).catch(() => setTradeUrl(null))
    onBalance?.()
  }, [user, load]) // eslint-disable-line react-hooks/exhaustive-deps

  const shown = useMemo(() => (items || []).filter(i =>
    filter === 'all' || (filter === 'owned' && i.fulfillment === 'owned') ||
    (filter === 'pending' && PENDING.includes(i.fulfillment)) || (filter === 'done' && DONE.includes(i.fulfillment))), [items, filter])
  const count = (id) => (items || []).filter(i => id === 'all' || (id === 'owned' && i.fulfillment === 'owned') ||
    (id === 'pending' && PENDING.includes(i.fulfillment)) || (id === 'done' && DONE.includes(i.fulfillment))).length

  async function run() {
    const { item, action } = confirm
    setBusy(true); setErr(''); setMsg('')
    try {
      if (action === 'withdraw') { await requestWithdraw(item.id); setMsg(`"${item.product_name}" — Steam руу татах хүсэлт илгээгдлээ. Админ trade offer илгээнэ.`) }
      else { await requestSellback(item.id); setMsg(`"${item.product_name}" — зарах хүсэлт илгээгдлээ. Админ баталгаажуулмагц мөнгө дансанд орно.`) }
      setConfirm(null); load()
    } catch (e) { setErr(e.message); setConfirm(null) } finally { setBusy(false) }
  }

  if (!supabase) return <main className="container narrow"><div className="state">Demo горимд «Миний skin» ажиллахгүй (Supabase холбогдоогүй).</div></main>
  if (!user) return <main className="container narrow"><div className="state">Миний skin харахын тулд <Link to="/auth">нэвтэрнэ үү →</Link></div></main>

  return (
    <main className="container">
      <div className="page-heading">
        <span className="eyebrow">YOUR COLLECTION</span>
        <h1>Миний skin</h1>
        <p className="page-sub">Манайхаас авсан skin-ээ Steam руугаа <b>татаж авах</b> эсвэл сайтад <b>буцааж зарж</b> мөнгөө дансандаа авч өөр, илүү үнэтэй skin-д (upgrade) ашиглах боломжтой.</p>
      </div>

      {tradeUrl === null && (
        <div className="notice warn"><AlertTriangle size={16} /> Steam руу татахын тулд <Link to="/profile">профайл дээрээ Trade URL-аа оруулна уу</Link>.</div>
      )}
      {msg && <p className="form-message" role="status">{msg}</p>}
      {err && <p className="error" role="alert">{err}</p>}

      <div className="filters compact tabs-row">
        {FILTERS.map(([id, l]) => <button key={id} type="button" className={filter === id ? 'active' : ''} onClick={() => setFilter(id)}>{l} <i>{items ? count(id) : ''}</i></button>)}
      </div>

      {!items ? <div className="state"><Loader2 className="spin" size={18} /> Ачаалж байна...</div>
        : !shown.length ? (
          <div className="state empty-state"><PackageOpen size={34} />
            <p>{items.length ? 'Энэ ангилалд skin алга.' : 'Та манайхаас skin худалдан аваагүй байна.'}</p>
            {!items.length && <Link className="btn primary" to="/">Skin үзэх</Link>}
          </div>
        ) : (
          <div className="inv-grid">
            {shown.map(it => {
              const p = it.products || {}
              const owned = it.fulfillment === 'owned'
              return (
                <article key={it.id} className="product-card inv-card" data-rarity={(p.rarity || '').toUpperCase()}>
                  <div className={`product-art ${p.image_url ? 'green' : 'purple'}`}>
                    {p.image_url ? <img src={p.image_url} alt={it.product_name} /> : <span>✦</span>}
                    <small>{p.rarity || 'CS2 ITEM'}</small>
                  </div>
                  <div className="product-info">
                    <div className="product-category">{p.category || 'SKIN'} · {dateShort(it.orders.created_at)}</div>
                    <h3>{it.product_name}{it.quantity > 1 ? ` × ${it.quantity}` : ''}</h3>
                    <div className="wear">{p.wear || '—'}</div>
                    <div className="inv-price"><span>Авсан үнэ</span><b>{money(it.unit_price_mnt * it.quantity)}</b></div>
                    <Tag kind={FUL_KIND[it.fulfillment]}>{FUL_LABEL[it.fulfillment]}</Tag>
                    {owned && (
                      <div className="inv-actions">
                        <button className="btn small" onClick={() => setConfirm({ item: it, action: 'withdraw' })}><Download size={14} /> Steam руу татах</button>
                        <button className="btn small primary" onClick={() => setConfirm({ item: it, action: 'sell' })}><BadgeDollarSign size={14} /> Зарах · {money(buybackQuote(it))}</button>
                      </div>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        )}

      {confirm && (
        <div className="modal-backdrop" onClick={() => !busy && setConfirm(null)}>
          <div className="modal" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
            <button className="modal-close" aria-label="Хаах" onClick={() => setConfirm(null)}><X size={18} /></button>
            <h2>{confirm.action === 'withdraw' ? 'Steam руу татах' : 'Сайтад буцааж зарах'}</h2>
            <p className="modal-sub">{confirm.item.product_name}{confirm.item.quantity > 1 ? ` × ${confirm.item.quantity}` : ''}</p>
            {confirm.action === 'withdraw' ? (
              <div className="modal-warn">Админ таны Trade URL руу trade offer илгээнэ. Хүсэлт илгээснээр энэ skin-ийг дахин зарах боломжгүй болно.</div>
            ) : (
              <>
                <div className="modal-receipt">
                  <div><span>Авсан үнэ</span><b>{money(confirm.item.unit_price_mnt * confirm.item.quantity)}</b></div>
                  <div><span>Буцаан авах хувь</span><b>{BUYBACK_PERCENT}%</b></div>
                  <div className="total"><span>Урьдчилсан үнэ</span><strong>{money(buybackQuote(confirm.item))}</strong></div>
                </div>
                <div className="modal-warn">Админ шалгаж баталгаажуулсны дараа мөнгө таны дансанд орж, skin сайтын зах зээлд гарна. Дүнг админ өөрчилж болно.</div>
              </>
            )}
            <div className="modal-actions">
              <button className="btn primary" disabled={busy} onClick={run}>{busy ? 'Илгээж байна...' : 'Баталгаажуулах'}</button>
              <button className="btn" disabled={busy} onClick={() => setConfirm(null)}>Болих</button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
