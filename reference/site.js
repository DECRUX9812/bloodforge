// The page's launch-film parts (2026-12-04), on top of oriel.js:
//   - lamps: a picture shown the way the film shows its stock, in square lamps with light through the gaps;
//   - words spelt out in lamps ("art.", "but", "115"), and a code in seven-segment lamps;
//   - the story: a screen of lamps that stays while the page goes by, a part of the film's opening on it each time;
//   - each feature's film starting as its card in lamps and coming into focus on its own once most of it is in view;
//   - the opening desktop: the painting on it named as it changes, and its colours carried up under the header;
//   - the buy button at the end, leaning towards the pointer as it comes near.
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const NS = 'http://www.w3.org/2000/svg';
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const still = /still/.test(location.hash);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const JAK = '"Plus Jakarta Sans", "Inter", "Segoe UI", sans-serif';
  const watch = (node, fn, margin = '0px') => {
    if (!('IntersectionObserver' in window)) { fn(true); return; }
    new IntersectionObserver((es) => es.forEach((e) => fn(e.isIntersecting)), { rootMargin: margin }).observe(node);
  };
  const fontsReady = document.fonts && document.fonts.ready
    ? Promise.race([Promise.all([document.fonts.load(`500 40px ${JAK}`), document.fonts.ready]), new Promise((r) => setTimeout(r, 2500))])
    : Promise.resolve();
  // One clock for everything drawn here.
  const loops = new Set();
  (function tick(now) { loops.forEach((f) => f(now)); requestAnimationFrame(tick); })(performance.now());

  // ---------- lamps ----------
  // Drawn small (a pixel a lamp) and shown large, a lamp over every pixel, a
  // little bigger than its box and centred in it, so that the lamps fall
  // exactly on the pixels; a blurred copy behind them is the light between.
  class Lamps {
    constructor(host) {
      this.host = host;
      this.glow = document.createElement('canvas'); this.glow.className = 'glow';
      this.led = document.createElement('canvas'); this.led.className = 'led';
      host.append(this.glow, this.led);
      this.g = this.led.getContext('2d', { alpha: false });
      this.gg = this.glow.getContext('2d', { alpha: false });
      this.cell = 0; this.cols = 0; this.rows = 0;
    }
    setCell(cell) {
      cell = Math.max(2, Math.round(cell));
      const w = this.host.clientWidth, h = this.host.clientHeight;
      const cols = Math.ceil(w / cell) + 1, rows = Math.ceil(h / cell) + 1;
      if (cell === this.cell && cols === this.cols && rows === this.rows) return false;
      Object.assign(this, { cell, cols, rows });
      for (const c of [this.led, this.glow]) {
        c.width = cols; c.height = rows;
        c.style.width = `${cols * cell}px`; c.style.height = `${rows * cell}px`;
      }
      this.host.style.setProperty('--cell', `${cell}px`);
      this.host.style.setProperty('--blur', `${Math.max(3, cell * 0.85).toFixed(1)}px`);
      this.g.imageSmoothingEnabled = true; this.g.imageSmoothingQuality = 'high';
      return true;
    }
    // a picture, video or canvas, cropped to fill the lamps
    cover(src, sw, sh) {
      if (!sw || !sh) return false;
      const a = this.cols / this.rows, b = sw / sh;
      let x = 0, y = 0, w = sw, h = sh;
      if (b > a) { w = sh * a; x = (sw - w) / 2; } else { h = sw / a; y = (sh - h) / 2; }
      try { this.g.drawImage(src, x, y, w, h, 0, 0, this.cols, this.rows); return true; } catch (e) { return false; }
    }
    fill(c) { this.g.fillStyle = c; this.g.fillRect(0, 0, this.cols, this.rows); }
    flush() { this.gg.drawImage(this.led, 0, 0); }
  }
  const sizeOf = (s) => (s instanceof HTMLVideoElement ? [s.videoWidth, s.videoHeight] : s instanceof HTMLImageElement ? [s.naturalWidth, s.naturalHeight] : [s.width, s.height]);
  const ready = (s) => (s instanceof HTMLVideoElement ? s.readyState >= 2 : s instanceof HTMLImageElement ? s.complete && s.naturalWidth > 0 : !!s);
  const lampVideo = (src) => { const v = document.createElement('video'); v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'none'; v.setAttribute('muted', ''); v.dataset.src = src; return v; };
  const wake = (v) => { if (v && !v.getAttribute('src')) { v.src = v.dataset.src; v.load(); } };

  // ---------- words in lamps ----------
  // The word drawn large and read back a lamp at a time: a lamp is lit where
  // the letters cover most of it (drawn a touch heavier first, so that no
  // stroke falls between two lamps).
  function rasterWord(text, lampsTall, fatten = 0.5) {
    const S = 8;
    const c = document.createElement('canvas');
    const g = c.getContext('2d', { willReadFrequently: true });
    const size = (lampsTall * S) / 0.72;
    const font = `500 ${size}px ${JAK}`;
    g.font = font;
    const m = g.measureText(text);
    const asc = Math.ceil(m.actualBoundingBoxAscent || size * 0.75), desc = Math.ceil(m.actualBoundingBoxDescent || 0);
    const left = Math.ceil(m.actualBoundingBoxLeft || 0), right = Math.ceil(m.actualBoundingBoxRight || m.width);
    const pad = S * 2;
    c.width = Math.ceil((left + right + 2 * pad) / S) * S;
    c.height = Math.ceil((asc + desc + 2 * pad) / S) * S;
    g.font = font; g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineJoin = 'round'; g.lineWidth = S * fatten;
    g.fillText(text, pad + left, pad + asc); g.strokeText(text, pad + left, pad + asc);
    const cols = c.width / S, rows = c.height / S, d = g.getImageData(0, 0, c.width, c.height).data;
    const lit = [];
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      let s = 0;
      for (let j = 0; j < S; j++) { let k = ((y * S + j) * c.width + x * S) * 4 + 3; for (let i = 0; i < S; i++, k += 4) s += d[k]; }
      if (s / (S * S * 255) > 0.42) { lit.push([x, y]); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    }
    const base = Math.round((pad + asc) / S);
    return { lit, x0, y0, x1, y1, base };
  }
  // In a line of type: an SVG of lamps standing on the baseline, its rows lit
  // one after another when its part of the page comes on.
  function dotWords(root = document) {
    $$('.dotword[data-word]', root).forEach((span) => {
      if (span.dataset.done) return;
      const text = span.dataset.word, tall = 12;
      const r = rasterWord(text, tall);
      if (!r.lit.length) return;
      const top = r.y0, bottom = Math.max(r.base, top + 1), w = r.x1 - r.x0 + 1, h = bottom - top;
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
      svg.setAttribute('aria-hidden', 'true');
      svg.style.height = `${((h / tall) * 0.72).toFixed(3)}em`;
      let rects = '';
      for (const [x, y] of r.lit) if (y < bottom) rects += `<rect x="${x - r.x0 + 0.08}" y="${y - top + 0.08}" width=".84" height=".84" rx=".16" style="--r:${y - top}"/>`;
      svg.innerHTML = rects;
      span.setAttribute('role', 'img'); span.setAttribute('aria-label', text);
      span.textContent = ''; span.append(svg);
      span.dataset.done = '1';
    });
  }
  // A word in lamps on a lamp grid (cols x rows), centred at yFrac of its height.
  function wordMask(text, cols, rows, cap, yFrac = 0.5) {
    let r = rasterWord(text, cap, 0.55);
    const fit = cols * 0.86;
    if (r.x1 - r.x0 + 1 > fit) { cap = Math.max(6, Math.floor((cap * fit) / (r.x1 - r.x0 + 1))); r = rasterWord(text, cap, 0.55); }
    const c = document.createElement('canvas'); c.width = cols; c.height = rows;
    const g = c.getContext('2d'), img = g.createImageData(cols, rows);
    const w = r.x1 - r.x0 + 1, h = r.y1 - r.y0 + 1;
    const ox = Math.round((cols - w) / 2) - r.x0, oy = Math.round(rows * yFrac - h / 2) - r.y0;
    for (const [x, y] of r.lit) {
      const X = x + ox, Y = y + oy;
      if (X < 0 || Y < 0 || X >= cols || Y >= rows) continue;
      const k = (Y * cols + X) * 4; img.data[k] = 255; img.data[k + 1] = 250; img.data[k + 2] = 242; img.data[k + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c;
  }
  // A code in seven-segment lamps, the segments that are off faintly there.
  const SEGS = { 0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
  function segMask(text, cols, rows) {
    const DW = 6, DH = 11, GAP = 2, SP = 4;
    const units = [...text].reduce((n, ch, i) => n + (ch === ' ' ? SP : DW) + (i ? GAP : 0), 0);
    const u = Math.max(1, Math.floor((cols * 0.84) / units));
    const c = document.createElement('canvas'); c.width = cols; c.height = rows;
    const g = c.getContext('2d');
    let x = Math.round((cols - units * u) / 2);
    const y = Math.round((rows - DH * u) / 2);
    const lamp = (lx, ly, on) => { g.fillStyle = on ? '#fff3e2' : 'rgba(255, 243, 226, .085)'; g.fillRect(x + lx * u, y + ly * u, u, u); };
    [...text].forEach((ch, i) => {
      if (i) x += GAP * u;
      if (ch === ' ') { x += SP * u; return; }
      const on = SEGS[ch] || '';
      const has = (s) => on.includes(s);
      for (let k = 1; k <= 4; k++) { lamp(k, 0, has('a')); lamp(k, 5, has('g')); lamp(k, 10, has('d')); }
      for (let k = 1; k <= 4; k++) { lamp(0, k, has('f')); lamp(5, k, has('b')); lamp(0, 5 + k, has('e')); lamp(5, 5 + k, has('c')); }
      x += DW * u;
    });
    return c;
  }
  // "music": a spectrum analyser's lamps, on the beat.
  function spectrum(L, t) {
    const g = L.g, cols = L.cols, rows = L.rows;
    g.fillStyle = '#000'; g.fillRect(0, 0, cols, rows);
    const bars = Math.floor((cols - 2) / 3), x0 = Math.round((cols - (bars * 3 - 1)) / 2);
    const floor = Math.round(rows * 0.9), top = Math.round(rows * 0.5);
    const beat = Math.pow(Math.max(0, Math.cos((t / 500) * Math.PI)), 6);
    for (let i = 0; i < bars; i++) {
      const f = i / bars;
      const v = (0.55 - 0.32 * f) + 0.18 * Math.sin(t / 310 + i * 1.7) + 0.14 * Math.sin(t / 170 + i * 0.6) + beat * (0.32 - 0.24 * f);
      const h = Math.max(1, Math.round(clamp(v, 0.04, 1) * (floor - top)));
      for (let k = 0; k < h; k++) {
        const y = floor - k, lv = 0.42 + 0.58 * (k / (floor - top));
        g.fillStyle = k === h - 1 ? '#fff6e6' : `rgba(255, 246, 230, ${lv.toFixed(2)})`;
        g.fillRect(x0 + i * 3, y, 2, 1);
      }
    }
  }

  // ---------- words that rise in ----------
  // Each word of a line its own box, rising in a moment after the one before.
  function splitWords(line) {
    let i = 0;
    const out = [];
    line.childNodes.forEach((n) => {
      if (n.nodeType === 3) {
        n.textContent.split(/(\s+)/).forEach((part) => {
          if (!part) return;
          if (/^\s+$/.test(part)) { out.push(document.createTextNode(part)); return; }
          const s = document.createElement('span'); s.className = 'w'; s.style.setProperty('--i', i++); s.textContent = part; out.push(s);
        });
      } else if (n.classList && n.classList.contains('typed')) {
        const t = n.textContent; n.textContent = '';
        [...t].forEach((ch, k) => { const c = document.createElement('span'); c.className = 'c'; c.style.setProperty('--i', k); c.textContent = ch; n.append(c); });
        out.push(n);
      } else {
        if (n.classList) { n.classList.add('w'); n.style.setProperty('--i', i++); }
        out.push(n);
      }
    });
    line.textContent = '';
    out.forEach((n) => line.append(n));
  }

  // ---------- the story ----------
  (() => {
    const sec = $('#story');
    if (!sec) return;
    const stage = $('.stage', sec), scenes = $$('.scene', sec), host = $('.lamps', stage), bar = $('.story-bar', stage);
    $$('.ws', sec).forEach(splitWords);
    fontsReady.then(() => dotWords(sec));
    if (still || !host || !scenes.length) { scenes.forEach((s) => s.classList.add('on')); return; }
    sec.classList.add('live');
    sec.style.setProperty('--n', scenes.length);
    bar.innerHTML = scenes.map(() => '<i></i>').join('');
    const lamps = $$('i', bar);
    const L = new Lamps(host);
    const cellFor = () => clamp(Math.round(Math.min(stage.clientWidth, stage.clientHeight * 1.78) / 100), 8, 18);
    const src = scenes.map((s) => {
      const u = s.dataset.src;
      if (!u) return null;
      if (/\.mp4$/.test(u)) return lampVideo(u);
      const im = new Image(); im.decoding = 'async'; im.dataset.src = u; return im;
    });
    let cur = -1, near = false, woke = false, switched = 0, dirty = true;
    // (for holding each part a moment, below: when the part on the screen came up, and going which way)
    let shownAt = 0, cameFrom = 1;
    const prev = document.createElement('canvas');
    const activate = (i) => {
      if (i === cur) return;
      // (what was on the lamps, kept, for the new picture to wipe down over)
      if (cur >= 0 && L.cols) { prev.width = L.cols; prev.height = L.rows; prev.getContext('2d').drawImage(L.led, 0, 0); switched = performance.now(); }
      const old = cur; cur = i;
      shownAt = performance.now(); cameFrom = i > old ? 1 : -1;
      scenes.forEach((s, k) => s.classList.toggle('on', k === i));
      lamps.forEach((l, k) => l.classList.toggle('on', k === i));
      src.forEach((v, k) => { if (v instanceof HTMLVideoElement) { if (k === i && near && !calm.matches) { wake(v); v.play().catch(() => {}); } else v.pause(); } });
      host.style.setProperty('--gain', (1.12 - Number(scenes[i].dataset.shade || 0)).toFixed(2));
      if (old < 0) switched = 0;
      dirty = true;
    };
    const wakeAll = () => { if (woke) return; woke = true; src.forEach((v) => { if (v instanceof HTMLImageElement) { v.src = v.dataset.src; v.onload = () => { dirty = true; }; } else wake(v); }); };

    // ---------- each part held a moment ----------
    // (Tristan, 2026-12-05: a little scroll ran past several parts at once; "you have to see each section unless
    // you scroll really fast", with a very brief pause between. So in the story a turn of the wheel, a stroke of
    // the touchpad or a key goes on to the next part, and no further until that part has been on the screen for
    // SHOW ms. A scroll the browser won't let the page stop (one already going when it reached the story) is put
    // back to the edge of the part instead, where the screen that stays hides it. A really fast scroll still goes
    // straight through.)
    // ("Really fast" is a burst of the wheel, its turns less than 150 ms apart, that has gone more than FAR screens and
    // is still going faster than FAST screens a second: a quick flick of a few notches, which reaches the page as one
    // big turn, is not, and goes on a part like any other.)
    const SHOW = 600, FAR = 2.5, FAST = 3, NOISE = 30 /* px of wheel before it counts */;
    let pinned = false, lastY = scrollY, wheelAt = -1e9, fastUntil = 0, hooked = false;
    let acc = 0, accDir = 0, accAt = 0, burstDir = 0, burstLast = 0, burstGone = 0;
    const runs = [];
    const geo = () => { const r = sec.getBoundingClientRect(), total = Math.max(1, r.height - innerHeight); return { top: r.top + scrollY, total, seg: total / scenes.length }; };
    const inStory = (y, g) => y > g.top - 2 && y < g.top + g.total + 2;
    const held = (d) => d === cameFrom && performance.now() - shownAt < SHOW;
    // (straight there: the page's own scrolling is smooth, and this must land where it is put, at once)
    const jump = (y) => {
      const html = document.documentElement.style, was = html.scrollBehavior;
      html.scrollBehavior = 'auto';
      scrollTo(0, Math.round(y));
      html.scrollBehavior = was;
      lastY = scrollY;
    };
    // (into the next part, most of the way through its stretch of the page, so that only another scroll brings the one after)
    const go = (k, d) => { const g = geo(); jump(g.top + (k + (d > 0 ? 0.85 : 0.15)) * g.seg); onScroll(); };
    const onWheel = (e) => {
      if (e.ctrlKey || e.defaultPrevented) return;
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
      if (!dy || Math.abs(e.deltaX) > Math.abs(dy)) return;
      const now = performance.now(), d = dy > 0 ? 1 : -1;
      wheelAt = now;
      // (how far this burst has gone, and how fast it is going now: its travel this way over the last 150 ms)
      if (d !== burstDir || now - burstLast > 150) { burstDir = d; burstGone = 0; }
      burstLast = now; burstGone += Math.abs(dy);
      runs.push([now, dy]);
      while (now - runs[0][0] > 150) runs.shift();
      const run = runs.reduce((s, [, v]) => s + (Math.sign(v) === d ? Math.abs(v) : 0), 0);
      if (burstGone > innerHeight * FAR && (run / 150) * 1000 > innerHeight * FAST) { fastUntil = now + 250; return; }
      if (!e.cancelable) return;
      if (scrollY !== lastY) onScroll();
      if (!inStory(scrollY, geo())) return;
      const next = cur + d;
      // (at either end, on out of the story as usual, once the part there has been seen)
      if (next < 0 || next >= scenes.length) { if (held(d)) e.preventDefault(); return; }
      e.preventDefault();
      if (held(d)) { acc = 0; return; }
      if (d !== accDir || now - accAt > 250) { acc = 0; accDir = d; }
      acc += Math.abs(dy); accAt = now;
      if (acc >= NOISE) { acc = 0; go(next, d); }
    };
    addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const t = e.target;
      if (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON|SUMMARY|VIDEO|AUDIO)$/.test(t.tagName || '')) return;
      const d = { PageDown: 1, ArrowDown: 1, ' ': e.shiftKey ? -1 : 1, PageUp: -1, ArrowUp: -1 }[e.key];
      if (!d || !inStory(scrollY, geo())) return;
      const next = cur + d;
      if (next < 0 || next >= scenes.length) return;
      e.preventDefault();
      if (e.repeat && held(d)) return;
      go(next, d);
    });

    const onScroll = () => {
      const now = performance.now(), y = scrollY, g = geo(), n = scenes.length;
      near = y > g.top - innerHeight * 1.6 && y < g.top + g.total + innerHeight * 1.4;
      // (the wheel is only listened to for holding near the story, so that the rest of the page scrolls without waiting on it)
      if (near !== hooked) { hooked = near; (near ? addEventListener : removeEventListener)('wheel', onWheel, { passive: false }); }
      if (near) wakeAll();
      // (which way the page is going)
      const d = Math.sign(y - lastY);
      lastY = y;
      const isPinned = y >= g.top && y <= g.top + g.total;
      if (isPinned && !pinned) { shownAt = now; cameFrom = d < 0 ? -1 : 1; }
      pinned = isPinned;
      let want = Math.min(n - 1, Math.floor(clamp((y - g.top) / g.total, 0, 0.9999) * n));
      // (a wheel scroll the page couldn't stop: back to the edge of the part until it has been seen, and never more
      // than a part at a time. How fast the page itself moves is no sign of a really fast scroll, since it can jump a
      // whole flick in one frame: only the wheel's burst says.)
      if (pinned && cur >= 0 && d && now - wheelAt < 400 && now > fastUntil) {
        let back = null;
        if (held(d)) {
          if (want !== cur) back = d > 0 ? g.top + (cur + 1) * g.seg - 2 : g.top + cur * g.seg + 2;
          else if (cur === n - 1 && d > 0 && y > g.top + (n - 0.5) * g.seg) back = g.top + (n - 0.5) * g.seg;
          else if (cur === 0 && d < 0 && y < g.top + 0.5 * g.seg) back = g.top + 0.5 * g.seg;
          if (back !== null) want = cur;
        } else if (Math.abs(want - cur) > 1) {
          want = cur + d;
          back = d > 0 ? g.top + want * g.seg + 2 : g.top + (want + 1) * g.seg - 2;
        }
        if (back !== null) jump(back);
      }
      activate(want);
      const v = src[cur];
      if (v instanceof HTMLVideoElement) { if (near && !calm.matches) { wake(v); if (v.paused) v.play().catch(() => {}); } else if (!v.paused) v.pause(); }
    };
    const onSize = () => { if (L.setCell(cellFor())) dirty = true; onScroll(); };
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', onSize);
    onSize();
    loops.add((now) => {
      if (!near || document.hidden || cur < 0) return;
      const s = src[cur], scanning = switched && now - switched < 340;
      if (!scanning && !dirty && !(s instanceof HTMLVideoElement)) return;
      const ground = scenes[cur].dataset.ground;
      if (ground) L.fill(ground);
      else if (s && ready(s)) { const [w, h] = sizeOf(s); L.cover(s, w, h); }
      else L.fill('#000');
      if (scanning && prev.width === L.cols && prev.height === L.rows) {
        const k = Math.floor(L.rows * ((now - switched) / 340));
        if (k < L.rows) L.g.drawImage(prev, 0, k, L.cols, L.rows - k, 0, k, L.cols, L.rows - k);
        // (the line where the new picture meets the old, lit)
        L.g.fillStyle = 'rgba(255, 255, 255, .5)'; L.g.fillRect(0, k, L.cols, 1);
      }
      L.flush();
      dirty = scanning;
    });
  })();

  // ---------- each feature: its card in lamps, then the film ----------
  (() => {
    const figs = $$('.ch-film[data-card]');
    if (!figs.length) return;
    if (still || calm.matches) { figs.forEach((f) => f.classList.add('done')); return; }
    const STEPS = [0.72, 0.52, 0.37, 0.26, 0.18, 0.12];
    // (Once most of it can be seen it resolves on its own, however far or fast the page goes on being
    // scrolled: the card held a moment, then the lamps a step smaller every STEP ms until they are the film.
    // Tristan, 2026-12-04: not as it scrolls, but "auto unblur no matter the scroll height".)
    const MOSTLY = 0.65, HOLD = 260, STEP = 115;
    figs.forEach((fig) => {
      const video = $('video', fig), kind = fig.dataset.card, word = fig.dataset.word || '';
      const host = document.createElement('div'); host.className = 'lamps'; host.setAttribute('aria-hidden', 'true'); fig.append(host);
      const L = new Lamps(host);
      const cardVid = /\.mp4$/.test(kind) ? lampVideo(kind) : null;
      const poster = new Image(); poster.src = video.getAttribute('poster');
      let c0 = 8, mask = null, seg = null, phase = 'card', step = -1, near = false, lit = 0, from = 0;
      const build = () => {
        c0 = clamp(fig.clientWidth / 72, 4, 13);
        L.setCell(c0);
        if (kind === 'seg') seg = segMask(word, L.cols, L.rows);
        else mask = wordMask(word, L.cols, L.rows, Math.round(L.rows * (kind === 'spectrum' ? 0.2 : 0.24)), kind === 'spectrum' ? 0.3 : 0.5);
      };
      const film = () => (ready(video) ? video : poster);
      const place = () => {
        const r = fig.getBoundingClientRect(), vh = innerHeight;
        near = r.bottom > -40 && r.top < vh + 40;
        // (most of it: of the film, or of the window when the film is taller than it)
        const seen = Math.min(r.bottom, vh) - Math.max(r.top, 0);
        if (!from && L.cols && seen >= Math.min(r.height, vh) * MOSTLY) from = performance.now();
        if (cardVid) { if (near && phase === 'card') { wake(cardVid); if (cardVid.paused) cardVid.play().catch(() => {}); } else if (!cardVid.paused) cardVid.pause(); }
      };
      const advance = (now) => {
        if (!from || phase === 'done') return;
        const s = Math.floor((now - from - HOLD) / STEP);
        if (s < 0) return;
        if (s >= STEPS.length) { phase = 'done'; fig.classList.add('done'); if (cardVid && !cardVid.paused) cardVid.pause(); return; }
        if (s !== step) { L.setCell(Math.max(2, c0 * STEPS[s])); step = s; phase = 'resolve'; }
      };
      fontsReady.then(() => { build(); place(); });
      addEventListener('scroll', place, { passive: true });
      addEventListener('resize', () => { build(); step = -1; place(); });
      watch(fig, (on) => { if (on && !lit) lit = performance.now(); }, '0px');
      loops.add((now) => {
        advance(now);
        if (!near || phase === 'done' || document.hidden || !L.cols) return;
        if (phase === 'card') {
          if (kind === 'spectrum') spectrum(L, now);
          else if (kind === 'seg') {
            L.fill('#000');
            // (the display comes on a segment-row at a time, then holds, with a faint flicker)
            const k = clamp((now - lit) / 600, 0, 1);
            L.g.globalAlpha = k < 1 ? k : 0.93 + 0.07 * Math.sin(now / 47);
            if (seg) L.g.drawImage(seg, 0, 0);
            L.g.globalAlpha = 1;
          } else {
            const s = kind === 'self' ? film() : cardVid;
            if (s && ready(s)) { const [w, h] = sizeOf(s); L.cover(s, w, h); } else L.fill('#000');
            L.fill(kind === 'self' ? 'rgba(0, 0, 0, .55)' : 'rgba(0, 0, 0, .38)');
          }
          if (mask) L.g.drawImage(mask, 0, 0);
        } else {
          const s = film();
          if (ready(s)) { const [w, h] = sizeOf(s); L.cover(s, w, h); } else L.fill('#000');
        }
        L.flush();
      });
    });
  })();

  // ---------- the opening desktop ----------
  (() => {
    const desk = $('#desk');
    if (!desk) return;
    const film = $('video', desk), hang = $('#hanging');
    const HANG = [
      ['The Starry Night', 'Vincent van Gogh, 1889'],
      ['The Great Wave off Kanagawa', 'Katsushika Hokusai, c. 1831'],
      ['Café Terrace at Night', 'Vincent van Gogh, 1888'],
      ['Fine Wind, Clear Morning', 'Katsushika Hokusai, c. 1831'],
      ['Water Lilies', 'Claude Monet, 1906'],
      ['The Kiss', 'Gustav Klimt, 1907–08'],
      ['Starry Night Over the Rhône', 'Vincent van Gogh, 1888'],
      ['Almond Blossom', 'Vincent van Gogh, 1890'],
      ['Wanderer above the Sea of Fog', 'Caspar David Friedrich, c. 1817'],
      ['Sunflowers', 'Vincent van Gogh, 1888'],
    ];
    const HOLD = 1.4;
    const ttl = $('.ttl', hang), by = $('.by', hang), count = $$('.count i', hang);
    let at = 0;
    const show = (i) => {
      if (i === at) return;
      at = i;
      ttl.textContent = HANG[i][0]; by.textContent = HANG[i][1];
      count.forEach((c, k) => c.classList.toggle('on', k === i));
      if (still || calm.matches) return;
      hang.classList.remove('swap'); void hang.offsetWidth; hang.classList.add('swap');
    };
    // Under the header, the painting's colours carried up from just under the
    // bar (the film's rows from 6% to 20% of its height, the part of its width
    // that shows), drawn small and shown large and blurred, again with every
    // frame of the film. Before its first frame, the poster's.
    const sky = $('.desk-sky', desk), g = sky && sky.getContext('2d');
    let seen = true, framed = false, bw = 0, bh = 0;
    const skyFrom = (src, w, h) => {
      if (!w || !h || !bw || !bh) return;
      const s = Math.max(bw / w, bh / h), sw = Math.min(w, bw / s);
      g.drawImage(src, (w - sw) / 2, h * 0.06, sw, h * 0.14, 0, 0, sky.width, sky.height);
    };
    if (g) {
      sky.width = 48; sky.height = 6;
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      const measure = () => { bw = film.clientWidth; bh = film.clientHeight; };
      measure();
      if ('ResizeObserver' in window) new ResizeObserver(measure).observe(film);
      watch(desk, (on) => { seen = on; });
      const poster = new Image();
      poster.onload = () => { if (!framed) skyFrom(poster, poster.naturalWidth, poster.naturalHeight); };
      poster.src = film.poster;
    }
    const skyNow = () => { if (g && seen && film.readyState >= 2) { skyFrom(film, film.videoWidth, film.videoHeight); framed = true; } };
    const now = () => { show(Math.floor((film.currentTime + 0.03) / HOLD) % HANG.length); skyNow(); };
    if ('requestVideoFrameCallback' in film) { const f = () => { now(); film.requestVideoFrameCallback(f); }; film.requestVideoFrameCallback(f); }
    else loops.add(now);
    film.addEventListener('seeked', now);
    film.addEventListener('loadeddata', skyNow);
  })();

  // ---------- words in lamps elsewhere on the page ----------
  fontsReady.then(() => $$('.dotword[data-word]').forEach((s) => { if (!s.closest('#story')) dotWords(s.parentNode); }));

  // ---------- the buy button leans towards the pointer ----------
  // As the pointer comes within reach the button is drawn a few pixels towards
  // it, the words on it a little further, and it settles back as it goes.
  (() => {
    const btn = $('a.buy');
    if (!btn || still || calm.matches || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    const REACH = 150; // (px beyond its edges)
    let near = false, run = false, tx = 0, ty = 0, x = 0, y = 0;
    watch(btn, (on) => { near = on; if (!on) { tx = 0; ty = 0; } }, '200px');
    const step = () => {
      x += (tx - x) * 0.13; y += (ty - y) * 0.13;
      if (!tx && !ty && Math.abs(x) < 0.05 && Math.abs(y) < 0.05) { x = 0; y = 0; loops.delete(step); run = false; }
      btn.style.setProperty('--mx', `${x.toFixed(2)}px`); btn.style.setProperty('--my', `${y.toFixed(2)}px`);
      btn.style.setProperty('--lx', `${(x * 0.4).toFixed(2)}px`); btn.style.setProperty('--ly', `${(y * 0.4).toFixed(2)}px`);
    };
    addEventListener('pointermove', (e) => {
      if (!near || e.pointerType !== 'mouse') return;
      const r = btn.getBoundingClientRect();
      // (from its middle as it would be without the lean)
      const dx = e.clientX - (r.left + r.width / 2 - x), dy = e.clientY - (r.top + r.height / 2 - y);
      const inReach = Math.abs(dx) < r.width / 2 + REACH && Math.abs(dy) < r.height / 2 + REACH;
      tx = inReach ? clamp(dx * 0.09, -16, 16) : 0; ty = inReach ? clamp(dy * 0.16, -10, 10) : 0;
      if (!run) { run = true; loops.add(step); }
    }, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => { tx = 0; ty = 0; });
  })();
})();
