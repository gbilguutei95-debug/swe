import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  const url = new URL(req.url)
  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const steamApiKey = Deno.env.get('STEAM_API_KEY') || ''
  const supabase = createClient(supabaseUrl, serviceKey)

  // Токен өгөх сайтыг хязгаарлана (open-redirect-ээс хамгаална). SITE_URL=https://танайсайт.com[,https://өөр.com]
  const allowed = [
    ...(Deno.env.get('SITE_URL') || '').split(',').map((x) => x.trim().replace(/\/$/, '')).filter(Boolean),
    'http://localhost:5173', 'http://localhost:4173', 'http://127.0.0.1:5173',
  ]
  const originOf = (u: string) => { try { return new URL(u).origin } catch { return '' } }
  const okSite = (u: string) => allowed.includes(originOf(u))

  const returnTo = url.searchParams.get('return_to')
  if (!url.searchParams.has('openid.mode') && returnTo) {
    if (!okSite(returnTo)) return new Response('Энэ сайт зөвшөөрөгдөөгүй. `supabase secrets set SITE_URL=https://таны-сайт` гэж тохируулна уу.', { status: 400 })
    // Edge runtime дотор req.url нь /functions/v1 угтваргүй байдаг тул буцах хаягийг өөрөө бүтнээр нь зохионо.
    const fnBase = `${supabaseUrl.replace(/\/$/, '')}/functions/v1/steam-auth`
    const callbackUrl = `${fnBase}?redirect_app=${encodeURIComponent(returnTo)}`
    const steamParams = new URLSearchParams({
      'openid.ns': 'http://specs.openid.net/auth/2.0',
      'openid.mode': 'checkid_setup',
      'openid.return_to': callbackUrl,
      'openid.realm': new URL(supabaseUrl).origin,
      'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select',
      'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select',
    })
    return Response.redirect(`https://steamcommunity.com/openid/login?${steamParams.toString()}`, 302)
  }

  const appBack = url.searchParams.get('redirect_app') || ''
  if (!okSite(appBack)) return new Response('Буруу redirect_app (SITE_URL тохируулаагүй байж магадгүй).', { status: 400 })

  const verifyParams = new URLSearchParams()
  url.searchParams.forEach((v, k) => {
    if (k.startsWith('openid.')) verifyParams.set(k, v)
  })
  verifyParams.set('openid.mode', 'check_authentication')

  const verifyRes = await fetch('https://steamcommunity.com/openid/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: verifyParams.toString(),
  })
  const verifyText = await verifyRes.text()
  if (!verifyText.includes('is_valid:true')) {
    return new Response('Steam OpenID verification failed', { status: 401 })
  }

  const claimedId = url.searchParams.get('openid.claimed_id') || ''
  const steamId = claimedId.split('/').pop()!
  const email = `${steamId}@steam.skinsmn.shop`

  let personaname = `Player_${steamId.slice(-4)}`
  let avatarfull = ''
  if (steamApiKey) {
    const sumRes = await fetch(
      `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/?key=${steamApiKey}&steamids=${steamId}`
    )
    const sumJson = await sumRes.json()
    const player = sumJson?.response?.players?.[0]
    if (player) {
      personaname = player.personaname
      avatarfull = player.avatarfull
    }
  }

  // Шинэ хэрэглэгч бол үүсгэнэ; аль хэдийн байвал алдаа буцаана — зүгээр, доор generateLink-ээр олно.
  await supabase.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { steam_id: steamId, steam_username: personaname, avatar_url: avatarfull },
  })

  const { data: linkData, error: linkErr } = await supabase.auth.admin.generateLink({ type: 'magiclink', email })
  const tokenHash = linkData?.properties?.hashed_token
  if (linkErr || !tokenHash) {
    return new Response(linkErr?.message || 'Auth link error', { status: 500 })
  }

  // Профайлыг шинэ болон хуучин хэрэглэгч хоёрт аль алинд нь шинэчилнэ (003 migration-д баганууд нэмэгдсэн).
  const userId = linkData.user?.id
  if (userId) {
    const { error: upErr } = await supabase.from('profiles').upsert({
      id: userId,
      email,
      steam_id: steamId,
      steam_username: personaname,
      steam_avatar: avatarfull,
    }, { onConflict: 'id' })
    if (upErr) console.error('profile upsert failed:', upErr.message)
  }

  // Supabase-ийн /verify биш, өөрийн сайт руу token_hash өгнө — клиент verifyOtp-оор нэвтрүүлнэ.
  const dest = new URL('/auth', appBack)
  dest.searchParams.set('steam_token', tokenHash)
  return Response.redirect(dest.toString(), 302)
})