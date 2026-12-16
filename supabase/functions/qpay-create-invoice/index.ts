// POST { kind: 'order' | 'deposit', id: uuid }  (нэвтэрсэн хэрэглэгч)
// Захиалга/цэнэглэлтийн QPay нэхэмжлэх үүсгэж QR + банкны deeplink буцаана.
// Дүнг клиентээс авахгүй — DB дээрх мөрөөс уншина.
import { corsHeaders, json, requireUser, serviceClient, createInvoice, qpayCallbackBase, testMode, providerReady, TABLE, Kind } from '../_shared/qpay.ts'

const shape = (row: any) => ({
  invoice_id: row.qpay_invoice_id,
  test_mode: testMode(),
  qr_text: row.qpay_qr_text || null,
  qr_image: row.qpay_qr_image,
  short_url: row.qpay_short_url,
  deeplinks: row.qpay_deeplinks || [],
})

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const user = await requireUser(req)
    if (!user) return json({ error: 'Нэвтэрнэ үү.' }, 401)

    const { kind, id } = await req.json()
    if ((kind !== 'order' && kind !== 'deposit') || typeof id !== 'string') return json({ error: 'Буруу хүсэлт.' }, 400)
    const k = kind as Kind

    const db = serviceClient()
    const { data: row, error } = await db.from(TABLE[k]).select('*').eq('id', id).maybeSingle()
    if (error) throw error
    if (!row || row.user_id !== user.id) return json({ error: 'Олдсонгүй.' }, 404)
    if (row.status !== 'pending') return json({ error: 'Энэ нэхэмжлэх төлөгдсөн эсвэл хаагдсан байна.', status: row.status }, 409)
    if (k === 'order' && row.payment_method !== 'qpay') return json({ error: 'Энэ захиалга QPay-ээр төлөх төрөл биш.' }, 400)

    // Нэхэмжлэх аль хэдийн үүссэн бол дахин үүсгэхгүй (modal дахин нээхэд ижил QR).
    if (row.qpay_invoice_id) return json(shape(row))

    const amount = Number(k === 'order' ? row.total_mnt : row.amount_mnt)
    if (!(amount > 0)) return json({ error: 'Төлөх дүн 0 байна.' }, 400)

    const compact = id.replace(/-/g, '')
    // QPay эрх (username/password/invoice_code) байхгүй + туршилтын горим → дотоод "mock" нэхэмжлэх.
    const inv = (!providerReady() && testMode())
      ? { invoice_id: `TEST-${compact}`, qr_text: `SKINSMN-TEST:${k}:${id}`, qr_image: '', qPay_shortUrl: '', urls: [] as any[] }
      : await createInvoice({
          senderInvoiceNo: `${k === 'order' ? 'O' : 'D'}${compact.slice(0, 20)}`,
          description: k === 'order' ? `SkinsMN захиалга #${id.slice(0, 8)}` : `SkinsMN данс цэнэглэлт #${id.slice(0, 8)}`,
          amount,
          // QPay нь төлбөр орсны дараа энэ URL-ийг дуудна (id замд байгаа тул query нь цэвэр үлдэнэ).
          callbackUrl: `${qpayCallbackBase()}/${k}/${id}`,
          orderRef: `${k}:${id}`, // Botxon webhook дээр буцаж ирнэ
        })
    if (!inv?.invoice_id) throw new Error('QPay нэхэмжлэх үүсгэж чадсангүй.')

    const patch = {
      qpay_invoice_id: inv.invoice_id,
      qpay_qr_text: inv.qr_text || null,
      qpay_qr_image: inv.qr_image || null,
      qpay_short_url: inv.qPay_shortUrl || null,
      qpay_deeplinks: inv.urls || [],
    }
    // pending үед л бичнэ (өрсөлдөөнөөс сэргийлнэ)
    const { error: upErr } = await db.from(TABLE[k]).update(patch).eq('id', id).eq('status', 'pending')
    if (upErr) throw upErr

    if (k === 'order') {
      await db.from('payments').insert({ order_id: id, provider: 'qpay', provider_invoice_id: inv.invoice_id, amount_mnt: amount, status: 'pending' })
    }
    return json(shape({ ...row, ...patch }))
  } catch (e) {
    console.error('qpay-create-invoice', e)
    return json({ error: e instanceof Error ? e.message : 'QPay алдаа.' }, 500)
  }
})