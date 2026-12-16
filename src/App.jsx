import { useEffect, useMemo, useRef, useState } from 'react'
import { Routes, Route, Link, useNavigate } from 'react-router-dom'
import { Search, ShieldCheck, Zap, PackageCheck, Plus, Minus, Trash2, CreditCard, QrCode, Tag, CheckCircle2 } from 'lucide-react'
import Header from './components/Header'
import ProductCard from './components/ProductCard'
import Auth from './components/Auth'
import OrderModal from './components/OrderModal'
import QpayPayment from './components/QpayPayment'
import SuccessPopup from './components/SuccessPopup'
import Sell from './components/Sell'
import Inventory from './components/Inventory'
import Profile from './components/Profile'
import CardForm, { emptyCard, validateCard, cardSummary } from './components/CardForm'
import Admin from './admin/Admin'
import { supabase } from './lib/supabase'
import { createDepositIntent } from './lib/qpay'
import {
  getProducts,
  createOrder,
  startSteamLogin,
  getUserProfile,
  validatePromoCode
} from './lib/data'

const demoProducts = [
  { id: 'demo1', name: '★ Karambit | Doppler', category: 'knife', price_mnt: 1250000, rarity: 'COVERT', wear: 'Factory New', stock: 2, is_active: true, art_tone: 'purple' },
  { id: 'demo2', name: 'AK-47 | Neon Rider', category: 'rifle', price_mnt: 385000, rarity: 'COVERT', wear: 'Minimal Wear', stock: 5, is_active: true, art_tone: 'blue' },
  { id: 'demo3', name: 'AWP | Asiimov', category: 'rifle', price_mnt: 520000, rarity: 'COVERT', wear: 'Field-Tested', float_value: 0.2315, stock: 3, is_active: true, art_tone: 'orange' },
  { id: 'demo4', name: '★ Sport Gloves | Vice', category: 'gloves', price_mnt: 2100000, rarity: 'EXTRAORDINARY', wear: 'Well-Worn', stock: 1, is_active: true, art_tone: 'purple' },
  { id: 'demo5', name: 'M4A1-S | Printstream', category: 'rifle', price_mnt: 690000, rarity: 'COVERT', wear: 'Factory New', float_value: 0.0214, stock: 4, is_active: true, art_tone: 'blue' },
  { id: 'demo6', name: 'Agent | The Doctor', category: 'agent', price_mnt: 95000, rarity: 'MASTER', wear: 'Standard', stock: 8, is_active: true, art_tone: 'green' }
]
const categories = [['all', 'Бүгд'], ['knife', 'Хутга'], ['gloves', 'Бээлий'], ['rifle', 'Буу'], ['agent', 'Agent']]

const FLOAT_WEARS = [
  ['FN', 0, 0.07, 'Factory New'],
  ['MW', 0.07, 0.15, 'Minimal Wear'],
  ['FT', 0.15, 0.38, 'Field-Tested'],
  ['WW', 0.38, 0.45, 'Well-Worn'],
  ['BS', 0.45, 1.0001, 'Battle-Scarred']
]

function getWearByFloat(f) {
  for (let i = 0; i < FLOAT_WEARS.length; i++) {
    if (f >= FLOAT_WEARS[i][1] && f < FLOAT_WEARS[i][2]) return FLOAT_WEARS[i]
  }
  return FLOAT_WEARS[4]
}

const LOCAL_PROMO_CODES = {
  SKIN10: { discount_type: 'percent', discount_value: 10 },
  WELCOME5000: { discount_type: 'flat', discount_value: 5000 },
  CS2MN: { discount_type: 'percent', discount_value: 5 }
}

function computePromoDiscount(amount, promoRule) {
  if (!promoRule || amount <= 0) return { valid: false, code: '', discount: 0, finalAmount: amount, label: '' }
  const discount = promoRule.discount_type === 'percent'
    ? Math.round((amount * Number(promoRule.discount_value)) / 100)
    : Math.min(amount, Number(promoRule.discount_value))
  const label = promoRule.discount_type === 'percent'
    ? `${promoRule.discount_value}% хөнгөлөлт`
    : `${Number(promoRule.discount_value).toLocaleString()} ₮ хөнгөлөлт`
  return {
    valid: true,
    code: promoRule.code,
    discount,
    finalAmount: Math.max(0, amount - discount),
    label
  }
}

async function resolvePromoRule(code) {
  const clean = (code || '').trim().toUpperCase()
  if (!clean) return null
  try {
    const dbRule = await validatePromoCode(clean)
    if (dbRule) return dbRule
  } catch {
    // Fallback to built-in codes if DB table isn't reachable yet
  }
  const local = LOCAL_PROMO_CODES[clean]
  return local ? { code: clean, ...local } : null
}

// Hero зураг дээрх skin: AWP | Asimov — жинхэнэ float хязгаар 0.18–1.00 (FN/MW байхгүй).
// Hero зураг Battle-Scarred render тул анхны утга BS мужид.
const HERO_SKIN = { name: 'AWP | Asimov', min: 180, max: 1000, def: 700 }

function FloatGauge() {
  const [rawFloat, setRawFloat] = useState(HERO_SKIN.def)
  const floatVal = rawFloat / 1000
  const wearInfo = getWearByFloat(floatVal)

  return (
    <div className="gauge" aria-label="Float хэмжүүр">
      <div className="gauge-top">
        <span>Float · {HERO_SKIN.name}</span>
        <span className="wear-name">{wearInfo[3]}</span>
      </div>
      <div className="val mono">{floatVal.toFixed(4)}</div>
      <div className="bar">
        <i style={{ width: '7%', background: 'var(--fn)' }} />
        <i style={{ width: '8%', background: 'var(--mw)' }} />
        <i style={{ width: '23%', background: 'var(--ft)' }} />
        <i style={{ width: '7%', background: 'var(--ww)' }} />
        <i style={{ width: '55%', background: 'var(--bs)' }} />
        <div className="bar-na" style={{ width: `${floatVal * 100}%` }} />
        <div className="pin" style={{ left: `calc(${floatVal * 100}% - 1px)` }} />
      </div>
      <div className="ticks">
        <span style={{ width: '7%' }}>FN</span>
        <span style={{ width: '8%' }}>MW</span>
        <span style={{ width: '23%' }}>FT</span>
        <span style={{ width: '7%' }}>WW</span>
        <span style={{ width: '55%' }}>BS</span>
      </div>
      <input
        type="range"
        min={HERO_SKIN.min}
        max={HERO_SKIN.max}
        value={rawFloat}
        style={{ marginLeft: `${HERO_SKIN.min / 10}%`, width: `${100 - HERO_SKIN.min / 10}%` }}
        onChange={e => setRawFloat(Number(e.target.value))}
        aria-label="Float утга"
      />
      <div className="gauge-foot">
        <span>Гулсуулж, wear-ээ шалга</span>
        <span className="mono">{(HERO_SKIN.min / 1000).toFixed(2)} – {(HERO_SKIN.max / 1000).toFixed(2)}</span>
      </div>
    </div>
  )
}

// Hero дахь "тоосны" бөөм — санамсаргүй мэт боловч тогтмол (SSR/re-render-д үсрэхгүй)
const DUST = Array.from({ length: 22 }, (_, i) => {
  const r = (n) => { const x = Math.sin(i * 97.13 + n * 31.7) * 10000; return x - Math.floor(x) }
  return { l: r(1) * 100, t: 20 + r(2) * 75, s: 1 + r(3) * 2.6, d: 11 + r(4) * 16, dl: -r(5) * 24, o: 0.25 + r(6) * 0.5 }
})

function HeroStage() {
  const ref = useRef(null)
  // Хулганын байрлалаар давхаргуудыг бага зэрэг хөдөлгөнө (parallax) — CSS хувьсагчаар
  function onMove(e) {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    el.style.setProperty('--mx', (((e.clientX - r.left) / r.width - 0.5) * 2).toFixed(3))
    el.style.setProperty('--my', (((e.clientY - r.top) / r.height - 0.5) * 2).toFixed(3))
  }
  function onLeave() {
    ref.current?.style.setProperty('--mx', '0')
    ref.current?.style.setProperty('--my', '0')
  }
  return (
    <section className="stage" ref={ref} onMouseMove={onMove} onMouseLeave={onLeave}>
      <div className="stage-fx" aria-hidden="true">
        <div className="fx-haze" />
        <div className="fx-beams" />
        <div className="fx-streak" />
        <div className="fx-dust">
          {DUST.map((d, i) => (
            <i key={i} style={{ left: `${d.l}%`, top: `${d.t}%`, width: d.s, height: d.s, animationDuration: `${d.d}s`, animationDelay: `${d.dl}s`, '--o': d.o }} />
          ))}
        </div>
      </div>

      <div className="container hero">
        <div className="hero-copy">
          <div className="eyebrow"><i /> MONGOLIAN CS2 SKIN MARKET</div>
          <h1>Skin авах,<br />зарах <em>амархан</em><br />боллоо.</h1>
          <p>CS2 skin-ээ төгрөгөөр худалдан авч, захиалгаа нэг дороос хянаарай. Найдвартай төлбөр, ойлгомжтой захиалгын явц.</p>
          <div className="hero-actions">
            <a className="btn primary" href="#market">Skin үзэх <span>↗</span></a>
            <Link className="btn" to="/deposit">Данс цэнэглэх</Link>
            <a className="btn" href="#how">Хэрхэн ажиллах вэ?</a>
          </div>
          <div className="hero-points">
            <span><ShieldCheck size={16} /> Аюулгүй төлбөр</span>
            <span><Zap size={16} /> Шуурхай захиалга</span>
            <span><QrCode size={16} /> QPay</span>
          </div>
        </div>

        <div className="hero-side">
          <div className="hero-panel">
            <div className="orb orb-one" />
            <div className="orb orb-two" />
            <img className="hero-img" src="https://cdn.cs2skins.gg/screenshots/skin-bb633c21fc25/bs/render.avif" alt="CS2 skin" loading="eager" />
            <div className="hero-label">SKinsMN MARKET <b>● LIVE</b></div>
            <div className="hero-sticker">CS2<br /><strong>SKINS</strong></div>
          </div>
          <FloatGauge />
        </div>
      </div>
      <a className="stage-cue" href="#market" aria-label="Зах зээл рүү"><span>SCROLL</span><i /></a>
    </section>
  )
}

function Home({ products, loading, error, onAdd, cart }) {
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')
  const [sort, setSort] = useState('newest')

  const filtered = useMemo(() => products
    .filter(p => (category === 'all' || p.category === category) && p.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => sort === 'price_asc' ? a.price_mnt - b.price_mnt : sort === 'price_desc' ? b.price_mnt - a.price_mnt : 0),
    [products, search, category, sort]
  )

  return (
    <>
      <HeroStage />
      <main className="container">
        <section className="trust-grid">
          <div><ShieldCheck /><b>Аюулгүй төлбөр</b><small>Карт болон QPay төлбөрийн урсгал</small></div>
          <div><PackageCheck /><b>Захиалга хянах</b><small>Төлөвөө профайлаас харах</small></div>
          <div><Zap /><b>Хурдан үйлчилгээ</b><small>Тодорхой хүргэлтийн явц</small></div>
        </section>

        <section className="market-section" id="market">
          <div className="section-title">
            <div><span className="eyebrow">SCENE 01 · THE COLLECTION</span><h2>SkinsMN / market</h2><p>Өөрт таалагдсан skin-ээ сонгоорой.</p></div>
            <span className="count-label">{filtered.length} БҮТЭЭГДЭХҮҮН</span>
          </div>
          <div className="toolbar">
            <label className="search"><Search size={18} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Skin нэрээр хайх..." /></label>
            <select value={sort} onChange={e => setSort(e.target.value)}>
              <option value="newest">Шинээр нэмэгдсэн</option>
              <option value="price_asc">Үнэ: багаас их</option>
              <option value="price_desc">Үнэ: ихээс бага</option>
            </select>
          </div>
          <div className="filters">
            {categories.map(([id, label]) => <button key={id} className={category === id ? 'active' : ''} onClick={() => setCategory(id)}>{label}</button>)}
          </div>
          {loading ? (
            <div className="state">Бүтээгдэхүүн ачаалж байна...</div>
          ) : error ? (
            <div className="state error">{error}</div>
          ) : filtered.length ? (
            <div className="product-grid">
              {filtered.map(p => <ProductCard key={p.id} product={p} onAdd={onAdd} qty={cart.find(x => x.id === p.id)?.quantity || 0} />)}
            </div>
          ) : (
            <div className="state">Илэрц олдсонгүй. Хайлтын үг эсвэл ангиллаа өөрчилнө үү.</div>
          )}
        </section>

        <section className="how-section" id="how">
          <span className="eyebrow">SCENE 02 · SIMPLE & SECURE</span>
          <h2>Худалдан авах 3 алхам</h2>
          <div className="steps">
            <div><b>01</b><h3>Skin сонгох</h3><p>Зах зээлээс хүссэн бүтээгдэхүүнээ сонгож сагсанд нэмнэ.</p></div>
            <div><b>02</b><h3>Карт / QPay төлбөр</h3><p>Захиалгын нэхэмжлэл үүсгэж, Карт эсвэл QPay-ээр төлнө.</p></div>
            <div><b>03</b><h3>Захиалга хянах</h3><p>Төлбөр баталгаажсаны дараа Steam inventory-д илгээгдэнэ.</p></div>
          </div>
        </section>

        <section className="faq-section" id="faq">
          <span className="eyebrow">SCENE 03 · FAQ</span>
          <h2>Түгээмэл асуултууд</h2>
          <div className="faq-list">
            <details open>
              <summary>Хүргэлт хэдий хугацаанд вэ?</summary>
              <p>Төлбөр баталгаажсаны дараа автоматаар илгээгдэнэ. Ихэвчлэн хэдхэн минут, ихдээ 12 цаг.</p>
            </details>
            <details>
              <summary>Trade URL хаанаас авах вэ?</summary>
              <p>Steam → Inventory → Trade Offers → «Who can send me Trade Offers?» хэсгээс өөрийн Trade URL-ийг хуулна.</p>
            </details>
            <details>
              <summary>Төлбөрийг хэрхэн төлөх вэ?</summary>
              <p>Данс цэнэглэх эсвэл сагсны төлбөрийн хэсгээс Карт эсвэл QPay сонгон төлбөрөө төлнө. Promo code ашиглан хөнгөлөлт эдлэх боломжтой.</p>
            </details>
            <details>
              <summary>Steam тохиргоо ямар байх ёстой вэ?</summary>
              <p>Inventory-г Public болгож, Steam Guard-аа идэвхтэй байлга. Trade URL-ээ шинэчилсэн эсэхээ шалга.</p>
            </details>
          </div>
        </section>
      </main>
      <footer>
        <div className="container footer-inner">
          <b className="logo">SkinsMN<span>.</span>shop</b>
          <span>© 2026 SkinsMN. Бүх эрх хуулиар хамгаалагдсан.</span>
          <span>CS2 Skin Marketplace</span>
        </div>
      </footer>
    </>
  )
}

function SearchPage({ products, loading, error, onAdd, cart }) {
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')
  const [sort, setSort] = useState('newest')
  const filtered = useMemo(() => products
    .filter(p => (category === 'all' || p.category === category) && p.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => sort === 'price_asc' ? a.price_mnt - b.price_mnt : sort === 'price_desc' ? b.price_mnt - a.price_mnt : 0),
    [products, search, category, sort]
  )
  return (
    <main className="container">
      <section className="market-section">
        <div className="section-title">
          <div><span className="eyebrow">SEARCH</span><h2>Skin хайх</h2><p>Skin-ийн нэрээр хайж, ангиллаар шүүнэ үү.</p></div>
          <span className="count-label">{filtered.length} БҮТЭЭГДЭХҮҮН</span>
        </div>
        <div className="toolbar">
          <label className="search"><Search size={18} /><input autoFocus value={search} onChange={e => setSearch(e.target.value)} placeholder="Skin нэрээр хайх..." /></label>
          <select value={sort} onChange={e => setSort(e.target.value)}>
            <option value="newest">Шинээр нэмэгдсэн</option>
            <option value="price_asc">Үнэ: багаас их</option>
            <option value="price_desc">Үнэ: ихээс бага</option>
          </select>
        </div>
        <div className="filters">
          {categories.map(([id, label]) => <button key={id} className={category === id ? 'active' : ''} onClick={() => setCategory(id)}>{label}</button>)}
        </div>
        {loading ? (
          <div className="state">Бүтээгдэхүүн ачаалж байна...</div>
        ) : error ? (
          <div className="state error">{error}</div>
        ) : filtered.length ? (
          <div className="product-grid">
            {filtered.map(p => <ProductCard key={p.id} product={p} onAdd={onAdd} qty={cart.find(x => x.id === p.id)?.quantity || 0} />)}
          </div>
        ) : (
          <div className="state">Илэрц олдсонгүй. Хайлтын үг эсвэл ангиллаа өөрчилнө үү.</div>
        )}
      </section>
    </main>
  )
}

function Deposit({ user, balance, onBalanceUpdated }) {
  const presets = [20000, 50000, 100000, 250000]
  const [amount, setAmount] = useState(50000)
  const [promoInput, setPromoInput] = useState('')
  const [promoRule, setPromoRule] = useState(null)
  const [busy, setBusy] = useState(false)
  const [statusMsg, setStatusMsg] = useState('')
  const [intent, setIntent] = useState(null)   // { deposit_id, amount_mnt, bonus_mnt } — QPay нэхэмжлэх хүлээж буй
  const [done, setDone] = useState(null)       // амжилттай цэнэглэгдсэн дүн

  const numAmount = Math.max(0, Number(amount) || 0)
  const promoCalc = useMemo(() => computePromoDiscount(numAmount, promoRule), [numAmount, promoRule])

  async function applyPromo(e) {
    e.preventDefault()
    const clean = promoInput.trim().toUpperCase()
    if (!clean) {
      setPromoRule(null)
      setStatusMsg('Promo code цэвэрлэгдлээ.')
      return
    }
    const rule = await resolvePromoRule(clean)
    if (!rule) {
      setPromoRule(null)
      setStatusMsg('Буруу эсвэл хүчингүй promo code. Жишээ: SKIN10, WELCOME5000, CS2MN')
      return
    }
    setPromoRule(rule)
    const calc = computePromoDiscount(numAmount, rule)
    setStatusMsg(`"${rule.code}" promo code идэвхжлээ (${calc.label}).`)
  }

  // 1) Сервер дээр цэнэглэлтийн хүсэлт үүсгэнэ (дүн + бонусыг сервер тооцно) → 2) QPay QR гарна.
  async function handleDeposit(e) {
    e.preventDefault()
    if (supabase && !user) { setStatusMsg('Данс цэнэглэхийн тулд эхлээд нэвтэрнэ үү.'); return }
    if (numAmount < 1000) { setStatusMsg('Хамгийн багадаа 1,000 ₮ цэнэглэнэ үү.'); return }
    setBusy(true)
    setStatusMsg('')
    try {
      setIntent(await createDepositIntent(numAmount, promoCalc.valid ? promoCalc.code : null))
    } catch (err) {
      setStatusMsg(err.message)
    } finally {
      setBusy(false)
    }
  }

  // QPay төлбөр баталгаажсан → бодит үлдэгдлийг серверээс уншина (хэтэвчийг сервер нэмсэн).
  async function onPaid() {
    const paid = intent
    const from = Number(balance) || 0
    let to = from + paid.amount_mnt + (paid.bonus_mnt || 0)   // серверийн утга ирэхээс өмнө шууд харуулна
    onBalanceUpdated(to)
    setDone({ amount: paid.amount_mnt, bonus: paid.bonus_mnt, from, to })
    setIntent(null)
    try {
      const p = await getUserProfile(user.id)                  // бодит үлдэгдлээр баталгаажуулна
      if (typeof p?.balance_mnt === 'number') { to = p.balance_mnt; onBalanceUpdated(to); setDone(d => d && { ...d, to }) }
    } catch { /* үлдэгдэл дараагийн ачаалалд шинэчлэгдэнэ */ }
  }

  return (
    <main className="container narrow">
      <div className="page-heading">
        <span className="eyebrow">WALLET & TOP-UP</span>
        <h1>Данс цэнэглэх</h1>
      </div>

      <section className="form-card deposit-card">
        <div className="wallet-banner">
          <span>Одоогийн үлдэгдэл</span>
          <strong>{Number(balance).toLocaleString()} ₮</strong>
        </div>

        {intent ? (
          <>
            <div className="summary-lines">
              <div><span>Цэнэглэх дүн</span><b>{intent.amount_mnt.toLocaleString()} ₮</b></div>
              {intent.bonus_mnt > 0 && <div className="discount-line"><span>Promo бонус ({intent.promo_code})</span><b>+{intent.bonus_mnt.toLocaleString()} ₮</b></div>}
            </div>
            <QpayPayment kind="deposit" id={intent.deposit_id} amount={intent.amount_mnt} onPaid={onPaid} />
            <button type="button" className="text-button" onClick={() => setIntent(null)}>← Дүн өөрчлөх</button>
          </>
        ) : (
          <form onSubmit={handleDeposit}>
            <label>
              Цэнэглэх дүн (₮)
              <input type="number" min="1000" step="100" value={amount} onChange={e => setAmount(e.target.value)} />
            </label>
            <div className="preset-row">
              {presets.map(p => (
                <button type="button" key={p} className={`chip-btn ${numAmount === p ? 'active' : ''}`} onClick={() => setAmount(p)}>
                  +{p.toLocaleString()} ₮
                </button>
              ))}
            </div>

            <div className="pay-methods">
              <button type="button" className="method-box active" aria-pressed="true">
                <QrCode size={20} />
                <div><b>QPay</b><small>Банкны апп болон QR</small></div>
              </button>
              <button type="button" className="method-box" disabled title="Картын төлбөрийн gateway холбогдоогүй">
                <CreditCard size={20} />
                <div><b>Карт</b><small>Тун удахгүй</small></div>
              </button>
            </div>

            <div className="promo-box">
              <label>
                <span className="promo-label"><Tag size={14} /> Promo code</span>
                <div className="promo-row">
                  <input
                    value={promoInput}
                    onChange={e => setPromoInput(e.target.value)}
                    placeholder="SKIN10 эсвэл WELCOME5000"
                  />
                  <button type="button" className="btn small" onClick={applyPromo}>Хэрэглэх</button>
                </div>
              </label>
              <small className="muted-note">Боломжит кодууд: <code>SKIN10</code>, <code>WELCOME5000</code>, <code>CS2MN</code></small>
            </div>

            <div className="summary-lines">
              <div><span>Төлөх дүн</span><b>{numAmount.toLocaleString()} ₮</b></div>
              {promoCalc.valid && (
                <div className="discount-line">
                  <span>Promo бонус ({promoCalc.code})</span>
                  <b>+{promoCalc.discount.toLocaleString()} ₮</b>
                </div>
              )}
            </div>

            <button className="btn primary full" type="submit" disabled={busy}>
              {busy ? 'Уншиж байна...' : `QPay-ээр цэнэглэх (${numAmount.toLocaleString()} ₮)`}
            </button>
          </form>
        )}

        {statusMsg && <p className="form-message"><CheckCircle2 size={14} /> {statusMsg}</p>}
      </section>

      {done && (
        <SuccessPopup
          title="Төлбөр амжилттай!"
          subtitle="Данс амжилттай цэнэглэгдлээ."
          rows={[
            ['Цэнэглэсэн дүн', `${done.amount.toLocaleString()} ₮`],
            ...(done.bonus > 0 ? [['Promo бонус', `+${done.bonus.toLocaleString()} ₮`, 'disc']] : []),
          ]}
          balance={{ from: done.from, to: done.to }}
          actions={<Link className="btn primary" to="/" onClick={() => setDone(null)}>Skin үзэх</Link>}
          onClose={() => setDone(null)}
        />
      )}
    </main>
  )
}

function Cart({ cart, setCart, balance, user, onOrderPlaced }) {
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [done, setDone] = useState(null)
  const [payMethod, setPayMethod] = useState('qpay') // 'qpay' | 'card' | 'balance'
  const [cardInfo, setCardInfo] = useState(emptyCard)
  const [cardErrors, setCardErrors] = useState({})
  const [promoInput, setPromoInput] = useState('')
  const [promoRule, setPromoRule] = useState(null)

  const subtotal = cart.reduce((s, x) => s + x.price_mnt * x.quantity, 0)
  const promoCalc = useMemo(() => computePromoDiscount(subtotal, promoRule), [subtotal, promoRule])
  const total = promoCalc.finalAmount

  const update = (id, n) => setCart(old => old.map(x => x.id === id ? { ...x, quantity: Math.max(1, x.stock != null ? Math.min(n, x.stock) : n) } : x))

  async function applyPromo(e) {
    e.preventDefault()
    const clean = promoInput.trim().toUpperCase()
    if (!clean) {
      setPromoRule(null)
      setMsg('Promo code цуцлагдлаа.')
      return
    }
    const rule = await resolvePromoRule(clean)
    if (!rule) {
      setPromoRule(null)
      setMsg('Буруу эсвэл хүчингүй promo code. (SKIN10, WELCOME5000, CS2MN)')
      return
    }
    setPromoRule(rule)
    const calc = computePromoDiscount(subtotal, rule)
    setMsg(`"${rule.code}" promo code идэвхжлээ (${calc.label}).`)
  }

  async function checkout() {
    if (supabase && !user) { setMsg('Захиалга хийхийн тулд эхлээд нэвтэрнэ үү.'); return }
    if (payMethod === 'card') {
      const errs = validateCard(cardInfo)
      setCardErrors(errs)
      if (Object.keys(errs).length) { setMsg('Картын мэдээллээ зөв бөглөнө үү.'); return }
    }
    setBusy(true); setMsg('')
    try {
      const result = await createOrder(cart, {
        paymentMethod: payMethod,
        promoCode: promoCalc.valid ? promoCalc.code : null,
        card: payMethod === 'card' ? cardSummary(cardInfo) : null,
      })
      if (!result?.order_id) throw new Error('Захиалга бүртгэгдсэнгүй.')
      onOrderPlaced(result, payMethod === 'balance' ? total : 0)
      setDone(result)
      setCart([])
      setPromoRule(null); setPromoInput('')
      setCardInfo(emptyCard); setCardErrors({})   // картын мэдээллийг санах ойд үлдээхгүй
    } catch (e) {
      setMsg(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="container narrow">
      <div className="page-heading"><span className="eyebrow">YOUR BAG</span><h1>Таны сагс</h1></div>
      {!cart.length ? (
        !done && <div className="state">Сагс хоосон байна. <Link to="/">Skin үзэх →</Link></div>
      ) : (
        <div className="cart-card">
          {cart.map(x => (
            <div className="cart-row" key={x.id}>
              <div className="cart-item">
                <div className={`cart-thumb product-art ${x.art_tone || 'green'}`}>
                  {x.image_url ? <img src={x.image_url} alt={x.name} loading="lazy" /> : <span>✦</span>}
                </div>
                <div className="cart-info">
                  <b>{x.name}</b>
                  <small>{x.wear || x.category}{x.float_value != null && x.float_value !== '' ? ` · float ${Number(x.float_value).toFixed(4)}` : ''}</small>
                  <small>{Number(x.price_mnt).toLocaleString()} ₮ × {x.quantity}</small>
                </div>
              </div>
              <div className="cart-side">
                <strong className="cart-line">{(x.price_mnt * x.quantity).toLocaleString()} ₮</strong>
                <div className="quantity">
                  <button aria-label="Хасах" onClick={() => update(x.id, x.quantity - 1)}><Minus size={14} /></button>
                  <b>{x.quantity}</b>
                  <button aria-label="Нэмэх" disabled={x.stock != null && x.quantity >= x.stock} onClick={() => update(x.id, x.quantity + 1)}><Plus size={14} /></button>
                  <button className="remove" aria-label="Устгах" onClick={() => setCart(c => c.filter(y => y.id !== x.id))}><Trash2 size={15} /></button>
                </div>
              </div>
            </div>
          ))}

          <div className="promo-box">
            <label>
              <span className="promo-label"><Tag size={14} /> Promo code</span>
              <div className="promo-row">
                <input value={promoInput} onChange={e => setPromoInput(e.target.value)} placeholder="SKIN10 / WELCOME5000 / CS2MN" />
                <button type="button" className="btn small" onClick={applyPromo}>Хэрэглэх</button>
              </div>
            </label>
          </div>

          <div className="pay-methods compact-methods">
            <button type="button" className={`method-box ${payMethod === 'qpay' ? 'active' : ''}`} onClick={() => setPayMethod('qpay')}>
              <QrCode size={18} />
              <div><b>QPay</b><small>QR / Банк</small></div>
            </button>
            <button type="button" className={`method-box ${payMethod === 'card' ? 'active' : ''}`} onClick={() => setPayMethod('card')}>
              <CreditCard size={18} />
              <div><b>Карт</b><small>Visa / MC</small></div>
            </button>
            <button type="button" className={`method-box ${payMethod === 'balance' ? 'active' : ''}`} onClick={() => setPayMethod('balance')}>
              <span className="mono" style={{ fontWeight: 700, fontSize: 14 }}>₮</span>
              <div><b>Хэтэвч</b><small>{Number(balance).toLocaleString()} ₮</small></div>
            </button>
          </div>

          {payMethod === 'card' && (
            <div className="cc-slot">
              <CardForm value={cardInfo} onChange={setCardInfo} errors={cardErrors} disabled={busy} />
            </div>
          )}

          <div className="summary-lines">
            <div><span>Нийт {cart.reduce((n, x) => n + x.quantity, 0)} ширхэг ({cart.length} төрөл)</span><b>{subtotal.toLocaleString()} ₮</b></div>
            {promoCalc.valid && (
              <div className="discount-line">
                <span>Хөнгөлөлт ({promoCalc.code})</span>
                <b>-{promoCalc.discount.toLocaleString()} ₮</b>
              </div>
            )}
          </div>

          <div className="cart-total"><span>Нийт төлөх дүн</span><strong>{total.toLocaleString()} ₮</strong></div>
          <button className="btn primary full" disabled={busy} onClick={checkout}>
            {busy ? 'Уншиж байна...' : payMethod === 'card' ? 'Картаар төлөх / Захиалах' : payMethod === 'balance' ? 'Хэтэвчнээс төлөх' : 'Захиалга үүсгээд QPay-ээр төлөх'}
          </button>
          {msg && <p className={user || !supabase ? 'form-message' : 'error'}>{msg}</p>}
          {supabase && !user && <p className="hint">Захиалга үүсгэхийн тулд <Link to="/auth">нэвтэрнэ үү →</Link></p>}
        </div>
      )}
      {done && <OrderModal result={done} onClose={() => setDone(null)} />}
    </main>
  )
}

export default function App() {
  const [products, setProducts] = useState(demoProducts)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [cart, setCart] = useState(() => {
    try { return JSON.parse(localStorage.getItem('skinsmn-cart') || '[]') } catch { return [] }
  })
  const [balance, setBalance] = useState(() => {
    try { return Number(localStorage.getItem('skinsmn-balance') || '0') || 0 } catch { return 0 }
  })
  const [user, setUser] = useState(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [adminChecked, setAdminChecked] = useState(!supabase)
  const [authReady, setAuthReady] = useState(!supabase)
  const [toast, setToast] = useState(null)
  const navigate = useNavigate()

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 2200)
    return () => clearTimeout(t)
  }, [toast])

  useEffect(() => {
    localStorage.setItem('skinsmn-cart', JSON.stringify(cart))
  }, [cart])

  useEffect(() => {
    localStorage.setItem('skinsmn-balance', String(balance))
  }, [balance])

  // Steam-ээс буцаж ирсэн нэг удаагийн токеноор нэвтрүүлнэ
  useEffect(() => {
    if (!supabase) return
    const q = new URLSearchParams(window.location.search)
    const th = q.get('steam_token')
    if (!th) return
    window.history.replaceState({}, '', window.location.pathname)
    supabase.auth.verifyOtp({ token_hash: th, type: 'magiclink' }).then(({ error }) => {
      if (error) alert('Steam нэвтрэлт амжилтгүй: ' + error.message)
      else navigate('/', { replace: true })
    })
  }, [])

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getUser().then(({ data }) => setUser(data.user)).finally(() => setAuthReady(true))
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, session) => setUser(session?.user ?? null))
    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!supabase) return
    if (!user) { setIsAdmin(false); setAdminChecked(authReady); if (authReady) setBalance(0); return }
    let off = false
    setAdminChecked(false)
    supabase.from('profiles').select('role, balance_mnt').eq('id', user.id).maybeSingle().then(({ data }) => {
      if (off) return
      setIsAdmin(data?.role === 'admin')
      if (typeof data?.balance_mnt === 'number') setBalance(data.balance_mnt)
    }).catch(() => {}).finally(() => { if (!off) setAdminChecked(true) })
    return () => { off = true }
  }, [user, authReady])

  useEffect(() => {
    if (!supabase) return
    setLoading(true)
    getProducts().then(list => {
      if (list.length) setProducts(list)
    }).catch(e => setError(e.message)).finally(() => setLoading(false))
  }, [])

  // Захиалга амжилттай болсны дараа сток, хэтэвчийг шинэчилнэ
  function onOrderPlaced(result, spent) {
    if (!supabase) { if (spent) setBalance(b => Math.max(0, b - spent)); return }
    if (user) getUserProfile(user.id).then(p => typeof p?.balance_mnt === 'number' && setBalance(p.balance_mnt)).catch(() => {})
    refreshProducts()
  }

  // Хуудас (зарах/миний skin) нээгдэх үед дансны үлдэгдлийг серверээс шинэчилнэ
  const refreshBalance = () => {
    if (user) getUserProfile(user.id).then(p => typeof p?.balance_mnt === 'number' && setBalance(p.balance_mnt)).catch(() => {})
  }

  const refreshProducts = () => getProducts().then(setProducts).catch(e => setError(e.message))

  function add(p) {
    const qty = (cart.find(x => x.id === p.id)?.quantity || 0) + 1
    setToast({ id: Date.now(), name: p.name, qty, total: cart.reduce((s, x) => s + x.quantity, 0) + 1 })
    setCart(old => {
      const found = old.find(x => x.id === p.id)
      return found ? old.map(x => x.id === p.id ? { ...x, quantity: x.quantity + 1 } : x) : [...old, { ...p, quantity: 1 }]
    })
  }

  async function auth(mode, email, password) {
    if (!supabase) throw new Error('Supabase холбогдоогүй байна.')
    const result = mode === 'login'
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password })
    if (result.error) throw result.error
  }

  function steamLogin() {
    startSteamLogin()
  }

  async function signOut() {
    await supabase?.auth.signOut()
    setUser(null)
    navigate('/')
  }

  return (
    <>
      <Header
        count={cart.reduce((s, x) => s + x.quantity, 0)}
        user={user}
        isAdmin={isAdmin}
        balance={balance}
        onSignOut={signOut}
      />
      <Routes>
        <Route path="/" element={<Home products={products} loading={loading} error={error} onAdd={add} cart={cart} />} />
        <Route path="/search" element={<SearchPage products={products} loading={loading} error={error} onAdd={add} cart={cart} />} />
        <Route path="/deposit" element={<Deposit user={user} balance={balance} onBalanceUpdated={setBalance} />} />
        <Route path="/auth" element={<Auth onAuth={auth} onSteamLogin={steamLogin} user={user} />} />
        <Route path="/profile" element={<Profile user={user} />} />
        <Route path="/sell" element={<Sell user={user} balance={balance} onBalance={refreshBalance} onProductsChange={refreshProducts} />} />
        <Route path="/inventory" element={<Inventory user={user} onBalance={refreshBalance} />} />
        <Route path="/cart" element={<Cart cart={cart} setCart={setCart} balance={balance} user={user} onOrderPlaced={onOrderPlaced} />} />
        {['/admin', '/admin/:tab'].map(path => (
          <Route
            key={path}
            path={path}
            element={
              adminChecked && isAdmin ? (
                <Admin cats={categories.filter(([id]) => id !== 'all')} user={user} onProductsChange={refreshProducts} />
              ) : adminChecked ? (
                <main className="container narrow"><div className="state">Энэ хэсэгт нэвтрэх эрх хүрэлцэхгүй байна.</div></main>
              ) : (
                <main className="container narrow"><div className="state">Эрх шалгаж байна...</div></main>
              )
            }
          />
        ))}
        <Route path="*" element={<main className="container state">Хуудас олдсонгүй.</main>} />
      </Routes>
      {toast && (
        <div className="cart-toast" key={toast.id} role="status">
          <b>✓ Сагсанд нэмэгдлээ</b>
          <span>{toast.name} × {toast.qty}</span>
          <Link to="/cart">Сагсанд нийт {toast.total} ширхэг →</Link>
        </div>
      )}
    </>
  )
}