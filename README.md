# 🍛 Zaiqa Express — Online Food Delivery App

A full-stack food delivery web app built with **React + TypeScript** (frontend) and **Supabase / PostgreSQL** (backend: database, authentication, server-side functions, storage and realtime).

**Live demo:** _add your Vercel link here_

---

## ✨ Features

### Customers
- **Sign up / log in** (Supabase Auth). A customer profile is created automatically.
- **Menu with 60+ dishes** in 12 categories, with search, category and tag filters (veg, spicy, bestseller, new, on sale) and sorting.
- **Cinematic home page**: an animated dish carousel (swipe, keyboard and autoplay), category showcase and today's deals.
- **Dish popup** with photos, prep time, tags, reviews and "Goes great with" suggestions.
- **Smart "Complete your meal" recommendations**: a rule-based engine that suggests fries and a drink with a burger, raita with biryani, and so on, using only real, in-stock menu items.
- **Cart** stored in the database: add, change quantity, remove. Includes an animated cart drawer.
- **Checkout** with promo codes, minimum order, delivery fee and free-delivery threshold. All prices are calculated on the server.
- **My Orders** with live status tracking (realtime), cancel while pending, "Order again", printable receipt and dish ratings after delivery.

### Admin dashboard
- **Overview**: today's sales, revenue, active orders, best sellers and low-stock alerts.
- **Orders**: create phone or walk-in orders, edit items (stock adjusts automatically), change status and payment status, delete, search and filter, print receipts and export to CSV. New orders appear live.
- **Menu (products)**: add, edit, duplicate and delete dishes, upload photos, set sale prices, tags and featured dishes, and adjust stock and availability.
- **Categories**: create, rename, reorder and delete.
- **Promo codes**: percent or flat discounts with a cap, minimum order, usage limit, expiry, and pause or resume.
- **Reviews**: moderate customer reviews. Dish ratings recalculate automatically.
- **Customers**: order count and total spent, and grant or revoke admin access.
- **Store settings**: open or close the store, delivery fee, free-delivery threshold, minimum order, hours and phone.

## 🔐 Backend & security
- **Row Level Security** on every table: customers can only see their own cart and orders, and only admins can change the menu, orders or settings.
- **Checkout runs on the server** in one transaction (`place_order()`). It validates input, locks stock, computes prices and discounts from the database, saves the order, reduces inventory and empties the cart.
- Triggers return stock (and promo-code uses) when an order is cancelled, mark delivered orders as paid, and keep dish ratings in sync.

## 🧱 CRUD overview
| Operation | Where |
|---|---|
| **Create** | Sign up, add to cart, place order, admin adds dishes, categories, promo codes and orders |
| **Read** | Menu, cart, order history, admin dashboard |
| **Update** | Cart quantities, inventory and stock, order status, payment, settings |
| **Delete** | Remove cart items, delete dishes, orders, promo codes and reviews |

## 🛠 Tech stack
React 18 · TypeScript · Vite · React Router · Motion (animations) · Supabase (PostgreSQL, Auth, Storage, Realtime) · Vercel

## 📁 Project structure
```
database/            SQL "db file": schema, policies, functions, seed data
  schema.sql         complete database for a fresh Supabase project
  migration_00X.sql  upgrades for an existing database (run in order)
src/
  components/        UI components (admin/ = dashboard sections)
  context/           Auth, cart, products, store settings, toasts
  hooks/             useProducts, useAddToCart, useDebounce
  lib/               Supabase client + recommendation engine
  pages/             Home, Menu, Cart, Checkout, Orders, Login, Signup, Admin
  services/          All database calls (products, cart, orders, store, profiles)
```

## 🚀 Run locally
1. Create a free project at [supabase.com](https://supabase.com).
2. In **SQL Editor**, run `database/schema.sql`.
3. In **Authentication → Sign In / Providers**, turn off "Confirm email" (optional, for easy testing).
4. Copy `.env.example` to `.env` and add your project URL and publishable (anon) key.
5. Install and start:
   ```bash
   npm install
   npm run dev
   ```
6. Sign up in the app, then make yourself an admin in the SQL Editor:
   ```sql
   update public.profiles set role = 'admin'
   where id = (select id from auth.users where email = 'you@example.com');
   ```

## ☁️ Deploy (Vercel)
Import the GitHub repository in Vercel. The Vite framework preset is detected automatically. Add the environment variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, then deploy. `vercel.json` makes page refreshes on routes like `/menu` work.
