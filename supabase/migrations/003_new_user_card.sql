-- 003: шинэ хэрэглэгчийн захиалгын алдаа засвар + картаар төлөх мэдээлэл
-- Supabase SQL Editor дээр 002-ийн дараа ажиллуулна. Дахин ажиллуулахад аюулгүй (idempotent).

-- ---------- 1. Steam профайлын баганууд ----------
-- steam-auth function эдгээр баганууд руу бичдэг байсан ч байгаагүй тул алдаа чимээгүй залгигдаж байсан.
alter table public.profiles add column if not exists steam_id text;
alter table public.profiles add column if not exists steam_username text;
alter table public.profiles add column if not exists steam_avatar text;

-- ---------- 2. Профайл мөр дутуу хэрэглэгчдийг нөхөх ----------
-- Trigger суухаас өмнө эсвэл алдаатай үүссэн хэрэглэгчид профайлгүй байж болно.
insert into public.profiles(id, display_name, email)
select u.id, coalesce(u.raw_user_meta_data->>'display_name',''), u.email
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id);

-- Нэвтэрсэн хэрэглэгч өөрийн профайл мөрийг (байхгүй бол) үүсгэнэ.
  create or replace function public.ensure_profile()
  returns void
  language plpgsql security definer set search_path = public
  as $$
  begin
    if auth.uid() is null then return; end if;
    insert into public.profiles(id, display_name, email)
    select u.id, coalesce(u.raw_user_meta_data->>'display_name',''), u.email
    from auth.users u where u.id = auth.uid()
    on conflict (id) do nothing;
  end;
  $$;
  revoke all on function public.ensure_profile() from public;
  grant execute on function public.ensure_profile() to authenticated;

-- ---------- 3. Картын мэдээлэл (зөвхөн брэнд + сүүлийн 4 орон) ----------
-- Картын дугаар, CVC, хугацааг хэзээ ч хадгалахгүй.
alter table public.orders add column if not exists card_brand text;
alter table public.orders add column if not exists card_last4 text;
alter table public.orders drop constraint if exists orders_card_last4_format;
alter table public.orders add constraint orders_card_last4_format
  check (card_last4 is null or card_last4 ~ '^[0-9]{4}$');

-- ---------- 4. place_order: профайлыг өөрөө баталгаажуулдаг болгоно ----------
drop function if exists public.place_order(jsonb, text, text, text);
drop function if exists public.place_order(jsonb, text, text, text, text, text);

create or replace function public.place_order(
  p_items jsonb,
  p_payment_method text default 'qpay',
  p_promo_code text default null,
  p_trade_url text default null,
  p_card_brand text default null,
  p_card_last4 text default null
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
  v_last4 text := null;
  v_brand text := null;
begin
  if v_uid is null then raise exception 'Захиалга хийхийн тулд нэвтэрнэ үү.'; end if;
  if p_payment_method not in ('qpay','card','balance') then raise exception 'Төлбөрийн төрөл буруу.'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Сагс хоосон байна.'; end if;

  -- ШИНЭ ХЭРЭГЛЭГЧ: профайл мөр байхгүй бол үүсгэнэ (хэтэвч, trade URL-тай холбоотой алдаанаас сэргийлнэ)
  insert into public.profiles(id, display_name, email)
  select u.id, coalesce(u.raw_user_meta_data->>'display_name',''), u.email
  from auth.users u where u.id = v_uid
  on conflict (id) do nothing;

  if p_payment_method = 'card' then
    if coalesce(p_card_last4,'') !~ '^[0-9]{4}$' then raise exception 'Картын мэдээлэл дутуу байна.'; end if;
    v_last4 := p_card_last4;
    v_brand := left(coalesce(nullif(trim(p_card_brand),''), 'Карт'), 20);
  end if;

  -- бүтээгдэхүүн түгжиж, сток шалгаад хасна
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := coalesce((v_item->>'quantity')::int, 0);
    if v_qty < 1 then raise exception 'Тоо ширхэг буруу байна.'; end if;
    begin
      select * into v_prod from public.products where id = (v_item->>'product_id')::uuid for update;
    exception when invalid_text_representation then
      raise exception 'Демо бүтээгдэхүүнийг захиалах боломжгүй. Админ хэсгээс жинхэнэ бараа нэмнэ үү.';
    end;
    if not found or not v_prod.is_active then raise exception 'Бүтээгдэхүүн олдсонгүй эсвэл идэвхгүй байна. Сагсаа шинэчилнэ үү.'; end if;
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

  insert into public.orders(user_id, status, total_mnt, discount_mnt, promo_code, payment_method, trade_url, card_brand, card_last4)
  values (v_uid, v_status, v_total, v_discount, case when v_discount > 0 then upper(trim(p_promo_code)) end,
          p_payment_method, v_trade, v_brand, v_last4)
  returning id into v_order_id;

  for v_item in select * from jsonb_array_elements(v_lines) loop
    insert into public.order_items(order_id, product_id, product_name, unit_price_mnt, quantity)
    values (v_order_id, (v_item->>'product_id')::uuid, v_item->>'name', (v_item->>'price')::bigint, (v_item->>'qty')::int);
    insert into public.inventory_events(product_id, order_id, event_type, quantity, note)
    values ((v_item->>'product_id')::uuid, v_order_id, 'reserved', (v_item->>'qty')::int, 'Захиалгаар нөөцөлсөн');
  end loop;

  return jsonb_build_object('order_id', v_order_id, 'status', v_status, 'total_mnt', v_total,
    'discount_mnt', v_discount, 'payment_method', p_payment_method, 'has_trade_url', v_trade is not null,
    'card_brand', v_brand, 'card_last4', v_last4);
end;
$$;
revoke all on function public.place_order(jsonb, text, text, text, text, text) from public;
grant execute on function public.place_order(jsonb, text, text, text, text, text) to authenticated;
