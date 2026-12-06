import { store } from '../data/store.js'

export default function Footer() {
  const year = new Date().getFullYear()
  return (
    <footer className="footer" data-tone="light">
      <div className="wrap">
        <nav className="footer-links" aria-label="Footer">
          <a href="#top">Overview</a>
          <a href="#products">Products</a>
        </nav>
        <p>
          Copyright © {year} {store.name} ({store.short}). All rights reserved.
        </p>
        <p>
          Sony, JBL, Bose, Sennheiser and Audio-Technica and their product names are trademarks of
          their owners. Specifications are from each maker’s published product information.
        </p>
      </div>
    </footer>
  )
}
