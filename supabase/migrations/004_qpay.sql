-- 004: QPay бодит төлбөр (захиалга + данс цэнэглэлт)
-- Supabase SQL Editor дээр 003-ын дараа ажиллуулна. Дахин ажиллуулахад аюулгүй (idempotent).
--
-- Зарчим: төлөгдсөн гэж тэмдэглэх эрх ЗӨВХӨН edge function-д (service_role) байна.
-- Хэрэглэгчийн браузер захиалга/цэнэглэлтийг "paid" болгож, дансанд мөнгө нэмж чадахгүй.

-- ---------- 1. orders: QPay талбарууд ----------
-- qpay_invoice_id, qpay_qr_image 001-д аль хэдийн байгаа.
alter table public.orders add column if not exists qpay_short_url text;
alter table public.orders add column if not exists qpay_deeplinks jsonb;
alter table public.orders add column if not exists paid_at timestamptz;

-- ---------- 2. deposits: данс цэнэглэлт ----------
create table if not exists public.deposits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  amount_mnt bigint not null check (amount_mnt > 0),
  bonus_mnt bigint not null default 0 check (bonus_mnt >= 0),
  method text not null default 'qpay',
  promo_code text,
  status text not null default 'pending',
  qpay_invoice_id text,
  qpay_qr_image text,
  qpay_short_url text,
  qpay_deeplinks jsonb,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
-- Хуучин (гараар үүсгэсэн) deposits хүснэгт байсан бол дутуу баганыг нөхнө.
alter table public.deposits add column if not exists user_id uuid references auth.users(id);
alter table public.deposits add column if not exists bonus_mnt bigint not null default 0;
alter table public.deposits add column if not exists method text not null default 'qpay';
alter table public.deposits add column if not exists promo_code text;
alter table public.deposits add column if not exists status text not null default 'pending';
alter table public.deposits add column if not exists qpay_invoice_id text;
alter table public.deposits add column if not exists qpay_qr_image text;
alter table public.deposits add column if not exists qpay_short_url text;
alter table public.deposits add column if not exists qpay_deeplinks jsonb;
alter table public.deposits add column if not exists paid_at timestamptz;

alter table public.deposits enable row level security;
drop policy if exists "Users read own deposits" on public.deposits;
create policy "Users read own deposits" on public.deposits for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "Admins manage deposits" on public.deposits;
create policy "Admins manage deposits" on public.deposits for all using (public.is_admin()) with check (public.is_admin());

-- SECURITY: өмнөх хувилбар браузераас deposits руу "paid" мөр шууд бичиж, adjust_wallet_balance-г дууддаг байсан.
-- Одоо хэрэглэгч зөвхөн уншина; бичих бүх зүйл доорх функцүүдээр дамжина.
revoke insert, update, delete on public.deposits from anon, authenticated;
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig from pg_proc p
           join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname = 'adjust_wallet_balance'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', r.sig);
  end loop;
end $$;

-- ---------- 3. Цэнэглэлтийн хүсэлт үүсгэх (дүн, promo-г СЕРВЕР дээр шалгана) ----------
create or replace function public.create_deposit(p_amount bigint, p_promo text default null)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_promo public.promo_codes%rowtype;
  v_bonus bigint := 0;
  v_code text := null;
  v_id uuid;
begin
  if v_uid is null then raise exception 'Данс цэнэглэхийн тулд нэвтэрнэ үү.'; end if;
  if p_amount is null or p_amount < 1000 then raise exception 'Хамгийн багадаа 1,000 ₮ цэнэглэнэ үү.'; end if;
  if p_amount > 10000000 then raise exception 'Нэг удаагийн цэнэглэлт дээд тал нь 10,000,000 ₮.'; end if;

  if coalesce(trim(p_promo),'') <> '' then
    select * into v_promo from public.promo_codes where code = upper(trim(p_promo)) and is_active;
    if not found then raise exception 'Promo code буруу эсвэл хүчингүй.'; end if;
    v_bonus := case when v_promo.discount_type = 'percent'
      then round(p_amount * v_promo.discount_value / 100.0)
      else least(p_amount, v_promo.discount_value) end;
    v_code := v_promo.code;
  end if;

  -- профайл мөр байхгүй шинэ хэрэглэгчид үүсгэнэ
  insert into public.profiles(id, display_name, email)
  select u.id, coalesce(u.raw_user_meta_data->>'display_name',''), u.email
  from auth.users u where u.id = v_uid
  on conflict (id) do nothing;

  insert into public.deposits(user_id, amount_mnt, bonus_mnt, method, promo_code, status)
  values (v_uid, p_amount, v_bonus, 'qpay', v_code, 'pending')
  returning id into v_id;

  return jsonb_build_object('deposit_id', v_id, 'amount_mnt', p_amount, 'bonus_mnt', v_bonus, 'promo_code', v_code);
end;
$$;
revoke all on function public.create_deposit(bigint, text) from public, anon;
grant execute on function public.create_deposit(bigint, text) to authenticated;

-- ---------- 4. Төлөгдсөн гэж тэмдэглэх (ЗӨВХӨН service_role) ----------
-- Захиалга: pending → paid. Дахин дуудахад аюулгүй (idempotent).
create or replace function public.qpay_mark_order_paid(p_order_id uuid, p_invoice_id text, p_paid bigint)
returns text
language plpgsql security definer set search_path = public
as $$
declare
  v_order public.orders%rowtype;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then return 'not_found'; end if;
  if v_order.payment_method <> 'qpay' then return 'wrong_method'; end if;
  if v_order.qpay_invoice_id is distinct from p_invoice_id then return 'invoice_mismatch'; end if;

  if v_order.status in ('paid','processing','completed') then return 'paid'; end if;

  if v_order.status in ('cancelled','refunded') then
    -- Захиалга цуцлагдсаны дараа төлбөр орсон: сток буцаасан тул автоматаар биелүүлэхгүй, админд мэдэгдэнэ.
    update public.orders set admin_note = left(coalesce(admin_note || E'\n', '') ||
      'QPay төлбөр (' || p_paid || ' ₮) цуцлагдсан захиалга дээр орсон — гараар буцаалт хийнэ үү.', 2000)
    where id = p_order_id and coalesce(admin_note,'') not like '%цуцлагдсан захиалга дээр орсон%';
    return 'needs_review';
  end if;

  if p_paid < v_order.total_mnt then return 'underpaid'; end if;

  update public.orders set status = 'paid', paid_at = now(), updated_at = now() where id = p_order_id;
  update public.payments set status = 'paid', paid_at = now()
    where order_id = p_order_id and provider = 'qpay' and status = 'pending';
  return 'paid';
end;
$$;
revoke all on function public.qpay_mark_order_paid(uuid, text, bigint) from public, anon, authenticated;
grant execute on function public.qpay_mark_order_paid(uuid, text, bigint) to service_role;

-- Цэнэглэлт: pending → paid + хэтэвчид (дүн + бонус) нэмнэ. Нэг л удаа ажиллана.
create or replace function public.qpay_mark_deposit_paid(p_deposit_id uuid, p_invoice_id text, p_paid bigint)
returns text
language plpgsql security definer set search_path = public
as $$
declare
  v_dep public.deposits%rowtype;
begin
  select * into v_dep from public.deposits where id = p_deposit_id for update;
  if not found then return 'not_found'; end if;
  if v_dep.qpay_invoice_id is distinct from p_invoice_id then return 'invoice_mismatch'; end if;
  if v_dep.status = 'paid' then return 'paid'; end if;
  if p_paid < v_dep.amount_mnt then return 'underpaid'; end if;

  update public.deposits set status = 'paid', paid_at = now() where id = p_deposit_id;
  update public.profiles set balance_mnt = balance_mnt + v_dep.amount_mnt + v_dep.bonus_mnt where id = v_dep.user_id;
  return 'paid';
end;
$$;
revoke all on function public.qpay_mark_deposit_paid(uuid, text, bigint) from public, anon, authenticated;
grant execute on function public.qpay_mark_deposit_paid(uuid, text, bigint) to service_role;

-- ---------- 5. Төлөгдөөгүй QPay захиалгыг цуцлах (сток буцаана) ----------
-- Хэрэглэгч төлөхгүй орхисон захиалга сток барьсаар үлдэхээс сэргийлнэ.
-- Хэрэглэх: select public.qpay_expire_orders(60);   (60 минутаас хуучирсан pending QPay захиалгыг цуцална)
-- Автоматжуулах (Database → Extensions → pg_cron асаасны дараа):
--   select cron.schedule('qpay-expire', '*/15 * * * *', $$select public.qpay_expire_orders(60)$$);
create or replace function public.qpay_expire_orders(p_minutes int default 60)
returns int
language plpgsql security definer set search_path = public
as $$
declare
  v_o record;
  v_it record;
  v_n int := 0;
begin
  for v_o in
    select id from public.orders
    where status = 'pending' and payment_method = 'qpay' and created_at < now() - make_interval(mins => p_minutes)
    for update skip locked
  loop
    for v_it in select product_id, quantity from public.order_items where order_id = v_o.id and product_id is not null loop
      update public.products set stock = stock + v_it.quantity, updated_at = now() where id = v_it.product_id;
      insert into public.inventory_events(product_id, order_id, event_type, quantity, note)
      values (v_it.product_id, v_o.id, 'cancelled', v_it.quantity, 'QPay төлбөр хугацаандаа орсонгүй');
    end loop;
    update public.orders set status = 'cancelled', updated_at = now() where id = v_o.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;
revoke all on function public.qpay_expire_orders(int) from public, anon, authenticated;
grant execute on function public.qpay_expire_orders(int) to service_role;
