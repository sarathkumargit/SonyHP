import { useEffect, useState } from 'react'
import Nav from './components/Nav.jsx'
import ScrollSequence from './components/ScrollSequence.jsx'
import Products from './components/Products.jsx'
import Footer from './components/Footer.jsx'

const CART_KEY = 'sfy-cart-v2'

function readCart() {
  try {
    const saved = JSON.parse(localStorage.getItem(CART_KEY))
    return Array.isArray(saved) ? saved : []
  } catch {
    return []
  }
}

export default function App() {
  // Cart lines: { id, qty }. Kept in this browser only until a real checkout is connected.
  const [cart, setCart] = useState(readCart)

  // Opening the page with a link like …#products: jump there once the page has rendered.
  useEffect(() => {
    const id = window.location.hash.slice(1)
    if (id) requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView())
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(cart))
    } catch {
      /* private mode: the cart lasts for this visit */
    }
  }, [cart])

  const addToCart = (id) =>
    setCart((lines) => {
      const found = lines.find((l) => l.id === id)
      if (found) return lines.map((l) => (l.id === id ? { ...l, qty: l.qty + 1 } : l))
      return [...lines, { id, qty: 1 }]
    })

  const count = cart.reduce((n, l) => n + l.qty, 0)

  return (
    <>
      <a className="skip" href="#products">Skip to the products</a>
      <Nav cartCount={count} />
      <main>
        <ScrollSequence />
        <Products onAdd={addToCart} />
      </main>
      <Footer />
    </>
  )
}
