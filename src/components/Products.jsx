import { useEffect, useRef, useState } from 'react'
import HeadphoneArt from './HeadphoneArt.jsx'
import { products } from '../data/products.js'
import { formatPrice } from '../data/store.js'

const N = products.length
const STEP = 360 / N
const SPIN = 7 // degrees per second while idle
const norm = (a) => ((((a + 180) % 360) + 360) % 360) - 180

// A ring of product cards that turns in 3D.
// Click a card: the ring turns it to the front and it zooms in with its details.
// Click another card: the first zooms back out and the new one comes forward.
// Click it again, press Escape, or click the empty space: it zooms back out.
export default function Products({ onAdd }) {
  const [active, setActive] = useState(null)
  const [toast, setToast] = useState('')
  const stageRef = useRef(null)
  const ringRef = useRef(null)
  const cardRefs = useRef([])
  const angleRef = useRef(0)
  const goalRef = useRef(null)
  const pausedRef = useRef(false)
  const radiusRef = useRef(320)

  // Turn the ring so card i faces the front, the short way round.
  const bringToFront = (i) => {
    const want = -i * STEP
    goalRef.current = angleRef.current + norm(want - angleRef.current)
  }

  const select = (i) => {
    if (active === i) {
      setActive(null)
      return
    }
    setActive(i)
    bringToFront(i)
  }

  const step = (dir) => {
    const from = active ?? Math.round(-norm(angleRef.current) / STEP)
    const i = (((from + dir) % N) + N) % N
    setActive(i)
    bringToFront(i)
  }

  useEffect(() => {
    const stage = stageRef.current
    const ring = ringRef.current
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0
    let last = performance.now()
    let visible = true

    const layout = () => {
      const w = cardRefs.current[0]?.offsetWidth || 260
      radiusRef.current = Math.round(w / 2 / Math.tan(Math.PI / N) + w * 0.22)
      cardRefs.current.forEach((el, i) => {
        if (el) el.style.setProperty('--place', `rotateY(${i * STEP}deg) translateZ(${radiusRef.current}px)`)
      })
    }

    const frame = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      if (goalRef.current !== null) {
        const gap = goalRef.current - angleRef.current
        angleRef.current += gap * Math.min(1, dt * 7)
        if (Math.abs(gap) < 0.05) {
          angleRef.current = goalRef.current
          goalRef.current = null
        }
      } else if (!reduce && !pausedRef.current && visible) {
        angleRef.current -= SPIN * dt
      }
      const a = angleRef.current
      ring.style.transform = `translateZ(${-radiusRef.current}px) rotateY(${a.toFixed(3)}deg)`
      cardRefs.current.forEach((el, i) => {
        if (!el) return
        const facing = Math.cos(((i * STEP + a) * Math.PI) / 180) // 1 = front, -1 = back
        el.style.opacity = (0.18 + 0.82 * Math.max(0, facing) ** 1.4).toFixed(3)
        el.style.pointerEvents = facing > 0.3 ? 'auto' : 'none'
      })
      raf = requestAnimationFrame(frame)
    }

    // Only animate while the section is on screen.
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting
    })
    io.observe(stage)
    const ro = new ResizeObserver(layout)
    ro.observe(stage)
    layout()
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      io.disconnect()
      ro.disconnect()
    }
  }, [])

  // Pause the idle spin while a card is open.
  useEffect(() => {
    pausedRef.current = active !== null
    const onKey = (e) => {
      if (e.key === 'Escape') setActive(null)
      if (e.key === 'ArrowRight' && document.activeElement?.closest('.products')) step(1)
      if (e.key === 'ArrowLeft' && document.activeElement?.closest('.products')) step(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(''), 4000)
    return () => clearTimeout(t)
  }, [toast])

  const buy = (p) => {
    onAdd(p.id)
    setToast(`Added ${p.brand} ${p.name} to your cart.`)
  }

  return (
    <section className="band products" id="products" data-tone="dark">
      <div className="wrap products-head">
        <h2 className="section-title">Find your sound.</h2>
        <p className="section-lead">
          Headphones from Sony, JBL, Bose, Sennheiser and Audio-Technica. Click a pair to bring it closer.
        </p>
      </div>

      <div
        className="ring-stage"
        ref={stageRef}
        onClick={(e) => {
          if (e.target === e.currentTarget) setActive(null)
        }}
        onMouseEnter={() => (pausedRef.current = true)}
        onMouseLeave={() => (pausedRef.current = active !== null)}
      >
        <div className="ring" ref={ringRef}>
          {products.map((p, i) => (
            <article
              key={p.id}
              ref={(el) => (cardRefs.current[i] = el)}
              className={`pcard${active === i ? ' is-active' : ''}`}
              style={{ '--card': p.look.card, '--accent': p.look.accent }}
            >
              <button
                type="button"
                className="pcard-hit"
                aria-expanded={active === i}
                aria-label={`${p.brand} ${p.name}: ${active === i ? 'close details' : 'show details'}`}
                onClick={() => select(i)}
              />
              <p className="pcard-brand">{p.brand}</p>
              <h3 className="pcard-name">{p.name}</h3>
              <div className="pcard-art">
                <HeadphoneArt look={p.look} id={p.id} />
              </div>
              <p className="pcard-price">{formatPrice(p.price)}</p>
              <div className="pcard-more" aria-hidden={active !== i}>
                <ul>
                  {p.specs.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
                <button
                  type="button"
                  className="pill pcard-buy"
                  tabIndex={active === i ? 0 : -1}
                  onClick={() => buy(p)}
                >
                  Buy now
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>

      <div className="wrap ring-controls">
        <button type="button" className="round" aria-label="Previous headphones" onClick={() => step(-1)}>‹</button>
        <p className="ring-status" aria-live="polite">
          {toast || (active !== null ? `${products[active].brand} ${products[active].name}` : 'Click a pair, or use the arrows.')}
        </p>
        <button type="button" className="round" aria-label="Next headphones" onClick={() => step(1)}>›</button>
      </div>
      <p className="wrap fine fine-center">Prices are samples.</p>
    </section>
  )
}
