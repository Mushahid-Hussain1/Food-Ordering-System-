-- =====================================================================
--  Migration 003 — Categories, product extras, store settings, promo codes,
--  reviews, image uploads and a bigger menu.
--
--  Run ONCE in Supabase SQL Editor (new query tab) AFTER migration_002.
--  Safe: does not delete any existing data. Can be re-run.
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
