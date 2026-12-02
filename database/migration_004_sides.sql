-- =====================================================================
--  Migration 004 — Sides, sandwiches & extras used by "Complete your meal"
--
--  Adds menu items that pair with main dishes (naan, raita, salad,
--  garlic bread, nuggets, soft drink, ice cream ...) plus a Sandwiches
--  category. Data only — no table changes. Safe to re-run.
--  Run in Supabase SQL Editor (new query tab) AFTER migration_003.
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
