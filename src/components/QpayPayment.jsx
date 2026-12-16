import { useCallback, useEffect, useRef, useState } from 'react'
import { CheckCircle2, Loader2, RefreshCw, QrCode, AlertTriangle, Smartphone, FlaskConical } from 'lucide-react'
import QRCode from 'qrcode'
import { createQpayInvoice, checkQpayPayment, qpayTestPay } from '../lib/qpay'

const qrSrc = (q) => !q ? '' : /^(data:|https?:)/.test(q) ? q : `data:image/png;base64,${q}`
const POLL_MS = 3000
const isMobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)

/**
 * QPay-ээр төлөх блок: QR, банкны апп-ын холбоос, төлбөрийг автоматаар шалгана.
 * kind: 'order' | 'deposit'  ·  onPaid(): төлбөр баталгаажихад нэг л удаа дуудагдана.
 */
export default function QpayPayment({ kind, id, amount, onPaid }) {
  const [state, setState] = useState('loading') // loading | ready | paid | closed | error
  const [inv, setInv] = useState(null)
  const [err, setErr] = useState('')
  const [checking, setChecking] = useState(false)
  const [hint, setHint] = useState('')
  const [qrUrl, setQrUrl] = useState('')
  const [testing, setTesting] = useState(false)
  const paidRef = useRef(false)
  const onPaidRef = useRef(onPaid)
  onPaidRef.current = onPaid

  useEffect(() => {
    let off = false
    setState('loading'); setErr(''); setInv(null); paidRef.current = false
    createQpayInvoice(kind, id)
      .then(d => { if (!off) { setInv(d); setState('ready') } })
      .catch(e => {
        if (off) return
        if (e.status === 409) { setState('closed'); return }
        setErr(e.message); setState('error')
      })
    return () => { off = true }
  }, [kind, id])

  const check = useCallback(async (manual = false) => {
    if (paidRef.current) return
    if (manual) { setChecking(true); setHint('') }
    try {
      const { status } = await checkQpayPayment(kind, id)
      if (status === 'paid') {
        paidRef.current = true
        setState('paid')
        onPaidRef.current?.()
      } else if (status === 'cancelled' || status === 'needs_review') {
        setState('closed')
      } else if (manual) {
        setHint('Төлбөр хараахан орж ирээгүй байна. Банкны апп дээр төлсөн бол хэдэн секунд хүлээгээд дахин шалгана уу.')
      }
    } catch (e) {
      if (manual) setHint(e.message)
    } finally {
      if (manual) setChecking(false)
    }
  }, [kind, id])

  // Автоматаар шалгах: 3 секунд тутам, tab харагдаж байх үед.
  useEffect(() => {
    if (state !== 'ready') return
    const t = setInterval(() => { if (!document.hidden) check(false) }, POLL_MS)
    const onVis = () => { if (!document.hidden) check(false) }   // банкны апп-аас буцаж ирэхэд шууд шалгана
    document.addEventListener('visibilitychange', onVis)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVis) }
  }, [state, check])

  // QPay-ийн qr_image байвал түүнийг, үгүй бол qr_text-ээс өөрөө QR зурна
  useEffect(() => {
    if (!inv) return
    if (inv.qr_image) { setQrUrl(qrSrc(inv.qr_image)); return }
    if (!inv.qr_text) { setQrUrl(''); return }
    let off = false
    QRCode.toDataURL(inv.qr_text, { margin: 1, width: 480, errorCorrectionLevel: 'M' })
      .then(u => { if (!off) setQrUrl(u) }).catch(() => {})
    return () => { off = true }
  }, [inv])

  async function testPay() {
    if (paidRef.current) return
    setTesting(true); setHint('')
    try {
      const { status } = await qpayTestPay(kind, id)
      if (status === 'paid') { paidRef.current = true; setState('paid'); onPaidRef.current?.() }
      else setHint('Туршилтын төлбөр баталгаажсангүй: ' + status)
    } catch (e) { setHint(e.message) } finally { setTesting(false) }
  }

  if (state === 'loading') return <div className="qp qp-center"><Loader2 className="spin" size={22} /> QPay нэхэмжлэх үүсгэж байна...</div>
  if (state === 'error') return (
    <div className="qp qp-error" role="alert">
      <AlertTriangle size={18} />
      <div><b>QPay нэхэмжлэх үүсгэж чадсангүй</b><small>{err}</small></div>
    </div>
  )
  if (state === 'closed') return <div className="qp qp-center">Энэ нэхэмжлэх хаагдсан байна. Профайлаас захиалгын төлвийг шалгана уу.</div>
  if (state === 'paid') return (
    <div className="qp qp-paid"><CheckCircle2 size={22} /> QPay төлбөр баталгаажлаа!</div>
  )

  const links = (inv?.deeplinks || []).filter(x => x?.link)
  return (
    <div className="qp">
      <div className="qp-amount"><span>Төлөх дүн</span><strong>{Number(amount || 0).toLocaleString('mn-MN')} ₮</strong></div>

      {qrUrl
        ? <img className="qp-qr" src={qrUrl} alt="QPay QR код" />
        : <div className="qp-qr qp-qr-empty"><QrCode size={48} /></div>}
      <p className="qp-note">Банкны апп-аараа QR кодыг уншуулж төлнө үү. Төлбөр ормогц энэ цонх автоматаар шинэчлэгдэнэ.</p>

      {links.length > 0 && (
        <div className="qp-banks">
          <small><Smartphone size={12} /> {isMobile() ? 'Банкны апп сонгох' : 'Утсан дээрээ банкны апп нээх'}</small>
          <div className="qp-bank-grid">
            {links.map(b => (
              <a key={b.name} href={b.link} className="qp-bank" title={b.description || b.name}>
                {b.logo && <img src={b.logo} alt="" loading="lazy" />}
                <span>{b.description || b.name}</span>
              </a>
            ))}
          </div>
        </div>
      )}

      <div className="qp-wait"><Loader2 className="spin" size={14} /> Төлбөр хүлээж байна...</div>
      <div className="qp-btns">
        <button type="button" className="btn small qp-check" onClick={() => check(true)} disabled={checking || testing}>
          <RefreshCw size={14} className={checking ? 'spin' : ''} /> Төлбөр шалгах
        </button>
        {inv?.test_mode && (
          <button type="button" className="btn small primary qp-test" onClick={testPay} disabled={testing || checking} title="Туршилтын горим: QPay-гүйгээр төлбөрийг баталгаажуулна">
            <FlaskConical size={14} className={testing ? 'spin' : ''} /> Тест
          </button>
        )}
      </div>
      {inv?.test_mode && <p className="qp-testnote"><FlaskConical size={12} /> Туршилтын горим — «Тест» товч нь жинхэнэ төлбөргүйгээр төлбөрийг баталгаажуулна.</p>}
      {hint && <p className="qp-hint">{hint}</p>}
    </div>
  )
}
