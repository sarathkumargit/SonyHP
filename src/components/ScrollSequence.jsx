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
  const unlockRef = useRef(() => {})
  useEffect(() => {
    soundOnRef.current = soundOn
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

    const draw = (f, color) => {
      const j = pick(Math.round(f))
      if (j < 0) return
      const z = reduceMotion ? 1 : scaleAt(f)
      const key = `${j}|${z.toFixed(4)}|${W}x${H}|${color}`
      if (key === lastDrawKey) return
      lastDrawKey = key
      const img = decoded[j]
      if (z === 1) {
        ctx.drawImage(img, 0, 0, W, H)
      } else {
        const dw = W * z
        const dh = H * z
        if (z < 1) {
          ctx.fillStyle = color
          ctx.fillRect(0, 0, W, H)
        }
        ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh)
      }
      fadeEdges(color)
    }

    // ---------- music ----------
    // The clip's position follows the film's position over the last scene. Its speed follows
    // how fast you scroll; it fades out when you stop and waits silently while you scroll back.
    const audio = new Audio(`${import.meta.env.BASE_URL}${music.src}`)
    audio.preload = 'auto'
    audio.preservesPitch = true
    audio.webkitPreservesPitch = true
    audio.volume = 0
    let audioOk = false
    let aRaf = 0
    let aLast = performance.now()
    let lastClipTime = null
    let speed = 0 // clip seconds per real second implied by the scrolling, smoothed
    let vol = 0
    const span = music.toFrame - music.fromFrame

    const unlock = () => {
      if (audioOk) return
      audio.muted = true
      audio
        .play()
        .then(() => {
          audio.pause()
          audio.muted = false
          audioOk = true
          setUnlocked(true)
          scheduleAudio()
        })
        .catch(() => {})
    }
    unlockRef.current = unlock
    const gestures = ['pointerup', 'keydown', 'touchend']
    gestures.forEach((g) => window.addEventListener(g, unlock, { passive: true }))

    const audioTick = (now) => {
      aRaf = 0
      const dt = Math.max(0.001, Math.min(0.1, (now - aLast) / 1000))
      aLast = now
      const inScene = current >= music.fromFrame - 0.5 && current <= music.toFrame + 0.5
      const t = clamp((current - music.fromFrame) / span) * music.seconds
      const moved = lastClipTime === null ? 0 : t - lastClipTime
      lastClipTime = t
      speed += (moved / dt - speed) * Math.min(1, dt * 6)

      const drift = t - audio.currentTime // + means the scroll is ahead of the music
      const play =
        audioOk && soundOnRef.current && inScene && speed > 0.1 && drift > -0.35 && t < music.seconds - 0.05
      if (play) {
        if (drift > 1.2) audio.currentTime = t // a big jump forward: catch up at once
        audio.playbackRate = clamp(speed + drift * 0.6, 0.4, 3)
        if (audio.paused) audio.play().catch(() => {})
        vol += (1 - vol) * Math.min(1, dt * 8)
      } else {
        vol += (0 - vol) * Math.min(1, dt * 10)
        if (vol < 0.02 && !audio.paused) audio.pause()
        // while silent, keep the clip parked where the scroll is, ready to resume
        if (audio.paused && Math.abs(audio.currentTime - t) > 0.3) audio.currentTime = t
      }
      audio.volume = clamp(vol)
      if (audioOk && (play || !audio.paused || Math.abs(speed) > 0.01)) scheduleAudio()
    }
    function scheduleAudio() {
      if (!aRaf && !cancelled) {
        aLast = performance.now()
        aRaf = requestAnimationFrame(audioTick)
      }
    }

    // ---------- loop ----------
    const update = () => {
      raf = 0
      target = frameAt(progress())
      const gap = target - current
      if (Math.abs(gap) > 0.01) direction = Math.sign(gap)
      // Close the gap quickly: responsive under fast trackpad flicks, smooth when slow.
      current = reduceMotion || Math.abs(gap) < 0.3 ? target : current + gap * CATCH_UP
      const f = current
      const k = clamp(Math.round(f), 0, FRAME_COUNT - 1)

      const color = '#' + frameColors[k]
      if (color !== lastColor) {
        lastColor = color
        stage.style.setProperty('--room', color)
      }
      draw(f, color)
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

      if (current !== target || (blobs[k] && !decoded[k])) schedule()
    }

    function schedule() {
      if (!raf && !cancelled) raf = requestAnimationFrame(update)
      if (audioOk) scheduleAudio()
    }

    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    ro.observe(document.body)
    window.addEventListener('scroll', schedule, { passive: true })
    resize()
    current = target = frameAt(progress())

    return () => {
      cancelled = true
      cancelAnimationFrame(aRaf)
      gestures.forEach((g) => window.removeEventListener(g, unlock))
      audio.pause()
      audio.src = ''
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

        <button
          type="button"
          className={`sound-btn${unlocked && soundOn ? ' is-on' : ''}`}
          aria-pressed={unlocked && soundOn}
          onClick={() => {
            if (!unlocked) {
              unlockRef.current()
              setSoundOn(true)
            } else setSoundOn((v) => !v)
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
