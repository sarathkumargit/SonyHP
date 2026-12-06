// A drawn pair of over-ear headphones in a three-quarter view, coloured per product.
// Left cup shows its cushion (inside), right cup shows its outer shell.
export default function HeadphoneArt({ look, id }) {
  const { band, cup, cushion, accent } = look
  const g = (name) => `${id}-${name}`
  return (
    <svg viewBox="0 0 220 220" className="art" aria-hidden="true">
      <defs>
        <linearGradient id={g('shell')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.28" />
          <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.32" />
        </linearGradient>
        <radialGradient id={g('pad')} cx="0.4" cy="0.35" r="0.75">
          <stop offset="0" stopColor="#fff" stopOpacity="0.16" />
          <stop offset="1" stopColor="#000" stopOpacity="0.35" />
        </radialGradient>
      </defs>

      {/* floor shadow */}
      <ellipse cx="112" cy="204" rx="78" ry="7" fill="#000" opacity="0.35" />

      {/* headband */}
      <path d="M52 118 C 50 34, 170 26, 170 112" fill="none" stroke={band} strokeWidth="15" strokeLinecap="round" />
      <path d="M52 118 C 50 34, 170 26, 170 112" fill="none" stroke={`url(#${g('shell')})`} strokeWidth="15" strokeLinecap="round" />
      <path d="M58 104 C 60 46, 162 40, 164 100" fill="none" stroke="#fff" strokeOpacity="0.22" strokeWidth="2" strokeLinecap="round" />

      {/* sliders */}
      <rect x="45" y="104" width="13" height="26" rx="5" fill={accent} />
      <rect x="164" y="98" width="13" height="26" rx="5" fill={accent} />

      {/* left cup: cushion side */}
      <ellipse cx="56" cy="152" rx="27" ry="40" fill={cup} />
      <ellipse cx="56" cy="152" rx="27" ry="40" fill={`url(#${g('shell')})`} />
      <ellipse cx="64" cy="152" rx="20" ry="33" fill={cushion} />
      <ellipse cx="64" cy="152" rx="20" ry="33" fill={`url(#${g('pad')})`} />
      <ellipse cx="66" cy="152" rx="10" ry="20" fill="#000" opacity="0.35" />

      {/* right cup: outer shell */}
      <ellipse cx="166" cy="146" rx="34" ry="44" fill={cushion} />
      <ellipse cx="160" cy="146" rx="32" ry="42" fill={cup} />
      <ellipse cx="160" cy="146" rx="32" ry="42" fill={`url(#${g('shell')})`} />
      <ellipse cx="160" cy="146" rx="19" ry="26" fill="none" stroke={accent} strokeWidth="2.5" opacity="0.9" />
      <circle cx="173" cy="176" r="2.2" fill={accent} />
      <path d="M139 118 C 148 108, 168 106, 180 116" fill="none" stroke="#fff" strokeOpacity="0.3" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}
