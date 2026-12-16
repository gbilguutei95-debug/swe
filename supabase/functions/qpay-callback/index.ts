// QPay → манай сервер: GET/POST  /qpay-callback/{order|deposit}/{uuid}?qpay_payment_id=...
// Public endpoint тул `--no-verify-jwt`-ээр deploy хийнэ. Query-ийн утгад итгэхгүй:
// нэхэмжлэхийг QPay-ийн payment/check-ээр дахин баталгаажуулж байж л төлөгдсөн болгоно,
// тиймээс хуурамч дуудлага юу ч өөрчилж чадахгүй.
import { settle, Kind } from '../_shared/qpay.ts'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

Deno.serve(async (req) => {
  try {
    const parts = new URL(req.url).pathname.split('/').filter(Boolean)
    const i = parts.indexOf('qpay-callback')
    const kind = parts[i + 1]
    const id = parts[i + 2]
    if ((kind !== 'order' && kind !== 'deposit') || !id || !UUID.test(id)) return new Response('bad request', { status: 400 })

    const { status } = await settle(kind as Kind, id)
    console.log('qpay-callback', kind, id, status)
    return new Response('SUCCESS', { status: 200 })
  } catch (e) {
    console.error('qpay-callback', e)
    return new Response('error', { status: 500 }) // QPay дахин оролдоно
  }
})
