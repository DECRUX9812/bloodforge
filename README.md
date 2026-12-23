# Oriel Bloodline

**Oriel Bloodline** is [tryoriel.app](https://tryoriel.app) — the landing page for Oriel, a new taskbar, Start menu and Alt+Tab for Windows 11 — rewritten in the [Blood](https://blood-lang.org/) programming language (Blood 0.0.20). Windows 11, renovated, in Blood.

Everything that runs is Blood: a Blood HTTP server renders the pages and serves the assets, and a Blood-compiled WebAssembly client drives the whole interactive landing page (lamp-wall story, pill state list, film moments, chapter cards, 115-widget wall, race rows, hero sky, liquid-metal WebGL buttons and pill rim, glide scrolling, sandbox links).

## Architecture

```
core/      oriel.core   Shared content + pure logic + HTML builders (native tests)
client/    oriel.client Site behaviour compiled to wasm32 (oriel.wasm)
server/    oriel        Blood HTTP server (pkg/http): pages, CSS, media, wasm
web/       host.js      Thin browser runtime: DOM/Canvas2D/WebGL/video bindings
           oriel.wasm    Built client (Blood -> wasm32-unknown-unknown)
media/     Original site media (156 files, ~29 MB)
reference/ Original HTML/JS/CSS, kept for comparison
tools/     Playwright verification harness + local reference server
```

- **`core/`** holds the content extracted from the original site (`content.blood`: paintings, pill states, moments, chapters, race rows, FAQs, press quotes, story scenes, rebuilt features, 115 widgets, 957 pill-box frames), the pure logic (`logic.blood`: clock, state/moment index, easing, pill frame/box, progress, painting index, formatting), and the HTML builders used by both the server and the client (`widgets_html.blood`, `chapters_html.blood`). It has native Blood tests.
- **`server/`** is a Blood HTTP server using `pkg/http`. `page.blood` renders the full landing page from `core` content plus `css.blood`, `hero_svg.blood`, `seo.blood`; `privacy.blood` renders the privacy page; `assets.blood` and `routes.blood` serve pages, `/site.css`, `/oriel.js`, `/oriel.wasm`, `/media/*`, `/favicon.*`, `/health` and `/api/widgets` (static media supports HTTP `Range` requests so video seeking works); `main.blood` is the entry point (`ORIEL_ROOT`, `ORIEL_PORT`).
- **`client/`** is the Blood WebAssembly client. `bridge.blood` declares the raw `js_*` imports; `dom.blood` wraps them in `dom_*` helpers; `lamps.blood` is the LED-lamp raster engine; `main.blood` owns the `Ctx`/`State` and exports `oriel_init`, `oriel_fonts_ready`, `oriel_tick`, `oriel_event`, `oriel_scroll`, `oriel_resize`; and `story.blood`, `chapters.blood`, `cards.blood`, `widgets.blood`, `race.blood`, `hero.blood`, `metal.blood`, `misc.blood` implement the page behaviour.
- **`web/host.js`** is only the browser binding layer: it loads `oriel.wasm`, exposes raw DOM / Canvas2D / WebGL / video calls as `env.js_*` imports, and forwards browser events and animation frames into the Blood exports. It contains no site logic.

## Build and run

Requirements: Blood 0.0.20 (`~/.blood/bin/blood`), Clang 19 (`clang-19`), and LLVM 19's `wasm-ld` (`/usr/lib/llvm-19/bin/wasm-ld`). Clang 18 fails on Blood's `getelementptr nuw` IR.

```sh
export PATH="$HOME/.blood/bin:$PATH"
export BLOOD_CC=clang-19
export BLOOD_WASM_LD=/usr/lib/llvm-19/bin/wasm-ld

./build.sh
ORIEL_ROOT="$PWD" ORIEL_PORT=8080 ./build/oriel-server
# open http://127.0.0.1:8080/
```

`build.sh` runs:

```sh
blood build oriel.client --target wasm32-unknown-unknown --emit cdylib -o web/oriel.wasm
blood build oriel.main -o build/oriel-server
```

## Tests

```sh
blood test core        # 14 tests: pure logic + HTML builders
blood test server      # 19 tests: page, routes, static files, byte ranges
```

Browser verification (Playwright-core + Chromium):

```sh
cd tools && npm install
node verify.mjs --url http://127.0.0.1:8080 --out ~/.capy/work/verify/shots
# optional visual comparison against the original page:
node reference-server.mjs 8098 &
node verify.mjs --url http://127.0.0.1:8080 --reference http://127.0.0.1:8098 --out ~/.capy/work/verify/shots
```

The harness checks the DOM contract (8 pill states, 6 moments, 12 widget kinds, 3 rows / 42 tiles, 7 race rows, 14 FAQs, 10 hero count dots), interactions (widget tabs 15 → 30 → 15, pill state click, race row open, FAQ open, hero caption change), canvas/WebGL presence, image loading, HTTP endpoints, console errors, mobile overflow, and captures desktop/mobile screenshots.

## Notes

- The original site's Vercel analytics (`/_vercel/insights`, `window.va`) is removed; the privacy page and FAQ say the site sets no cookies and runs no analytics.
- The liquid-metal mark in the buy section is a self-contained WebGL shader in Blood clipped with the SVG `#mark-clip` path, replacing the original Paper Shaders CDN import.
- `web/host.js` exists because Blood's wasm target has no browser DOM library; it is deliberately a dumb binding layer, and all behaviour lives in Blood.
- `media/` and `reference/` are the original site's assets and source, kept for fidelity and comparison.
