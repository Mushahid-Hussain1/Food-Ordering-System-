-- =====================================================================
--  Zaiqa Express — Food Delivery App
--  Supabase / PostgreSQL database file (complete, for a FRESH project)
--
--  Contains: tables, constraints, Row Level Security policies,
--  server-side functions (checkout, cancel, admin order management),
--  triggers, realtime setup and the seed menu.
--
--  HOW TO USE (fresh project only): Supabase Dashboard -> SQL Editor ->
--  New query -> paste this whole file -> Run.
--
--  WARNING: the DROP statements below DELETE all app data (orders, carts,
--  products). To upgrade an existing database use the migration_*.sql files.
-- =====================================================================

drop table if exists public.order_items cascade;
drop table if exists public.orders      cascade;
drop table if exists public.cart_items  cascade;
drop table if exists public.products    cascade;
drop table if exists public.profiles    cascade;

-- ---------------------------------------------------------------------
-- 1. TABLES
-- ---------------------------------------------------------------------

-- One profile per registered user (auth.users is managed by Supabase Auth)
create table public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text not null default '',
  email       text,
  phone       text,
  role        text not null default 'customer' check (role in ('customer', 'admin')),
  created_at  timestamptz not null default now()
);

-- Menu items (products / inventory)
create table public.products (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(name) between 2 and 80),
  description   text not null default '',
  price         numeric(10,2) not null check (price >= 0),
  category      text not null,
  image_url     text,
  stock         integer not null default 0 check (stock >= 0),
  is_available  boolean not null default true,
  rating        numeric(2,1) not null default 4.5 check (rating between 0 and 5),
  created_at    timestamptz not null default now()
);

-- Shopping cart (one row per user + product)
create table public.cart_items (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  product_id  uuid not null references public.products(id) on delete cascade,
  quantity    integer not null check (quantity between 1 and 50),
  created_at  timestamptz not null default now(),
  unique (user_id, product_id)
);

-- Orders. user_id is null for walk-in / phone orders created by an admin.
create table public.orders (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid references public.profiles(id) on delete set null,
  customer_name   text not null default '',
  status          text not null default 'pending'
                  check (status in ('pending', 'preparing', 'out_for_delivery', 'delivered', 'cancelled')),
  subtotal        numeric(10,2) not null check (subtotal >= 0),
  delivery_fee    numeric(10,2) not null check (delivery_fee >= 0),
  total           numeric(10,2) not null check (total >= 0),
  address         text not null,
  phone           text not null,
  notes           text,
  payment_method  text not null default 'cod' check (payment_method in ('cod', 'card')),
  payment_status  text not null default 'unpaid' check (payment_status in ('unpaid', 'paid', 'refunded')),
  source          text not null default 'online' check (source in ('online', 'admin')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- Line items of each order (name + price are snapshotted when ordered)
create table public.order_items (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references public.orders(id) on delete cascade,
  product_id    uuid references public.products(id) on delete set null,
  product_name  text not null,
  unit_price    numeric(10,2) not null check (unit_price >= 0),
  quantity      integer not null check (quantity > 0)
);

create index on public.cart_items (user_id);
create index on public.orders (user_id, created_at desc);
create index orders_status_idx on public.orders (status);
create index on public.order_items (order_id);
create index on public.products (category);

-- ---------------------------------------------------------------------
-- 2. HELPER FUNCTIONS & TRIGGERS
-- ---------------------------------------------------------------------

-- Is the current logged-in user an admin?
create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- Automatically create a profile when someone signs up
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

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Create profiles for users who signed up before this script was run
insert into public.profiles (id, full_name, phone, email)
select id, coalesce(raw_user_meta_data ->> 'full_name', ''), raw_user_meta_data ->> 'phone', email
from auth.users
on conflict (id) do nothing;

-- Stop customers from promoting themselves to admin.
-- (auth.uid() is null in the SQL editor, so the project owner can still do it there.)
create or replace function public.protect_profile_role()
returns trigger
language plpgsql set search_path = public
as $$
begin
  if new.role is distinct from old.role and auth.uid() is not null and not public.is_admin() then
    raise exception 'Only admins can change user roles';
  end if;
  return new;
end;
$$;

create trigger protect_profile_role
  before update on public.profiles
  for each row execute function public.protect_profile_role();

-- Order status rules:
--  * cancelling returns items to stock (whoever cancels)
--  * cancelled orders cannot be reopened, delivered orders cannot be cancelled
--  * delivered orders are marked paid automatically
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

create trigger orders_before_update
  before update on public.orders
  for each row execute function public.orders_before_update();

-- ---------------------------------------------------------------------
-- 3. CHECKOUT: place_order()
--    Runs on the server in one transaction: validates input, locks
--    products, checks stock, computes prices from the database (never
--    trusts the browser), saves the order, reduces inventory and
--    empties the cart.
-- ---------------------------------------------------------------------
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

  -- Delivery is free for orders of Rs. 2000 or more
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

-- Cancel: customers can cancel their own pending orders, admins any active order.
-- The orders_before_update trigger returns the items to stock.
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

  update orders set status = 'cancelled' where id = p_order_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. ADMIN ORDER MANAGEMENT
-- ---------------------------------------------------------------------

-- Internal helper: validate items, save them and reduce stock.
-- p_items = [{"product_id": "...", "quantity": 2}, ...]  -> returns subtotal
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

-- Admin: create an order (phone / walk-in / on behalf of a registered customer)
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

-- Admin: edit an active order (customer details + items). Stock is adjusted.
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

-- Admin: delete an order (returns stock if it was still active)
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

-- ---------------------------------------------------------------------
-- 5. ROW LEVEL SECURITY
-- ---------------------------------------------------------------------
alter table public.profiles    enable row level security;
alter table public.products    enable row level security;
alter table public.cart_items  enable row level security;
alter table public.orders      enable row level security;
alter table public.order_items enable row level security;

-- profiles
create policy "profiles: read own or admin" on public.profiles
  for select using (id = auth.uid() or public.is_admin());
create policy "profiles: update own or admin" on public.profiles
  for update using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- products: everyone can browse, only admins can change
create policy "products: public read" on public.products
  for select using (true);
create policy "products: admin insert" on public.products
  for insert with check (public.is_admin());
create policy "products: admin update" on public.products
  for update using (public.is_admin()) with check (public.is_admin());
create policy "products: admin delete" on public.products
  for delete using (public.is_admin());

-- cart: each user manages only their own cart
create policy "cart: own rows" on public.cart_items
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- orders: created only through the functions above; customers read their
-- own, admins read everything and update status / payment
create policy "orders: read own or admin" on public.orders
  for select using (user_id = auth.uid() or public.is_admin());
create policy "orders: admin update" on public.orders
  for update using (public.is_admin()) with check (public.is_admin());

create policy "order_items: read own or admin" on public.order_items
  for select using (
    exists (
      select 1 from public.orders o
      where o.id = order_id and (o.user_id = auth.uid() or public.is_admin())
    )
  );

-- ---------------------------------------------------------------------
-- 6. API PERMISSIONS
-- ---------------------------------------------------------------------
grant usage on schema public to anon, authenticated;
grant select on public.products to anon, authenticated;
grant insert, update, delete on public.products to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.cart_items to authenticated;
grant select, update on public.orders to authenticated;
grant select on public.order_items to authenticated;

revoke execute on function public.place_order(text, text, text, text) from public, anon;
revoke execute on function public.cancel_order(uuid) from public, anon;
revoke execute on function public._write_order_items(uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.admin_create_order(text, text, text, text, text, text, jsonb, uuid) from public, anon;
revoke execute on function public.admin_update_order(uuid, text, text, text, text, text, jsonb) from public, anon;
revoke execute on function public.admin_delete_order(uuid) from public, anon;
revoke execute on function public.orders_before_update() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

grant execute on function public.place_order(text, text, text, text) to authenticated;
grant execute on function public.cancel_order(uuid) to authenticated;
grant execute on function public.admin_create_order(text, text, text, text, text, text, jsonb, uuid) to authenticated;
grant execute on function public.admin_update_order(uuid, text, text, text, text, text, jsonb) to authenticated;
grant execute on function public.admin_delete_order(uuid) to authenticated;
grant execute on function public.is_admin() to anon, authenticated;

-- ---------------------------------------------------------------------
-- 7. REALTIME — live order updates for customers and admins
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- 8. SEED DATA — starting menu
-- ---------------------------------------------------------------------
insert into public.products (name, description, price, category, image_url, stock, rating) values
  ('Chicken Biryani',      'Aromatic basmati rice layered with spiced chicken, fried onions and fresh mint. Served with raita.', 650, 'Biryani & Rice', 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=800&q=80', 40, 4.8),
  ('Beef Pulao',           'Slow-cooked yakhni rice with tender beef chunks and whole spices.',                                   720, 'Biryani & Rice', 'https://images.unsplash.com/photo-1596797038530-2c107229654b?w=800&q=80', 25, 4.6),
  ('Egg Fried Rice',       'Wok-tossed rice with egg, spring onions and crunchy vegetables.',                                    480, 'Biryani & Rice', 'https://images.unsplash.com/photo-1603133872878-684f208fb84b?w=800&q=80', 30, 4.3),
  ('Classic Smash Burger', 'Double smashed beef patty, cheddar, pickles and house sauce in a toasted brioche bun.',               890, 'Burgers',        'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=800&q=80', 35, 4.7),
  ('Zinger Burger',        'Crispy fried chicken fillet, iceberg lettuce and creamy mayo.',                                       690, 'Burgers',        'https://images.unsplash.com/photo-1606755962773-d324e0a13086?w=800&q=80', 40, 4.5),
  ('Burger & Fries Combo', 'Beef burger with a large portion of golden fries and a dip.',                                         1150, 'Burgers',       'https://images.unsplash.com/photo-1571091718767-18b5b1457add?w=800&q=80', 20, 4.6),
  ('Margherita Pizza',     'Tomato sauce, fresh mozzarella and basil on a stone-baked crust. Medium, 10 inch.',                   1290, 'Pizza',         'https://images.unsplash.com/photo-1574071318508-1cdbab80d002?w=800&q=80', 18, 4.6),
  ('Pepperoni Pizza',      'Loaded with beef pepperoni and stretchy mozzarella. Medium, 10 inch.',                                1490, 'Pizza',         'https://images.unsplash.com/photo-1628840042765-356cda07504e?w=800&q=80', 15, 4.8),
  ('Chicken Tikka Pizza',  'Desi-style tikka chunks, onions, green chillies and mozzarella. Medium, 10 inch.',                    1390, 'Pizza',         'https://images.unsplash.com/photo-1513104890138-7c749659a591?w=800&q=80', 4, 4.7),
  ('Chicken Karahi',       'Half kg chicken cooked in tomatoes, ginger and green chillies. Serves 2.',                            1650, 'BBQ & Karahi',  'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?w=800&q=80', 12, 4.9),
  ('Seekh Kebab Platter',  'Six charcoal-grilled beef seekh kebabs with naan and mint chutney.',                                  990, 'BBQ & Karahi',   'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=800&q=80', 22, 4.7),
  ('Chicken Tikka',        'Leg piece marinated overnight in yoghurt and spices, grilled over coals.',                           560, 'BBQ & Karahi',   'https://images.unsplash.com/photo-1599487488170-d11ec9c172f0?w=800&q=80', 30, 4.5),
  ('Chocolate Lava Cake',  'Warm chocolate cake with a molten centre, dusted with cocoa.',                                        520, 'Desserts',       'https://images.unsplash.com/photo-1606313564200-e75d5e30476c?w=800&q=80', 20, 4.8),
  ('Gulab Jamun (4 pcs)',  'Soft milk dumplings soaked in rose-cardamom syrup.',                                                  280, 'Desserts',       'https://images.unsplash.com/photo-1551024601-bec78aea704b?w=800&q=80', 50, 4.6),
  ('Mango Lassi',          'Thick chilled yoghurt drink blended with sweet Sindhri mangoes.',                                    320, 'Drinks',         'https://images.unsplash.com/photo-1527661591475-527312dd65f5?w=800&q=80', 45, 4.7),
  ('Fresh Lime Soda',      'Sparkling soda with fresh lime, mint and a pinch of chaat masala.',                                   220, 'Drinks',         'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?w=800&q=80', 60, 4.4);


-- =====================================================================
--  PART 2 — store features (same as migration_003_store.sql)
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. CATEGORIES (managed by admins)
-- ---------------------------------------------------------------------
create table if not exists public.categories (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique check (char_length(name) between 2 and 40),
  emoji       text not null default '🍽️',
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now()
);

insert into public.categories (name, emoji, sort_order) values
  ('Deals',          '🎁', 1),
  ('Biryani & Rice', '🍛', 2),
  ('BBQ & Karahi',   '🍢', 3),
  ('Burgers',        '🍔', 4),
  ('Pizza',          '🍕', 5),
  ('Chinese',        '🥡', 6),
  ('Wraps & Rolls',  '🌯', 7),
  ('Breakfast',      '🍳', 8),
  ('Sides',          '🍟', 9),
  ('Desserts',       '🍰', 10),
  ('Drinks',         '🥤', 11)
on conflict (name) do nothing;

-- any category already used by a product must exist
insert into public.categories (name)
select distinct category from public.products
on conflict (name) do nothing;

-- renaming a category renames it on all products; a used category cannot be deleted
alter table public.products drop constraint if exists products_category_fkey;
alter table public.products add constraint products_category_fkey
  foreign key (category) references public.categories(name) on update cascade on delete restrict;

-- ---------------------------------------------------------------------
-- 2. PRODUCT EXTRAS: sale price, featured, tags, prep time, review count
-- ---------------------------------------------------------------------
alter table public.products add column if not exists original_price numeric(10,2);
alter table public.products add column if not exists is_featured    boolean not null default false;
alter table public.products add column if not exists tags           text[]  not null default '{}';
alter table public.products add column if not exists prep_time      integer not null default 20;
alter table public.products add column if not exists review_count   integer not null default 0;

do $$
begin
  alter table public.products add constraint products_original_price_check
    check (original_price is null or original_price > price);
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.products add constraint products_prep_time_check check (prep_time between 1 and 180);
exception when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------------
-- 3. STORE SETTINGS (single row)
-- ---------------------------------------------------------------------
create table if not exists public.store_settings (
  id                          integer primary key default 1 check (id = 1),
  is_open                     boolean not null default true,
  closed_message              text not null default 'We are closed right now. Please come back during opening hours.',
  delivery_fee                numeric(10,2) not null default 150 check (delivery_fee >= 0),
  free_delivery_threshold     numeric(10,2) not null default 2000 check (free_delivery_threshold >= 0),
  min_order                   numeric(10,2) not null default 300 check (min_order >= 0),
  estimated_delivery_minutes  integer not null default 35 check (estimated_delivery_minutes between 5 and 240),
  contact_phone               text not null default '0300 1234567',
  opening_hours               text not null default '11:00 AM – 2:00 AM',
  updated_at                  timestamptz not null default now()
);

insert into public.store_settings (id) values (1) on conflict (id) do nothing;

create or replace function public._delivery_fee(p_subtotal numeric)
returns numeric
language sql stable security definer set search_path = public
as $$
  select case when p_subtotal >= s.free_delivery_threshold then 0 else s.delivery_fee end
  from public.store_settings s where s.id = 1;
$$;

-- ---------------------------------------------------------------------
-- 4. PROMO CODES
-- ---------------------------------------------------------------------
create table if not exists public.coupons (
  id              uuid primary key default gen_random_uuid(),
  code            text not null unique check (code = upper(code) and code ~ '^[A-Z0-9]{3,20}$'),
  description     text not null default '',
  discount_type   text not null check (discount_type in ('percent', 'flat')),
  discount_value  numeric(10,2) not null check (discount_value > 0),
  max_discount    numeric(10,2) check (max_discount is null or max_discount > 0),
  min_order       numeric(10,2) not null default 0 check (min_order >= 0),
  usage_limit     integer check (usage_limit is null or usage_limit > 0),
  used_count      integer not null default 0 check (used_count >= 0),
  expires_at      timestamptz,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  check (discount_type <> 'percent' or discount_value <= 100)
);

insert into public.coupons (code, description, discount_type, discount_value, max_discount, min_order, usage_limit) values
  ('WELCOME20', '20% off your order (up to Rs. 400)', 'percent', 20, 400, 800, null),
  ('ZAIQA100',  'Rs. 100 off orders above Rs. 1,500', 'flat', 100, null, 1500, 500),
  ('FAMILY15',  '15% off family-size orders above Rs. 3,000', 'percent', 15, 800, 3000, null)
on conflict (code) do nothing;

alter table public.orders add column if not exists discount    numeric(10,2) not null default 0;
alter table public.orders add column if not exists coupon_code text;

do $$
begin
  alter table public.orders add constraint orders_discount_check check (discount >= 0);
exception when duplicate_object then null;
end $$;

-- Discount for a code and subtotal; raises a friendly error when it does not apply
create or replace function public._coupon_discount(p_code text, p_subtotal numeric)
returns numeric
language plpgsql stable security definer set search_path = public
as $$
declare
  c public.coupons;
  v numeric(10,2);
begin
  select * into c from coupons where code = upper(trim(p_code));
  if not found or not c.is_active then
    raise exception 'This promo code is not valid';
  end if;
  if c.expires_at is not null and c.expires_at < now() then
    raise exception 'This promo code has expired';
  end if;
  if c.usage_limit is not null and c.used_count >= c.usage_limit then
    raise exception 'This promo code has reached its usage limit';
  end if;
  if p_subtotal < c.min_order then
    raise exception 'Add items worth Rs. % or more to use %', trunc(c.min_order), c.code;
  end if;

  if c.discount_type = 'percent' then
    v := round(p_subtotal * c.discount_value / 100);
    if c.max_discount is not null then
      v := least(v, c.max_discount);
    end if;
  else
    v := c.discount_value;
  end if;
  return least(v, p_subtotal);
end;
$$;

-- Customer: check a code against their current cart (used by the checkout page)
create or replace function public.validate_coupon(p_code text)
returns json
language plpgsql stable security definer set search_path = public
as $$
declare
  v_subtotal numeric(10,2);
  v_discount numeric(10,2);
  v_desc     text;
begin
  if auth.uid() is null then
    raise exception 'Please log in to use a promo code';
  end if;
  select coalesce(sum(p.price * c.quantity), 0) into v_subtotal
  from cart_items c join products p on p.id = c.product_id
  where c.user_id = auth.uid();

  v_discount := public._coupon_discount(p_code, v_subtotal);
  select description into v_desc from coupons where code = upper(trim(p_code));
  return json_build_object('code', upper(trim(p_code)), 'description', v_desc, 'discount', v_discount);
end;
$$;

-- ---------------------------------------------------------------------
-- 5. CHECKOUT with store hours, minimum order, settings-based delivery fee and promo codes
-- ---------------------------------------------------------------------
drop function if exists public.place_order(text, text, text, text);

create or replace function public.place_order(
  p_address        text,
  p_phone          text,
  p_notes          text default null,
  p_payment_method text default 'cod',
  p_coupon_code    text default null
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_user      uuid := auth.uid();
  v_settings  public.store_settings;
  v_name      text;
  v_order_id  uuid;
  v_subtotal  numeric(10,2) := 0;
  v_fee       numeric(10,2);
  v_discount  numeric(10,2) := 0;
  v_code      text := nullif(upper(trim(coalesce(p_coupon_code, ''))), '');
  r           record;
begin
  if v_user is null then
    raise exception 'You must be logged in to place an order';
  end if;

  select * into v_settings from store_settings where id = 1;
  if not v_settings.is_open then
    raise exception '%', v_settings.closed_message;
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

  if v_subtotal < v_settings.min_order then
    raise exception 'Minimum order is Rs. %', trunc(v_settings.min_order);
  end if;

  v_fee := public._delivery_fee(v_subtotal);

  if v_code is not null then
    v_discount := public._coupon_discount(v_code, v_subtotal);
    update coupons set used_count = used_count + 1
    where code = v_code and (usage_limit is null or used_count < usage_limit);
    if not found then
      raise exception 'This promo code has reached its usage limit';
    end if;
  end if;

  insert into orders (user_id, customer_name, subtotal, delivery_fee, discount, coupon_code, total,
                      address, phone, notes, payment_method, source)
  values (
    v_user, coalesce(v_name, ''), v_subtotal, v_fee, v_discount, v_code, v_subtotal + v_fee - v_discount,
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

-- Status rules (now also give the promo code use back when an order is cancelled)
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

    if old.coupon_code is not null then
      update coupons set used_count = greatest(used_count - 1, 0) where code = old.coupon_code;
    end if;
  end if;

  if new.status = 'delivered' and old.status <> 'delivered' then
    new.payment_status := 'paid';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

-- Admin order functions now use the store delivery-fee settings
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
  v_fee := public._delivery_fee(v_subtotal);

  update orders
  set subtotal = v_subtotal, delivery_fee = v_fee, total = v_subtotal + v_fee
  where id = v_order_id;

  return v_order_id;
end;
$$;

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
  v_discount numeric(10,2);
  v_subtotal numeric(10,2);
  v_fee      numeric(10,2);
begin
  if not public.is_admin() then
    raise exception 'Only admins can edit orders';
  end if;

  select status, discount into v_status, v_discount from orders where id = p_order_id for update;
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

  update products p
  set stock = p.stock + oi.quantity
  from order_items oi
  where oi.order_id = p_order_id and oi.product_id = p.id;

  delete from order_items where order_id = p_order_id;

  v_subtotal := public._write_order_items(p_order_id, p_items);
  v_fee := public._delivery_fee(v_subtotal);
  v_discount := least(v_discount, v_subtotal);

  update orders
  set customer_name  = trim(p_customer_name),
      phone          = trim(p_phone),
      address        = trim(p_address),
      notes          = nullif(trim(coalesce(p_notes, '')), ''),
      payment_method = p_payment_method,
      subtotal       = v_subtotal,
      delivery_fee   = v_fee,
      discount       = v_discount,
      total          = v_subtotal + v_fee - v_discount
  where id = p_order_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 6. REVIEWS (customers rate dishes from delivered orders)
-- ---------------------------------------------------------------------
create table if not exists public.reviews (
  id             uuid primary key default gen_random_uuid(),
  product_id     uuid not null references public.products(id) on delete cascade,
  order_id       uuid references public.orders(id) on delete set null,
  user_id        uuid references public.profiles(id) on delete set null,
  reviewer_name  text not null default 'Customer',
  rating         integer not null check (rating between 1 and 5),
  comment        text check (comment is null or char_length(comment) <= 500),
  created_at     timestamptz not null default now(),
  unique (order_id, product_id)
);

create index if not exists reviews_product_idx on public.reviews (product_id, created_at desc);

-- Keep products.rating / review_count in sync with the reviews
create or replace function public.refresh_product_rating()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_product uuid;
begin
  if tg_op = 'DELETE' then
    v_product := old.product_id;
  else
    v_product := new.product_id;
  end if;

  update products
  set rating = coalesce((select round(avg(rating)::numeric, 1) from reviews where product_id = v_product), rating),
      review_count = (select count(*) from reviews where product_id = v_product)
  where id = v_product;
  return null;
end;
$$;

drop trigger if exists reviews_refresh_rating on public.reviews;
create trigger reviews_refresh_rating
  after insert or update or delete on public.reviews
  for each row execute function public.refresh_product_rating();

create or replace function public.submit_review(
  p_order_id   uuid,
  p_product_id uuid,
  p_rating     integer,
  p_comment    text default null
)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_name text;
begin
  if v_user is null then
    raise exception 'Please log in to leave a review';
  end if;
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'Rating must be between 1 and 5 stars';
  end if;
  if not exists (select 1 from orders where id = p_order_id and user_id = v_user and status = 'delivered') then
    raise exception 'You can review dishes from your delivered orders only';
  end if;
  if not exists (select 1 from order_items where order_id = p_order_id and product_id = p_product_id) then
    raise exception 'This dish is not part of that order';
  end if;

  select coalesce(nullif(split_part(full_name, ' ', 1), ''), 'Customer') into v_name from profiles where id = v_user;

  insert into reviews (product_id, order_id, user_id, reviewer_name, rating, comment)
  values (p_product_id, p_order_id, v_user, v_name, p_rating, nullif(trim(coalesce(p_comment, '')), ''))
  on conflict (order_id, product_id)
  do update set rating = excluded.rating, comment = excluded.comment, created_at = now();
end;
$$;

-- ---------------------------------------------------------------------
-- 7. ROW LEVEL SECURITY & PERMISSIONS
-- ---------------------------------------------------------------------
alter table public.categories     enable row level security;
alter table public.store_settings enable row level security;
alter table public.coupons        enable row level security;
alter table public.reviews        enable row level security;

drop policy if exists "categories: public read" on public.categories;
drop policy if exists "categories: admin write" on public.categories;
create policy "categories: public read" on public.categories for select using (true);
create policy "categories: admin write" on public.categories for all
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "settings: public read" on public.store_settings;
drop policy if exists "settings: admin update" on public.store_settings;
create policy "settings: public read" on public.store_settings for select using (true);
create policy "settings: admin update" on public.store_settings for update
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "coupons: admin only" on public.coupons;
create policy "coupons: admin only" on public.coupons for all
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "reviews: public read" on public.reviews;
drop policy if exists "reviews: admin delete" on public.reviews;
create policy "reviews: public read" on public.reviews for select using (true);
create policy "reviews: admin delete" on public.reviews for delete using (public.is_admin());

grant select on public.categories to anon, authenticated;
grant insert, update, delete on public.categories to authenticated;
grant select on public.store_settings to anon, authenticated;
grant update on public.store_settings to authenticated;
grant select, insert, update, delete on public.coupons to authenticated;
grant select on public.reviews to anon, authenticated;
grant delete on public.reviews to authenticated;

revoke execute on function public._delivery_fee(numeric) from public, anon, authenticated;
revoke execute on function public._coupon_discount(text, numeric) from public, anon, authenticated;
revoke execute on function public.refresh_product_rating() from public, anon, authenticated;
revoke execute on function public.place_order(text, text, text, text, text) from public, anon;
revoke execute on function public.validate_coupon(text) from public, anon;
revoke execute on function public.submit_review(uuid, uuid, integer, text) from public, anon;
grant execute on function public.place_order(text, text, text, text, text) to authenticated;
grant execute on function public.validate_coupon(text) to authenticated;
grant execute on function public.submit_review(uuid, uuid, integer, text) to authenticated;

-- ---------------------------------------------------------------------
-- 8. IMAGE UPLOADS (Supabase Storage bucket for product photos)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

drop policy if exists "product images: public read" on storage.objects;
drop policy if exists "product images: admin upload" on storage.objects;
drop policy if exists "product images: admin update" on storage.objects;
drop policy if exists "product images: admin delete" on storage.objects;
create policy "product images: public read" on storage.objects
  for select using (bucket_id = 'product-images');
create policy "product images: admin upload" on storage.objects
  for insert to authenticated with check (bucket_id = 'product-images' and public.is_admin());
create policy "product images: admin update" on storage.objects
  for update to authenticated using (bucket_id = 'product-images' and public.is_admin());
create policy "product images: admin delete" on storage.objects
  for delete to authenticated using (bucket_id = 'product-images' and public.is_admin());

-- ---------------------------------------------------------------------
-- 9. REALTIME for settings (store open/closed shows instantly)
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'store_settings'
     ) then
    alter publication supabase_realtime add table public.store_settings;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 10. MENU — extras for existing dishes + new dishes
-- ---------------------------------------------------------------------
update public.products set original_price = 1850, is_featured = true, tags = '{bestseller,spicy}', prep_time = 30 where name = 'Chicken Karahi';
update public.products set is_featured = true, tags = '{bestseller}', prep_time = 20 where name = 'Chicken Biryani';
update public.products set original_price = 1690, tags = '{bestseller}', prep_time = 18 where name = 'Pepperoni Pizza';
update public.products set is_featured = true, tags = '{new}', prep_time = 15 where name = 'Classic Smash Burger';
update public.products set tags = '{spicy}', prep_time = 25 where name in ('Seekh Kebab Platter', 'Chicken Tikka');
update public.products set tags = '{veg}', prep_time = 15 where name in ('Margherita Pizza', 'Mango Lassi', 'Fresh Lime Soda', 'Gulab Jamun (4 pcs)');
update public.products set original_price = 620, tags = '{bestseller}' where name = 'Chocolate Lava Cake';
update public.products set tags = '{spicy}' where name in ('Zinger Burger', 'Chicken Tikka Pizza');

insert into public.products (name, description, price, original_price, category, image_url, stock, rating, is_featured, tags, prep_time)
select v.name, v.description, v.price, v.original_price, v.category, v.image_url, v.stock, v.rating, v.is_featured, v.tags::text[], v.prep_time
from (values
  -- Deals
  ('Burger Duo Deal',          'Two Classic Smash Burgers with two chilled soft drinks. Perfect for sharing.',               1690, 1990, 'Deals',          'https://images.unsplash.com/photo-1550547660-d9450f859349?w=800&q=80',  25, 4.8, true,  '{bestseller}',       20),
  ('Family Pizza Deal',        'Two medium pizzas of your choice, a large fries and a 1.5L drink. Serves 4.',                2890, 3490, 'Deals',          'https://images.unsplash.com/photo-1594007654729-407eedc4be65?w=800&q=80',  15, 4.7, true,  '{bestseller}',       25),
  ('Roast Chicken Family Meal','Whole herb-roasted chicken, garlic rice, salad and two dips. Serves 4.',                    2290, 2590, 'Deals',          'https://images.unsplash.com/photo-1606728035253-49e8a23146de?w=800&q=80',  10, 4.6, false, '{new}',              40),
  -- Biryani & Rice
  ('Mutton Biryani',           'Tender mutton slow-cooked with saffron basmati rice and caramelised onions.',                1150, null, 'Biryani & Rice', 'https://images.unsplash.com/photo-1589302168068-964664d93dc0?w=800&q=80',  20, 4.9, true,  '{bestseller,spicy}', 25),
  ('Sindhi Chicken Biryani',   'Extra-spicy Sindhi style biryani with potatoes, plums and green chillies.',                  720, null, 'Biryani & Rice', 'https://images.unsplash.com/photo-1631515243349-e0cb75fb8d3a?w=800&q=80',  30, 4.7, false, '{spicy}',            20),
  -- BBQ & Karahi
  ('Peri Peri Chicken',        'Flame-grilled chicken quarters in a fiery peri peri marinade with greens.',                 1190, null, 'BBQ & Karahi',   'https://images.unsplash.com/photo-1610057099443-fde8c4d50f91?w=800&q=80',  18, 4.6, false, '{spicy,new}',        30),
  ('Grilled Chicken Platter',  'Herb-grilled chicken breast with sautéed vegetables, garlic sauce and naan.',               1290, null, 'BBQ & Karahi',   'https://images.unsplash.com/photo-1561651823-34feb02250e4?w=800&q=80',     16, 4.5, false, '{}',                 25),
  ('BBQ Beef Ribs',            'Slow-smoked beef ribs glazed with house BBQ sauce. Served with coleslaw.',                  2490, null, 'BBQ & Karahi',   'https://images.unsplash.com/photo-1544025162-d76694265947?w=800&q=80',      8, 4.8, true,  '{new}',              45),
  ('Grilled Beef Steak',       '300g beef steak cooked to order with pepper sauce and mashed potatoes.',                     2190, null, 'BBQ & Karahi',   'https://images.unsplash.com/photo-1529692236671-f1f6cf9683ba?w=800&q=80',  10, 4.7, false, '{}',                 30),
  ('Lemon Herb Chicken',       'Juicy grilled chicken breast with lemon herb butter and buttered vegetables.',              1090, null, 'BBQ & Karahi',   'https://images.unsplash.com/photo-1598515214211-89d3c73ae83b?w=800&q=80',  20, 4.4, false, '{}',                 25),
  -- Burgers
  ('Tower Burger',             'Triple beef patties, triple cheese, beef bacon and crispy onions. Not for the faint-hearted!', 1290, null, 'Burgers',     'https://images.unsplash.com/photo-1553979459-d2229ba7433b?w=800&q=80',     20, 4.8, false, '{new}',              18),
  -- Pizza
  ('BBQ Chicken Pizza',        'Smoky BBQ chicken, onions, peppers and extra mozzarella. Medium, 10 inch.',                 1590, null, 'Pizza',          'https://images.unsplash.com/photo-1595708684082-a173bb3a06c5?w=800&q=80',  15, 4.7, false, '{}',                 20),
  ('Veggie Supreme Pizza',     'Olives, mushrooms, peppers, onions and sweetcorn on a tomato base. Medium, 10 inch.',       1190, null, 'Pizza',          'https://images.unsplash.com/photo-1604382354936-07c5d9983bd3?w=800&q=80',  15, 4.4, false, '{veg}',              20),
  -- Chinese
  ('Chicken Chow Mein',        'Stir-fried egg noodles with chicken, cabbage and soy-garlic sauce.',                         780, null, 'Chinese',        'https://images.unsplash.com/photo-1612929633738-8fe44f7ec841?w=800&q=80',  30, 4.6, false, '{bestseller}',       15),
  ('Vegetable Noodles',        'Wok-tossed noodles with seasonal vegetables and sesame oil.',                                620, null, 'Chinese',        'https://images.unsplash.com/photo-1585032226651-759b368d7246?w=800&q=80',  30, 4.3, false, '{veg}',              15),
  ('Steamed Chicken Dumplings','Eight handmade dumplings with chilli-soy dipping sauce.',                                     690, null, 'Chinese',        'https://images.unsplash.com/photo-1563245372-f21724e3856d?w=800&q=80',     25, 4.7, false, '{new}',              20),
  ('Orange Chicken & Rice',    'Crispy chicken tossed in sweet orange glaze with steamed rice and broccoli.',                 890, null, 'Chinese',        'https://images.unsplash.com/photo-1525755662778-989d0524087e?w=800&q=80',  25, 4.5, false, '{}',                 20),
  ('Spicy Ramen Bowl',         'Rich chicken broth, ramen noodles, soft egg, prawns and chilli oil.',                        950, null, 'Chinese',        'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?w=800&q=80',  20, 4.8, true,  '{spicy,new}',        20),
  ('Thai Curry Noodle Soup',   'Coconut red-curry broth with rice noodles, chicken and fresh herbs.',                        850, null, 'Chinese',        'https://images.unsplash.com/photo-1617093727343-374698b1b08d?w=800&q=80',  18, 4.5, false, '{spicy}',            20),
  -- Wraps & Rolls
  ('Chicken Tikka Wrap',       'Charcoal tikka, crunchy slaw and mint mayo rolled in a soft tortilla.',                      590, null, 'Wraps & Rolls',  'https://images.unsplash.com/photo-1626700051175-6818013e1d4f?w=800&q=80',  35, 4.6, false, '{bestseller}',       12),
  ('Beef Street Tacos',        'Three soft tacos with pulled beef, onions, coriander and spicy salsa.',                      750, null, 'Wraps & Rolls',  'https://images.unsplash.com/photo-1599974579688-8dbdd335c77f?w=800&q=80',  25, 4.5, false, '{spicy}',            15),
  -- Breakfast
  ('Classic Breakfast Platter','Two fried eggs, toast, grilled tomatoes and fresh salad. Served till 12 PM.',               690, null, 'Breakfast',      'https://images.unsplash.com/photo-1533089860892-a7c6f0a88666?w=800&q=80',  20, 4.5, false, '{}',                 15),
  ('Avocado Egg Toast',        'Sourdough toast with smashed avocado, fried egg and chilli flakes.',                         590, null, 'Breakfast',      'https://images.unsplash.com/photo-1525351484163-7529414344d8?w=800&q=80',  20, 4.6, false, '{veg}',              10),
  ('Fluffy Pancakes',          'Stack of buttermilk pancakes with maple syrup and butter.',                                  550, null, 'Breakfast',      'https://images.unsplash.com/photo-1567620905732-2d1ec7ab7445?w=800&q=80',  25, 4.7, false, '{veg,new}',          12),
  ('Berry French Toast',       'Brioche French toast with banana, blueberries and honey.',                                   620, null, 'Breakfast',      'https://images.unsplash.com/photo-1484723091739-30a097e8f929?w=800&q=80',  20, 4.6, false, '{veg}',              12),
  ('Eggs Benedict',            'Poached eggs on toasted muffins with creamy hollandaise.',                                   750, null, 'Breakfast',      'https://images.unsplash.com/photo-1608039829572-78524f79c4c7?w=800&q=80',  15, 4.4, false, '{}',                 15),
  -- Sides
  ('Classic Fries',            'Golden, crispy salted fries.',                                                               290, null, 'Sides',          'https://images.unsplash.com/photo-1630384060421-cb20d0e0649d?w=800&q=80',  80, 4.4, false, '{veg}',               8),
  ('Loaded Cheese Fries',      'Fries topped with cheese sauce, jalapeños and herbs.',                                       490, null, 'Sides',          'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?w=800&q=80',  40, 4.6, false, '{veg,bestseller}',   10),
  ('Crispy Chicken Strips',    'Five crunchy chicken strips with garlic mayo.',                                              650, null, 'Sides',          'https://images.unsplash.com/photo-1562967914-608f82629710?w=800&q=80',     35, 4.5, false, '{}',                 12),
  -- Desserts
  ('Brownie Sundae',           'Warm brownie, vanilla ice cream, chocolate sauce and cookie crumbs.',                        590, null, 'Desserts',       'https://images.unsplash.com/photo-1563805042-7684c019e1cb?w=800&q=80',     20, 4.8, true,  '{bestseller}',        8),
  ('Chocolate Fudge Cake',     'Rich chocolate sponge layered with fudge frosting. One slice.',                              480, null, 'Desserts',       'https://images.unsplash.com/photo-1578985545062-69928b1d9587?w=800&q=80',  25, 4.6, false, '{veg}',               5),
  ('Strawberry Cream Cake',    'Light sponge with fresh cream and strawberries. One slice.',                                 520, null, 'Desserts',       'https://images.unsplash.com/photo-1565958011703-44f9829ba187?w=800&q=80',  20, 4.5, false, '{veg}',               5),
  ('Strawberry Crepes',        'Thin French crepes with whipped cream and fresh strawberries.',                              560, null, 'Desserts',       'https://images.unsplash.com/photo-1587314168485-3236d6710814?w=800&q=80',  20, 4.6, false, '{veg,new}',          10),
  -- Drinks
  ('Oreo Shake',               'Thick vanilla shake blended with Oreo cookies and whipped cream.',                           490, null, 'Drinks',         'https://images.unsplash.com/photo-1572490122747-3968b75cc699?w=800&q=80',  40, 4.8, false, '{bestseller}',        5),
  ('Iced Caramel Latte',       'Double espresso, milk and caramel over ice.',                                                450, null, 'Drinks',         'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?w=800&q=80',  40, 4.6, false, '{}',                  5),
  ('Fresh Orange Juice',       'Freshly squeezed oranges, no added sugar.',                                                  350, null, 'Drinks',         'https://images.unsplash.com/photo-1600271886742-f049cd451bba?w=800&q=80',  40, 4.5, false, '{veg}',               5),
  ('Strawberry Lemonade',      'Fresh lemonade with crushed strawberries and mint.',                                         320, null, 'Drinks',         'https://images.unsplash.com/photo-1497534446932-c925b458314e?w=800&q=80',  50, 4.6, false, '{veg,new}',           5),
  ('Lemon Iced Tea',           'Brewed black tea with lemon, served ice cold.',                                              280, null, 'Drinks',         'https://images.unsplash.com/photo-1556679343-c7306c1976bc?w=800&q=80',     50, 4.3, false, '{veg}',               5),
  ('Mint Margarita',           'Frozen mint and lime mocktail — the perfect desi cooler.',                                   300, null, 'Drinks',         'https://images.unsplash.com/photo-1544145945-f90425340c7e?w=800&q=80',     50, 4.5, false, '{veg}',               5)
) as v(name, description, price, original_price, category, image_url, stock, rating, is_featured, tags, prep_time)
where not exists (select 1 from public.products p where p.name = v.name);


-- =====================================================================
--  PART 3 — sides & extras (same as migration_004_sides.sql)
-- =====================================================================

insert into public.categories (name, emoji, sort_order) values ('Sandwiches', '🥪', 8)
on conflict (name) do nothing;

insert into public.products (name, description, price, original_price, category, image_url, stock, rating, is_featured, tags, prep_time)
select v.name, v.description, v.price, v.original_price, v.category, v.image_url, v.stock, v.rating, v.is_featured, v.tags::text[], v.prep_time
from (values
  ('Chicken Makhni Handi',   'Boneless chicken in a rich butter-tomato gravy, finished with cream. Served in a clay handi.', 1450, null::numeric, 'BBQ & Karahi', 'https://images.unsplash.com/photo-1631452180519-c014fe946bc7?w=800&q=80', 15, 4.8, true,  '{bestseller}', 25),
  ('Sizzling Chicken Boti',  'Charcoal chicken boti served hot on a sizzler plate with onions and lemon.',                1190, null, 'BBQ & Karahi', 'https://images.unsplash.com/photo-1567188040759-fb8a883dc6d8?w=800&q=80', 18, 4.7, false, '{spicy,new}',   20),
  ('Garlic Naan',            'Tandoor-baked naan brushed with garlic butter and coriander.',                               120, null, 'Sides',        'https://images.unsplash.com/photo-1565557623262-b51c2513a641?w=800&q=80', 120, 4.7, false, '{veg}',        6),
  ('Mint Raita',             'Cool yoghurt with fresh mint, cucumber and roasted cumin.',                                  150, null, 'Sides',        'https://images.unsplash.com/photo-1571212515416-fef01fc43637?w=800&q=80', 100, 4.5, false, '{veg}',        3),
  ('Fresh Garden Salad',     'Crunchy greens, cherry tomatoes, avocado and chickpeas with lemon dressing.',                390, null, 'Sides',        'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?w=800&q=80', 40, 4.4, false, '{veg}',        8),
  ('Garlic Bread (6 pcs)',   'Soft garlic-butter buns, baked golden, with a cheesy dip.',                                  420, null, 'Sides',        'https://images.unsplash.com/photo-1606491956689-2ea866880c84?w=800&q=80', 40, 4.6, false, '{veg}',       10),
  ('Chicken Nuggets (8 pcs)','Golden crispy nuggets with garlic mayo and ketchup.',                                         550, null, 'Sides',        'https://images.unsplash.com/photo-1562967916-eb82221dfb92?w=800&q=80', 50, 4.5, false, '{bestseller}', 10),
  ('Vegetable Samosa (2 pcs)','Crispy pastry filled with spiced potatoes and peas, with green chutney.',                   180, null, 'Sides',        'https://images.unsplash.com/photo-1601050690597-df0568f70950?w=800&q=80', 60, 4.6, false, '{veg}',        6),
  ('Soft Drink (345ml)',     'Ice-cold fizzy drink — cola, lemon-lime or orange.',                                         150, null, 'Drinks',       'https://images.unsplash.com/photo-1581636625402-29b2a704ef13?w=800&q=80', 200, 4.4, false, '{veg}',        1),
  ('Club Sandwich',          'Triple-decker toasted sandwich with chicken, egg, cheese and fries on the side.',            790, null, 'Sandwiches',   'https://images.unsplash.com/photo-1528735602780-2552fd46c7af?w=800&q=80', 25, 4.6, false, '{bestseller}', 12),
  ('Chicken Mayo Sandwich',  'Shredded chicken in creamy mayo with lettuce and tomato on fresh bread.',                    550, null, 'Sandwiches',   'https://images.unsplash.com/photo-1553909489-cd47e0907980?w=800&q=80',   30, 4.4, false, '{}',           8),
  ('Ice Cream (3 scoops)',   'Three scoops — vanilla, strawberry and mango.',                                              390, null, 'Desserts',     'https://images.unsplash.com/photo-1570197788417-0e82375c9371?w=800&q=80', 40, 4.6, false, '{veg}',        3),
  ('Soft Serve Cone',        'Creamy vanilla-strawberry soft serve in a crispy cone.',                                     220, null, 'Desserts',     'https://images.unsplash.com/photo-1497034825429-c343d7c6a68f?w=800&q=80', 60, 4.5, false, '{veg,new}',    2)
) as v(name, description, price, original_price, category, image_url, stock, rating, is_featured, tags, prep_time)
where not exists (select 1 from public.products p where p.name = v.name);
-- ---------------------------------------------------------------------
-- MAKE YOURSELF ADMIN — run this SEPARATELY in a new query tab
-- after signing up in the app (do not re-run this whole file):
-- ---------------------------------------------------------------------
-- update public.profiles set role = 'admin'
-- where id = (select id from auth.users where email = 'your-email@example.com');
