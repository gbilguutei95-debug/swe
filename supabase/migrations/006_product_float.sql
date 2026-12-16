-- 006: бараанд float утга нэмнэ (зах зээл дээрх popup-д харагдана).
alter table public.products add column if not exists float_value numeric(8,6);
alter table public.products drop constraint if exists products_float_range;
alter table public.products add constraint products_float_range check (float_value is null or (float_value >= 0 and float_value <= 1));

-- Хэрэглэгчийн зарсан skin батлагдаж зах зээлд гарахад float-ыг бараанд автоматаар хуулна.
create or replace function public.sell_request_copy_float()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.status = 'approved' and new.product_id is not null and new.float_value is not null then
    update public.products set float_value = new.float_value where id = new.product_id and float_value is null;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_sell_request_copy_float on public.sell_requests;
create trigger trg_sell_request_copy_float after update of status on public.sell_requests
  for each row when (new.status = 'approved') execute function public.sell_request_copy_float();
