import { supabase } from './supabase'

export async function getProducts() {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('products')
    .select('*')
    .eq('is_active', true)
    .order('created_at', { ascending: false })
  if (error) throw error
  return data || []
}

export function startSteamLogin() {
  const baseUrl = import.meta.env.VITE_SUPABASE_URL
  if (!baseUrl) throw new Error('VITE_SUPABASE_URL тохируулаагүй байна.')
  const returnTo = `${window.location.origin}/`
  window.location.href = `${baseUrl}/functions/v1/steam-auth?return_to=${encodeURIComponent(returnTo)}`
}

export async function validatePromoCode(code) {
  const clean = (code || '').trim().toUpperCase()
  if (!clean || !supabase) return null
  const { data, error } = await supabase
    .from('promo_codes')
    .select('*')
    .eq('code', clean)
    .eq('is_active', true)
    .maybeSingle()
  if (error) throw error
  return data
}

export async function getUserProfile(userId) {
  if (!supabase || !userId) return null
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle()
  if (error) throw error
  return data
}

// Профайл мөр дутуу (шинэ) хэрэглэгчид зориулж — 003 migration ажиллаагүй бол чимээгүй алгасна.
async function ensureProfile() {
  try { await supabase.rpc('ensure_profile') } catch { /* ignore */ }
}

function friendlyOrderError(error) {
  const msg = error?.message || 'Захиалга үүсгэхэд алдаа гарлаа.'
  // PGRST202 / 42883: функц олдсонгүй → migration ажиллуулаагүй
  if (error?.code === 'PGRST202' || error?.code === '42883' || /could not find the function/i.test(msg)) {
    return new Error('Өгөгдлийн сангийн шинэчлэл дутуу байна: Supabase SQL Editor дээр 002, 003 migration-г ажиллуулна уу.')
  }
  if (error?.code === '23503') return new Error('Сагсан дахь бараа өөрчлөгдсөн байна. Сагсаа цэвэрлээд дахин сонгоно уу.')
  return new Error(msg)
}

export async function createOrder(cart, options = {}) {
  const { paymentMethod = 'qpay', promoCode = null, tradeUrl = '', card = null } = options
  if (!cart.length) throw new Error('Сагс хоосон байна.')

  if (!supabase) {
    const total = cart.reduce((s, x) => s + Number(x.price_mnt) * Number(x.quantity), 0)
    return {
      order_id: crypto.randomUUID(), status: 'pending', total_mnt: total, payment_method: paymentMethod, demo: true,
      card_brand: card?.brand || null, card_last4: card?.last4 || null,
    }
  }

  await ensureProfile()

  // Үнэ, сток, promo-г сервер (place_order) дээр шалгана — браузерын дүнд найдахгүй.
  // Картын дугаар, CVC, хугацааг сервер рүү ИЛГЭЭХГҮЙ: зөвхөн брэнд + сүүлийн 4 орон.
  const args = {
    p_items: cart.map(x => ({ product_id: x.id, quantity: x.quantity })),
    p_payment_method: paymentMethod,
    p_promo_code: promoCode || null,
    p_trade_url: tradeUrl || null,
  }
  if (paymentMethod === 'card') {
    args.p_card_brand = card?.brand || null
    args.p_card_last4 = card?.last4 || null
  }
  const { data, error } = await supabase.rpc('place_order', args)
  if (error) throw friendlyOrderError(error)
  return data
}

// ---- Профайл / захиалгын түүх ----
const TRADE_URL_RE = /^https:\/\/steamcommunity\.com\/tradeoffer\/new\/\?partner=\d+&token=[\w-]+$/
export const isValidTradeUrl = (v) => TRADE_URL_RE.test((v || '').trim())

export async function saveTradeUrl(tradeUrl) {
  if (!supabase) throw new Error('Supabase холбогдоогүй байна.')
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) throw new Error('Эхлээд нэвтэрнэ үү.')
  const value = (tradeUrl || '').trim()
  if (value && !isValidTradeUrl(value)) throw new Error('Trade URL буруу байна. Жишээ: https://steamcommunity.com/tradeoffer/new/?partner=123456&token=AbCdEf12')
  await ensureProfile()
  const { data: rows, error } = await supabase.from('profiles').update({ trade_url: value || null }).eq('id', auth.user.id).select('id')
  if (error) throw error
  if (!rows?.length) throw new Error('Профайл олдсонгүй. Дахин нэвтэрч үзнэ үү.')
}

export async function getMyOrders() {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('orders')
    .select('*,order_items(product_name,quantity,unit_price_mnt)')
    .order('created_at', { ascending: false })
  if (error) throw error
  return data ?? []
}
