import { useEffect, useMemo, useState } from 'react'
import { Copy, Check, ExternalLink } from 'lucide-react'
import { getSellRequests, decideSellRequest, getWithdrawRequests, markWithdrawn } from '../lib/admin'
import { Modal, Flash, fmt, fmtDate } from './shared'
import { Tag, REQ_LABEL, REQ_KIND } from '../components/tradeUi'

const FILTERS = [['pending', 'Хүлээгдэж буй'], ['approved', 'Батлагдсан'], ['rejected', 'Татгалзсан'], ['all', 'Бүгд']]

export default function Trades() {
  const [view, setView] = useState('sell') // sell | withdraw
  const [reqs, setReqs] = useState(null)
  const [wd, setWd] = useState(null)
  const [filter, setFilter] = useState('pending')
  const [openId, setOpenId] = useState(null)
  const [payout, setPayout] = useState('')
  const [listPrice, setListPrice] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState('')
  const [msg, setMsg] = useState({ text: '', error: false })

  const load = () => {
    getSellRequests().then(setReqs).catch(e => { setReqs([]); setMsg({ text: e.message, error: true }) })
    getWithdrawRequests().then(setWd).catch(e => { setWd([]); setMsg({ text: e.message, error: true }) })
  }
  useEffect(() => { load() }, [])

  const shown = useMemo(() => (reqs || []).filter(r => filter === 'all' || r.status === filter), [reqs, filter])
  const open = (reqs || []).find(r => r.id === openId)
  const cnt = (id) => id === 'all' ? reqs?.length : (reqs || []).filter(r => r.status === id).length
  const pendingWd = (wd || []).filter(w => w.fulfillment === 'withdraw_requested').length

  function openReq(r) {
    setOpenId(r.id); setPayout(String(r.asking_price_mnt)); setListPrice(String(Math.round(r.asking_price_mnt * 1.15))); setNote(''); setMsg({ text: '', error: false })
  }

  async function decide(approve) {
    if (!approve && !confirm('Хүсэлтээс татгалзах уу?')) return
    setBusy(true); setMsg({ text: '', error: false })
    try {
      await decideSellRequest(open.id, approve, {
        payout: approve ? Math.round(Number(payout)) : null,
        listPrice: approve && open.source === 'own' ? Math.round(Number(listPrice)) : null,
        note: note.trim() || null,
      })
      setOpenId(null); load()
      setMsg({ text: approve ? 'Баталлаа: мөнгө хэрэглэгчийн дансанд орж, skin зах зээлд гарлаа.' : 'Татгалзлаа.', error: false })
    } catch (e) { setMsg({ text: e.message, error: true }) } finally { setBusy(false) }
  }

  async function sent(w) {
    setBusy(true); setMsg({ text: '', error: false })
    try { await markWithdrawn(w.id); load(); setMsg({ text: 'Steam руу илгээсэн гэж тэмдэглэлээ.', error: false }) }
    catch (e) { setMsg({ text: e.message, error: true }) } finally { setBusy(false) }
  }

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); setCopied(text); setTimeout(() => setCopied(''), 1500) } catch { /* ignore */ }
  }

  return (
    <section className="panel">
      <div className="stock-header">
        <h3>{view === 'sell' ? 'Хэрэглэгчийн зарах хүсэлт' : 'Steam руу татах хүсэлт'}</h3>
        <div className="filters compact">
          <button type="button" className={view === 'sell' ? 'active' : ''} onClick={() => setView('sell')}>Зарах хүсэлт <i>{cnt('pending') ?? ''}</i></button>
          <button type="button" className={view === 'withdraw' ? 'active' : ''} onClick={() => setView('withdraw')}>Татах хүсэлт <i>{wd ? pendingWd : ''}</i></button>
        </div>
      </div>
      <Flash msg={msg} />

      {view === 'sell' && (
        <>
          <div className="filters compact tabs-row">
            {FILTERS.map(([id, l]) => <button key={id} type="button" className={filter === id ? 'active' : ''} onClick={() => setFilter(id)}>{l} <i>{cnt(id) ?? ''}</i></button>)}
          </div>
          {!reqs ? <div className="state">Ачаалж байна...</div> : (
            <div className="table-wrap">
              <table className="clickable">
                <thead><tr><th>Skin</th><th>Хэрэглэгч</th><th>Төрөл</th><th>Хүссэн үнэ</th><th>Төлөв</th><th>Огноо</th></tr></thead>
                <tbody>
                  {shown.map(r => (
                    <tr key={r.id} onClick={() => openReq(r)}>
                      <td>{r.name}{r.quantity > 1 ? ` × ${r.quantity}` : ''}</td>
                      <td>{r.customer?.email || '—'}</td>
                      <td>{r.source === 'purchase' ? 'Буцаан зарах' : 'Өөрийн skin'}</td>
                      <td>{fmt(r.status === 'approved' ? r.payout_mnt : r.asking_price_mnt)}</td>
                      <td><Tag kind={REQ_KIND[r.status]}>{REQ_LABEL[r.status]}</Tag></td>
                      <td>{fmtDate(r.created_at)}</td>
                    </tr>
                  ))}
                  {!shown.length && <tr><td colSpan="6" className="empty-cell">Хүсэлт алга.</td></tr>}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {view === 'withdraw' && (!wd ? <div className="state">Ачаалж байна...</div> : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Skin</th><th>Хэрэглэгч</th><th>Trade URL</th><th>Төлөв</th><th>Огноо</th><th /></tr></thead>
            <tbody>
              {wd.map(w => {
                const url = w.orders.trade_url || w.customer?.trade_url
                return (
                  <tr key={w.id}>
                    <td>{w.product_name}{w.quantity > 1 ? ` × ${w.quantity}` : ''}</td>
                    <td>{w.customer?.email || '—'}</td>
                    <td>{url ? <span className="trade-row"><a href={url} target="_blank" rel="noreferrer" title={url}><ExternalLink size={13} /> Нээх</a><button className="icon-btn" onClick={() => copy(url)} title="Хуулах">{copied === url ? <Check size={13} /> : <Copy size={13} />}</button></span> : <span className="warn-text">Байхгүй</span>}</td>
                    <td><Tag kind={w.fulfillment === 'withdrawn' ? 'info' : 'wait'}>{w.fulfillment === 'withdrawn' ? 'Илгээсэн' : 'Хүлээгдэж буй'}</Tag></td>
                    <td>{fmtDate(w.fulfillment_at)}</td>
                    <td>{w.fulfillment === 'withdraw_requested' && <button className="btn small primary" disabled={busy} onClick={() => sent(w)}>Илгээсэн</button>}</td>
                  </tr>
                )
              })}
              {!wd.length && <tr><td colSpan="6" className="empty-cell">Татах хүсэлт алга.</td></tr>}
            </tbody>
          </table>
        </div>
      ))}

      {open && (
        <Modal title="Зарах хүсэлт" onClose={() => setOpenId(null)} wide>
          <div className="sell-detail">
            {open.image_url && <img src={open.image_url} alt="" />}
            <div className="detail-grid">
              <div><small>Skin</small><b>{open.name}{open.quantity > 1 ? ` × ${open.quantity}` : ''}</b></div>
              <div><small>Хэрэглэгч</small><b>{open.customer?.email || '—'}</b></div>
              <div><small>Төрөл / төлөв</small><b>{open.category}{open.wear ? ` · ${open.wear}` : ''}</b></div>
              <div><small>Float</small><b>{open.float_value ?? '—'}</b></div>
              <div><small>Хүссэн үнэ</small><b>{fmt(open.asking_price_mnt)}</b></div>
              <div><small>Эх сурвалж</small><b>{open.source === 'purchase' ? 'Манайхаас авсан (буцаан авалт)' : 'Хэрэглэгчийн өөрийн skin'}</b></div>
              <div><small>Төлөв</small><Tag kind={REQ_KIND[open.status]}>{REQ_LABEL[open.status]}</Tag></div>
              {open.link && <div><small>Холбоос</small><a href={open.link} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Нээх</a></div>}
            </div>
          </div>

          {open.status === 'pending' ? (
            <>
              <div className="two-col">
                <label>Хэрэглэгчид олгох дүн (₮)
                  <input type="number" min="1" value={payout} onChange={e => setPayout(e.target.value)} />
                </label>
                {open.source === 'own' && (
                  <label>Зах зээлд тавих үнэ (₮)
                    <input type="number" min="0" value={listPrice} onChange={e => setListPrice(e.target.value)} />
                  </label>
                )}
              </div>
              <label>Тэмдэглэл (хэрэглэгчид харагдана)
                <input value={note} onChange={e => setNote(e.target.value)} placeholder="Жишээ: Үнэ тохирлоо / Float зөрүүтэй" />
              </label>
              <p className="muted-note">Батлахад: хэрэглэгчийн дансанд <b>{fmt(payout)}</b> орно{open.source === 'own' ? `, skin ${fmt(listPrice)} үнээр зах зээлд гарна` : ', skin сток руу буцаж нэмэгдэнэ'}.</p>
              <Flash msg={msg} />
              <div className="status-actions">
                <button className="btn small primary" disabled={busy || !(Number(payout) > 0)} onClick={() => decide(true)}>Батлах · мөнгө олгох</button>
                <button className="btn small danger" disabled={busy} onClick={() => decide(false)}>Татгалзах</button>
              </div>
            </>
          ) : (
            <p className="muted-note">
              {open.status === 'approved' && <>Олгосон дүн: <b>{fmt(open.payout_mnt)}</b>. </>}
              {open.admin_note && <>Тэмдэглэл: {open.admin_note}. </>}
              {open.decided_at && <>Шийдвэрлэсэн: {fmtDate(open.decided_at)}.</>}
            </p>
          )}
        </Modal>
      )}
    </section>
  )
}
