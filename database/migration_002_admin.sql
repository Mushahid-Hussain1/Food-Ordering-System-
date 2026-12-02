-- =====================================================================
--  Migration 002 — Admin order management, customers, payments, realtime
--
--  Run ONCE in Supabase SQL Editor (new query tab) on a database that
--  already has schema.sql applied. Safe: it does NOT delete any data.
--  (schema.sql already contains all of this for fresh installs.)
-- =====================================================================

-- ---------- profiles: store email so admins can see it ----------
alter table public.profiles add column if not exists email text;

update public.profiles p
set email = u.email
from auth.users u
where u.id = p.id and p.email is null;

create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, phone, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    new.raw_user_meta_data ->> 'phone',
    new.email
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- ---------- orders: walk-in customers, payment status, source ----------
alter table public.orders alter column user_id drop not null;
alter table public.orders add column if not exists customer_name  text not null default '';
alter table public.orders add column if not exists payment_status text not null default 'unpaid';
alter table public.orders add column if not exists source         text not null default 'online';
alter table public.orders add column if not exists updated_at     timestamptz not null default now();

do $$
begin
  alter table public.orders add constraint orders_payment_status_check
    check (payment_status in ('unpaid', 'paid', 'refunded'));
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.orders add constraint orders_source_check
    check (source in ('online', 'admin'));
exception when duplicate_object then null;
end $$;

-- Keep a customer's order history even if their account is deleted
alter table public.orders drop constraint if exists orders_user_id_fkey;
alter table public.orders add constraint orders_user_id_fkey
  foreign key (user_id) references public.profiles(id) on delete set null;

update public.orders o
set customer_name = p.full_name
from public.profiles p
where p.id = o.user_id and o.customer_name = '';

create index if not exists orders_status_idx on public.orders (status);

-- ---------- order status rules (trigger) ----------
-- * cancelling returns items to stock (whoever cancels)
-- * cancelled orders cannot be reopened, delivered orders cannot be cancelled
-- * delivered orders are marked paid automatically
create or replace function public.orders_before_update()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if old.status = 'cancelled' and new.status <> 'cancelled' then
    raise exception 'Cancelled orders cannot be reopened';
  end if;

  if new.status = 'cancelled' and old.status <> 'cancelled' then
    if old.status = 'delivered' then
      raise exception 'Delivered orders cannot be cancelled';
    end if;
    update products p
    set stock = p.stock + oi.quantity
    from order_items oi
    where oi.order_id = new.id and oi.product_id = p.id;
  end if;

  if new.status = 'delivered' and old.status <> 'delivered' then
    new.payment_status := 'paid';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists orders_before_update on public.orders;
create trigger orders_before_update
  before update on public.orders
  for each row execute function public.orders_before_update();

-- ---------- checkout (customer) now stores the customer name ----------
create or replace function public.place_order(
  p_address        text,
  p_phone          text,
  p_notes          text default null,
  p_payment_method text default 'cod'
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_user      uuid := auth.uid();
  v_name      text;
  v_order_id  uuid;
  v_subtotal  numeric(10,2) := 0;
  v_fee       numeric(10,2);
  r           record;
begin
  if v_user is null then
    raise exception 'You must be logged in to place an order';
  end if;
  if char_length(trim(coalesce(p_address, ''))) < 10 then
    raise exception 'Please enter a complete delivery address';
  end if;
  if trim(coalesce(p_phone, '')) !~ '^\+?[0-9 -]{10,15}$' then
    raise exception 'Please enter a valid phone number';
  end if;
  if p_payment_method not in ('cod', 'card') then
    raise exception 'Invalid payment method';
  end if;
  if not exists (select 1 from cart_items where user_id = v_user) then
    raise exception 'Your cart is empty';
  end if;

  select full_name into v_name from profiles where id = v_user;

  for r in
    select c.quantity, p.name, p.price, p.stock, p.is_available
    from cart_items c
    join products p on p.id = c.product_id
    where c.user_id = v_user
    for update of p
  loop
    if not r.is_available then
      raise exception '% is currently unavailable', r.name;
    end if;
    if r.stock < r.quantity then
      raise exception 'Only % left in stock for %', r.stock, r.name;
    end if;
    v_subtotal := v_subtotal + r.price * r.quantity;
  end loop;

  v_fee := case when v_subtotal >= 2000 then 0 else 150 end;

  insert into orders (user_id, customer_name, subtotal, delivery_fee, total, address, phone, notes, payment_method, source)
  values (
    v_user, coalesce(v_name, ''), v_subtotal, v_fee, v_subtotal + v_fee,
    trim(p_address), trim(p_phone), nullif(trim(coalesce(p_notes, '')), ''), p_payment_method, 'online'
  )
  returning id into v_order_id;

  insert into order_items (order_id, product_id, product_name, unit_price, quantity)
  select v_order_id, p.id, p.name, p.price, c.quantity
  from cart_items c
  join products p on p.id = c.product_id
  where c.user_id = v_user;

  update products p
  set stock = p.stock - c.quantity
  from cart_items c
  where c.product_id = p.id and c.user_id = v_user;

  delete from cart_items where user_id = v_user;

  return v_order_id;
end;
$$;

-- ---------- cancel: customers (pending only) or admins (any active order) ----------
create or replace function public.cancel_order(p_order_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_status text;
  v_owner  uuid;
begin
  select status, user_id into v_status, v_owner
  from orders where id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found';
  end if;

  if not public.is_admin() then
    if v_owner is distinct from auth.uid() then
      raise exception 'You are not allowed to cancel this order';
    end if;
    if v_status <> 'pending' then
      raise exception 'The kitchen has already started this order. Please call the restaurant to cancel.';
    end if;
  end if;

  if v_status in ('cancelled', 'delivered') then
    raise exception 'This order can no longer be cancelled';
  end if;

  -- the orders_before_update trigger returns the items to stock
  update orders set status = 'cancelled' where id = p_order_id;
end;
$$;

-- ---------- internal helper: validate items, save them, reduce stock ----------
-- p_items = [{"product_id": "...", "quantity": 2}, ...]   returns the subtotal
create or replace function public._write_order_items(p_order_id uuid, p_items jsonb)
returns numeric
language plpgsql security definer set search_path = public
as $$
declare
  v_subtotal numeric(10,2) := 0;
  v_wanted   integer;
  v_found    integer;
  r          record;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Add at least one item to the order';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) e
    where coalesce((e ->> 'quantity')::int, 0) < 1 or (e ->> 'quantity')::int > 100
  ) then
    raise exception 'Each quantity must be between 1 and 100';
  end if;

  -- lock the products involved
  perform 1 from products
  where id in (select (e ->> 'product_id')::uuid from jsonb_array_elements(p_items) e)
  order by id
  for update;

  select count(distinct e ->> 'product_id') into v_wanted from jsonb_array_elements(p_items) e;
  select count(*) into v_found from products
  where id in (select (e ->> 'product_id')::uuid from jsonb_array_elements(p_items) e);
  if v_found <> v_wanted then
    raise exception 'One or more menu items no longer exist';
  end if;

  for r in
    select p.id, p.name, p.price, p.stock, i.quantity
    from (
      select (e ->> 'product_id')::uuid as product_id, sum((e ->> 'quantity')::int)::int as quantity
      from jsonb_array_elements(p_items) e
      group by 1
    ) i
    join products p on p.id = i.product_id
  loop
    if r.stock < r.quantity then
      raise exception 'Only % left in stock for %', r.stock, r.name;
    end if;
    insert into order_items (order_id, product_id, product_name, unit_price, quantity)
    values (p_order_id, r.id, r.name, r.price, r.quantity);
    update products set stock = stock - r.quantity where id = r.id;
    v_subtotal := v_subtotal + r.price * r.quantity;
  end loop;

  return v_subtotal;
end;
$$;

-- ---------- admin: create an order (phone / walk-in / on behalf of a customer) ----------
create or replace function public.admin_create_order(
  p_customer_name  text,
  p_phone          text,
  p_address        text,
  p_notes          text,
  p_payment_method text,
  p_payment_status text,
  p_items          jsonb,
  p_user_id        uuid default null
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_order_id uuid;
  v_subtotal numeric(10,2);
  v_fee      numeric(10,2);
begin
  if not public.is_admin() then
    raise exception 'Only admins can create orders here';
  end if;
  if char_length(trim(coalesce(p_customer_name, ''))) < 2 then
    raise exception 'Please enter the customer name';
  end if;
  if trim(coalesce(p_phone, '')) !~ '^\+?[0-9 -]{10,15}$' then
    raise exception 'Please enter a valid phone number';
  end if;
  if char_length(trim(coalesce(p_address, ''))) < 5 then
    raise exception 'Please enter the delivery address';
  end if;
  if p_payment_method not in ('cod', 'card') then
    raise exception 'Invalid payment method';
  end if;
  if p_payment_status not in ('unpaid', 'paid') then
    raise exception 'Invalid payment status';
  end if;
  if p_user_id is not null and not exists (select 1 from profiles where id = p_user_id) then
    raise exception 'Customer account not found';
  end if;

  insert into orders (user_id, customer_name, phone, address, notes, payment_method, payment_status, source,
                      subtotal, delivery_fee, total)
  values (p_user_id, trim(p_customer_name), trim(p_phone), trim(p_address), nullif(trim(coalesce(p_notes, '')), ''),
          p_payment_method, p_payment_status, 'admin', 0, 0, 0)
  returning id into v_order_id;

  v_subtotal := public._write_order_items(v_order_id, p_items);
  v_fee := case when v_subtotal >= 2000 then 0 else 150 end;

  update orders
  set subtotal = v_subtotal, delivery_fee = v_fee, total = v_subtotal + v_fee
  where id = v_order_id;

  return v_order_id;
end;
$$;

-- ---------- admin: edit an active order (details + items) ----------
create or replace function public.admin_update_order(
  p_order_id       uuid,
  p_customer_name  text,
  p_phone          text,
  p_address        text,
  p_notes          text,
  p_payment_method text,
  p_items          jsonb
)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_status   text;
  v_subtotal numeric(10,2);
  v_fee      numeric(10,2);
begin
  if not public.is_admin() then
    raise exception 'Only admins can edit orders';
  end if;

  select status into v_status from orders where id = p_order_id for update;
  if not found then
    raise exception 'Order not found';
  end if;
  if v_status in ('delivered', 'cancelled') then
    raise exception 'Delivered or cancelled orders cannot be edited';
  end if;
  if char_length(trim(coalesce(p_customer_name, ''))) < 2 then
    raise exception 'Please enter the customer name';
  end if;
  if trim(coalesce(p_phone, '')) !~ '^\+?[0-9 -]{10,15}$' then
    raise exception 'Please enter a valid phone number';
  end if;
  if char_length(trim(coalesce(p_address, ''))) < 5 then
    raise exception 'Please enter the delivery address';
  end if;
  if p_payment_method not in ('cod', 'card') then
    raise exception 'Invalid payment method';
  end if;

  -- put the old items back in stock, then write the new list
  update products p
  set stock = p.stock + oi.quantity
  from order_items oi
  where oi.order_id = p_order_id and oi.product_id = p.id;

  delete from order_items where order_id = p_order_id;

  v_subtotal := public._write_order_items(p_order_id, p_items);
  v_fee := case when v_subtotal >= 2000 then 0 else 150 end;

  update orders
  set customer_name  = trim(p_customer_name),
      phone          = trim(p_phone),
      address        = trim(p_address),
      notes          = nullif(trim(coalesce(p_notes, '')), ''),
      payment_method = p_payment_method,
      subtotal       = v_subtotal,
      delivery_fee   = v_fee,
      total          = v_subtotal + v_fee
  where id = p_order_id;
end;
$$;

-- ---------- admin: delete an order (returns stock if it was still active) ----------
create or replace function public.admin_delete_order(p_order_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_status text;
begin
  if not public.is_admin() then
    raise exception 'Only admins can delete orders';
  end if;

  select status into v_status from orders where id = p_order_id for update;
  if not found then
    raise exception 'Order not found';
  end if;

  if v_status not in ('cancelled', 'delivered') then
    update products p
    set stock = p.stock + oi.quantity
    from order_items oi
    where oi.order_id = p_order_id and oi.product_id = p.id;
  end if;

  delete from orders where id = p_order_id;
end;
$$;

-- ---------- permissions ----------
revoke execute on function public._write_order_items(uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.admin_create_order(text, text, text, text, text, text, jsonb, uuid) from public, anon;
revoke execute on function public.admin_update_order(uuid, text, text, text, text, text, jsonb) from public, anon;
revoke execute on function public.admin_delete_order(uuid) from public, anon;
grant execute on function public.admin_create_order(text, text, text, text, text, text, jsonb, uuid) to authenticated;
grant execute on function public.admin_update_order(uuid, text, text, text, text, text, jsonb) to authenticated;
grant execute on function public.admin_delete_order(uuid) to authenticated;
revoke execute on function public.orders_before_update() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- ---------- realtime: live order updates ----------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders'
     ) then
    alter publication supabase_realtime add table public.orders;
  end if;
end $$;
