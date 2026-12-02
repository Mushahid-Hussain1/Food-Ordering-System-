import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
  type PanInfo,
} from 'motion/react'
import { useCallback, useEffect, useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../context/StoreContext'
import { useAddToCart } from '../hooks/useAddToCart'
import type { Product } from '../types'
import { formatPrice } from '../utils/format'
import Icon from './Icon'

const AUTOPLAY_MS = 6000
const SHOWCASE_CATEGORIES = ['Burgers', 'Pizza', 'Biryani & Rice', 'BBQ & Karahi', 'Desserts', 'Drinks']

/** Garnish that floats around the dish, per category */
const GARNISH: Record<string, string[]> = {
  Burgers: ['🍅', '🥬', '🧀', '🧅', '🥒'],
  Pizza: ['🍅', '🫒', '🌿', '🧀', '🌶️'],
  'Biryani & Rice': ['🌿', '🌶️', '🧅', '🍋', '🫚'],
  'BBQ & Karahi': ['🔥', '🌶️', '🍋', '🧄', '🌿'],
  Desserts: ['🍓', '🍫', '🍒', '🍪', '🫐'],
  Drinks: ['🍋', '🧊', '🍓', '🌿', '🥭'],
  featured: ['🌶️', '🌿', '🍋', '🧀', '🔥'],
}
const GARNISH_SPOTS = [
  { top: '4%', left: '12%' },
  { top: '10%', right: '6%' },
  { bottom: '14%', left: '2%' },
  { bottom: '6%', right: '14%' },
  { top: '46%', right: '-4%' },
]

const plateVariants = {
  enter: (dir: number) => ({ x: dir * 260, rotate: dir * 40, scale: 0.55, opacity: 0, filter: 'blur(10px)' }),
  center: { x: 0, rotate: 0, scale: 1, opacity: 1, filter: 'blur(0px)' },
  exit: (dir: number) => ({ x: dir * -260, rotate: dir * -40, scale: 0.55, opacity: 0, filter: 'blur(10px)' }),
}

interface CinematicFoodHeroProps {
  products: Product[]
  loading: boolean
}

function rank(a: Product, b: Product) {
  return (
    Number(b.is_featured) - Number(a.is_featured) ||
    Number(b.tags.includes('bestseller')) - Number(a.tags.includes('bestseller')) ||
    b.rating - a.rating
  )
}

export default function CinematicFoodHero({ products, loading }: CinematicFoodHeroProps) {
  const reduce = useReducedMotion()
  const { settings } = useStore()
  const { add, addingId } = useAddToCart()

  const usable = useMemo(() => products.filter((p) => p.is_available && p.stock > 0 && p.image_url), [products])

  // Tabs: chef's picks + main categories that have at least two dishes
  const tabs = useMemo(() => {
    const list: { id: string; label: string; items: Product[] }[] = []
    const featured = usable.filter((p) => p.is_featured).sort(rank).slice(0, 5)
    if (featured.length >= 2) list.push({ id: 'featured', label: '⭐ Chef’s picks', items: featured })
    for (const cat of SHOWCASE_CATEGORIES) {
      const items = usable.filter((p) => p.category === cat).sort(rank).slice(0, 5)
      if (items.length >= 2) list.push({ id: cat, label: cat, items })
    }
    return list
  }, [usable])

  const [tabId, setTabId] = useState<string | null>(null)
  const [[index, direction], setSlide] = useState<[number, number]>([0, 1])
  const [hovered, setHovered] = useState(false)
  const [pausedUntil, setPausedUntil] = useState(0)

  const tab = tabs.find((t) => t.id === tabId) ?? tabs[0]
  const slides = tab?.items ?? []
  const active = slides.length ? slides[((index % slides.length) + slides.length) % slides.length] : null
  const activeIndex = slides.length ? ((index % slides.length) + slides.length) % slides.length : 0

  const paginate = useCallback((dir: number, byUser = true) => {
    setSlide(([i]) => [i + dir, dir])
    if (byUser) setPausedUntil(Date.now() + 12000)
  }, [])

  const goTo = (i: number) => {
    setSlide([i, i >= activeIndex ? 1 : -1])
    setPausedUntil(Date.now() + 12000)
  }

  const selectTab = (id: string) => {
    setTabId(id)
    setSlide([0, 1])
    setPausedUntil(Date.now() + 12000)
  }

  // Autoplay — never while hovering, right after user input, or with reduced motion
  const playing = !reduce && !hovered && slides.length > 1
  useEffect(() => {
    if (!playing) return
    const wait = Math.max(AUTOPLAY_MS, pausedUntil - Date.now())
    const timer = window.setTimeout(() => {
      if (!document.hidden) paginate(1, false)
    }, wait)
    return () => window.clearTimeout(timer)
  }, [playing, index, pausedUntil, paginate])

  // Pointer parallax on desktop
  const mx = useMotionValue(0)
  const my = useMotionValue(0)
  const rotateY = useSpring(useTransform(mx, [-0.5, 0.5], [-10, 10]), { stiffness: 120, damping: 18 })
  const rotateX = useSpring(useTransform(my, [-0.5, 0.5], [8, -8]), { stiffness: 120, damping: 18 })
  const garnishX = useSpring(useTransform(mx, [-0.5, 0.5], [-18, 18]), { stiffness: 80, damping: 20 })
  const garnishY = useSpring(useTransform(my, [-0.5, 0.5], [-14, 14]), { stiffness: 80, damping: 20 })

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    if (reduce || e.pointerType !== 'mouse') return
    const rect = e.currentTarget.getBoundingClientRect()
    mx.set((e.clientX - rect.left) / rect.width - 0.5)
    my.set((e.clientY - rect.top) / rect.height - 0.5)
  }

  function handleDragEnd(_: unknown, info: PanInfo) {
    if (info.offset.x < -60 || info.velocity.x < -400) paginate(1)
    else if (info.offset.x > 60 || info.velocity.x > 400) paginate(-1)
  }

  function handleKey(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'ArrowRight') paginate(1)
    if (e.key === 'ArrowLeft') paginate(-1)
  }

  const garnish = GARNISH[tab?.id ?? 'featured'] ?? GARNISH.featured

  return (
    <section className="cine-hero" aria-label="Featured dishes">
      <div className="cine-bg" aria-hidden="true">
        <div className="cine-bg-red" />
        <div className="cine-dots cine-dots-a" />
        <div className="cine-dots cine-dots-b" />
      </div>

      <div className="container cine-inner">
        {/* ---------- Copy ---------- */}
        <div className="cine-copy">
          <span className="cine-badge">
            <span aria-hidden="true">🔥</span> {settings.is_open ? 'HOT & FRESH' : 'CLOSED NOW'}
            <span className="cine-badge-lines" aria-hidden="true" />
          </span>

          <h1 className="cine-title">
            <motion.span initial={reduce ? false : { opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7 }}>
              Bold flavor
            </motion.span>
            <motion.span
              className="cine-title-red"
              initial={reduce ? false : { opacity: 0, y: 40 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.12 }}
            >
              Perfect bite.
            </motion.span>
          </h1>

          <div className="cine-dish-info" aria-live="polite">
            <AnimatePresence mode="wait">
              {active ? (
                <motion.div
                  key={active.id}
                  initial={reduce ? false : { opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -14 }}
                  transition={{ duration: 0.35 }}
                >
                  <p className="cine-script">{active.name}</p>
                  <p className="cine-desc">{active.description}</p>
                  <div className="cine-price-row">
                    <span className="cine-price">{formatPrice(active.price)}</span>
                    {active.original_price && <s className="cine-old">{formatPrice(active.original_price)}</s>}
                    <span className="cine-meta">
                      <Icon name="star" size={14} filled /> {active.rating.toFixed(1)} · <Icon name="clock" size={14} /> {active.prep_time} min
                    </span>
                  </div>
                </motion.div>
              ) : (
                <div className="cine-skeleton" />
              )}
            </AnimatePresence>
          </div>

          <div className="cine-actions">
            <motion.button
              whileTap={{ scale: 0.95 }}
              className="cine-btn cine-btn-primary"
              disabled={!active || addingId === active?.id}
              onClick={() => active && add(active)}
            >
              {active && addingId === active.id ? <span className="spinner spinner-sm" /> : 'Order now'}
            </motion.button>
            <Link to="/menu" className="cine-btn-link">
              <span className="cine-play">
                <Icon name="arrowRight" size={16} />
              </span>
              Explore menu
            </Link>
          </div>

          <ul className="cine-features">
            <li>
              <span className="cine-feature-icon">
                <Icon name="truck" size={20} />
              </span>
              <span>
                <strong>Fast delivery</strong>
                <small>~{settings.estimated_delivery_minutes} min to your door</small>
              </span>
            </li>
            <li>
              <span className="cine-feature-icon">🍔</span>
              <span>
                <strong>Fresh & tasty</strong>
                <small>Cooked to order</small>
              </span>
            </li>
            <li>
              <span className="cine-feature-icon">%</span>
              <span>
                <strong>Best offers</strong>
                <small>Deals & promo codes</small>
              </span>
            </li>
          </ul>
        </div>

        {/* ---------- Stage ---------- */}
        <div
          className="cine-stage"
          role="region"
          aria-roledescription="carousel"
          aria-label="Featured dishes carousel"
          tabIndex={0}
          onKeyDown={handleKey}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => {
            setHovered(false)
            mx.set(0)
            my.set(0)
          }}
          onPointerMove={handlePointerMove}
          onFocus={() => setHovered(true)}
          onBlur={() => setHovered(false)}
        >
          {tabs.length > 1 && (
            <div className="cine-tabs" role="tablist" aria-label="Choose a category">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  role="tab"
                  aria-selected={t.id === tab?.id}
                  className={t.id === tab?.id ? 'active' : ''}
                  onClick={() => selectTab(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}

          <motion.div className="cine-plate-area" style={{ rotateX, rotateY }}>
            <div className="cine-glow" aria-hidden="true" />
            <div className="cine-ring" aria-hidden="true" />

            {loading || !active ? (
              <div className="cine-plate cine-plate-loading" />
            ) : (
              <AnimatePresence custom={direction} initial={false}>
                <motion.div
                  key={`${tab?.id}-${active.id}`}
                  className="cine-plate"
                  custom={direction}
                  variants={plateVariants}
                  initial={reduce ? false : 'enter'}
                  animate="center"
                  exit={reduce ? { opacity: 0 } : 'exit'}
                  transition={{ type: 'spring', stiffness: 160, damping: 22, opacity: { duration: 0.3 } }}
                  drag="x"
                  dragConstraints={{ left: 0, right: 0 }}
                  dragElastic={0.6}
                  onDragEnd={handleDragEnd}
                >
                  <img src={active.image_url ?? ''} alt={active.name} draggable={false} />
                </motion.div>
              </AnimatePresence>
            )}

            {!reduce && (
              <motion.div className="cine-garnish" style={{ x: garnishX, y: garnishY }} aria-hidden="true">
                <AnimatePresence mode="popLayout">
                  {garnish.map((g, i) => (
                    <motion.span
                      key={`${tab?.id}-${i}`}
                      className="garnish-item"
                      style={GARNISH_SPOTS[i]}
                      initial={{ opacity: 0, scale: 0, rotate: -40 }}
                      animate={{ opacity: 1, scale: 1, rotate: 0, y: [0, -12, 0] }}
                      exit={{ opacity: 0, scale: 0 }}
                      transition={{
                        delay: 0.15 + i * 0.08,
                        y: { duration: 3 + i * 0.4, repeat: Infinity, ease: 'easeInOut' },
                      }}
                    >
                      {g}
                    </motion.span>
                  ))}
                </AnimatePresence>
              </motion.div>
            )}
          </motion.div>

          {active && (
            <div className="cine-special">
              <span className="cine-special-tag">Our special</span>
              <AnimatePresence mode="wait">
                <motion.div
                  key={active.id}
                  initial={reduce ? false : { opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  transition={{ duration: 0.3 }}
                >
                  <span className="cine-special-num">{String(activeIndex + 1).padStart(2, '0')}.</span>
                  <strong>{active.name}</strong>
                  <span className="cine-special-cat">{active.category}</span>
                </motion.div>
              </AnimatePresence>
            </div>
          )}

          {slides.length > 1 && (
            <div className="cine-controls">
              <button className="cine-arrow" onClick={() => paginate(-1)} aria-label="Previous dish">
                <Icon name="arrowLeft" size={18} />
              </button>
              <div className="cine-thumbs">
                {slides.map((p, i) => (
                  <button
                    key={p.id}
                    className={`cine-thumb ${i === activeIndex ? 'active' : ''}`}
                    onClick={() => goTo(i)}
                    aria-label={`Show ${p.name}`}
                    aria-current={i === activeIndex}
                  >
                    <img src={p.image_url ?? ''} alt="" loading="lazy" />
                    {i === activeIndex && playing && Date.now() >= pausedUntil && (
                      <motion.span
                        key={`${index}-progress`}
                        className="cine-thumb-progress"
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{ duration: AUTOPLAY_MS / 1000, ease: 'linear' }}
                      />
                    )}
                  </button>
                ))}
              </div>
              <button className="cine-arrow" onClick={() => paginate(1)} aria-label="Next dish">
                <Icon name="arrowRight" size={18} />
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
