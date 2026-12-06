import { useEffect, useRef, useState } from 'react'
import { store } from '../data/store.js'

const links = [
  { href: '#top', label: 'Overview' },
  { href: '#products', label: 'Products' },
]

// The nav takes the tone of whatever section is behind it.
export default function Nav({ cartCount = 0 }) {
  const [tone, setTone] = useState('dark')
  const toneRef = useRef('dark')

  const [film, setFilm] = useState(true)

  useEffect(() => {
    let raf = 0
    let spans = [] // cached page positions of each toned section
    const measure = () => {
      spans = [...document.querySelectorAll('[data-tone]')].map((el) => {
        let top = 0
        for (let n = el; n; n = n.offsetParent) top += n.offsetTop
        return { el, top, bottom: top + el.offsetHeight, film: el.classList.contains('seq') }
      })
      check()
    }
    // Uses only scrollY and cached positions, so it never forces a layout while scrolling.
    const check = () => {
      raf = 0
      const y = window.scrollY + 26
      const hit = spans.find((s) => s.top <= y && s.bottom > y)
      if (!hit) return
      const next = hit.el.dataset.tone
      if (next !== toneRef.current) {
        toneRef.current = next
        setTone(next)
      }
      // See-through only while the film is pinned behind the bar; solid once it scrolls away.
      setFilm(hit.film && window.scrollY <= hit.bottom - window.innerHeight)
    }
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(check)
    }
    const ro = new ResizeObserver(measure)
    ro.observe(document.body)
    // The film switches its own tone (dark → light) as it plays; follow that too.
    const mo = new MutationObserver(onScroll)
    document.querySelectorAll('[data-tone]').forEach((el) => mo.observe(el, { attributes: true, attributeFilter: ['data-tone'] }))
    window.addEventListener('scroll', onScroll, { passive: true })
    measure()
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      mo.disconnect()
      window.removeEventListener('scroll', onScroll)
    }
  }, [])

  return (
    <header className={`nav nav-${tone}${film ? ' nav-film' : ''}`}>
      <nav className="nav-inner" aria-label="Main">
        <a className="nav-brand" href="#top" aria-label={`${store.name}, home`}>
          {store.short}
        </a>
        <ul className="nav-links">
          {links.map((l) => (
            <li key={l.href}>
              <a href={l.href}>{l.label}</a>
            </li>
          ))}
        </ul>
        <a className="nav-cart" href="#products" aria-label={`Cart, ${cartCount} ${cartCount === 1 ? 'item' : 'items'}`}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path d="M6 8h12l-1 12H7L6 8Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
            <path d="M9 8V6.5a3 3 0 0 1 6 0V8" fill="none" stroke="currentColor" strokeWidth="1.6" />
          </svg>
          {cartCount > 0 && <span className="nav-badge">{cartCount}</span>}
        </a>
        <a className="pill pill-sm" href="#products">Buy</a>
      </nav>
    </header>
  )
}
