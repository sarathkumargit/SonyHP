import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import './styles.css'

// A refresh always opens the page at the top: don't restore the old scroll position,
// and drop any #section left in the address bar by the menu links.
if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual'
if (window.location.hash) {
  window.history.replaceState(null, '', window.location.pathname + window.location.search)
}
window.scrollTo(0, 0)

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
