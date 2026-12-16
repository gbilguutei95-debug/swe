import { CreditCard, Lock, ShieldCheck } from 'lucide-react'

// ---- Туслах функцүүд ----
export const emptyCard = { name: '', number: '', exp: '', cvc: '' }

const digits = (v) => (v || '').replace(/\D/g, '')

export function cardBrand(number) {
  const n = digits(number)
  if (/^4/.test(n)) return 'Visa'
  if (/^(5[1-5]|2(2[2-9]|[3-6]\d|7[01]|720))/.test(n)) return 'Mastercard'
  if (/^3[47]/.test(n)) return 'Amex'
  if (/^(62|81)/.test(n)) return 'UnionPay'
  return ''
}

const isAmex = (number) => cardBrand(number) === 'Amex'

function formatNumber(v) {
  const n = digits(v).slice(0, isAmex(v) ? 15 : 16)
  if (isAmex(n)) return [n.slice(0, 4), n.slice(4, 10), n.slice(10)].filter(Boolean).join(' ')
  return n.replace(/(.{4})/g, '$1 ').trim()
}

function formatExp(v) {
  const n = digits(v).slice(0, 4)
  return n.length > 2 ? `${n.slice(0, 2)}/${n.slice(2)}` : n
}

function luhn(number) {
  const n = digits(number)
  let sum = 0
  for (let i = 0; i < n.length; i++) {
    let d = Number(n[n.length - 1 - i])
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9 }
    sum += d
  }
  return n.length > 0 && sum % 10 === 0
}

// Алдааны объект буцаана ({} бол зөв)
export function validateCard(card) {
  const err = {}
  const n = digits(card.number)
  const need = isAmex(n) ? 15 : 16
  if (!n) err.number = 'Картын дугаараа оруулна уу.'
  else if (n.length !== need) err.number = 'Картын дугаар дутуу байна.'
  else if (!luhn(n)) err.number = 'Картын дугаар буруу байна.'

  if (!card.name.trim() || card.name.trim().length < 3) err.name = 'Картан дээрх нэрийг оруулна уу.'

  const m = /^(\d{2})\/(\d{2})$/.exec(card.exp)
  if (!m) err.exp = 'MM/YY хэлбэртэй оруулна уу.'
  else {
    const mm = Number(m[1]); const yy = 2000 + Number(m[2])
    const now = new Date()
    if (mm < 1 || mm > 12) err.exp = 'Сар буруу байна.'
    else if (yy < now.getFullYear() || (yy === now.getFullYear() && mm < now.getMonth() + 1)) err.exp = 'Картын хугацаа дууссан байна.'
  }

  const cvcLen = isAmex(n) ? 4 : 3
  if (digits(card.cvc).length !== cvcLen) err.cvc = `CVC ${cvcLen} оронтой байна.`
  return err
}

// Серверт зөвхөн энэ хэсгийг л илгээнэ (дугаар, CVC, хугацаа хэзээ ч явахгүй)
export const cardSummary = (card) => ({ brand: cardBrand(card.number) || 'Карт', last4: digits(card.number).slice(-4) })

// ---- Компонент ----
export default function CardForm({ value, onChange, errors = {}, disabled = false }) {
  const set = (patch) => onChange({ ...value, ...patch })
  const brand = cardBrand(value.number)
  const shown = value.number ? formatNumber(value.number) : '•••• •••• •••• ••••'
  const cvcLen = isAmex(value.number) ? 4 : 3

  return (
    <div className="cc-wrap">
      <div className={`cc-preview ${brand ? 'b-' + brand.toLowerCase() : ''}`} aria-hidden="true">
        <div className="cc-top">
          <CreditCard size={26} />
          <span className="cc-brand">{brand || 'CARD'}</span>
        </div>
        <div className="cc-num mono">{shown}</div>
        <div className="cc-bottom">
          <div><small>КАРТ ЭЗЭМШИГЧ</small><b>{value.name.trim().toUpperCase() || 'ТАНЫ НЭР'}</b></div>
          <div><small>ДУУСАХ</small><b className="mono">{value.exp || 'MM/YY'}</b></div>
        </div>
      </div>

      <div className="cc-fields" role="group" aria-label="Картын мэдээлэл">
        <label className={errors.number ? 'has-err' : ''}>Картын дугаар
          <input
            value={formatNumber(value.number)}
            onChange={e => set({ number: e.target.value })}
            inputMode="numeric" autoComplete="cc-number" placeholder="4111 1111 1111 1111"
            maxLength={23} disabled={disabled} aria-invalid={!!errors.number}
          />
          {errors.number && <em>{errors.number}</em>}
        </label>

        <label className={errors.name ? 'has-err' : ''}>Картан дээрх нэр
          <input
            value={value.name}
            onChange={e => set({ name: e.target.value.replace(/[^\p{L}\s.'-]/gu, '').slice(0, 40) })}
            autoComplete="cc-name" placeholder="BAT-ERDENE BOLD" disabled={disabled} aria-invalid={!!errors.name}
          />
          {errors.name && <em>{errors.name}</em>}
        </label>

        <div className="two-col">
          <label className={errors.exp ? 'has-err' : ''}>Дуусах хугацаа
            <input
              value={value.exp}
              onChange={e => set({ exp: formatExp(e.target.value) })}
              inputMode="numeric" autoComplete="cc-exp" placeholder="MM/YY" maxLength={5}
              disabled={disabled} aria-invalid={!!errors.exp}
            />
            {errors.exp && <em>{errors.exp}</em>}
          </label>
          <label className={errors.cvc ? 'has-err' : ''}>CVC
            <input
              value={value.cvc}
              onChange={e => set({ cvc: digits(e.target.value).slice(0, cvcLen) })}
              inputMode="numeric" autoComplete="cc-csc" placeholder={cvcLen === 4 ? '1234' : '123'}
              type="password" maxLength={cvcLen} disabled={disabled} aria-invalid={!!errors.cvc}
            />
            {errors.cvc && <em>{errors.cvc}</em>}
          </label>
        </div>

        <p className="cc-note">
          <Lock size={12} /> Картын дугаар, CVC серверт хадгалагдахгүй — захиалгад зөвхөн картын сүүлийн 4 орон бүртгэгдэнэ.
        </p>
        <p className="cc-note"><ShieldCheck size={12} /> Төлбөрийг админ баталгаажуулсны дараа захиалга «Төлөгдсөн» төлөвт орно.</p>
      </div>
    </div>
  )
}
