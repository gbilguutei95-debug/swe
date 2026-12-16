// POST { kind, id } (нэвтэрсэн хэрэглэгч) — ЗӨВХӨН QPAY_TEST_MODE=true үед.
// Туршилтын "Тест" товч: өөрийн нэхэмжлэхийг QPay-гүйгээр төлөгдсөн болгоно.
import { corsHeaders, json, requireUser, forcePaid, testMode, Kind } from '../_shared/qpay.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    if (!testMode()) return json({ error: 'Туршилтын горим идэвхгүй.' }, 403)
    const user = await requireUser(req)
    if (!user) return json({ error: 'Нэвтэрнэ үү.' }, 401)
    const { kind, id } = await req.json()
    if ((kind !== 'order' && kind !== 'deposit') || typeof id !== 'string') return json({ error: 'Буруу хүсэлт.' }, 400)

    const { status, row } = await forcePaid(kind as Kind, id)
    if (!row || row.user_id !== user.id) return json({ error: 'Олдсонгүй.' }, 404)
    return json({ status })
  } catch (e) {
    console.error('qpay-test-pay', e)
    return json({ error: e instanceof Error ? e.message : 'Алдаа.' }, 500)
  }
})
