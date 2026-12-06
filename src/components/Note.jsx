// An eighth note, drawn in the current text colour.
export default function Note({ className = '', style }) {
  return (
    <svg viewBox="0 0 24 32" className={className} style={style} aria-hidden="true">
      <ellipse cx="8" cy="25" rx="6.2" ry="4.6" transform="rotate(-22 8 25)" fill="currentColor" />
      <rect x="12.6" y="3" width="2" height="22" rx="1" fill="currentColor" />
      <path d="M14 3 C 18 6, 22 8, 20 15 C 19.5 11, 17 9.5, 14 9 Z" fill="currentColor" />
    </svg>
  )
}
