# Sound For You (SFY)

A React + Vite shop page for Sound For You. As you scroll, a 334-frame film of the headphones plays on a sticky canvas, with slow camera push-ins and captions about the technology inside.

## Run it

```bash
npm install
npm run dev
```

Open the address Vite prints (usually http://localhost:5173). Run `npm run build` for a production build in `dist/`.

## Page sections

1. **Film** (`ScrollSequence.jsx`): the headphone film that plays as you scroll, with captions.
2. **Music** (`public/audio/listen.mp3`, set up in `music` in `src/data/story.js`): the first 20 seconds of the violin cover, starting at the first note. When the film reaches frame 274 on the way down, scrolling pauses and the music starts by itself, playing for 20 seconds while the last frames play along (blended frame to frame on a steady clock, so the slow scene moves smoothly); then scrolling returns. A small bar shows the time, with a Skip link. Browsers do not let any site play sound before the visitor has clicked or pressed a key on the page; in that case the music starts muted and the first click, tap or key press anywhere turns the sound on. It plays every time you scroll down to frame 274, including after going down to the footer and coming back up.
3. **Products** (`Products.jsx`): a ring of headphone cards turning in 3D. Click a card to bring it forward and zoom in; click another to swap. Escape or a click on the empty space zooms back out. Buy now adds the pair to the cart.

- A refresh always opens the page at the top.

## Shop details

- `src/data/products.js`: the headphones in the carousel, their specs and card colours. **The prices are samples: set your real prices before launch.**
- `src/data/store.js`: the shop name and price format.
- The cart is saved in the visitor's browser only; connect it to your checkout or order system when you have one.

## How it works

- `public/frames/f001.webp` … `f301.webp`: the 301 frames of the film (30 seconds at 10 frames per second). They were enlarged from 1280 × 720 to 1920 × 1080 with a Lanczos filter and a light sharpen, so they stay crisp on Retina screens, and saved as WebP (about 15 MB in total). The first 100 frames (landing and exploded view) use higher quality, and the first 22 also get grain reduction and stronger sharpening, since the landing frame is a smooth white surface where softness shows most.
- `src/data/story.js`: the only file you need for most edits.
  - `chapters`: caption text and the frame range where each caption shows.
  - `zoomKeys`: camera zoom and focal point at given frames.
  - `START_FRAME` and `scrollMap`: the frame the landing section opens on, and how much scroll each part of the film takes. The explosion plays in the first 5% of the scroll.
  - `scaleKeys`: gentle zoom on the film.
  - `LIGHT_START` / `LIGHT_END`: where the film cuts from the black studio to the bright room. The page and nav switch tone here.
- `src/components/ScrollSequence.jsx`: downloads every frame once (kept compressed), decodes only the frames near the scroll position off the main thread, and never waits for a decode while drawing: if a frame is not ready, the nearest ready one is shown for that moment. This is what keeps fast trackpad scrolling smooth.
- `src/data/frameColors.js`: the edge colour of every frame, generated from the frames. The page background follows it so the film fades into the page. Regenerate it if you change the frames.
- The canvas matches the screen's pixels up to the frames' 1920 × 1080, and the zoom is drawn inside the canvas so each frame is resized only once.
- Scroll length is set by `.seq { height: 1300vh }` in `src/styles.css` (1100vh on tall screens). A bigger number plays the film slower.
- Mouse wheel, trackpad and keyboard scrolling all drive the same scroll position, so the film follows any of them.

## Regenerating frames

If you export new frames (WebP or PNG), run this from the project folder, with the export folder path in `SRC`. If your export is already 1920 × 1080 or larger, drop the `scale` and `unsharp` filters.

```bash
SRC="path/to/exported-frames"; i=0
for f in "$SRC"/*; do i=$((i+1)); q=84; [ $i -le 100 ] && q=88
  ffmpeg -y -loglevel error -i "$f" -vf "scale=1920:1080:flags=lanczos,unsharp=5:5:0.65:5:5:0" \
    -c:v libwebp -quality $q "public/frames/$(printf f%03d.webp $i)"; done
```

Then update `FRAME_COUNT` in `src/data/story.js` if the count changes, and regenerate `src/data/frameColors.js`.

## Note

This is a concept site. Sony and WH-1000XM5 are trademarks of Sony Group Corporation; this site is not affiliated with Sony. Specifications come from Sony's published product pages.
