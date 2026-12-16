// POST { kind, id }  (нэвтэрсэн хэрэглэгч) — төлбөр орсон эсэхийг QPay-ээс шалгана.
import { corsHeaders, json, requireUser, settle, Kind } from '../_shared/qpay.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const user = await requireUser(req)
    if (!user) return json({ error: 'Нэвтэрнэ үү.' }, 401)
    const { kind, id } = await req.json()
    if ((kind !== 'order' && kind !== 'deposit') || typeof id !== 'string') return json({ error: 'Буруу хүсэлт.' }, 400)

    const { status, row } = await settle(kind as Kind, id)
    if (!row || row.user_id !== user.id) return json({ error: 'Олдсонгүй.' }, 404)
    return json({ status })
  } catch (e) {
    console.error('qpay-check', e)
    return json({ error: e instanceof Error ? e.message : 'QPay алдаа.' }, 500)
  }
})
