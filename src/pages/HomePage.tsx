import { Link } from 'react-router-dom'
import CinematicFoodHero from '../components/CinematicFoodHero'
import FoodCategoryShowcase from '../components/FoodCategoryShowcase'
import FoodSectionReveal from '../components/FoodSectionReveal'
import Icon from '../components/Icon'
import ProductGrid from '../components/ProductGrid'
import { ErrorState } from '../components/StateViews'
import { useStore } from '../context/StoreContext'
import { useProducts } from '../hooks/useProducts'
import type { Product } from '../types'
import { formatPrice } from '../utils/format'

const STEPS = [
  { icon: 'search', title: 'Pick your favourites', text: 'Explore 60+ dishes — tap any dish for details, reviews and pairings.' },
  { icon: 'cart', title: 'Complete your meal', text: 'We suggest the perfect sides & drinks. Apply a promo code at checkout.' },
  { icon: 'truck', title: 'Track it live', text: 'Watch your order move from our kitchen to your door in real time.' },
] as const

function orderable(products: Product[]) {
  return products.filter((p) => p.is_available && p.stock > 0)
}

export default function HomePage() {
  const { products, loading, error, reload } = useProducts()
  const { settings } = useStore()

  const inStock = orderable(products)
  const deals = inStock.filter((p) => p.original_price).slice(0, 4)
  const popular = [...inStock]
    .filter((p) => !p.original_price)
    .sort((a, b) => b.rating - a.rating || b.review_count - a.review_count)
    .slice(0, 8)

  return (
    <>
      <CinematicFoodHero products={products} loading={loading} />

      <FoodSectionReveal className="section container">
        <div className="promo-strip">
          <div className="promo-card promo-orange">
            <span className="promo-emoji">🎟️</span>
            <div>
              <strong>20% OFF with WELCOME20</strong>
              <span>On orders above Rs. 800 · max Rs. 400</span>
            </div>
          </div>
          <div className="promo-card promo-dark">
            <span className="promo-emoji">🚚</span>
            <div>
              <strong>Free delivery</strong>
              <span>On every order over {formatPrice(settings.free_delivery_threshold)}</span>
            </div>
          </div>
          <div className="promo-card promo-green">
            <span className="promo-emoji">👨‍👩‍👧</span>
            <div>
              <strong>FAMILY15 — 15% off</strong>
              <span>Family-size orders over Rs. 3,000</span>
            </div>
          </div>
        </div>
      </FoodSectionReveal>

      <FoodSectionReveal className="section container section-tight">
        <div className="section-head">
          <div>
            <span className="kicker">Explore</span>
            <h2 className="display-h2">What are you craving?</h2>
          </div>
          <Link to="/menu" className="link-arrow">
            Full menu <Icon name="arrowRight" size={16} />
          </Link>
        </div>
        <FoodCategoryShowcase products={products} />
      </FoodSectionReveal>

      {error ? (
        <section className="section container">
          <ErrorState message={error} onRetry={reload} />
        </section>
      ) : (
        <>
          {(loading || deals.length > 0) && (
            <FoodSectionReveal className="section container">
              <div className="section-head">
                <div>
                  <span className="kicker">Limited time</span>
                  <h2 className="display-h2">Today’s deals</h2>
                </div>
                <Link to="/menu?deals=1" className="link-arrow">
                  All deals <Icon name="arrowRight" size={16} />
                </Link>
              </div>
              <ProductGrid products={deals} loading={loading} skeletonCount={4} />
            </FoodSectionReveal>
          )}

          <FoodSectionReveal className="section container">
            <div className="section-head">
              <div>
                <span className="kicker">Customer favourites</span>
                <h2 className="display-h2">Most loved dishes</h2>
              </div>
              <Link to="/menu" className="link-arrow">
                See everything <Icon name="arrowRight" size={16} />
              </Link>
            </div>
            <ProductGrid products={popular} loading={loading} skeletonCount={8} />
          </FoodSectionReveal>
        </>
      )}

      <FoodSectionReveal className="section container">
        <div className="steps">
          {STEPS.map((step, i) => (
            <div key={step.title} className="step">
              <span className="step-icon">
                <Icon name={step.icon} size={22} />
              </span>
              <span className="step-number">0{i + 1}</span>
              <h3>{step.title}</h3>
              <p className="muted">{step.text}</p>
            </div>
          ))}
        </div>
      </FoodSectionReveal>

      <FoodSectionReveal className="container section">
        <div className="cta-band">
          <div>
            <h2 className="display-h2">Hungry already?</h2>
            <p>
              Open {settings.opening_hours} · Call {settings.contact_phone}
            </p>
          </div>
          <Link to="/menu" className="btn btn-light btn-lg">
            Explore the menu <Icon name="arrowRight" size={18} />
          </Link>
        </div>
      </FoodSectionReveal>
    </>
  )
}
