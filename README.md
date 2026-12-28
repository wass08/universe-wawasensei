# make me a universe

"make me a universe, make no mistakes", the Big Bang, a galaxy, one star, Earth, New York at night, one lit
window, someone vibe coding, and their screen is the first frame again. Real time in a browser tab (three.js 0.187, WebGPU, TSL).
Online: https://universe.wawasensei.dev

## Run

    npm install
    npm run dev                      # http://127.0.0.1:5202
    npm run build && npm run serve   # http://127.0.0.1:5203, the built page
    npm test

Click, tap, Space or R restarts. `?t=9.5` freezes a moment, `?q=low|high` forces the phone or desktop quality, `?webgl` the WebGL 2 version,
`?ui=0` hides the credits, `?only=web,gas` shows single
layers (cosmos: web, gas, deep, nodes, fire, disc, stars, dive; city: sky, ground, buildings, trees, lights, home).

`npm run smoke -- <url>` opens the page as desktop, phone, without WebGPU, without any GPU and with a broken connection (no URL: it serves `dist`).
Without WebGPU the page runs on WebGL 2 and says so. Without both, or if a file fails twice, it shows a picture and a message.

## Beats (seconds, 16 s loop)

0.30 typing · 1.44 send button · 1.68 black · 2.00 bang · 6.40 galaxy, dive starts · 8.20 through the star · 9.10 Earth readable · 11.00 through the
clouds · 13.50 through the window · 14.00 person · 15.60 the screen fills the frame · 16.00 = 0.00

## Capture (frame by frame)

    npm run render -- --shot loop --res 1920x1080 --fps 60

Writes `captures/<shot>/<name>.mp4`. Add `--png` to keep the frames, `--param key=value` for a control. Shots, controls and beats are in
`capture.json`: `loop` (16 s; `sequence` is the same under its V1/V2 name) and `universe-only` (no prompt, from just before the bang).
It runs headless (no window, no sound) and fails if a frame drawn twice differs. In a page opened with `?capture`:
`await capture.ready; await capture.setup('loop', { width: 1920, height: 1080 }); await capture.renderFrame(9.5)`.
The prompt is HTML above the canvas: take page screenshots, not canvas reads.

- `node scripts/stills.mjs <dir> [WxH] [t,t,...]`: single frames, a contact sheet and the cost per frame.
- `node scripts/check-loop.mjs`: compares the end of the loop with frame 0 in four formats.
- `node scripts/check-live.mjs`, `node scripts/check-served.mjs <url>`: cost per phase, live playback, desktop and phone.

## How it works

Every frame is a pure function of time (`src/timeline.js`), so any frame can be drawn in any order. There are three worlds, each at its own
scale: cosmos, Earth (radius 1) and city plus room (metres). Changes of world happen while a star or a cloud fills the lens.

- `gas.js`: the nebula that becomes the galaxy. Every sample is traced back along one orbit field (`flow`, `orbit`), so the gas winds up,
  falls in and flattens; `web.js` moves the star clusters with the same field. Its fine structure comes from a Webb picture, used as density only. `fireball.js`, `galaxyMap.js`,
  `disc.js`, `stars.js`, `field.js`: as in V2. `dive.js`: stars and gas at every scale around our star.
- `earth.js`: ray-traced Earth with day and night maps, cloud shadows and an atmosphere.
- `city.js`: real Manhattan footprints and heights, procedural windows, roofs, tanks and crowns, traffic, Central Park with its paths and water, and
  our brick building with a real opening.
- `room.js`: the room. The person is sculpted in code (`scripts/bake-person.mjs`), with hair strands added on load.
- `lens.js`: depth of field, camera motion blur, the cloud bank (marched in the half-resolution gas target), the star, bloom, exposure, grain.
- `prompt.js`: the design kit's prompt window, version A. Title and question are constants at the top, the text is `LINES` in `timeline.js`, sizes and
  colours are in `style.css` in kit pixels. `paintPrompt` draws the same window on the 3D monitor from the browser's real layout, and `onScreen()` in
  `main.js` lays the page over it, so the last frame is the first one. Two sizes differ from the kit: the window is centred and 13% larger, and the text is
  76 px instead of 58, to read on a phone.

## Sources and licenses

| What | Source | License |
| --- | --- | --- |
| Earth by day (Blue Marble) and by night (Black Marble, VIIRS) | NASA GIBS / ESDIS | Free to use, credit NASA as the source, no endorsement implied |
| Relief, water and cloud map | Solar System Scope, merged version from the three.js examples | CC BY 4.0: **credit required when published** |
| Gas structure (`public/space/tarantula_starless.jpg`, stars removed with ffmpeg) | Tarantula Nebula, Webb NIRCam (weic2212a): NASA, ESA, CSA, STScI | CC BY 4.0 (ESA/Webb): **credit required when published** |
| Building footprints and heights, street centerlines | NYC Open Data (OTI), datasets 5zhs-2jue and inkn-q76z | NYC Open Data terms of use |
| Potted Plant 01, Desk Lamp Arm 01, Herringbone Parquet, Beige Wall 001, Red Brick 03 | Poly Haven | CC0 |
| Inter SemiBold (prompt), JetBrains Mono (code on the side screens) | The Inter Project Authors, The JetBrains Mono Project Authors | SIL OFL 1.1 (`public/fonts`) |

Suggested credit: "Nebula: NASA, ESA, CSA, STScI. Earth: NASA, Solar System Scope (CC BY 4.0). City: NYC Open Data."
Reference photos (looked at, never shipped) are listed by `node scripts/fetch-refs.mjs`.
Raw downloads go to `assets-src/` (not committed): `scripts/fetch-sources.sh`, `fetch-room.mjs`, `bake-earth.sh`, `bake-city.mjs`.
