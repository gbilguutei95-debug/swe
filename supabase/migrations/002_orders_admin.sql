-- 002: захиалгын урсгал, админ хэсэг, зургийн storage
-- Supabase SQL Editor дээр 001-ийн дараа ажиллуулна. Дахин ажиллуулахад аюулгүй (idempotent).

-- ---------- profiles ----------
alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists trade_url text;
alter table public.profiles add column if not exists balance_mnt bigint not null default 0;

alter table public.profiles drop constraint if exists profiles_trade_url_format;
alter table public.profiles add constraint profiles_trade_url_format
  check (trade_url is null or trade_url ~ '^https://steamcommunity\.com/tradeoffer/new/\?partner=[0-9]+&token=[A-Za-z0-9_-]+$');

-- SECURITY: хэрэглэгч өөрийн role / balance_mnt-г өөрчилж чадахгүй. Зөвхөн эдгээр багана:
revoke update on public.profiles from authenticated;
grant update (display_name, trade_url) on public.profiles to authenticated;

-- email-ийг профайл руу хуулна (админ захиалагчийг таних)
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles(id, display_name, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name',''), new.email)
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

update public.profiles p set email = u.email from auth.users u where u.id = p.id and p.email is null;

-- ---------- orders ----------
alter table public.orders add column if not exists discount_mnt bigint not null default 0;
alter table public.orders add column if not exists promo_code text;
alter table public.orders add column if not exists payment_method text not null default 'qpay';
alter table public.orders add column if not exists trade_url text;
alter table public.orders add column if not exists admin_note text;
alter table public.order_items alter column product_id drop not null;

-- ---------- promo_codes ----------
create table if not exists public.promo_codes (
  code text primary key,
  discount_type text not null check (discount_type in ('percent','flat')),
  discount_value bigint not null check (discount_value > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.promo_codes enable row level security;
drop policy if exists "Public can read active promo" on public.promo_codes;
create policy "Public can read active promo" on public.promo_codes for select using (is_active = true or public.is_admin());
drop policy if exists "Admins manage promo" on public.promo_codes;
create policy "Admins manage promo" on public.promo_codes for all using (public.is_admin()) with check (public.is_admin());
insert into public.promo_codes(code, discount_type, discount_value) values
  ('SKIN10','percent',10), ('WELCOME5000','flat',5000), ('CS2MN','percent',5)
on conflict do nothing;

-- ---------- place_order: үнэ, сток, хөнгөлөлтийг СЕРВЕР дээр шалгана ----------
create or replace function public.place_order(
  p_items jsonb,
  p_payment_method text default 'qpay',
  p_promo_code text default null,
  p_trade_url text default null
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_item jsonb;
  v_prod public.products%rowtype;
  v_qty int;
  v_subtotal bigint := 0;
  v_discount bigint := 0;
  v_total bigint;
  v_promo public.promo_codes%rowtype;
  v_order_id uuid;
  v_balance bigint;
  v_trade text;
  v_status text := 'pending';
  v_lines jsonb := '[]'::jsonb;
begin
  if v_uid is null then raise exception 'Захиалга хийхийн тулд нэвтэрнэ үү.'; end if;
  if p_payment_method not in ('qpay','card','balance') then raise exception 'Төлбөрийн төрөл буруу.'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Сагс хоосон байна.'; end if;

  -- бүтээгдэхүүн түгжиж, сток шалгаад хасна
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := coalesce((v_item->>'quantity')::int, 0);
    if v_qty < 1 then raise exception 'Тоо ширхэг буруу байна.'; end if;
    begin
      select * into v_prod from public.products where id = (v_item->>'product_id')::uuid for update;
    exception when invalid_text_representation then
      raise exception 'Демо бүтээгдэхүүнийг захиалах боломжгүй.';
    end;
    if not found or not v_prod.is_active then raise exception 'Бүтээгдэхүүн олдсонгүй эсвэл идэвхгүй байна.'; end if;
    if v_prod.stock < v_qty then raise exception '"%" — үлдэгдэл хүрэлцэхгүй (%) ш.', v_prod.name, v_prod.stock; end if;
    update public.products set stock = stock - v_qty, updated_at = now() where id = v_prod.id;
    v_subtotal := v_subtotal + v_prod.price_mnt * v_qty;
    v_lines := v_lines || jsonb_build_object('product_id', v_prod.id, 'name', v_prod.name, 'price', v_prod.price_mnt, 'qty', v_qty);
  end loop;

  -- promo
  if coalesce(trim(p_promo_code),'') <> '' then
    select * into v_promo from public.promo_codes where code = upper(trim(p_promo_code)) and is_active;
    if not found then raise exception 'Promo code буруу эсвэл хүчингүй.'; end if;
    v_discount := case when v_promo.discount_type = 'percent'
      then round(v_subtotal * v_promo.discount_value / 100.0)
      else least(v_subtotal, v_promo.discount_value) end;
  end if;
  v_total := greatest(0, v_subtotal - v_discount);

  -- хэтэвчээр төлөх
  if p_payment_method = 'balance' then
    select balance_mnt into v_balance from public.profiles where id = v_uid for update;
    if coalesce(v_balance,0) < v_total then raise exception 'Хэтэвчний үлдэгдэл хүрэлцэхгүй байна.'; end if;
    update public.profiles set balance_mnt = balance_mnt - v_total where id = v_uid;
    v_status := 'paid';
  end if;

  select coalesce(nullif(trim(p_trade_url),''), trade_url) into v_trade from public.profiles where id = v_uid;

  insert into public.orders(user_id, status, total_mnt, discount_mnt, promo_code, payment_method, trade_url)
  values (v_uid, v_status, v_total, v_discount, case when v_discount > 0 then upper(trim(p_promo_code)) end, p_payment_method, v_trade)
  returning id into v_order_id;

  for v_item in select * from jsonb_array_elements(v_lines) loop
    insert into public.order_items(order_id, product_id, product_name, unit_price_mnt, quantity)
    values (v_order_id, (v_item->>'product_id')::uuid, v_item->>'name', (v_item->>'price')::bigint, (v_item->>'qty')::int);
    insert into public.inventory_events(product_id, order_id, event_type, quantity, note)
    values ((v_item->>'product_id')::uuid, v_order_id, 'reserved', (v_item->>'qty')::int, 'Захиалгаар нөөцөлсөн');
  end loop;

  return jsonb_build_object('order_id', v_order_id, 'status', v_status, 'total_mnt', v_total,
    'discount_mnt', v_discount, 'payment_method', p_payment_method, 'has_trade_url', v_trade is not null);
end;
$$;
revoke all on function public.place_order(jsonb, text, text, text) from public;
grant execute on function public.place_order(jsonb, text, text, text) to authenticated;

-- ---------- админ: захиалгын төлөв солих (цуцлахад сток буцаана) ----------
create or replace function public.admin_set_order_status(p_order_id uuid, p_status text, p_note text default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_it record;
begin
  if not public.is_admin() then raise exception 'Эрх хүрэлцэхгүй.'; end if;
  if p_status not in ('pending','paid','processing','completed','cancelled','refunded') then raise exception 'Төлөв буруу.'; end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Захиалга олдсонгүй.'; end if;
  if v_order.status = p_status then return; end if;

  -- цуцлах/буцаах үед сток нөхөж, хэтэвчээр төлсөн бол мөнгийг буцаана
  if p_status in ('cancelled','refunded') and v_order.status not in ('cancelled','refunded') then
    for v_it in select product_id, quantity from public.order_items where order_id = p_order_id and product_id is not null loop
      update public.products set stock = stock + v_it.quantity, updated_at = now() where id = v_it.product_id;
      insert into public.inventory_events(product_id, order_id, event_type, quantity, note)
      values (v_it.product_id, p_order_id, 'cancelled', v_it.quantity, 'Админ: '||p_status);
    end loop;
    if v_order.payment_method = 'balance' and v_order.status <> 'pending' and v_order.user_id is not null then
      update public.profiles set balance_mnt = balance_mnt + v_order.total_mnt where id = v_order.user_id;
    end if;
  end if;
  -- цуцлагдсан захиалгыг дахин идэвхжүүлэх боломжгүй (сток алдагдахаас сэргийлнэ)
  if v_order.status in ('cancelled','refunded') then raise exception 'Цуцлагдсан захиалгын төлөвийг өөрчлөх боломжгүй.'; end if;

  update public.orders set status = p_status, admin_note = coalesce(p_note, admin_note), updated_at = now() where id = p_order_id;
  if p_status = 'paid' then
    update public.payments set status = 'paid', paid_at = now() where order_id = p_order_id and status = 'pending';
  end if;
end;
$$;
revoke all on function public.admin_set_order_status(uuid, text, text) from public;
grant execute on function public.admin_set_order_status(uuid, text, text) to authenticated;

-- ---------- админ: хэрэглэгчийн дансыг тохируулах / role солих ----------
create or replace function public.admin_update_user(p_user_id uuid, p_role text default null, p_balance_delta bigint default 0)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Эрх хүрэлцэхгүй.'; end if;
  if p_role is not null and p_role not in ('customer','admin') then raise exception 'Role буруу.'; end if;
  if p_user_id = auth.uid() and p_role = 'customer' then raise exception 'Өөрийн админ эрхийг хасах боломжгүй.'; end if;
  update public.profiles set
    role = coalesce(p_role, role),
    balance_mnt = greatest(0, balance_mnt + coalesce(p_balance_delta,0))
  where id = p_user_id;
end;
$$;
revoke all on function public.admin_update_user(uuid, text, bigint) from public;
grant execute on function public.admin_update_user(uuid, text, bigint) to authenticated;

-- ---------- зургийн storage (админ upload, нийтэд харагдана) ----------
insert into storage.buckets(id, name, public) values ('products','products', true) on conflict (id) do nothing;
drop policy if exists "Public read product images" on storage.objects;
create policy "Public read product images" on storage.objects for select using (bucket_id = 'products');
drop policy if exists "Admins upload product images" on storage.objects;
create policy "Admins upload product images" on storage.objects for insert with check (bucket_id = 'products' and public.is_admin());
drop policy if exists "Admins delete product images" on storage.objects;
create policy "Admins delete product images" on storage.objects for delete using (bucket_id = 'products' and public.is_admin());

-- ---------- Админ болгох: өөрийн бүртгэлийн имэйлээр ----------
-- update public.profiles set role='admin' where email='ТАНЫ_ИМЭЙЛ';
