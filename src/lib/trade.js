import { supabase } from './supabase'

const db = () => {
  if (!supabase) throw new Error('Supabase холбогдоогүй байна. .env файлаа шалгана уу.')
  return supabase
}

// Серверийн public.buyback_percent()-тэй ЯГ ИЖИЛ байх ёстой (зөвхөн урьдчилсан үнэ харуулахад; жинхэнэ дүнг сервер тооцно).
export const BUYBACK_PERCENT = 85
export const buybackQuote = (item) => Math.max(1, Math.round(Number(item.unit_price_mnt) * Number(item.quantity) * BUYBACK_PERCENT / 100))

export const CATEGORIES = ['Хутга', 'Бээлий', 'Буу', 'Agent']
export const WEARS = ['Factory New', 'Minimal Wear', 'Field-Tested', 'Well-Worn', 'Battle-Scarred']

function friendly(error) {
  const code = error?.code
  if (code === 'PGRST202' || code === '42883' || /could not find the function/i.test(error?.message || '')) {
    return new Error('Өгөгдлийн сангийн шинэчлэл дутуу байна: Supabase SQL Editor дээр 005_trade.sql-ийг ажиллуулна уу.')
  }
  if (code === '42P01' || /does not exist|schema cache/i.test(error?.message || '')) {
    return new Error('Өгөгдлийн сангийн шинэчлэл дутуу байна: 005_trade.sql-ийг ажиллуулна уу.')
  }
  return new Error(error?.message || 'Алдаа гарлаа.')
}

async function rpc(name, args) {
  const { data, error } = await db().rpc(name, args)
  if (error) throw friendly(error)
  return data
}

// ---------- Хэрэглэгч ----------
/** Төлбөр нь баталгаажсан захиалгуудын skin-үүд (татах / зарах сонголттой). */
export async function getMyInventory() {
  const { data, error } = await db()
    .from('order_items')
    .select('id,order_id,product_id,product_name,unit_price_mnt,quantity,fulfillment,fulfillment_at,orders!inner(status,created_at),products(image_url,rarity,wear,category)')
    .in('orders.status', ['paid', 'processing', 'completed'])
  if (error) throw friendly(error)
  return (data || []).sort((a, b) => new Date(b.orders.created_at) - new Date(a.orders.created_at))
}

export const requestWithdraw = (orderItemId) => rpc('request_item_withdraw', { p_order_item_id: orderItemId })
export const requestSellback = (orderItemId) => rpc('request_item_sellback', { p_order_item_id: orderItemId })

export function createSellRequest(f) {
  return rpc('create_sell_request', {
    p_name: f.name, p_category: f.category, p_wear: f.wear || null,
    p_float: f.float === '' || f.float == null ? null : Number(f.float),
    p_image_url: f.image_url || null, p_link: f.link || null,
    p_price: Math.round(Number(f.price) || 0),
  })
}

export const cancelSellRequest = (id) => rpc('cancel_sell_request', { p_id: id })

export async function getMySellRequests() {
  const { data, error } = await db().from('sell_requests').select('*').order('created_at', { ascending: false }).limit(100)
  if (error) throw friendly(error)
  return data || []
}

/** Steam inventory + USD→MNT үнэ (Edge function: steam-inventory). */
export async function getSteamInventory() {
  if (!supabase) throw new Error('Supabase холбогдоогүй байна.')
  const { data, error } = await supabase.functions.invoke('steam-inventory', { body: {} })
  if (error) {
    let msg = error.message
    try { const j = await error.context?.json?.(); if (j?.error) msg = j.error } catch { /* ignore */ }
    throw new Error(msg || 'Steam inventory уншиж чадсангүй.')
  }
  return data
}