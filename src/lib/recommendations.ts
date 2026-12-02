/**
 * Rule-based "Complete your meal" engine.
 *
 * Pure functions only — no React, no network. Give it the real menu, the
 * cart and (optionally) the dish the customer is looking at, and it returns
 * complementary dishes that actually exist, are in stock and are not
 * already in the cart.
 */
import type { Product } from '../types'

/** A kind of side / pairing, matched against real menu items. */
interface PairingGroup {
  id: string
  label: string
  match: (p: Product) => boolean
}

const text = (p: Product) => `${p.name} ${p.description}`.toLowerCase()
/** Whole-word match on the dish name (so "platter" never matches "latte"). */
const has = (p: Product, pattern: RegExp) => pattern.test(p.name.toLowerCase())

const GROUPS: Record<string, PairingGroup> = {
  fries: { id: 'fries', label: 'Fries', match: (p) => has(p, /\bfries\b/) },
  coldDrink: {
    id: 'coldDrink',
    label: 'Cold drink',
    match: (p) =>
      p.category === 'Drinks' &&
      /\b(soft drink|cola|soda|lemonade|iced tea|margarita|juice)\b/.test(p.name.toLowerCase()),
  },
  crispyChicken: { id: 'crispyChicken', label: 'Crispy chicken', match: (p) => has(p, /\b(nuggets?|strips?|wings?)\b/) },
  garlicBread: { id: 'garlicBread', label: 'Garlic bread', match: (p) => has(p, /\bgarlic bread\b/) },
  raita: { id: 'raita', label: 'Raita', match: (p) => has(p, /\braita\b/) },
  salad: { id: 'salad', label: 'Salad', match: (p) => has(p, /\bsalad\b/) },
  naan: { id: 'naan', label: 'Naan', match: (p) => has(p, /\bnaan\b/) },
  coffee: { id: 'coffee', label: 'Coffee', match: (p) => has(p, /\b(latte|coffee|espresso|cappuccino)\b/) },
  shake: { id: 'shake', label: 'Shake', match: (p) => has(p, /\b(shake|lassi)\b/) },
  juice: { id: 'juice', label: 'Fresh juice', match: (p) => has(p, /\bjuice\b/) },
  dessert: { id: 'dessert', label: 'Dessert', match: (p) => p.category === 'Desserts' },
  starter: { id: 'starter', label: 'Starter', match: (p) => has(p, /\b(samosas?|dumplings?)\b/) },
}

/** What pairs with what. The first rule whose `when` matches a dish is used. */
const RULES: { when: (p: Product) => boolean; pairs: (keyof typeof GROUPS)[] }[] = [
  { when: (p) => p.category === 'Burgers' || has(p, /\bburgers?\b/), pairs: ['fries', 'coldDrink', 'crispyChicken'] },
  { when: (p) => p.category === 'Pizza' || has(p, /\bpizzas?\b/), pairs: ['coldDrink', 'garlicBread', 'fries'] },
  { when: (p) => p.category === 'Biryani & Rice', pairs: ['raita', 'coldDrink', 'salad'] },
  { when: (p) => p.category === 'BBQ & Karahi', pairs: ['naan', 'raita', 'coldDrink'] },
  { when: (p) => p.category === 'Chinese', pairs: ['starter', 'coldDrink', 'dessert'] },
  { when: (p) => p.category === 'Wraps & Rolls' || p.category === 'Sandwiches', pairs: ['fries', 'coldDrink', 'crispyChicken'] },
  { when: (p) => p.category === 'Breakfast', pairs: ['coffee', 'juice'] },
  { when: (p) => p.category === 'Desserts', pairs: ['coffee', 'shake'] },
  { when: (p) => p.category === 'Drinks', pairs: ['dessert', 'fries'] },
  { when: (p) => p.category === 'Sides', pairs: ['coldDrink', 'dessert'] },
  { when: (p) => p.category === 'Deals', pairs: ['dessert', 'coldDrink'] },
]

const FALLBACK_PAIRS: (keyof typeof GROUPS)[] = ['coldDrink', 'dessert', 'fries']

export interface Recommendation {
  product: Product
  /** Short reason shown to the customer, e.g. "Fries for your Zinger Burger" */
  reason: string
  groupId: string
}

export interface RecommendationInput {
  /** The full, real menu */
  products: Product[]
  /** Products currently in the cart (most recently added last) */
  cartProducts: Product[]
  /** Dish the customer is looking at / just added — gets priority */
  focus?: Product | null
  limit?: number
  /** Product ids to prefer not to show again (already suggested earlier) */
  avoid?: ReadonlySet<string>
}

const isOrderable = (p: Product) => p.is_available && p.stock > 0

function pairsFor(product: Product): (keyof typeof GROUPS)[] {
  return RULES.find((rule) => rule.when(product))?.pairs ?? FALLBACK_PAIRS
}

/** Best candidate in a group: prefer not-recently-shown, then rating. */
function pickBest(candidates: Product[], avoid?: ReadonlySet<string>): Product | undefined {
  return [...candidates].sort((a, b) => {
    const seenA = avoid?.has(a.id) ? 1 : 0
    const seenB = avoid?.has(b.id) ? 1 : 0
    if (seenA !== seenB) return seenA - seenB
    const bestA = a.tags.includes('bestseller') ? 1 : 0
    const bestB = b.tags.includes('bestseller') ? 1 : 0
    if (bestA !== bestB) return bestB - bestA
    return b.rating - a.rating || a.price - b.price
  })[0]
}

export function getRecommendations({
  products,
  cartProducts,
  focus = null,
  limit = 3,
  avoid,
}: RecommendationInput): Recommendation[] {
  const inCart = new Set(cartProducts.map((p) => p.id))
  // Groups the cart already covers (e.g. a drink is already in the cart)
  const coveredGroups = new Set(
    Object.values(GROUPS)
      .filter((g) => cartProducts.some((p) => g.match(p)))
      .map((g) => g.id),
  )

  // Focus dish first, then the rest of the cart, newest first
  const sources: Product[] = []
  if (focus) sources.push(focus)
  for (const p of [...cartProducts].reverse()) {
    if (!sources.some((s) => s.id === p.id)) sources.push(p)
  }

  const picked: Recommendation[] = []
  const usedGroups = new Set<string>()
  const pickedIds = new Set<string>()

  const tryGroup = (groupKey: keyof typeof GROUPS, source: Product | null) => {
    const group = GROUPS[groupKey]
    if (usedGroups.has(group.id) || coveredGroups.has(group.id)) return
    const candidates = products.filter(
      (p) =>
        isOrderable(p) &&
        group.match(p) &&
        !inCart.has(p.id) &&
        !pickedIds.has(p.id) &&
        p.id !== source?.id &&
        // don't suggest a dish of the same category as what it pairs with
        p.category !== source?.category,
    )
    const best = pickBest(candidates, avoid)
    if (!best) return
    usedGroups.add(group.id)
    pickedIds.add(best.id)
    picked.push({
      product: best,
      groupId: group.id,
      reason: source ? `${group.label} for your ${source.name}` : `Popular ${group.label.toLowerCase()}`,
    })
  }

  for (const source of sources) {
    for (const groupKey of pairsFor(source)) {
      if (picked.length >= limit) return picked
      tryGroup(groupKey, source)
    }
  }

  // Not enough? Fill with general crowd-pleasers.
  for (const groupKey of FALLBACK_PAIRS) {
    if (picked.length >= limit) break
    tryGroup(groupKey, null)
  }

  return picked.slice(0, limit)
}

export interface ComboSuggestion {
  deal: Product
  /** Saving compared with the deal's own original price (only when configured) */
  saving: number
}

/**
 * Suggests a real deal from the "Deals" category that contains the focus dish
 * type — only when that deal has a configured original price (a genuine saving).
 */
export function getComboSuggestion(products: Product[], focus: Product | null, cartIds: ReadonlySet<string>): ComboSuggestion | null {
  if (!focus || focus.category === 'Deals') return null
  // Only dish types that real deals are built around
  const keyword =
    focus.category === 'Burgers' || has(focus, /\bburgers?\b/)
      ? 'burger'
      : focus.category === 'Pizza' || has(focus, /\bpizzas?\b/)
        ? 'pizza'
        : null
  if (!keyword) return null
  const deal = products.find(
    (p) =>
      p.category === 'Deals' &&
      isOrderable(p) &&
      !cartIds.has(p.id) &&
      p.original_price !== null &&
      p.original_price > p.price &&
      text(p).includes(keyword),
  )
  return deal ? { deal, saving: (deal.original_price ?? 0) - deal.price } : null
}
