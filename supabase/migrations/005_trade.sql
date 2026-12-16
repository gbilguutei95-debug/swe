-- 005: Skin зарах (хэрэглэгч → сайт), худалдан авсан skin-ээ татах/буцааж зарах, сарын тайлан
-- Supabase SQL Editor дээр 002, 004-ийн дараа ажиллуулна. Дахин ажиллуулахад аюулгүй (idempotent).

-- ---------- 1. QPay: QR текст хадгалах (frontend өөрөө QR зурна) ----------
alter table public.orders   add column if not exists qpay_qr_text text;
alter table public.deposits add column if not exists qpay_qr_text text;

-- ---------- 2. Худалдан авсан skin бүрийн төлөв ----------
-- owned: сайтад хадгалагдаж буй · withdraw_requested: Steam руу татах хүсэлт · withdrawn: админ илгээсэн
-- sell_pending: буцааж зарах хүсэлт хүлээгдэж буй · sold_back: сайт буцааж авсан
alter table public.order_items add column if not exists fulfillment text not null default 'owned';
alter table public.order_items add column if not exists fulfillment_at timestamptz;
alter table public.order_items drop constraint if exists order_items_fulfillment_check;
alter table public.order_items add constraint order_items_fulfillment_check
  check (fulfillment in ('owned','withdraw_requested','withdrawn','sell_pending','sold_back'));

-- ---------- 3. Зарах хүсэлтүүд ----------
create table if not exists public.sell_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  source text not null default 'own' check (source in ('own','purchase')),  -- own: өөрийн skin · purchase: манайхаас авсан skin-ээ буцаах
  order_item_id uuid references public.order_items(id) on delete set null,
  product_id uuid references public.products(id) on delete set null,       -- сайтад гаргасан бараа
  name text not null,
  category text not null default 'Буу',
  wear text,
  float_value numeric(8,6),
  image_url text,
  link text,                                    -- Steam inspect / market холбоос
  quantity integer not null default 1 check (quantity > 0),
  asking_price_mnt bigint not null check (asking_price_mnt > 0),
  payout_mnt bigint check (payout_mnt is null or payout_mnt > 0),
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  admin_note text,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users(id)
);
create index if not exists sell_requests_user_idx on public.sell_requests(user_id, created_at desc);
create index if not exists sell_requests_status_idx on public.sell_requests(status, created_at desc);

alter table public.sell_requests enable row level security;
drop policy if exists "Users read own sell requests" on public.sell_requests;
create policy "Users read own sell requests" on public.sell_requests for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "Admins manage sell requests" on public.sell_requests;
create policy "Admins manage sell requests" on public.sell_requests for all using (public.is_admin()) with check (public.is_admin());
-- Хэрэглэгч шууд бичихгүй — зөвхөн доорх функцээр
revoke insert, update, delete on public.sell_requests from anon, authenticated;
grant select on public.sell_requests to authenticated;

-- Буцаан авах хувь (хэрэглэгч манайхаас авсан skin-ээ буцааж зарахад). Админ шийдвэрлэхдээ дүнг өөрчилж болно.
create or replace function public.buyback_percent() returns int language sql immutable as $$ select 85 $$;

-- ---------- 4. Хэрэглэгч: өөрийн skin зарах хүсэлт ----------
create or replace function public.create_sell_request(
  p_name text, p_category text, p_wear text, p_float numeric, p_image_url text, p_link text, p_price bigint
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null then raise exception 'Skin зарахын тулд нэвтэрнэ үү.'; end if;
  if coalesce(trim(p_name),'') = '' or length(trim(p_name)) > 120 then raise exception 'Skin-ийн нэр 1–120 тэмдэгт байна.'; end if;
  if p_price is null or p_price < 1000 then raise exception 'Үнэ хамгийн багадаа 1,000 ₮.'; end if;
  if p_price > 100000000 then raise exception 'Үнэ хэт өндөр байна.'; end if;
  if p_float is not null and (p_float < 0 or p_float > 1) then raise exception 'Float 0–1 хооронд байна.'; end if;
  if (select count(*) from public.sell_requests where user_id = v_uid and status = 'pending') >= 10 then
    raise exception 'Хүлээгдэж буй хүсэлт 10-аас олон байж болохгүй. Админ шийдвэрлэтэл хүлээнэ үү.';
  end if;

  insert into public.profiles(id, display_name, email)
  select u.id, coalesce(u.raw_user_meta_data->>'display_name',''), u.email from auth.users u where u.id = v_uid
  on conflict (id) do nothing;

  insert into public.sell_requests(user_id, source, name, category, wear, float_value, image_url, link, asking_price_mnt)
  values (v_uid, 'own', trim(p_name), coalesce(nullif(trim(p_category),''),'Буу'), nullif(trim(p_wear),''), p_float,
          nullif(trim(p_image_url),''), nullif(trim(p_link),''), p_price)
  returning id into v_id;
  return jsonb_build_object('id', v_id);
end;
$$;
revoke all on function public.create_sell_request(text,text,text,numeric,text,text,bigint) from public, anon;
grant execute on function public.create_sell_request(text,text,text,numeric,text,text,bigint) to authenticated;

-- ---------- 5. Хэрэглэгч: худалдан авсан skin-ээ Steam руу татах хүсэлт ----------
create or replace function public.request_item_withdraw(p_order_item_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_it public.order_items%rowtype;
  v_order public.orders%rowtype;
  v_trade text;
begin
  if auth.uid() is null then raise exception 'Нэвтэрнэ үү.'; end if;
  select * into v_it from public.order_items where id = p_order_item_id for update;
  if not found then raise exception 'Skin олдсонгүй.'; end if;
  select * into v_order from public.orders where id = v_it.order_id;
  if v_order.user_id <> auth.uid() then raise exception 'Энэ skin таных биш.'; end if;
  if v_order.status not in ('paid','processing','completed') then raise exception 'Төлбөр баталгаажаагүй захиалгын skin-ийг татах боломжгүй.'; end if;
  if v_it.fulfillment <> 'owned' then raise exception 'Энэ skin дээр аль хэдийн үйлдэл хийгдсэн байна.'; end if;
  select trade_url into v_trade from public.profiles where id = auth.uid();
  if v_trade is null then raise exception 'Эхлээд профайл дээрээ Steam Trade URL-аа оруулна уу.'; end if;
  update public.order_items set fulfillment = 'withdraw_requested', fulfillment_at = now() where id = p_order_item_id;
end;
$$;
revoke all on function public.request_item_withdraw(uuid) from public, anon;
grant execute on function public.request_item_withdraw(uuid) to authenticated;

-- ---------- 6. Хэрэглэгч: манайхаас авсан skin-ээ буцааж зарах ----------
create or replace function public.request_item_sellback(p_order_item_id uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_it public.order_items%rowtype;
  v_order public.orders%rowtype;
  v_prod public.products%rowtype;
  v_price bigint;
  v_id uuid;
begin
  if auth.uid() is null then raise exception 'Нэвтэрнэ үү.'; end if;
  select * into v_it from public.order_items where id = p_order_item_id for update;
  if not found then raise exception 'Skin олдсонгүй.'; end if;
  select * into v_order from public.orders where id = v_it.order_id;
  if v_order.user_id <> auth.uid() then raise exception 'Энэ skin таных биш.'; end if;
  if v_order.status not in ('paid','processing','completed') then raise exception 'Төлбөр баталгаажаагүй захиалгын skin-ийг зарах боломжгүй.'; end if;
  if v_it.fulfillment <> 'owned' then raise exception 'Энэ skin дээр аль хэдийн үйлдэл хийгдсэн байна.'; end if;

  v_price := greatest(1, round(v_it.unit_price_mnt * v_it.quantity * public.buyback_percent() / 100.0));
  if v_it.product_id is not null then select * into v_prod from public.products where id = v_it.product_id; end if;

  insert into public.sell_requests(user_id, source, order_item_id, product_id, name, category, wear, image_url, quantity, asking_price_mnt)
  values (auth.uid(), 'purchase', v_it.id, v_it.product_id, v_it.product_name,
          coalesce(v_prod.category,'Буу'), v_prod.wear, v_prod.image_url, v_it.quantity, v_price)
  returning id into v_id;
  update public.order_items set fulfillment = 'sell_pending', fulfillment_at = now() where id = v_it.id;
  return jsonb_build_object('id', v_id, 'asking_price_mnt', v_price);
end;
$$;
revoke all on function public.request_item_sellback(uuid) from public, anon;
grant execute on function public.request_item_sellback(uuid) to authenticated;

-- ---------- 7. Хэрэглэгч: хүлээгдэж буй хүсэлтээ цуцлах ----------
create or replace function public.cancel_sell_request(p_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare v_r public.sell_requests%rowtype;
begin
  select * into v_r from public.sell_requests where id = p_id for update;
  if not found or v_r.user_id <> auth.uid() then raise exception 'Хүсэлт олдсонгүй.'; end if;
  if v_r.status <> 'pending' then raise exception 'Зөвхөн хүлээгдэж буй хүсэлтийг цуцлах боломжтой.'; end if;
  update public.sell_requests set status = 'cancelled', decided_at = now() where id = p_id;
  if v_r.order_item_id is not null then
    update public.order_items set fulfillment = 'owned', fulfillment_at = now() where id = v_r.order_item_id and fulfillment = 'sell_pending';
  end if;
end;
$$;
revoke all on function public.cancel_sell_request(uuid) from public, anon;
grant execute on function public.cancel_sell_request(uuid) to authenticated;

-- ---------- 8. Админ: хүсэлтийг батлах / татгалзах ----------
-- Батлахад: хэрэглэгчийн хэтэвчид payout орно, skin сайтын зах зээлд (stock) гарна.
create or replace function public.admin_decide_sell_request(
  p_id uuid, p_approve boolean, p_payout bigint default null, p_list_price bigint default null, p_note text default null
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_r public.sell_requests%rowtype;
  v_payout bigint;
  v_list bigint;
  v_pid uuid;
begin
  if not public.is_admin() then raise exception 'Эрх хүрэлцэхгүй.'; end if;
  select * into v_r from public.sell_requests where id = p_id for update;
  if not found then raise exception 'Хүсэлт олдсонгүй.'; end if;
  if v_r.status <> 'pending' then raise exception 'Энэ хүсэлт аль хэдийн шийдвэрлэгдсэн.'; end if;

  if not p_approve then
    update public.sell_requests set status = 'rejected', admin_note = p_note, decided_at = now(), decided_by = auth.uid() where id = p_id;
    if v_r.order_item_id is not null then
      update public.order_items set fulfillment = 'owned', fulfillment_at = now() where id = v_r.order_item_id and fulfillment = 'sell_pending';
    end if;
    return jsonb_build_object('status', 'rejected');
  end if;

  v_payout := coalesce(p_payout, v_r.asking_price_mnt);
  if v_payout <= 0 then raise exception 'Олгох дүн 0-ээс их байх ёстой.'; end if;

  -- 1) хэрэглэгчийн дансанд мөнгө
  update public.profiles set balance_mnt = balance_mnt + v_payout where id = v_r.user_id;

  -- 2) skin-ийг зах зээлд гаргана
  if v_r.product_id is not null and exists (select 1 from public.products where id = v_r.product_id) then
    update public.products set stock = stock + v_r.quantity, is_active = true, updated_at = now() where id = v_r.product_id;
    v_pid := v_r.product_id;
    insert into public.inventory_events(product_id, event_type, quantity, note)
    values (v_pid, 'restocked', v_r.quantity, 'Хэрэглэгчээс буцаан авсан');
  else
    v_list := coalesce(p_list_price, round(v_payout * 1.15));
    insert into public.products(category, name, description, price_mnt, image_url, wear, stock, is_active)
    values (v_r.category, v_r.name, 'Хэрэглэгчээс худалдан авсан'||case when v_r.float_value is not null then ' · float '||v_r.float_value::text else '' end,
            v_list, v_r.image_url, v_r.wear, v_r.quantity, true)
    returning id into v_pid;
    insert into public.inventory_events(product_id, event_type, quantity, note)
    values (v_pid, 'created', v_r.quantity, 'Хэрэглэгчээс худалдан авсан');
  end if;

  update public.sell_requests set status = 'approved', payout_mnt = v_payout, product_id = v_pid, admin_note = p_note,
         decided_at = now(), decided_by = auth.uid() where id = p_id;
  if v_r.order_item_id is not null then
    update public.order_items set fulfillment = 'sold_back', fulfillment_at = now() where id = v_r.order_item_id;
  end if;
  return jsonb_build_object('status', 'approved', 'payout_mnt', v_payout, 'product_id', v_pid);
end;
$$;
revoke all on function public.admin_decide_sell_request(uuid, boolean, bigint, bigint, text) from public, anon;
grant execute on function public.admin_decide_sell_request(uuid, boolean, bigint, bigint, text) to authenticated;

-- ---------- 9. Админ: Steam руу илгээсэн гэж тэмдэглэх ----------
create or replace function public.admin_mark_withdrawn(p_order_item_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Эрх хүрэлцэхгүй.'; end if;
  update public.order_items set fulfillment = 'withdrawn', fulfillment_at = now()
  where id = p_order_item_id and fulfillment = 'withdraw_requested';
  if not found then raise exception 'Татах хүсэлт олдсонгүй.'; end if;
end;
$$;
revoke all on function public.admin_mark_withdrawn(uuid) from public, anon;
grant execute on function public.admin_mark_withdrawn(uuid) to authenticated;

-- ---------- 10. Админ: сарын тайлан (зарагдсан / хэрэглэгчээс авсан) ----------
create or replace function public.admin_monthly_report(p_months int default 12)
returns table (
  month date,
  sold_items bigint, sold_orders bigint, sold_mnt bigint,
  bought_items bigint, bought_own_items bigint, bought_buyback_items bigint, bought_mnt bigint
)
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Эрх хүрэлцэхгүй.'; end if;
  return query
  with months as (
    select generate_series(date_trunc('month', now()) - make_interval(months => greatest(1, least(p_months, 60)) - 1),
                           date_trunc('month', now()), interval '1 month')::date as m
  ),
  o as (
    select date_trunc('month', coalesce(ord.paid_at, ord.created_at))::date as m,
           count(*) as n_orders, coalesce(sum(ord.total_mnt),0)::bigint as mnt,
           coalesce(sum((select sum(oi.quantity) from public.order_items oi where oi.order_id = ord.id)),0)::bigint as items
    from public.orders ord where ord.status in ('paid','processing','completed') group by 1
  ),
  b as (
    select date_trunc('month', sr.decided_at)::date as m,
           coalesce(sum(sr.quantity),0)::bigint as items,
           coalesce(sum(sr.quantity) filter (where sr.source = 'own'),0)::bigint as own_items,
           coalesce(sum(sr.quantity) filter (where sr.source = 'purchase'),0)::bigint as bb_items,
           coalesce(sum(sr.payout_mnt),0)::bigint as mnt
    from public.sell_requests sr where sr.status = 'approved' group by 1
  )
  select months.m,
         coalesce(o.items,0), coalesce(o.n_orders,0), coalesce(o.mnt,0),
         coalesce(b.items,0), coalesce(b.own_items,0), coalesce(b.bb_items,0), coalesce(b.mnt,0)
  from months left join o on o.m = months.m left join b on b.m = months.m
  order by months.m desc;
end;
$$;
revoke all on function public.admin_monthly_report(int) from public, anon;
grant execute on function public.admin_monthly_report(int) to authenticated;
