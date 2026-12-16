

## Шинэчлэлт (v2): нэвтрэх, захиалгын popup, админ

1. Supabase → SQL Editor дээр `supabase/migrations/002_orders_admin.sql`-ийг ажиллуулна (001-ийн дараа; дахин ажиллуулахад аюулгүй).
2. Өөрийгөө админ болгох (бүртгүүлсний дараа):
   `update public.profiles set role='admin' where email='ТАНЫ_ИМЭЙЛ';`
3. Админ самбар: `/admin` — Хяналт, Захиалга, Бараа, Хэрэглэгч, Promo.
4. Бараа зураг upload хийхэд `products` storage bucket (002-д үүснэ) ашиглана.

## Шинэчлэлт (v3): шинэ хэрэглэгчийн захиалга, картын форм, профайл

1. Supabase → SQL Editor дээр `supabase/migrations/003_new_user_card.sql`-ийг ажиллуулна (002-ийн дараа; дахин ажиллуулахад аюулгүй).
   - Профайл мөр дутуу хэрэглэгчдийг нөхөж, `place_order` шинэ хэрэглэгчид профайл үүсгэдэг болно.
   - Steam профайлын баганууд (`steam_id`, `steam_username`, `steam_avatar`) болон картын `card_brand`, `card_last4` нэмэгдэнэ.
2. Steam нэвтрэлтийн function-ийг дахин deploy хийнэ: `supabase functions deploy steam-auth`.
3. Картаар төлөхөд картын дугаар, CVC, хугацаа сервер рүү ЯВАХГҮЙ — зөвхөн брэнд + сүүлийн 4 орон хадгалагдана. Жинхэнэ картын төлбөр авахын тулд төлбөрийн gateway (банкны e-commerce, Stripe гэх мэт) холбох шаардлагатай.


## Шинэчлэлт (v4): QPay бодит төлбөр + cinematic дизайн

### QPay тохиргоо
1. Supabase → SQL Editor дээр `supabase/migrations/004_qpay.sql`-ийг ажиллуулна (003-ын дараа; дахин ажиллуулахад аюулгүй).
   - `deposits` хүснэгт, `create_deposit`, `qpay_mark_order_paid`, `qpay_mark_deposit_paid` функцүүд нэмэгдэнэ.
   - **Аюулгүй байдал:** хэрэглэгч браузераас цэнэглэлтийг "paid" болгох, `adjust_wallet_balance` дуудах эрхийг хассан.
2. QPay нууц түлхүүрүүдийг (frontend / `VITE_` хувьсагчид ХЭЗЭЭ Ч БИШ):
   ```
   supabase secrets set QPAY_USERNAME=... QPAY_PASSWORD=... QPAY_INVOICE_CODE=...
   # Sandbox турших бол нэмэх:
   supabase secrets set QPAY_BASE_URL=https://merchant-sandbox.qpay.mn/v2
   ```
   (Production-д `QPAY_BASE_URL` оруулахгүй — анхдагч нь `https://merchant.qpay.mn/v2`.)
3. Function-уудыг deploy хийнэ:
   ```
   supabase functions deploy qpay-create-invoice
   supabase functions deploy qpay-check
   supabase functions deploy qpay-callback --no-verify-jwt
   ```
   `qpay-callback` public байх ёстой (QPay дуудна) тул `--no-verify-jwt`. Callback нь query-д итгэхгүй — QPay-ээс `payment/check`-ээр дахин баталгаажуулж байж л "paid" болгоно.
4. Урсгал: захиалга → `place_order` (pending) → `qpay-create-invoice` → QR + банкны апп холбоос → 3 сек тутам `qpay-check` + QPay callback → `paid`.
   Төлөгдөөгүй захиалгыг профайлаас "QPay-ээр төлөх" товчоор үргэлжлүүлнэ. Данс цэнэглэлт мөн ижил урсгалтай.
5. Төлөгдөөгүй захиалгын сток чөлөөлөх: `select public.qpay_expire_orders(60);` (pg_cron-оор автоматжуулах заавар 004 файлд).

### Анхаар
- Картаар төлөх нь одоо ч gateway-гүй (зөвхөн брэнд + сүүлийн 4 орон бүртгэнэ, мөнгө авахгүй). Цэнэглэлтээс карт түр хаасан.
- Фонтууд (`@fontsource/*`) өөрсдөө host хийгдэнэ → `npm install` хийнэ.


## Шинэчлэлт (v5): Туршилтын QPay, Skin зарах, Миний skin, админ тайлан

### Migration (дарааллаар)
`001 → 002 → 003 → 004_qpay.sql → 005_trade.sql` (Supabase SQL Editor). 002/003-гүйгээр 004, 005 ажиллахгүй (`profiles.email` гэх мэт баганууд 002-д).

### Туршилтын горим ("Тест" товч) — QPay эрхгүйгээр бүх урсгалыг харуулах
```
supabase secrets set QPAY_TEST_MODE=true
supabase functions deploy qpay-create-invoice
supabase functions deploy qpay-check
supabase functions deploy qpay-callback --no-verify-jwt
supabase functions deploy qpay-test-pay
```
- QPay-ийн username/password/invoice_code ТОХИРУУЛААГҮЙ бол QR-г өөрөө үүсгэнэ (mock нэхэмжлэх `TEST-...`).
- Төлбөрийн цонхон дээр **Төлбөр шалгах** болон **Тест** товч гарна. «Тест» → «Төлбөр амжилттай!» pop-up, дансны үлдэгдэл шууд өөрчлөгдөнө.
- **Жинхэнэ ашиглалтад заавал унтраана:** `supabase secrets unset QPAY_TEST_MODE` (унтраасны дараа «Тест» товч гарахгүй, `qpay-test-pay` 403 өгнө).

### Шинэ боломжууд
- **Skin зарах** (`/sell`): хэрэглэгч өөрийн skin-ийн хүсэлт илгээнэ → админ шалгаад батлахад мөнгө хэрэглэгчийн дансанд орж, skin зах зээлд (stock) гарна.
- **Миний skin** (`/inventory`): манайхаас авсан skin бүр дээр **Steam руу татах** эсвэл **сайтад буцааж зарах** (авсан үнийн 85%, админ дүнг өөрчилж болно). Төлбөр амжилттай болмогц pop-up дээр энэ сонголт гарна. Буцааж зарсан мөнгөөр илүү үнэтэй skin авч upgrade хийнэ.
- **Админ → Зарах хүсэлт**: батлах/татгалзах (олгох дүн, зах зээлийн үнэ), Steam руу татах хүсэлтүүд (Trade URL + «Илгээсэн»).
- **Админ → Сарын тайлан**: сар бүрийн зарагдсан skin, орлого, хэрэглэгчээс авсан skin (өөрийн / буцаан авалт), олгосон дүн.
- Бүх мөнгөний үйлдэл (дансанд нэмэх, `paid` болгох) зөвхөн серверийн функцээр хийгдэнэ.
- Buyback хувийг өөрчлөх бол `buyback_percent()` (SQL) болон `BUYBACK_PERCENT` (`src/lib/trade.js`)-ийг хамт өөрчилнө.
