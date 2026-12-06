// The film is 301 frames (30 seconds at 10 frames per second).
// Frame numbers below are 0-based indexes into public/frames/f001.webp … f301.webp.
export const FRAME_COUNT = 301
export const frameSrc = (i) =>
  `${import.meta.env.BASE_URL}frames/f${String(i + 1).padStart(3, '0')}.webp`

// The film cuts from the black studio to a bright room between these frames.
export const LIGHT_START = 203
export const LIGHT_END = 215

// The landing section opens on this frame: the sharpest still frame of the whole headphone,
// just before it starts to come apart.
export const START_FRAME = 12

// Scroll position (0–1) → film frame. The explosion (frames 13–23) happens in the
// first 5% of the scroll so it feels quick. The last scene (frames 271–300, with the music)
// gets the final 30% of the scroll, so a relaxed scroll plays the music at about normal speed.
export const scrollMap = [
  [0, START_FRAME],
  [0.05, 23],
  [0.7, 271],
  [1, FRAME_COUNT - 1],
]

// Gentle zoom on the film (1 = natural size), drawn inside the canvas.
// Kept small so the frames are never stretched far past their own detail.
export const scaleKeys = [
  { f: 12, s: 0.94 },
  { f: 23, s: 1.0 },
  { f: 86, s: 1.0 },
  { f: 119, s: 1.06 },
  { f: 135, s: 1.0 },
  { f: 266, s: 1.0 },
  { f: 300, s: 1.05 },
]

// Copy for each chapter of the film. from/to are frame indexes.
// tone: text colour (dark film = light text).
export const chapters = [
  {
    id: 'hero',
    from: 0,
    to: 16,
    fade: 4,
    place: 'center',
    tone: 'light',
    hero: true,
    title: 'Sound For You',
    body: 'Headphones and audio, picked for the way they sound. Find the pair that fits how you listen.',
  },
  {
    id: 'processors',
    from: 24,
    to: 47,
    place: 'left',
    tone: 'light',
    title: 'Two processors. Eight microphones.',
    body:
      'The Integrated Processor V1 works with the HD Noise Cancelling Processor QN1 to control eight microphones. Together they measure the noise around you and cancel it as it changes.',
  },
  {
    id: 'driver',
    from: 50,
    to: 72,
    place: 'right',
    tone: 'light',
    title: 'A 30 mm driver, built to be light.',
    body:
      'The dome is made of a carbon fiber composite that is light and rigid, so high notes stay clear. A soft edge around it helps the noise cancelling do more.',
  },
  {
    id: 'weight',
    from: 76,
    to: 95,
    place: 'bottom',
    tone: 'light',
    title: 'All of it, in about 250 g.',
    body:
      'Soft-fit synthetic leather and an even clamp keep pressure off your head, so you can wear them for hours.',
  },
  {
    id: 'optimizer',
    from: 99,
    to: 124,
    place: 'left',
    tone: 'light',
    title: 'Noise cancelling that tunes itself.',
    body:
      'Auto NC Optimizer adjusts noise cancelling to the way you wear the headphones and to the place you are in.',
  },
  {
    id: 'charge',
    from: 130,
    to: 162,
    place: 'right',
    tone: 'light',
    title: 'Three minutes. Three hours.',
    body:
      'Plug in for 3 minutes to get up to 3 hours of play. Then pack them in the carry case and go.',
  },
  {
    id: 'battery',
    from: 166,
    to: 200,
    place: 'bottom',
    tone: 'light',
    title: 'Up to 30 hours on one charge.',
    body: 'With noise cancelling on. Turn it off and get up to 40 hours.',
  },
  {
    id: 'multipoint',
    from: 212,
    to: 238,
    place: 'left',
    tone: 'dark',
    title: 'Ready for your everyday.',
    body:
      'Connect to two devices at once and move between your laptop and phone without pairing again.',
  },
  {
    id: 'chat',
    from: 241,
    to: 266,
    place: 'left',
    tone: 'dark',
    title: 'Talk without taking them off.',
    body:
      'Speak-to-Chat pauses your music when you start talking. On calls, four beamforming microphones and AI noise reduction pick up your voice and leave the street behind.',
  },
  {
    id: 'listen',
    from: 270,
    to: 306,
    place: 'left',
    tone: 'dark',
    title: 'Close your eyes. Press play.',
    body:
      'LDAC sends about three times more data than standard Bluetooth audio, and DSEE Extreme restores detail lost to compression. What reaches you is the music.',
    hint: 'Scroll slowly to hear the music. Scroll faster and it speeds up with you.',
  },
]

// Music for the last scene. It follows the scroll: frame `fromFrame` is the start of the clip
// and `toFrame` is its end, so slow scrolling plays it at normal speed, fast scrolling speeds
// it up, and stopping lets it fade out. `src` is the first 20 seconds of the track, trimmed.
export const music = {
  src: 'audio/listen.mp3',
  fromFrame: 271, // f272.webp, where she puts the headphones on
  toFrame: 300, // f301.webp, the last frame
  seconds: 20,
}
