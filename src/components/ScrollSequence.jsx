import { useEffect, useRef, useState } from 'react'
import {
  FRAME_COUNT,
  LIGHT_START,
  LIGHT_END,
  START_FRAME,
  chapters,
  frameSrc,
  scrollMap,
  scaleKeys,
  music,
} from '../data/story.js'
import { frameColors } from '../data/frameColors.js'
import Note from './Note.jsx'

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const smooth = (t) => t * t * (3 - 2 * t)
const mix = (a, b, t) => a + (b - a) * t
const FADE = 6 // frames spent fading a caption in or out

// How the film keeps up with fast scrolling:
// 1. Every frame is downloaded once and kept compressed (about 15 MB in total).
// 2. Frames are decoded with createImageBitmap from the compressed data, which runs off the
//    main thread. They are decoded at full size; the graphics chip scales them when drawn
//    (resizing during the decode was measured to be much slower).
// 3. Only frames near the scroll position stay decoded. Drawing never waits for a decode:
//    if the exact frame is not ready yet, the nearest decoded one is shown for that moment.
const AHEAD = 12 // frames decoded ahead of the scroll position, in the scroll direction
const BEHIND = 4
const MAX_DECODED = 28 // about 8 MB each at 1920 × 1080, so about 230 MB at most
const PARALLEL_DECODES = 4
const CATCH_UP = 0.4 // share of the remaining distance the film covers each screen refresh

// Scroll progress (0–1) → frame, following scrollMap.
function frameAt(p) {
  for (let i = 0; i < scrollMap.length - 1; i++) {
    const [p0, f0] = scrollMap[i]
    const [p1, f1] = scrollMap[i + 1]
    if (p <= p1) return mix(f0, f1, clamp((p - p0) / (p1 - p0)))
  }
  return scrollMap[scrollMap.length - 1][1]
}

// Film zoom at frame f, eased between keyframes.
function scaleAt(f) {
  const last = scaleKeys[scaleKeys.length - 1]
  if (f <= scaleKeys[0].f) return scaleKeys[0].s
  if (f >= last.f) return last.s
  for (let i = 0; i < scaleKeys.length - 1; i++) {
    const a = scaleKeys[i]
    const b = scaleKeys[i + 1]
    if (f <= b.f) return mix(a.s, b.s, smooth(clamp((f - a.f) / (b.f - a.f))))
  }
  return 1
}

// Download the landing and the explosion first, in order; then a coarse pass over the
// rest of the film so any scroll position has a frame nearby; then fill the gaps.
function downloadOrder() {
  const order = []
  const queued = new Uint8Array(FRAME_COUNT)
  const add = (i) => {
    if (i >= 0 && i < FRAME_COUNT && !queued[i]) {
      queued[i] = 1
      order.push(i)
    }
  }
  for (let i = START_FRAME; i <= 60; i++) add(i)
  for (const step of [12, 6, 3, 1]) for (let i = 0; i < FRAME_COUNT; i += step) add(i)
  return order
}

export default function ScrollSequence() {
  const sectionRef = useRef(null)
  const canvasRef = useRef(null)
  const stageRef = useRef(null)
  const captionRefs = useRef([])
  const [loaded, setLoaded] = useState(0)
  // Browsers only allow sound after a click, tap or key press on the page.
  const [soundOn, setSoundOn] = useState(true)
  const [unlocked, setUnlocked] = useState(false)
  const soundOnRef = useRef(true)
  const [musicMode, setMusicMode] = useState('off') // 'off' | 'playing'
  const [musicMuted, setMusicMuted] = useState(false)
  const musicRef = useRef({ skip() {}, sound() {} })
  const barRef = useRef(null)
  const timeRef = useRef(null)
  useEffect(() => {
    soundOnRef.current = soundOn
    musicRef.current.sound(soundOn)
  }, [soundOn])

  useEffect(() => {
    const section = sectionRef.current
    const canvas = canvasRef.current
    const stage = stageRef.current
    const ctx = canvas.getContext('2d', { alpha: false })
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const canBitmap = typeof createImageBitmap === 'function'

    const blobs = new Array(FRAME_COUNT) // compressed frames
    const decoded = new Array(FRAME_COUNT) // ImageBitmaps at canvas size (or images as a fallback)
    const decoding = new Uint8Array(FRAME_COUNT)
    let generation = 0 // bumps on teardown so late decodes are thrown away
    let active = 0
    let cancelled = false
    let raf = 0
    let W = 0
    let H = 0
    let secTop = 0
    let secRange = 1
    let current = START_FRAME
    let target = START_FRAME
    let direction = 1
    let lastDrawKey = ''
    let lastColor = ''
    let lastTone = ''

    // ---------- download ----------
    let done = 0
    const order = downloadOrder()
    let next = 0
    const download = async () => {
      while (next < order.length && !cancelled) {
        const i = order[next++]
        try {
          const res = await fetch(frameSrc(i))
          if (res.ok) blobs[i] = await res.blob()
        } catch {
          /* a missing frame is skipped; its neighbours stand in */
        }
        done++
        if (cancelled) return
        if (done % 20 === 0 || done === FRAME_COUNT) setLoaded(done)
        schedule()
      }
    }
    for (let w = 0; w < 6; w++) download()

    // ---------- decode ----------
    const decodeOne = (i) => {
      const gen = generation
      decoding[i] = 1
      active++
      const job = canBitmap
        ? createImageBitmap(blobs[i])
        : new Promise((resolve, reject) => {
            const img = new Image()
            img.onload = () => resolve(img)
            img.onerror = reject
            img.src = URL.createObjectURL(blobs[i])
          })
      job
        .then((bmp) => {
          if (cancelled || gen !== generation) {
            bmp.close?.()
            return
          }
          decoded[i] = bmp
          if (Math.abs(i - current) < 3) lastDrawKey = ''
        })
        .catch(() => {})
        .finally(() => {
          decoding[i] = 0
          active--
          schedule()
        })
    }

    // Which frames to decode next, most urgent first.
    const wanted = () => {
      const t = Math.round(target)
      const c = Math.round(current)
      const list = [t, c]
      const lo = Math.min(t, c)
      const hi = Math.max(t, c)
      for (let i = lo; i <= hi; i += 2) list.push(i) // frames the film will pass on the way
      for (let d = 1; d <= AHEAD; d++) list.push(t + d * direction)
      for (let d = 1; d <= BEHIND; d++) list.push(t - d * direction)
      return list.filter((i, n) => i >= 0 && i < FRAME_COUNT && list.indexOf(i) === n)
    }

    const pump = () => {
      if (!W) return
      const list = wanted()
      for (const i of list) {
        if (active >= PARALLEL_DECODES) break
        if (blobs[i] && !decoded[i] && !decoding[i]) decodeOne(i)
      }
      // Keep memory bounded: drop the decoded frames farthest from where the film is going.
      let count = 0
      for (let i = 0; i < FRAME_COUNT; i++) if (decoded[i]) count++
      if (count > MAX_DECODED) {
        const keep = new Set(list)
        const far = []
        for (let i = 0; i < FRAME_COUNT; i++) if (decoded[i] && !keep.has(i)) far.push(i)
        far.sort((a, b) => Math.abs(b - target) - Math.abs(a - target))
        for (const i of far.slice(0, count - MAX_DECODED)) {
          decoded[i].close?.()
          decoded[i] = null
        }
      }
    }

    // Nearest decoded frame to k. Never decodes on the spot, so drawing never stalls.
    const pick = (k) => {
      if (decoded[k]) return k
      for (let d = 1; d < FRAME_COUNT; d++) {
        if (k - d >= 0 && decoded[k - d]) return k - d
        if (k + d < FRAME_COUNT && decoded[k + d]) return k + d
      }
      return -1
    }

    // ---------- layout ----------
    const resize = () => {
      const cw = canvas.clientWidth
      const ch = canvas.clientHeight
      // Match the screen's pixels, but never more than the frames have (1920 × 1080).
      const dpr = Math.min(window.devicePixelRatio || 1, 1920 / Math.max(cw, 1))
      const nw = Math.max(1, Math.round(cw * dpr))
      const nh = Math.max(1, Math.round(ch * dpr))
      if (nw !== W || nh !== H) {
        W = canvas.width = nw
        H = canvas.height = nh
      }
      let top = 0
      for (let el = section; el; el = el.offsetParent) top += el.offsetTop
      secTop = top
      secRange = Math.max(1, section.offsetHeight - window.innerHeight)
      lastDrawKey = ''
      schedule()
    }

    const progress = () => clamp((window.scrollY - secTop) / secRange)

    // ---------- draw ----------
    // The frame's edges fade into the page colour, drawn here rather than with a CSS mask
    // so the browser does not have to re-mask the film on every frame.
    const fadeEdges = (color) => {
      const fx = Math.round(W * 0.12)
      const fy = Math.round(H * 0.14)
      const edges = [
        [0, 0, fx, 0, 0, 0, fx, H],
        [W, 0, W - fx, 0, W - fx, 0, fx, H],
        [0, 0, 0, fy, 0, 0, W, fy],
        [0, H, 0, H - fy, 0, H - fy, W, fy],
      ]
      for (const [x0, y0, x1, y1, rx, ry, rw, rh] of edges) {
        const g = ctx.createLinearGradient(x0, y0, x1, y1)
        g.addColorStop(0, color)
        g.addColorStop(1, color + '00')
        ctx.fillStyle = g
        ctx.fillRect(rx, ry, rw, rh)
      }
    }

    // blend: when true, the frame is mixed with the next one by the fractional part of f,
    // so a slow stretch (the music scene: 28 frames over 20 seconds) moves smoothly
    // instead of stepping from frame to frame.
    const draw = (f, color, blend = false) => {
      const k0 = Math.floor(f)
      const frac = f - k0
      const mixNext = blend && frac > 0.02 && decoded[k0] && decoded[k0 + 1]
      const j = mixNext ? k0 : pick(Math.round(f))
      if (j < 0) return
      const z = reduceMotion ? 1 : scaleAt(f)
      const key = `${j}|${mixNext ? frac.toFixed(2) : ''}|${z.toFixed(4)}|${W}x${H}|${color}`
      if (key === lastDrawKey) return
      lastDrawKey = key
      const dw = W * z
      const dh = H * z
      const x = (W - dw) / 2
      const y = (H - dh) / 2
      if (z < 1) {
        ctx.fillStyle = color
        ctx.fillRect(0, 0, W, H)
      }
      ctx.drawImage(decoded[j], x, y, dw, dh)
      if (mixNext) {
        ctx.globalAlpha = frac
        ctx.drawImage(decoded[k0 + 1], x, y, dw, dh)
        ctx.globalAlpha = 1
      }
      fadeEdges(color)
    }

    // ---------- render one film position ----------
    const render = (f, blend = false) => {
      const k = clamp(Math.round(f), 0, FRAME_COUNT - 1)
      const color = '#' + frameColors[k]
      if (color !== lastColor) {
        lastColor = color
        stage.style.setProperty('--room', color)
      }
      draw(f, color, blend)
      pump()

      const light = clamp((f - LIGHT_START) / (LIGHT_END - LIGHT_START))
      const tone = light > 0.5 ? 'light' : 'dark'
      if (tone !== lastTone) {
        lastTone = tone
        section.dataset.tone = tone
      }

      chapters.forEach((c, i) => {
        const el = captionRefs.current[i]
        if (!el) return
        const fade = c.fade || FADE
        const fadeIn = c.from === 0 ? 1 : smooth(clamp((f - c.from) / fade))
        const fadeOut = smooth(clamp((c.to - f) / fade))
        const a = Math.min(fadeIn, fadeOut)
        const shift = reduceMotion ? 0 : (1 - a) * (fadeIn < fadeOut ? 24 : -24)
        const state = `${a.toFixed(3)}|${shift.toFixed(1)}`
        if (el.dataset.s === state) return
        el.dataset.s = state
        el.style.opacity = a.toFixed(3)
        el.style.transform = `translate3d(0, ${shift.toFixed(1)}px, 0)`
        el.style.visibility = a < 0.01 ? 'hidden' : 'visible'
      })
      return k
    }

    // ---------- music: scrolling pauses while it plays ----------
    // When the film reaches music.fromFrame on the way down, the page holds still and the
    // music plays for music.seconds while the last scene plays along with it; then scrolling
    // returns. It starts by itself. Browsers only allow sound once the visitor has clicked or
    // pressed a key on the page; until then it plays muted and the first click turns the sound on.
    const audio = new Audio(`${import.meta.env.BASE_URL}${music.src}`)
    audio.preload = 'auto'
    let mode = 'off' // 'off' | 'playing'
    let played = false
    let lockY = 0
    let mRaf = 0
    let clockStart = 0 // performance.now() when the clip was at 0 s
    let jumpUntil = 0 // a nav link is scrolling the page: do not stop it
    const span = music.toFrame - music.fromFrame

    // Any click, tap or key press: if the music is playing muted, turn the sound on.
    const onGesture = () => {
      setUnlocked(true)
      if (mode === 'playing' && audio.muted && soundOnRef.current) {
        audio.muted = false
        setMusicMuted(false)
      }
    }
    const gestures = ['pointerdown', 'keydown', 'touchend']
    gestures.forEach((g) => window.addEventListener(g, onGesture, { passive: true }))

    // Scroll position for a film frame (inverse of frameAt).
    const yForFrame = (f) => {
      for (let i = 0; i < scrollMap.length - 1; i++) {
        const [p0, f0] = scrollMap[i]
        const [p1, f1] = scrollMap[i + 1]
        if (f <= f1) return secTop + mix(p0, p1, clamp((f - f0) / (f1 - f0))) * secRange
      }
      return secTop + secRange
    }

    const block = (e) => {
      if (mode === 'off') return
      const keys = [' ', 'PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', 'Home', 'End']
      if (e.type === 'keydown' && !keys.includes(e.key)) return
      e.preventDefault()
    }
    const hold = () => {
      if (mode !== 'off' && Math.abs(window.scrollY - lockY) > 1) window.scrollTo(0, lockY)
    }

    const showProgress = (t) => {
      const bar = barRef.current
      const time = timeRef.current
      if (bar) bar.style.transform = `scaleX(${(t / music.seconds).toFixed(4)})`
      if (time) time.textContent = `0:${String(Math.floor(t)).padStart(2, '0')} / 0:${music.seconds}`
    }

    // The film runs on a steady clock (audio.currentTime only updates every few hundred ms,
    // which made the picture jump); the clock is nudged back to the audio if they drift apart.
    const musicTick = (now) => {
      mRaf = 0
      if (mode !== 'playing') return
      let t = (now - clockStart) / 1000
      if (!audio.paused && Math.abs(audio.currentTime - t) > 0.25) {
        clockStart = now - audio.currentTime * 1000
        t = audio.currentTime
      }
      t = Math.min(music.seconds, Math.max(0, t))
      direction = 1
      current = target = music.fromFrame + (t / music.seconds) * span
      render(current, true)
      showProgress(t)
      if (t >= music.seconds - 0.03) {
        endMusic()
        return
      }
      mRaf = requestAnimationFrame(musicTick)
    }

    const startMusic = () => {
      lockY = yForFrame(music.fromFrame)
      document.documentElement.style.scrollBehavior = 'auto'
      window.scrollTo(0, lockY)
      mode = 'playing'
      setMusicMode('playing')
      current = target = music.fromFrame
      render(current, true)
      showProgress(0)
      audio.currentTime = 0
      audio.muted = !soundOnRef.current
      const begin = () => {
        clockStart = performance.now()
        if (!mRaf) mRaf = requestAnimationFrame(musicTick)
      }
      audio
        .play()
        .then(() => setMusicMuted(audio.muted))
        .catch(() => {
          // Sound not allowed yet: play muted; the first click or key press turns it on.
          audio.muted = true
          setMusicMuted(true)
          return audio.play().catch(() => {})
        })
        .finally(begin)
    }

    function endMusic() {
      cancelAnimationFrame(mRaf)
      mRaf = 0
      mode = 'off'
      played = true
      setMusicMode('off')
      audio.pause()
      // Carry on from the end of the film.
      current = target = music.toFrame
      render(current)
      window.scrollTo(0, yForFrame(music.toFrame))
      document.documentElement.style.scrollBehavior = ''
    }

    musicRef.current = {
      skip: () => mode !== 'off' && endMusic(),
      sound: (on) => {
        audio.muted = !on
        if (mode === 'playing') setMusicMuted(!on)
      },
    }

    const onLinkClick = (e) => {
      if (e.target.closest?.('a[href^="#"]')) jumpUntil = performance.now() + 2500
    }
    document.addEventListener('click', onLinkClick)
    window.addEventListener('wheel', block, { passive: false })
    window.addEventListener('touchmove', block, { passive: false })
    window.addEventListener('keydown', block)
    window.addEventListener('scroll', hold, { passive: true })

    // ---------- loop ----------
    const update = () => {
      raf = 0
      if (mode !== 'off') return // the music is in charge of the film
      target = frameAt(progress())
      const gap = target - current
      if (Math.abs(gap) > 0.01) direction = Math.sign(gap)
      const before = current
      // Close the gap quickly: responsive under fast trackpad flicks, smooth when slow.
      current = reduceMotion || Math.abs(gap) < 0.3 ? target : current + gap * CATCH_UP

      // Reaching the music frame on the way down (not while a nav link scrolls past).
      if (
        !played &&
        before < music.fromFrame &&
        current >= music.fromFrame &&
        target < music.toFrame + 0.5 &&
        performance.now() > jumpUntil
      ) {
        startMusic()
        return
      }

      const k = render(current)
      if (current !== target || (blobs[k] && !decoded[k])) schedule()
    }

    function schedule() {
      if (!raf && !cancelled) raf = requestAnimationFrame(update)
    }

    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    ro.observe(document.body)
    window.addEventListener('scroll', schedule, { passive: true })
    resize()
    current = target = frameAt(progress())

    return () => {
      cancelled = true
      cancelAnimationFrame(mRaf)
      gestures.forEach((g) => window.removeEventListener(g, onGesture))
      document.removeEventListener('click', onLinkClick)
      window.removeEventListener('wheel', block)
      window.removeEventListener('touchmove', block)
      window.removeEventListener('keydown', block)
      window.removeEventListener('scroll', hold)
      audio.pause()
      audio.src = ''
      document.documentElement.style.scrollBehavior = ''
      generation++
      cancelAnimationFrame(raf)
      ro.disconnect()
      window.removeEventListener('scroll', schedule)
      decoded.forEach((b) => b?.close?.())
    }
  }, [])

  const pct = Math.round((loaded / FRAME_COUNT) * 100)

  return (
    <section ref={sectionRef} className="seq" id="top" data-tone="dark" aria-label="Headphone film">
      <div ref={stageRef} className="seq-stage">
        <div className="film">
          <canvas
            ref={canvasRef}
            className="film-canvas"
            role="img"
            aria-label="Headphones break apart into their drivers, processors and microphones, come back together, are packed into a box, and are unboxed and worn in a bright room."
          />
        </div>

        {chapters.map((c, i) => (
          <div
            key={c.id}
            ref={(el) => (captionRefs.current[i] = el)}
            className={`cap tone-${c.tone}${c.hero ? ' cap-hero' : ''}`}
            style={c.from === 0 ? undefined : { opacity: 0, visibility: 'hidden' }}
          >
            {c.hero ? (
              <>
                <div className="hero-staff-wrap">
                  <div className="hero-staff" aria-hidden="true">
                    {[0, 1, 2, 3, 4].map((l) => (
                      <span key={l} className="staff-line" style={{ top: `${l * 25}%` }} />
                    ))}
                    {[
                      [0, 0], [2, -1.6], [1, -3.1], [3, -4.4], [4, -5.9], [2, -7.3],
                    ].map(([l, d], n) => (
                      <Note
                        key={n}
                        className="staff-note"
                        style={{ top: `calc(${l * 25}% - 0.9em)`, animationDelay: `${d}s` }}
                      />
                    ))}
                  </div>
                  <h1 className="hero-title">{c.title}</h1>
                </div>
                <p className="hero-sub">{c.body}</p>
                <div className="cta-row">
                  <a className="pill" href="#products">Buy now</a>
                  <a className="text-link" href="#products">
                    See the products<span aria-hidden="true"> ›</span>
                  </a>
                </div>
                <div className={`loader${loaded >= FRAME_COUNT ? ' is-done' : ''}`} aria-live="polite">
                  <div className="loader-bar"><span style={{ width: `${pct}%` }} /></div>
                  <span className="loader-text">
                    {loaded >= FRAME_COUNT ? 'Ready' : `Loading the film, ${pct}%`}
                  </span>
                </div>
              </>
            ) : (
              <>
                <h2 className="cap-title">{c.title}</h2>
                <p className="cap-body">{c.body}</p>
                {c.hint && (
                  <p className="cap-hint">
                    <Note className="cap-hint-note" />
                    {c.hint}
                  </p>
                )}
              </>
            )}
          </div>
        ))}

        {musicMode !== 'off' && (
          <div className="music-panel" role="group" aria-label="Music">
            <div className="music-progress">
              <Note className="music-note" />
              <span className="music-track">
                <span ref={barRef} className="music-fill" />
              </span>
              <span ref={timeRef} className="music-time">0:00 / 0:{music.seconds}</span>
            </div>
            {musicMuted && soundOn && <span className="music-tap">Click or tap anywhere for sound</span>}
            <button type="button" className="music-skip" onClick={() => musicRef.current.skip()}>
              Skip
            </button>
          </div>
        )}

        <button
          type="button"
          className={`sound-btn${unlocked && soundOn ? ' is-on' : ''}`}
          aria-pressed={unlocked && soundOn}
          onClick={() => {
            // the click itself unlocks sound (see the gesture listeners above)
            if (!unlocked) setSoundOn(true)
            else setSoundOn((v) => !v)
          }}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
            {unlocked && soundOn ? (
              <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            ) : (
              <path d="M16.5 9.5l5 5m0-5l-5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            )}
          </svg>
          {!unlocked ? 'Turn on sound' : soundOn ? 'Sound on' : 'Sound off'}
        </button>
      </div>
    </section>
  )
}
