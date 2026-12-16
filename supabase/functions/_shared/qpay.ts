// QPay Merchant API v2 helper (Supabase Edge Functions / Deno).
// Нууц түлхүүрүүд зөвхөн `supabase secrets set`-ээр орно — frontend-д хэзээ ч орохгүй.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

export const serviceClient = () =>
  createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })

/** Authorization header-ээс нэвтэрсэн хэрэглэгчийг баталгаажуулна. */
export async function requireUser(req: Request) {
  const auth = req.headers.get('Authorization') || ''
  const jwt = auth.replace(/^Bearer\s+/i, '')
  if (!jwt) return null
  const { data, error } = await serviceClient().auth.getUser(jwt)
  return error ? null : data.user
}

/** Туршилтын горим: QPay-гүйгээр QR гаргаж, "Тест" товчоор төлбөрийг баталгаажуулна.
 *  `supabase secrets set QPAY_TEST_MODE=true` — бодит ашиглалтад ЗААВАЛ унтраана (secrets unset QPAY_TEST_MODE). */
export const testMode = () => Deno.env.get('QPAY_TEST_MODE') === 'true'
export const hasCreds = () => !!(Deno.env.get('QPAY_USERNAME') && Deno.env.get('QPAY_PASSWORD') && Deno.env.get('QPAY_INVOICE_CODE'))
/** Botxon QPay gateway (https://botxon.chat) — өөрийн QPay merchant эрхгүйгээр QPay нэхэмжлэх үүсгэнэ.
 *  Secrets: BOTXON_GATEWAY_KEY (gw_live_…), BOTXON_WEBHOOK_SECRET (whsec_…), [BOTXON_GATEWAY_URL]. */
export const botxonOn = () => !!Deno.env.get('BOTXON_GATEWAY_KEY')
export const providerReady = () => hasCreds() || botxonOn()
const BOTXON = () => (Deno.env.get('BOTXON_GATEWAY_URL') || 'https://botxon.chat').replace(/\/$/, '')

async function botxon(path: string, init?: RequestInit) {
  const res = await fetch(`${BOTXON()}/api/gateway/v1${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${Deno.env.get('BOTXON_GATEWAY_KEY')}`, 'Content-Type': 'application/json' },
  })
  const text = await res.text()
  let data: any = null
  try { data = JSON.parse(text) } catch { /* not json */ }
  if (!res.ok) {
    console.error('Botxon error', path, res.status, text.slice(0, 500))
    const msg: Record<number, string> = {
      401: 'Botxon API key буруу байна (BOTXON_GATEWAY_KEY).',
      429: 'Нэхэмжлэл хэт олон үүслээ. Түр хүлээгээд дахин оролдоно уу.',
      502: 'QPay нэхэмжлэл үүсгэж чадсангүй. Дахин оролдоно уу.',
    }
    throw new Error(msg[res.status] || data?.error || `Botxon алдаа (${res.status}).`)
  }
  return data
}

export const isMockInvoice = (id?: string | null) => !!id && id.startsWith('TEST-')

const BASE = () => (Deno.env.get('QPAY_BASE_URL') || 'https://merchant.qpay.mn/v2').replace(/\/$/, '')

let cached: { token: string; exp: number } | null = null

async function getToken(force = false): Promise<string> {
  if (!force && cached && cached.exp > Date.now() + 60_000) return cached.token
  const user = Deno.env.get('QPAY_USERNAME')
  const pass = Deno.env.get('QPAY_PASSWORD')
  if (!user || !pass) throw new Error('QPay тохиргоо дутуу: QPAY_USERNAME / QPAY_PASSWORD secret тохируулна уу.')
  const res = await fetch(`${BASE()}/auth/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(`${user}:${pass}`)}` },
  })
  if (!res.ok) throw new Error(`QPay нэвтрэлт амжилтгүй (${res.status}).`)
  const j = await res.json()
  // expires_in нь unix timestamp (секунд) байдаг; секундийн тоо ирвэл одооноос тооцно.
  const e = Number(j.expires_in)
  const exp = e > 1e9 ? e * 1000 : Date.now() + (e > 0 ? e : 3000) * 1000
  cached = { token: j.access_token, exp }
  return cached.token
}

async function qpay(path: string, body: unknown) {
  let res = await fetch(`${BASE()}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await getToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (res.status === 401) {
    res = await fetch(`${BASE()}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await getToken(true)}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  }
  const text = await res.text()
  let data: any = null
  try { data = JSON.parse(text) } catch { /* not json */ }
  if (!res.ok) {
    console.error('QPay error', path, res.status, text.slice(0, 500))
    throw new Error(data?.message || data?.error || `QPay алдаа (${res.status}).`)
  }
  return data
}

export interface QpayInvoice {
  invoice_id: string
  qr_text: string
  qr_image: string
  qPay_shortUrl?: string
  urls?: { name: string; description: string; logo: string; link: string }[]
}

export async function createInvoice(p: { senderInvoiceNo: string; description: string; amount: number; callbackUrl: string; orderRef?: string }): Promise<QpayInvoice> {
  if (botxonOn()) {
    const r = await botxon('/invoices', {
      method: 'POST',
      body: JSON.stringify({ amount: Math.round(p.amount), description: p.description, orderRef: p.orderRef || p.senderInvoiceNo }),
    })
    return {
      invoice_id: r.id,
      qr_text: r.qrText || '',
      qr_image: r.qrImage || '',
      qPay_shortUrl: r.shortUrl || '',
      urls: (r.urls || []).map((u: any) => ({ name: u.name, description: u.name, logo: u.logo, link: u.link })),
    }
  }
  const code = Deno.env.get('QPAY_INVOICE_CODE')
  if (!code) throw new Error('QPAY_INVOICE_CODE secret тохируулаагүй байна.')
  return qpay('/invoice', {
    invoice_code: code,
    sender_invoice_no: p.senderInvoiceNo,
    invoice_receiver_code: 'terminal',
    invoice_description: p.description,
    amount: p.amount,
    callback_url: p.callbackUrl,
  })
}

/** Нэхэмжлэх дээр орсон БАТАЛГААЖСАН (PAID) төлбөрийн нийт дүн. */
export async function paidAmount(invoiceId: string): Promise<number> {
  if (isMockInvoice(invoiceId)) return 0 // туршилтын нэхэмжлэх QPay-д байхгүй
  if (botxonOn()) {
    // Төлбөрийн эцсийн үнэн нь GET /invoices/{id} (webhook зөвхөн мэдэгдэл).
    const r = await botxon(`/invoices/${encodeURIComponent(invoiceId)}`)
    return String(r?.status).toLowerCase() === 'paid' ? Number(r.amount || 0) : 0
  }
  const r = await qpay('/payment/check', {
    object_type: 'INVOICE',
    object_id: invoiceId,
    offset: { page_number: 1, page_limit: 100 },
  })
  const rows: any[] = r?.rows || []
  return rows
    .filter(x => String(x.payment_status).toUpperCase() === 'PAID')
    .reduce((s, x) => s + Number(x.payment_amount || 0), 0)
}

export const qpayCallbackBase = () =>
  (Deno.env.get('QPAY_CALLBACK_BASE') || `${Deno.env.get('SUPABASE_URL')}/functions/v1/qpay-callback`).replace(/\/$/, '')

export type Kind = 'order' | 'deposit'
export const TABLE: Record<Kind, string> = { order: 'orders', deposit: 'deposits' }

/**
 * QPay-ээс төлбөрийг шалгаад, орсон бол DB-д баталгаажуулна.
 * Хэрэглэгч/callback аль нь ч дуудсан ижил логик — QPay-ийн хариу л үнэн.
 */
export async function settle(kind: Kind, id: string): Promise<{ status: string; row: any }> {
  const db = serviceClient()
  const { data: row, error } = await db.from(TABLE[kind]).select('*').eq('id', id).maybeSingle()
  if (error) throw error
  if (!row) return { status: 'not_found', row: null }
  if (kind === 'order' && ['paid', 'processing', 'completed'].includes(row.status)) return { status: 'paid', row }
  if (kind === 'deposit' && row.status === 'paid') return { status: 'paid', row }
  if (kind === 'order' && ['cancelled', 'refunded'].includes(row.status)) return { status: 'cancelled', row }
  if (!row.qpay_invoice_id) return { status: 'no_invoice', row }

  const paid = await paidAmount(row.qpay_invoice_id)
  if (paid <= 0) return { status: 'pending', row }

  const fn = kind === 'order' ? 'qpay_mark_order_paid' : 'qpay_mark_deposit_paid'
  const arg = kind === 'order' ? { p_order_id: id } : { p_deposit_id: id }
  const { data, error: rpcErr } = await db.rpc(fn, { ...arg, p_invoice_id: row.qpay_invoice_id, p_paid: paid })
  if (rpcErr) throw rpcErr
  return { status: String(data), row }
}

/** Туршилтын горимд QPay-ийн оронд төлбөрийг шууд баталгаажуулна (QPAY_TEST_MODE=true үед л). */
export async function forcePaid(kind: Kind, id: string): Promise<{ status: string; row: any }> {
  if (!testMode()) throw new Error('Туршилтын горим идэвхгүй байна.')
  const db = serviceClient()
  const { data: row, error } = await db.from(TABLE[kind]).select('*').eq('id', id).maybeSingle()
  if (error) throw error
  if (!row) return { status: 'not_found', row: null }
  if (!row.qpay_invoice_id) return { status: 'no_invoice', row }
  const amount = Number(kind === 'order' ? row.total_mnt : row.amount_mnt)
  const fn = kind === 'order' ? 'qpay_mark_order_paid' : 'qpay_mark_deposit_paid'
  const arg = kind === 'order' ? { p_order_id: id } : { p_deposit_id: id }
  const { data, error: rpcErr } = await db.rpc(fn, { ...arg, p_invoice_id: row.qpay_invoice_id, p_paid: amount })
  if (rpcErr) throw rpcErr
  return { status: String(data), row }
}