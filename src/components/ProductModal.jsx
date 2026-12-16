import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { X, ShoppingCart } from 'lucide-react'

const WEARS = [
  ['Factory New', 'FN', 0, 0.07, 'var(--fn)'],
  ['Minimal Wear', 'MW', 0.07, 0.15, 'var(--mw)'],
  ['Field-Tested', 'FT', 0.15, 0.38, 'var(--ft)'],
  ['Well-Worn', 'WW', 0.38, 0.45, 'var(--ww)'],
  ['Battle-Scarred', 'BS', 0.45, 1, 'var(--bs)'],
]
const wearByFloat = (f) => WEARS.find(w => f >= w[2] && f < w[3]) || WEARS[4]

// Зах зээл дээр skin дарахад гарах дэлгэрэнгүй цонх: зураг, үнэ, float хэмжүүр.
export default function ProductModal({ product: p, qty = 0, onAdd, onClose }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', k)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', k); document.body.style.overflow = prev }
  }, [onClose])

  const hasFloat = p.float_value != null && p.float_value !== ''
  const f = hasFloat ? Number(p.float_value) : null
  const wear = hasFloat ? wearByFloat(f) : WEARS.find(w => w[0] === p.wear)
  const soldOut = p.stock != null && Number(p.stock) <= 0

  return createPortal(
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal pm" role="dialog" aria-modal="true" aria-label={p.name} onClick={e => e.stopPropagation()}>
        <button className="modal-close" aria-label="Хаах" onClick={onClose}><X size={18} /></button>
        <div className={`pm-art product-art ${p.art_tone || 'green'}`} data-rarity={(p.rarity || '').toUpperCase()}>
          {p.image_url ? <img src={p.image_url} alt={p.name} /> : <span>✦</span>}
          <small>{p.rarity || 'CS2 ITEM'}</small>
        </div>
        <div className="pm-body">
          <div className="product-category">{p.category}</div>
          <h2>{p.name}</h2>
          <div className="pm-facts">
            <div><span>Төлөв</span><b>{p.wear || 'Тодорхойгүй'}</b></div>
            <div><span>Float</span><b className="mono">{hasFloat ? f.toFixed(4) : '—'}</b></div>
            <div><span>Нөөц</span><b>{p.stock != null ? `${p.stock} ш` : '—'}</b></div>
          </div>

          {(hasFloat || wear) && (
            <div className="pm-gauge">
              <div className="bar">
                {WEARS.map(w => <i key={w[1]} style={{ width: `${(w[3] - w[2]) * 100}%`, background: w[4], opacity: !hasFloat && wear && wear[0] !== w[0] ? .35 : 1 }} />)}
                {hasFloat && <div className="pin" style={{ left: `calc(${f * 100}% - 1px)` }} />}
              </div>
              <div className="ticks">{WEARS.map(w => <span key={w[1]} style={{ width: `${(w[3] - w[2]) * 100}%` }}>{w[1]}</span>)}</div>
              <small className="pm-note">
                {hasFloat ? `Float ${f.toFixed(4)} · ${wear[0]}` : `${wear[0]} (${wear[2].toFixed(2)} – ${wear[3] >= 1 ? '1.00' : wear[3].toFixed(2)}) · яг float заагаагүй`}
              </small>
            </div>
          )}

          {p.description && <p className="pm-desc">{p.description}</p>}

          <div className="pm-buy">
            <strong>{Number(p.price_mnt).toLocaleString('mn-MN')} ₮</strong>
            <button className="btn primary" disabled={soldOut} onClick={() => onAdd(p)}>
              <ShoppingCart size={16} /> {soldOut ? 'Дууссан' : qty > 0 ? `Сагсанд: ${qty} · Нэмэх` : 'Сагсанд нэмэх'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  )
}
