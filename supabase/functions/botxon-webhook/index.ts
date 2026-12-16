import { settle, Kind } from '../_shared/qpay.ts'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405 })
  try {
    const secret = Deno.env.get('BOTXON_WEBHOOK_SECRET')
    if (!secret) return new Response('webhook secret not configured', { status: 500 })

    const raw = await req.text() // гарын үсгийг raw body дээр шалгана
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
    const expected = 'sha256=' + hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(raw)))
    const sig = req.headers.get('x-botxon-signature') || ''
    if (!safeEqual(sig, expected)) return new Response('bad signature', { status: 401 })

    const evt = JSON.parse(raw)
    if (evt.event === 'invoice.paid') {
      const [kind, id] = String(evt.orderRef || '').split(':')
      if ((kind === 'order' || kind === 'deposit') && UUID.test(id || '')) {
        const { status } = await settle(kind as Kind, id) // GET-ээр дахин шалгаж, дүнг тулгаж DB-д бичнэ
        console.log('botxon-webhook', kind, id, status)
      } else {
        console.warn('botxon-webhook: unknown orderRef', evt.orderRef)
      }
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  } catch (e) {
    console.error('botxon-webhook', e)
    return new Response('error', { status: 500 })
  }
})