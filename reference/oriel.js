// The live parts of the page: the films of the app (which play only while
// they can be seen; the close-up one in chapters you can jump between), the
// light the opening film throws onto the page, the liquid-metal button, the
// segmented controls, the graphs (plotted from the app's own values) and the
// widget wall.
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  // ---------- buying ----------
  // Every Buy button and portal link carries the live Polar links (set from
  // store.json by store.mjs). With ?polar=sandbox they go to Polar's sandbox
  // instead, for testing the whole purchase with a test card: no real charge.
  (() => {
    const buy = $('#buy');
    if (!buy || new URLSearchParams(location.search).get('polar') !== 'sandbox') return;
    $$('a[data-store="checkout"]').forEach((a) => { a.href = buy.dataset.sandboxCheckout; });
    $$('a[data-store="portal"]').forEach((a) => { a.href = buy.dataset.sandboxPortal; });
    $('#test-mode').hidden = false;
  })();
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  // ---------- down to the end ----------
  // "Download for Windows", at the top of the page, does not go to the
  // checkout: it takes you down through the whole page to its end, where
  // Oriel is bought. The page glides past on the way (a couple of seconds
  // for all of it, quicker from further down), and stops at once if you
  // take hold of it yourself. Where movement is not wanted, it is simply there.
  (() => {
    let gliding = 0;
    const stop = () => {
      if (!gliding) return;
      cancelAnimationFrame(gliding);
      gliding = 0;
      document.documentElement.style.scrollBehavior = '';
    };
    for (const how of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(how, stop, { passive: true });
    $$('a[data-glide]').forEach((link) => link.addEventListener('click', (e) => {
      const to = $(link.getAttribute('href'));
      if (!to) return;
      e.preventDefault();
      stop();
      const from = scrollY;
      // (To where what is there is in the middle of what can be seen under the header: the button to buy with must not be left below the edge of a short window.)
      const block = $('.end-in', to) || to, box = block.getBoundingClientRect();
      const room = Math.max(0, innerHeight - 72 - box.height);
      const end = Math.max(0, Math.min(box.top + from - 72 - room / 2, document.documentElement.scrollHeight - innerHeight));
      const arrive = () => {
        history.replaceState(null, '', link.getAttribute('href'));
        const button = $('a[data-store="checkout"]', to);
        if (button) button.focus({ preventScroll: true });
      };
      if (calm.matches || Math.abs(end - from) < 4) { scrollTo(0, end); arrive(); return; }
      const lasts = Math.max(900, Math.min(2400, Math.abs(end - from) * 0.26));
      const began = performance.now();
      // (The page's own scrolling is smooth; each step of this must land where it is put.)
      document.documentElement.style.scrollBehavior = 'auto';
      const step = (now) => {
        const t = Math.min(1, (now - began) / lasts);
        const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        scrollTo(0, from + (end - from) * eased);
        if (t < 1) { gliding = requestAnimationFrame(step); return; }
        gliding = 0;
        document.documentElement.style.scrollBehavior = '';
        arrive();
      };
      // (Not until this click itself has been heard by the listeners above, which would stop it.)
      setTimeout(() => { gliding = requestAnimationFrame(step); }, 0);
    }));
  })();
  const NS = 'http://www.w3.org/2000/svg';
  const svgEl = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
  // (#still, for pictures of the page: everything where it ends up, at once.)
  if (/still/.test(location.hash)) document.documentElement.classList.add('still');

  const watch = (node, fn, margin = '0px') => {
    if (!('IntersectionObserver' in window)) { fn(true); return; }
    new IntersectionObserver((es) => es.forEach((e) => fn(e.isIntersecting)), { rootMargin: margin }).observe(node);
  };

  // ---------- the pill, alone, and what it is showing ----------
  // Where each state starts in its clip (states.mp4, recorded off-screen from
  // the real app on black), as the shoot logged it.
  const STATES = [
    { id: 'idle', name: 'At rest', at: 0, say: 'Most of the day it shows <b>the date and the time</b>, and is no wider than they are.' },
    { id: 'music', name: 'Music', at: 2.5, say: 'Whatever is playing, <b>with its cover</b>. When a song has words, they roll through as they are sung. Rest on it for the controls.' },
    { id: 'message', name: 'Message', at: 7.9, say: 'A message, <b>the moment it arrives</b>, then back to what it was.' },
    { id: 'code', name: 'Login code', at: 11.5, say: 'A sign-in code from a text or an email, <b>with its countdown</b>. Rest on it and click: it is copied.' },
    { id: 'meeting', name: 'Meeting', at: 15.8, say: 'Your next meeting, <b>half an hour before it starts</b>.' },
    { id: 'files', name: 'Files', at: 19.5, say: 'Files held over it, <b>on their way into the stash</b>, where they wait until you drag them out.' },
    { id: 'device', name: 'Headphones', at: 22.9, say: 'Headphones connecting, with <b>what is left in each battery</b>.' },
    { id: 'timer', name: 'Timer', at: 27.6, say: 'A timer, counting down <b>in the pill and round its edge</b>.' },
  ];
  const END = 31.9;
  // The whole-bar film's moments, logged the same way.
  const MOMENTS = [
    { id: 'rest', name: 'At rest', at: 0 },
    { id: 'song', name: 'A song', at: 1.4 },
    { id: 'open', name: 'Your day, when you rest on it', at: 5.6 },
    { id: 'code', name: 'A login code', at: 11.3 },
    { id: 'message', name: 'A message', at: 15.4 },
    { id: 'search', name: 'A sum, in search', at: 19.5 },
  ];
  const MOMENTS_END = 23.6;
  const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  // A film in chapters, beside a list of them: the one playing lights up,
  // filling in from the left as it plays, with where it starts in the film;
  // picking one goes to it.
  function chapters(film, list, items, end, { say, onShow } = {}) {
    list.innerHTML = items.map((s, i) => `<li><button type="button" data-i="${i}"><span class="nm">${s.name}</span><span class="tc">${clock(s.at)}</span></button></li>`).join('');
    const buttons = $$('button', list), names = $$('.nm', list);
    let at = -1, seen = true;
    const chapter = (t) => { if (t >= end) return 0; let i = 0; while (i + 1 < items.length && t >= items[i + 1].at - 0.02) i++; return i; };
    const show = (i) => {
      if (i === at) return;
      at = i;
      buttons.forEach((b, n) => { b.classList.toggle('on', n === i); b.setAttribute('aria-current', String(n === i)); if (n !== i) names[n].style.removeProperty('--p'); });
      if (say) say.innerHTML = items[i].say;
      if (onShow) onShow(items[i]);
    };
    function go(i) {
      film.currentTime = items[i].at + 0.04;
      show(i);
      if (!calm.matches) film.play().catch(() => {});
    }
    list.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) go(Number(b.dataset.i)); });
    // (Resting on one says what it is, without going to it.)
    if (say) {
      list.addEventListener('pointerover', (e) => { const b = e.target.closest('button'); if (b && e.pointerType === 'mouse') say.innerHTML = items[Number(b.dataset.i)].say; });
      list.addEventListener('pointerleave', () => { if (at >= 0) say.innerHTML = items[at].say; });
    }
    film.addEventListener('timeupdate', () => show(chapter(film.currentTime)));
    film.addEventListener('seeked', () => show(chapter(film.currentTime)));
    watch(film, (on) => { seen = on; }, '80px');
    (function frame() {
      if (seen && at >= 0) {
        const t = film.currentTime, i = chapter(t);
        if (!film.paused) show(i);
        const from = items[at].at, to = at + 1 < items.length ? items[at + 1].at : end;
        names[at].style.setProperty('--p', `${Math.round(Math.max(0, Math.min(1, (t - from) / (to - from))) * 100)}%`);
      }
      requestAnimationFrame(frame);
    })();
    show(0);
    return { go, show, at: () => Math.max(0, at) };
  }

  // The pill, alone: the list beside it.
  const states = (() => {
    const film = $('#pill-film video'), list = $('#now');
    if (!film || !list) return { go: () => {}, at: () => 0 };
    const c = chapters(film, list, STATES, END, { say: $('#now-say') });
    // (#state-code and the like: that state, held still.)
    const asked = /^#state-([a-z]+)/.exec(location.hash);
    const n = asked ? STATES.findIndex((s) => s.id === asked[1]) : -1;
    if (n >= 0) { film.removeAttribute('autoplay'); film.pause(); film.currentTime = STATES[n].at + 1.6; c.show(n); }
    return c;
  })();
  // The whole bar: the row of moments under its film.
  (() => {
    const film = $('#film-box video'), list = $('#moments');
    if (film && list) chapters(film, list, MOMENTS, MOMENTS_END);
  })();

  // The header: the link for the part of the page in view is lit.
  (() => {
    const links = $$('.nav-links a');
    const parts = links.map((a) => $(a.getAttribute('href'))).filter(Boolean);
    if (!('IntersectionObserver' in window) || !parts.length) return;
    const seenNow = new Map();
    const io = new IntersectionObserver((es) => {
      es.forEach((e) => seenNow.set(e.target, e.isIntersecting ? e.intersectionRatio : 0));
      let best = null, most = 0;
      seenNow.forEach((r, el) => { if (r > most) { most = r; best = el; } });
      links.forEach((a) => a.classList.toggle('on', !!best && a.getAttribute('href') === `#${best.id}`));
    }, { threshold: [0, 0.15, 0.3, 0.5, 0.7], rootMargin: '-64px 0px -30% 0px' });
    parts.forEach((p) => io.observe(p));
  })();
  // "Watch it work" starts the whole-bar clip from the beginning.
  $$('a[href="#meet"]').forEach((a) => a.addEventListener('click', () => { const v = $('#film-box video'); if (v) { v.currentTime = 0; if (!calm.matches) v.play().catch(() => {}); } }));

  // ---------- the light the whole-bar film throws ----------
  // A few pixels' worth of its colours, redrawn as it plays and blurred into
  // a glow round it: the page takes its colours from the film the way the app
  // takes its colours from the wallpaper.
  $$('.film').forEach((box) => {
    const cv = $('canvas.ambient', box), film = $('video', box);
    if (!cv || !film) return;
    const g = cv.getContext('2d');
    let seen = true, last = 0;
    const draw = (from) => { try { g.drawImage(from, 0, 0, cv.width, cv.height); } catch (e) { /* not ready yet */ } };
    const poster = new Image();
    poster.onload = () => { if (film.readyState < 2) draw(poster); };
    poster.src = film.poster;
    film.addEventListener('loadeddata', () => draw(film));
    film.addEventListener('seeked', () => draw(film));
    watch(box, (on) => { seen = on; }, '120px');
    (function frame(now) {
      if (seen && !film.paused && now - last > 110) { last = now; draw(film); }
      requestAnimationFrame(frame);
    })(0);
  });

  // ---------- the pill's rim of liquid metal ----------
  // The same metal as the "Watch it work" button, run round the pill in its
  // close-up. Every frame of the clip has the pill's box, logged when it was
  // recorded, so the rim follows it as it changes shape. It is drawn
  // here rather than into the clip so that it stays sharp, fringes and all. (Silver round the grey pill, as the
  // original page had it: Tristan, 2026-12-05, "add the silver shine around the pill just like original had".)
  const PILL_BOXES = '514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;514,16,786,74;475,16,825,77;440,16,860,80;411,16,889,82;388,16,912,83;372,16,928,85;360,16,940,86;354,16,946,86;351,16,949,86;350,16,950,86;351,16,949,86;352,16,948,86;353,16,947,86;355,16,945,86;356,16,944,86;357,16,943,86;357,16,943,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;373,16,927,88;387,16,913,89;398,16,902,91;408,16,892,92;414,16,886,93;419,16,881,93;421,16,879,94;423,16,877,94;423,16,877,94;423,16,877,94;422,16,878,94;422,16,878,94;421,16,879,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;420,16,880,94;404,16,896,92;391,16,909,90;379,16,921,88;370,16,930,87;363,16,937,87;359,16,941,86;356,16,944,86;355,16,945,85;355,16,945,85;355,16,945,85;355,16,945,85;356,16,944,86;356,16,944,86;357,16,943,86;357,16,943,86;357,16,943,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,103;357,16,942,119;357,16,942,132;357,16,942,142;357,16,942,150;357,16,942,155;357,16,942,158;357,16,942,159;357,16,942,159;357,16,942,159;357,16,942,159;357,16,942,158;357,16,942,157;357,16,942,157;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;357,16,942,156;346,16,954,183;336,16,964,207;327,16,973,228;320,16,980,244;315,16,985,255;312,16,988,263;310,16,990,268;309,16,991,270;308,16,992,270;309,16,991,270;309,16,991,269;309,16,991,268;310,16,990,267;310,16,990,266;311,16,989,266;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;311,16,989,265;322,16,978,221;333,16,967,181;341,16,959,148;348,16,952,121;353,16,947,102;357,16,943,89;359,16,941,82;360,16,940,78;360,16,940,77;360,16,940,78;359,16,941,79;359,16,941,81;358,16,942,83;358,16,942,84;358,16,942,85;358,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86;357,16,942,86';
  const RIM_FRAG = `
precision highp float;
uniform vec2 uC, uHalf; uniform float uR, uT, uK;
float sdBox(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return min(max(q.x, q.y), 0.) + length(max(q, 0.)) - r; }
float lobe(float u, float w){ u = fract(u); float x = min(u, 1. - u); return exp(-x * x / (w * w)); }
float light(float s, float t){ return .2 + .72 * lobe(s - t * .072, .07) + .46 * lobe(s + t * .045 + .41, .13) + .3 * lobe(s - t * .025 + .73, .2); }
void main(){
  vec2 p = gl_FragCoord.xy - uC;
  float sd = sdBox(p, uHalf, uR);
  float s = fract(atan(p.y / uHalf.y, p.x / uHalf.x) / 6.2831853);
  float bw = 1.5 * uK;
  vec3 rim;
  for (int c = 0; c < 3; c++) {
    float o = float(c) - 1.;
    float v = light(s + o * .014, uT);
    float b = 1. - smoothstep(0., bw * 1.15, abs(sd - .2 * uK + o * .55 * uK));
    if (c == 0) rim.r = v * b; else if (c == 1) rim.g = v * b; else rim.b = v * b;
  }
  rim *= mix(1., .6 + .4 * clamp(p.y / uHalf.y, -1., 1.), .35);
  float outside = smoothstep(-.5 * uK, .5 * uK, sd);
  float halo = exp(-max(sd, 0.) / (10. * uK)) * outside;
  vec3 glow = vec3(.64, .7, .82) * halo * (.08 + .24 * light(s, uT));
  vec3 rgb = rim + glow;
  float a = clamp(max(rgb.r, max(rgb.g, rgb.b)), 0., 1.);
  gl_FragColor = vec4(min(rgb, vec3(1.)), a);
}`;
  (() => {
    const box = $('#pill-film'), film = box && $('video', box);
    if (!film) return;
    const boxes = PILL_BOXES.split(';').map((s) => s.split(',').map(Number));
    // The clip's size, and the app's corner radius on tall shapes there:
    // 26 px, at 1.95 of the clip's pixels to one of the app's.
    const VW = 1300, VH = 536, RADIUS = 51;
    const cv = document.createElement('canvas'); cv.className = 'rim'; box.append(cv);
    const gl = cv.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false });
    if (!gl) { cv.remove(); return; }
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }'));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, RIM_FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { cv.remove(); return; }
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = Object.fromEntries(['uC', 'uHalf', 'uR', 'uT', 'uK'].map((n) => [n, gl.getUniformLocation(prog, n)]));
    // (the canvas reaches above the clip, by as much as its CSS lifts it, so that the glow round the pill, which
    // sits at the clip's very top, fades out on the page instead of stopping at the clip's edge)
    let w = 0, h = 0, k = 1, lift = 0;
    const size = () => {
      k = Math.min(devicePixelRatio || 1, 2); w = Math.round(cv.clientWidth * k); h = Math.round(cv.clientHeight * k); cv.width = w; cv.height = h;
      lift = Math.round(Math.max(0, -parseFloat(getComputedStyle(cv).top) || 0) * k);
    };
    size(); if ('ResizeObserver' in window) new ResizeObserver(size).observe(cv);
    let seen = true; watch(box, (on) => { seen = on; }, '120px');
    gl.enable(gl.SCISSOR_TEST);
    const t0 = performance.now();
    // Which frame is showing: exactly, where the browser says (and the rim is
    // drawn again at once, with the frame, so that it never trails the pill
    // as it changes shape); otherwise from the clock.
    let frame = 0;
    const at = (s) => Math.max(0, Math.min(boxes.length - 1, Math.round(s * 30)));
    const exact = 'requestVideoFrameCallback' in film;
    if (exact) { const onFrame = (now, m) => { frame = at(m.mediaTime); paint(now); film.requestVideoFrameCallback(onFrame); }; film.requestVideoFrameCallback(onFrame); }
    ['seeked', 'loadeddata'].forEach((e) => film.addEventListener(e, () => { frame = at(film.currentTime); paint(performance.now()); }));
    (function draw(now) { if (!exact) frame = at(film.currentTime); paint(now); requestAnimationFrame(draw); })(t0);
    function paint(now) {
      {
        if (!seen || document.hidden || w <= 0) return;
        const [x0, y0, x1, y1] = boxes[frame] || boxes[0];
        const sx = w / VW, sy = (h - lift) / VH;
        const cx = ((x0 + x1) / 2) * sx, cy = h - lift - ((y0 + y1) / 2) * sy, hx = ((x1 - x0) / 2) * sx, hy = ((y1 - y0) / 2) * sy;
        gl.viewport(0, 0, w, h);
        gl.scissor(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        const m = 44 * k;   // (only near the pill: the rim and its halo)
        gl.scissor(Math.max(0, Math.floor(cx - hx - m)), Math.max(0, Math.floor(cy - hy - m)), Math.ceil(2 * (hx + m)), Math.ceil(2 * (hy + m)));
        gl.uniform2f(U.uC, cx, cy); gl.uniform2f(U.uHalf, hx, hy); gl.uniform1f(U.uR, Math.min(hy, RADIUS * sy));
        gl.uniform1f(U.uT, calm.matches ? 2 : (now - t0) / 1000); gl.uniform1f(U.uK, k);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    }
  })();

  // ---------- the steps, counted out as they come into view ----------
  (() => {
    const race = $('#race'); if (!race) return;
    $$('.dots', race).forEach((d) => $$('i', d).forEach((i, n) => i.style.setProperty('--i', n)));
    const rows = $$('li', race);
    if (document.documentElement.classList.contains('still') || calm.matches) { rows.forEach((li) => li.classList.add('in')); return; }
    rows.forEach((li) => watch(li, (on) => { if (on) li.classList.add('in'); }, '0px 0px -12% 0px'));
  })();

  // ---------- each job, filmed: a row opens to play it ----------
  // One open at a time; its film loads the first time it opens and plays
  // while the list is on screen.
  (() => {
    const race = $('#race'); if (!race) return;
    const rows = $$('li[data-film]', race);
    if (!rows.length) return;
    const still = document.documentElement.classList.contains('still');
    let near = false;
    const filmOf = (li) => $('video', li);
    // (Loaded only when it is about to play, so that until then the row shows
    // its poster, the job's telling moment, rather than the film's first frame.)
    const play = (li, asked) => {
      const v = filmOf(li); if (!v) return;
      if (still || (!asked && (!near || calm.matches))) return;
      if (!v.getAttribute('src')) v.src = li.dataset.film;
      v.play().catch(() => {});
    };
    const open = (li) => {
      rows.forEach((r) => {
        const on = r === li;
        r.classList.toggle('open', on);
        const b = $('.race-watch', r); if (b) b.setAttribute('aria-expanded', String(on));
        const v = filmOf(r); if (!v) return;
        if (on) { try { v.currentTime = 0; } catch {} play(r, true); } else v.pause();
      });
    };
    rows.forEach((li) => {
      li.addEventListener('click', () => { if (!li.classList.contains('open')) open(li); });
      const b = $('.race-watch', li);
      if (b) b.addEventListener('click', (e) => { e.stopPropagation(); open(li); });
      if (li.classList.contains('open') && b) b.setAttribute('aria-expanded', 'true');
    });
    const current = () => rows.find((r) => r.classList.contains('open'));
    watch(race, (on) => {
      near = on;
      const li = current(); if (!li) return;
      if (on) play(li, false); else { const v = filmOf(li); if (v) v.pause(); }
    }, '160px');
  })();

  // ---------- the widget wall ----------
  // Three rows of widgets going slowly by; and under them every widget there
  // is, a kind at a time. (media/w/all.js has the list: [id, name, kind, the
  // size of its picture].)
  (() => {
    const rows = $('#wall-rows'), all = window.ORIEL_WIDGETS || [], kinds = window.ORIEL_KINDS || [];
    if (!rows || !all.length) return;
    const by = new Map(all.map((w) => [w[0], w]));
    const picture = (id, name, w, h, said) => `<img src="media/w/${id}.jpg" width="${w}" height="${h}" loading="lazy" decoding="async" alt="${said ? `The ${name} widget, open under its pill.` : ''}">`;
    const plan = [
      ['calendar', 'stripe', 'claude-plan', 'weather-days', 'github', 'todos', 'screentime'],
      ['plausible', 'ai', 'coins', 'supabase', 'clock-world', 'revenue', 'timeline'],
      ['codex', 'stocks', 'linear', 'youtube', 'cpu-top', 'lemon', 'pomodoro'],
    ].map((row) => row.filter((id) => by.has(id)));
    const tile = (id, copy) => {
      const [, name, , w, h] = by.get(id);
      return `<figure class="wt"${copy ? ' aria-hidden="true"' : ''}><div class="pic">${picture(id, name, w, h, !copy)}</div><figcaption>${name}</figcaption></figure>`;
    };
    rows.innerHTML = plan.map((row, n) => `<div class="wrow${n === 1 ? ' back' : ''}"><div class="wtrack" style="--for:${[110, 126, 118][n]}s">${row.map((id) => tile(id)).join('')}${row.map((id) => tile(id, true)).join('')}</div></div>`).join('');

    // Every widget, a kind at a time.
    const cats = $('#wcats'), grid = $('#wgrid');
    if (!cats || !grid) return;
    const show = (kind) => {
      $$('button', cats).forEach((b) => b.setAttribute('aria-selected', String(Number(b.dataset.kind) === kind)));
      grid.innerHTML = all.filter((w) => w[2] === kind).map(([id, name, , w, h]) => `<figure class="wg"><div class="pic">${picture(id, name, w, h, true)}</div><figcaption>${name}</figcaption></figure>`).join('');
    };
    cats.innerHTML = kinds.map((name, kind) => `<button role="tab" data-kind="${kind}" aria-selected="false">${name}<i>${all.filter((w) => w[2] === kind).length}</i></button>`).join('');
    cats.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) show(Number(b.dataset.kind)); });
    show(0);
  })();

  // ---------- liquid metal ----------
  // A dark plate with a chrome rim the light keeps running round, fringed red
  // outside and blue inside; resting the pointer on it pours metal over its
  // face, and a press sends a crease out from where it landed.
  const METAL_FRAG = `
precision highp float;
uniform vec2 uRes, uHalf; uniform float uT, uHover, uPress, uK, uBw, uVeil, uR; uniform vec3 uRip;
float sdBox(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return min(max(q.x, q.y), 0.) + length(max(q, 0.)) - r; }
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y) * 2. - 1.; }
// How far round the edge a point is, 0 to 1, from the middle of the right side
// going up: straight sides and corners of radius r (round ends when r is half
// the height), so that the light runs round at one speed.
float around(vec2 p, vec2 b, float r){
  float ax = max(b.x - r, 0.), ay = max(b.y - r, 0.), Q = 1.5707963 * r, P = 4. * (ax + ay + Q), s;
  if (abs(p.x) > ax && abs(p.y) > ay) {
    float th = atan(p.y - sign(p.y) * ay, p.x - sign(p.x) * ax); if (th < 0.) th += 6.2831853;
    if (th <= 1.5707963) s = ay + r * th;
    else if (th <= 3.1415927) s = ay + Q + 2. * ax + r * (th - 1.5707963);
    else if (th <= 4.712389) s = 3. * ay + 2. * Q + 2. * ax + r * (th - 3.1415927);
    else s = 3. * ay + 3. * Q + 4. * ax + r * (th - 4.712389);
  } else if (b.x - abs(p.x) < b.y - abs(p.y)) s = p.x > 0. ? (p.y >= 0. ? p.y : P + p.y) : ay + 2. * Q + 2. * ax + (ay - p.y);
  else s = p.y > 0. ? ay + Q + (ax - p.x) : 3. * ay + 3. * Q + 2. * ax + (p.x + ax);
  return fract(s / P); }
float lobe(float u, float w){ u = fract(u); float x = min(u, 1. - u); return exp(-x * x / (w * w)); }
float light(float s, float t){ return .16 + .72 * lobe(s - t * .072, .07) + .46 * lobe(s + t * .045 + .41, .13) + .3 * lobe(s - t * .025 + .73, .2); }
float band(float v){ float u = fract(v); return smoothstep(.25, .30, u) * (1. - smoothstep(.70, .75, u)); }
void main(){
  vec2 p = gl_FragCoord.xy - uRes * .5;
  float sd = sdBox(p, uHalf, uR), bw = uBw * uK, s = around(p, uHalf, uR), t = uT;
  float topLift = mix(1., .55 + .45 * (p.y / uHalf.y), .35);
  vec3 rim;
  for (int c = 0; c < 3; c++) {
    float o = float(c) - 1.;
    float v = light(s + o * .014, t);
    float b = 1. - smoothstep(0., bw * 1.15, abs(sd + bw * .6 + o * .5 * uK));
    if (c == 0) rim.r = v * b; else if (c == 1) rim.g = v * b; else rim.b = v * b;
  }
  vec2 q = vec2(p.x, -p.y) / (uHalf.y * 2.);
  float rip = 0.;
  if (uRip.z > -50.) { float age = t - uRip.z; if (age > 0. && age < 3.) { vec2 rp = q - uRip.xy; float ang = atan(rp.y, rp.x);
    float x = (length(rp) - age * 1.9 * (1. + .16 * cos(6. * ang + age * 2.))) / .2; rip = exp(-abs(x) * 1.2) * exp(-age * 1.4); } }
  rim *= topLift * (1. + uPress * .8 + rip * 1.4);
  vec3 face = vec3(0.);
  float inside = 1. - smoothstep(-1., 1., sd);
  if (uHover > .002 && inside > 0.) {
    float valley = (noise(vec2(q.x * .5, t * .15)) * .62 + noise(vec2(q.x * 1.07 + 4., t * .1)) * .28) * .55;
    float dens = 2.2 * exp(1.9 * noise(vec2(q.x * .32 + 9., t * .12)));
    float V = (q.y - valley) * dens + .12 * noise(q * vec2(1.4, 2.6) + vec2(t * .05, -t * .03)) + rip * 1.3;
    vec3 col = vec3(band(V + .11), band(V), band(V - .13));
    col = mix(col, vec3(dot(col, vec3(.33))), .25);
    float lit = smoothstep(-.28, .12, q.y - valley);
    float veil = 1. - smoothstep(.42, .9, abs(p.y) / uHalf.y);
    face = col * lit * 1.75 * mix(1., uVeil, veil) * uHover * (1. + rip);
  }
  float halo = exp(-max(sd, 0.) / (9. * uK)) * (1. - inside);
  vec3 glow = vec3(.62, .68, .8) * halo * (.06 + .2 * uHover + .25 * rip) * (.5 + .5 * light(s, t));
  vec3 rgb = face * inside + rim + glow;
  float a = clamp(max(rgb.r, max(rgb.g, rgb.b)), 0., 1.);
  gl_FragColor = vec4(min(rgb, vec3(1.)), a);
}`;
  function metal(btn) {
    // (the rim's width and the room left round the button for its light, data-rim and data-pad, in px; how
    // much of the metal poured over its face shows across the middle, where the words are, data-veil; and its
    // corners' radius, data-radius, in px: round ends if none)
    const PAD = Number(btn.dataset.pad) || 26, RIM = Number(btn.dataset.rim) || 1.5, VEIL = btn.dataset.veil ? Number(btn.dataset.veil) : 0.4;
    const CORNER = Number(btn.dataset.radius) || 0;
    const cv = document.createElement('canvas');
    btn.querySelector('.plate').after(cv);
    const gl = cv.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false });
    if (!gl) { cv.remove(); btn.classList.add('flat'); return; }
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }'));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, METAL_FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { cv.remove(); btn.classList.add('flat'); return; }
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = Object.fromEntries(['uRes', 'uHalf', 'uT', 'uHover', 'uPress', 'uK', 'uBw', 'uVeil', 'uR', 'uRip'].map((n) => [n, gl.getUniformLocation(prog, n)]));
    let w = 0, h = 0, k = 1;
    const size = () => {
      k = Math.min(devicePixelRatio || 1, 2);
      w = btn.offsetWidth; h = btn.offsetHeight;
      cv.width = Math.round((w + 2 * PAD) * k); cv.height = Math.round((h + 2 * PAD) * k);
      cv.style.width = `${w + 2 * PAD}px`; cv.style.height = `${h + 2 * PAD}px`;
      gl.viewport(0, 0, cv.width, cv.height);
    };
    size();
    if ('ResizeObserver' in window) new ResizeObserver(size).observe(btn);
    let hover = 0, want = 0, press = 0, pressWant = 0, clock = 0, last = performance.now(), rip = [0, 0, -99], seen = true;
    const local = (e) => { const r = btn.getBoundingClientRect(); return [(e.clientX - r.left - r.width / 2) / r.height, (e.clientY - r.top - r.height / 2) / r.height]; };
    btn.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') want = 1; });
    btn.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') want = 0; });
    btn.addEventListener('pointerdown', (e) => { pressWant = 1; want = 1; const [x, y] = local(e); rip = [x, y, clock]; });
    addEventListener('pointerup', () => { pressWant = 0; });
    btn.addEventListener('focus', () => { if (btn.matches(':focus-visible')) want = 1; });
    btn.addEventListener('blur', () => { want = 0; });
    watch(btn, (on) => { seen = on; }, '60px');
    const draw = () => {
      gl.uniform2f(U.uRes, cv.width, cv.height);
      gl.uniform2f(U.uHalf, (w * k) / 2, (h * k) / 2);
      gl.uniform1f(U.uR, (CORNER ? Math.min(CORNER, h / 2) : h / 2) * k);
      gl.uniform1f(U.uT, clock); gl.uniform1f(U.uHover, hover); gl.uniform1f(U.uPress, press); gl.uniform1f(U.uK, k); gl.uniform1f(U.uBw, RIM); gl.uniform1f(U.uVeil, VEIL);
      gl.uniform3f(U.uRip, rip[0], rip[1], rip[2]);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    (function frame(now) {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (seen && !document.hidden) {
        if (!calm.matches) clock += dt;
        hover += (want - hover) * (1 - Math.pow(want > hover ? 0.002 : 0.0004, dt));
        press += (pressWant - press) * (1 - Math.pow(pressWant > press ? 1e-8 : 0.004, dt));
        draw();
      }
      requestAnimationFrame(frame);
    })(last);
  }
  $$('[data-metal]').forEach(metal);

  // ---------- films: playing only while they can be seen ----------
  (() => {
    const films = $$('video');
    const settle = () => films.forEach((v) => { if (calm.matches) { v.pause(); v.removeAttribute('autoplay'); } });
    settle(); calm.addEventListener('change', settle);
    films.forEach((v) => watch(v, (on) => { if (calm.matches || /^#state-/.test(location.hash) && v.closest('#pill-film')) return; if (on) v.play().catch(() => {}); else v.pause(); }));
  })();
})();
