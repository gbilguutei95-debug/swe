import { useState } from 'react'
import { ShoppingCart } from 'lucide-react'
import ProductModal from './ProductModal'

// Хулганыг дагасан гэрэл (spotlight) — CSS хувьсагчаар
function spot(e) {
  const r = e.currentTarget.getBoundingClientRect()
  e.currentTarget.style.setProperty('--x', `${e.clientX - r.left}px`)
  e.currentTarget.style.setProperty('--y', `${e.clientY - r.top}px`)
}

export default function ProductCard({ product, onAdd, qty = 0 }) {
  const [open, setOpen] = useState(false)
  return <><article className="product-card" data-rarity={(product.rarity || '').toUpperCase()} onMouseMove={spot}
    onClick={() => setOpen(true)} onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setOpen(true))} tabIndex={0} role="button" aria-label={`${product.name} — дэлгэрэнгүй`} style={{ cursor: 'pointer' }}>
    <div className={`product-art ${product.art_tone || 'green'}`}>
      {product.image_url ? <img src={product.image_url} alt={product.name}/> : <span>✦</span>}
      <small>{product.rarity || 'CS2 ITEM'}</small>
    </div>
    <div className="product-info"><div className="product-category">{product.category}</div>
      <h3>{product.name}</h3><div className="wear">{product.wear || 'Төлөв тодорхойгүй'}</div>
      <div className="price-line"><strong>{Number(product.price_mnt).toLocaleString('mn-MN')} ₮</strong>
      <button aria-label="Сагсанд нэмэх" onClick={(e) => { e.stopPropagation(); onAdd(product) }} onKeyDown={e => e.stopPropagation()}><ShoppingCart size={16}/> {qty > 0 ? `Сагсанд: ${qty}` : 'Нэмэх'}</button></div>
    </div>
  </article>
  {open && <ProductModal product={product} qty={qty} onAdd={onAdd} onClose={() => setOpen(false)} />}</>
}