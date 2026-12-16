// GET/POST — нэвтэрсэн хэрэглэгчийн Steam CS2 inventory-г уншиж, USD → MNT үнэ нэмж буцаана.
// Steam inventory нь PUBLIC байх ёстой. Үнэ: Skinport (USD), ханш: open.er-api.com (secret USD_MNT_RATE-ээр дарж болно).
// Нэмэлт: `supabase secrets set SELL_MARKUP_MNT=10000` (default 10000), `USD_MNT_RATE=3600`.
import { corsHeaders, json, requireUser, serviceClient } from '../_shared/qpay.ts'

const MARKUP = () => Number(Deno.env.get('SELL_MARKUP_MNT') ?? 10000)
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; SkinsMN/1.0)' }

let rateCache: { v: number; t: number } | null = null
async function usdMnt(): Promise<number> {
  const fixed = Number(Deno.env.get('USD_MNT_RATE') || 0)
  if (fixed > 0) return fixed
  if (rateCache && Date.now() - rateCache.t < 3600_000) return rateCache.v
  try {
    const r = await fetch('https://open.er-api.com/v6/latest/USD')
    const j = await r.json()
    const v = Number(j?.rates?.MNT)
    if (v > 0) { rateCache = { v, t: Date.now() }; return v }
  } catch { /* fallthrough */ }
  return rateCache?.v || 3600
}

let priceCache: { m: Map<string, number>; t: number } | null = null
async function usdPrices(): Promise<Map<string, number>> {
  if (priceCache && Date.now() - priceCache.t < 600_000) return priceCache.m
  const m = new Map<string, number>()
  try {
    const r = await fetch('https://api.skinport.com/v1/items?app_id=730&currency=USD&tradable=0', {
      headers: { 'Accept-Encoding': 'br, gzip', ...UA },
    })
    if (r.ok) {
      const arr = await r.json()
      for (const it of arr) {
        const p = Number(it.min_price ?? it.suggested_price ?? it.median_price)
        if (it.market_hash_name && p > 0) m.set(it.market_hash_name, p)
      }
    }
  } catch (e) { console.error('skinport failed', String(e)) }
  if (m.size) priceCache = { m, t: Date.now() }
  return m.size ? m : (priceCache?.m || m)
}

const CAT: Record<string, string> = {
  Knife: 'Хутга', Gloves: 'Бээлий', Rifle: 'Буу', 'Sniper Rifle': 'Буу', Pistol: 'Буу', SMG: 'Буу', Shotgun: 'Буу', Machinegun: 'Буу', Agent: 'Agent',
}
const category = (tags: any[] = []) => {
  const t = tags.find((x) => x.category === 'Type')?.localized_tag_name || ''
  return CAT[t] || (t.includes('Knife') ? 'Хутга' : 'Буу')
}
const wearOf = (n: string) => /\(([^)]+)\)\s*$/.exec(n)?.[1] || ''

export function parseInventory(inv: any) {
  const desc = new Map<string, any>()
  for (const d of inv?.descriptions || []) desc.set(`${d.classid}_${d.instanceid}`, d)
  const out: any[] = []
  for (const a of inv?.assets || []) {
    const d = desc.get(`${a.classid}_${a.instanceid}`)
    if (!d || d.marketable !== 1) continue
    const name = d.market_hash_name || d.name
    out.push({
      asset_id: a.assetid, name, wear: wearOf(name), category: category(d.tags),
      tradable: d.tradable === 1,
      image_url: d.icon_url ? `https://community.cloudflare.steamstatic.com/economy/image/${d.icon_url}/256fx256f` : null,
    })
  }
  return out
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const user = await requireUser(req)
    if (!user) return json({ error: 'Нэвтэрнэ үү.' }, 401)

    const { data: prof } = await serviceClient().from('profiles').select('steam_id').eq('id', user.id).maybeSingle()
    const steamId = prof?.steam_id || (user.user_metadata as any)?.steam_id ||
      ((user.email || '').endsWith('@steam.skinsmn.shop') ? (user.email || '').split('@')[0] : '')
    if (!/^\d{17}$/.test(steamId)) return json({ error: 'Steam-ээр нэвтэрсэн бүртгэл шаардлагатай.', code: 'no_steam' }, 400)

    const r = await fetch(`https://steamcommunity.com/inventory/${steamId}/730/2?l=english&count=1000`, { headers: UA })
    if (r.status === 403 || r.status === 401) return json({ error: 'Таны Steam inventory хаалттай байна. Steam → Profile → Privacy Settings → Inventory-г «Public» болгоно уу.', code: 'private' }, 400)
    if (r.status === 429) return json({ error: 'Steam түр хязгаарласан. 1 минутын дараа дахин оролдоно уу.', code: 'rate' }, 429)
    if (!r.ok) return json({ error: `Steam inventory уншиж чадсангүй (${r.status}).` }, 502)
    const inv = await r.json()
    if (!inv || inv.success === false) return json({ error: 'Steam inventory хаалттай эсвэл хоосон байна.', code: 'private' }, 400)

    const [rate, prices] = await Promise.all([usdMnt(), usdPrices()])
    const markup = MARKUP()
    const items = parseInventory(inv).slice(0, 400).map((it) => {
      const usd = prices.get(it.name) ?? null
      const base = usd ? Math.round((usd * rate) / 1000) * 1000 : null
      return { ...it, price_usd: usd, base_mnt: base, price_mnt: base ? base + markup : null }
    })
    return json({ steam_id: steamId, rate, markup, priced: prices.size > 0, items })
  } catch (e) {
    console.error(e)
    return json({ error: String((e as Error)?.message || e) }, 500)
  }
})