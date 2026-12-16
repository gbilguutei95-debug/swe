import { supabase } from './supabase'

const db = () => {
  if (!supabase) throw new Error('Supabase холбогдоогүй байна. .env файлаа шалгана уу.')
  return supabase
}

// ---------- Бараа ----------
export async function getAllProducts() {
  const { data, error } = await db().from('products').select('*').order('created_at', { ascending: false })
  if (error) throw error
  return data || []
}

const clean = (f) => ({
  name: f.name.trim(),
  category: f.category,
  price_mnt: Math.max(0, Math.round(Number(f.price_mnt) || 0)),
  stock: Math.max(0, Math.round(Number(f.stock) || 0)),
  image_url: f.image_url?.trim() || null,
  rarity: f.rarity?.trim() || null,
  wear: f.wear?.trim() || null,
  description: f.description?.trim() || null,
  float_value: f.float_value === '' || f.float_value == null ? null : Math.min(1, Math.max(0, Number(f.float_value))),
})

export async function addProduct(f) {
  const { data, error } = await db().from('products').insert({ ...clean(f), is_active: true }).select().single()
  if (error) throw error
  return data
}

export async function updateProduct(id, patch) {
  const body = 'name' in patch ? { ...clean(patch), updated_at: new Date().toISOString() } : { ...patch, updated_at: new Date().toISOString() }
  const { error } = await db().from('products').update(body).eq('id', id)
  if (error) throw error
}

export async function deleteProduct(id) {
  const { error } = await db().from('products').delete().eq('id', id)
  if (error) {
    // order_items / inventory_events-д холбогдсон бол устгахын оронд нуухыг санал болгоно
    if (error.code === '23503') throw new Error('Энэ бараа захиалгад ашиглагдсан тул устгах боломжгүй. «Нуух» товчоор нуугаарай.')
    throw error
  }
}

export async function uploadProductImage(file) {
  if (file.size > 3 * 1024 * 1024) throw new Error('Зураг 3MB-аас бага байх ёстой.')
  const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '')
  const path = `${crypto.randomUUID()}.${ext}`
  const { error } = await db().storage.from('products').upload(path, file, { contentType: file.type, upsert: false })
  if (error) throw new Error('Зураг upload хийгдсэнгүй: ' + error.message)
  return db().storage.from('products').getPublicUrl(path).data.publicUrl
}

// ---------- Захиалга ----------
export async function getAdminOrders() {
  const d = db()
  const { data: orders, error } = await d
    .from('orders')
    .select('*, order_items(id,product_name,quantity,unit_price_mnt)')
    .order('created_at', { ascending: false })
    .limit(500)
  if (error) throw error
  const ids = [...new Set((orders || []).map(o => o.user_id).filter(Boolean))]
  let profiles = {}
  if (ids.length) {
    const { data: ps } = await d.from('profiles').select('id,email,display_name,trade_url').in('id', ids)
    profiles = Object.fromEntries((ps || []).map(p => [p.id, p]))
  }
  return (orders || []).map(o => ({ ...o, customer: profiles[o.user_id] || null }))
}

export async function setOrderStatus(id, status, note = null) {
  const { error } = await db().rpc('admin_set_order_status', { p_order_id: id, p_status: status, p_note: note })
  if (error) throw new Error(error.message)
}

// ---------- Хэрэглэгч ----------
export async function getUsers() {
  const { data, error } = await db().from('profiles').select('id,email,display_name,role,balance_mnt,trade_url,created_at').order('created_at', { ascending: false })
  if (error) throw error
  return data || []
}

export async function updateUser(id, { role = null, balanceDelta = 0 } = {}) {
  const { error } = await db().rpc('admin_update_user', { p_user_id: id, p_role: role, p_balance_delta: balanceDelta })
  if (error) throw new Error(error.message)
}

// ---------- Promo ----------
export async function getPromos() {
  const { data, error } = await db().from('promo_codes').select('*').order('created_at', { ascending: false })
  if (error) throw error
  return data || []
}

export async function savePromo({ code, discount_type, discount_value }) {
  const { error } = await db().from('promo_codes').upsert({
    code: code.trim().toUpperCase(), discount_type, discount_value: Math.round(Number(discount_value)), is_active: true,
  })
  if (error) throw error
}

export async function setPromoActive(code, is_active) {
  const { error } = await db().from('promo_codes').update({ is_active }).eq('code', code)
  if (error) throw error
}

export async function deletePromo(code) {
  const { error } = await db().from('promo_codes').delete().eq('code', code)
  if (error) throw error
}

// ---------- Skin зарах хүсэлт / татах хүсэлт / сарын тайлан ----------
export async function getSellRequests() {
  const d = db()
  const { data, error } = await d.from('sell_requests').select('*').order('created_at', { ascending: false }).limit(500)
  if (error) throw new Error(error.message.includes('sell_requests') ? '005_trade.sql ажиллуулаагүй байна.' : error.message)
  const ids = [...new Set((data || []).map(r => r.user_id))]
  let profiles = {}
  if (ids.length) {
    const { data: ps } = await d.from('profiles').select('id,email,display_name,trade_url').in('id', ids)
    profiles = Object.fromEntries((ps || []).map(p => [p.id, p]))
  }
  return (data || []).map(r => ({ ...r, customer: profiles[r.user_id] || null }))
}

export async function decideSellRequest(id, approve, { payout = null, listPrice = null, note = null } = {}) {
  const { data, error } = await db().rpc('admin_decide_sell_request', {
    p_id: id, p_approve: approve, p_payout: payout, p_list_price: listPrice, p_note: note,
  })
  if (error) throw new Error(error.message)
  return data
}

export async function getWithdrawRequests() {
  const d = db()
  const { data, error } = await d
    .from('order_items')
    .select('id,product_name,quantity,unit_price_mnt,fulfillment,fulfillment_at,orders!inner(id,user_id,status,trade_url,created_at)')
    .in('fulfillment', ['withdraw_requested', 'withdrawn'])
    .order('fulfillment_at', { ascending: false })
    .limit(300)
  if (error) throw new Error(error.message.includes('fulfillment') ? '005_trade.sql ажиллуулаагүй байна.' : error.message)
  const ids = [...new Set((data || []).map(r => r.orders.user_id))]
  let profiles = {}
  if (ids.length) {
    const { data: ps } = await d.from('profiles').select('id,email,trade_url').in('id', ids)
    profiles = Object.fromEntries((ps || []).map(p => [p.id, p]))
  }
  return (data || []).map(r => ({ ...r, customer: profiles[r.orders.user_id] || null }))
}

export async function markWithdrawn(orderItemId) {
  const { error } = await db().rpc('admin_mark_withdrawn', { p_order_item_id: orderItemId })
  if (error) throw new Error(error.message)
}

export async function getMonthlyReport(months = 12) {
  const { data, error } = await db().rpc('admin_monthly_report', { p_months: months })
  if (error) throw new Error(/does not exist|could not find/i.test(error.message) ? '005_trade.sql ажиллуулаагүй байна.' : error.message)
  return data || []
}

export async function getPendingTradeCount() {
  try {
    const d = db()
    const [a, b] = await Promise.all([
      d.from('sell_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      d.from('order_items').select('id', { count: 'exact', head: true }).eq('fulfillment', 'withdraw_requested'),
    ])
    return { sell: a.count || 0, withdraw: b.count || 0 }
  } catch { return { sell: 0, withdraw: 0 } }
}