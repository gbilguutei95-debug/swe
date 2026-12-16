import { supabase } from './supabase'

// Edge function-ий алдааны мессежийг гаргаж авна (FunctionsHttpError → body.error)
async function call(name, body) {
  if (!supabase) throw new Error('Supabase холбогдоогүй тул QPay ажиллахгүй (demo горим).')
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (error) {
    let msg = error.message
    try { const j = await error.context?.json?.(); if (j?.error) msg = j.error } catch { /* ignore */ }
    const err = new Error(msg || 'QPay алдаа.')
    err.status = error.context?.status
    throw err
  }
  return data
}

/** kind: 'order' | 'deposit'. Буцаах: { invoice_id, qr_image, short_url, deeplinks[] } */
export const createQpayInvoice = (kind, id) => call('qpay-create-invoice', { kind, id })

/** Буцаах: { status: 'pending' | 'paid' | 'cancelled' | ... } */
export const checkQpayPayment = (kind, id) => call('qpay-check', { kind, id })

/** Туршилтын горим (QPAY_TEST_MODE=true) — төлбөрийг QPay-гүйгээр баталгаажуулна. */
export const qpayTestPay = (kind, id) => call('qpay-test-pay', { kind, id })

/** Нэхэмжлэхтэй (pending) цэнэглэлт үүсгэнэ — дүн, promo-г сервер шалгана. */
export async function createDepositIntent(amountMnt, promoCode) {
  if (!supabase) throw new Error('Supabase холбогдоогүй тул цэнэглэх боломжгүй (demo горим).')
  const { data, error } = await supabase.rpc('create_deposit', { p_amount: amountMnt, p_promo: promoCode || null })
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') {
      throw new Error('Өгөгдлийн сангийн шинэчлэл дутуу байна: Supabase SQL Editor дээр 004_qpay.sql-ийг ажиллуулна уу.')
    }
    throw new Error(error.message)
  }
  return data
}
