// Shop details for Sound For You. Edit these before going live.
export const store = {
  name: 'Sound For You',
  short: 'SFY',
}

export const product = {
  name: 'Sony WH‑1000XM5',
  // SAMPLE PRICE: replace with your real selling price before launch.
  price: 99900,
  currency: 'LKR',
  colors: [
    { id: 'silver', label: 'Silver', swatch: '#d9d7d2' },
    { id: 'black', label: 'Black', swatch: '#2a2a2c' },
    { id: 'midnight-blue', label: 'Midnight Blue', swatch: '#2d3548' },
    { id: 'smoky-pink', label: 'Smoky Pink', swatch: '#d8b9b3' },
  ],
}

// 99900 → "99 900 LKR" (digits grouped with a narrow no-break space).
export const formatPrice = (amount, currency = product.currency) =>
  `${String(Math.round(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} ${currency}`
