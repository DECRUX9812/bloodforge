#!/usr/bin/env node
// Playwright-core verification harness for the Blood rewrite of bloodforge.app.
//
//   node tools/verify.mjs --url http://127.0.0.1:8080 \
//        --out ~/.capy/work/verify/shots \
//        [--reference <url>]
//
// Exits 0 only when every assertion passes and the rewrite page logs no
// console errors or uncaught page errors.

import { chromium } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROMIUM_PATH = process.env.CHROMIUM_PATH || '/usr/local/bin/chromium';
const DESKTOP_VIEWPORT = { width: 1440, height: 900 };
const MOBILE_VIEWPORT = { width: 390, height: 844 };
const REQUIRED_SELECTORS = [
  '#now button',
  '#wcats button',
  '#wall-rows .wrow',
  '#race li',
  '#faq details',
  '#moments button',
];

function usage() {
  console.log(`Usage: node tools/verify.mjs [options]

  --url <url>         Rewrite base URL (default http://127.0.0.1:8080)
  --out <dir>         Screenshot output directory (default ~/.capy/work/verify/shots)
  --reference <url>   Optional URL of another page to screenshot for comparison
  -h, --help          Show this help`);
}

function parseArgs(argv) {
  const out = {
    url: 'http://127.0.0.1:8080',
    out: '~/.capy/work/verify/shots',
    reference: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const eq = a.indexOf('=');
    const key = eq >= 0 ? a.slice(0, eq) : a;
    const inline = eq >= 0 ? a.slice(eq + 1) : null;
    const value = () => {
      if (inline !== null) return inline;
      const v = argv[++i];
      if (v === undefined) {
        console.error(`Missing value for ${key}`);
        process.exit(2);
      }
      return v;
    };
    if (key === '--url') out.url = value();
    else if (key === '--out') out.out = value();
    else if (key === '--reference') out.reference = value();
    else if (key === '--help' || key === '-h') {
      usage();
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${a}`);
      usage();
      process.exit(2);
    }
  }
  return out;
}

function expandHome(p) {
  if (p === '~') return os.homedir();
  if (p.startsWith('~/')) return path.join(os.homedir(), p.slice(2));
  return p;
}

const results = [];
let failures = 0;

function record(name, pass, detail = '') {
  const ok = Boolean(pass);
  if (!ok) failures++;
  results.push({ name, pass: ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  return ok;
}

function eq(name, actual, expected) {
  return record(name, actual === expected, `got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
}

const pageErrors = [];

function attachErrorCollectors(page, label) {
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const loc = msg.location();
    const where = loc && loc.url ? ` @ ${loc.url}:${loc.lineNumber ?? 0}` : '';
    pageErrors.push(`[${label}] console.error: ${msg.text()}${where}`);
  });
  page.on('pageerror', (err) => {
    pageErrors.push(`[${label}] pageerror: ${err?.stack || err?.message || String(err)}`);
  });
}

async function waitFor(page, fn, arg = null, timeout = 4000) {
  try {
    await page.waitForFunction(fn, arg, { timeout });
    return true;
  } catch {
    return false;
  }
}

async function clickFirst(page, selector, timeout = 10000) {
  const loc = page.locator(selector).first();
  if ((await loc.count()) === 0) return { ok: false, error: 'not found' };
  try {
    await loc.click({ timeout });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e.message || e).split('\n')[0] };
  }
}

async function gotoAndSettle(page, url, label) {
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  } catch (e) {
    record(`${label}: page loads (${url})`, false, String(e.message || e).split('\n')[0]);
    return false;
  }
  await page.waitForLoadState('load', { timeout: 20000 }).catch(() => {});
  await page.waitForLoadState('networkidle', { timeout: 12000 }).catch(() => {});
  return true;
}

async function waitForSelectors(page, selectors, timeout = 15000) {
  const checks = await Promise.all(
    selectors.map(async (sel) => {
      try {
        await page.waitForSelector(sel, { state: 'attached', timeout });
        return { sel, ok: true };
      } catch {
        return { sel, ok: false };
      }
    }),
  );
  return checks.filter((c) => !c.ok).map((c) => c.sel);
}

async function waitForFonts(page) {
  await page
    .evaluate(() => {
      if (!document.fonts || !document.fonts.ready) return Promise.resolve();
      return Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 2000))]);
    })
    .catch(() => {});
}

async function scrollThrough(page) {
  await page
    .evaluate(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const doc = document.documentElement;
      const prevBehavior = doc.style.scrollBehavior;
      doc.style.scrollBehavior = 'auto';
      const step = Math.max(240, Math.floor(window.innerHeight * 0.85));
      const max = Math.max(doc.scrollHeight, document.body ? document.body.scrollHeight : 0);
      for (let y = 0; y <= max; y += step) {
        window.scrollTo(0, y);
        await sleep(50);
      }
      window.scrollTo(0, max);
      await sleep(250);
      window.scrollTo(0, 0);
      await sleep(300);
      doc.style.scrollBehavior = prevBehavior;
    })
    .catch(() => {});
}

function pngDimensions(file) {
  try {
    const fd = fs.openSync(file, 'r');
    try {
      const buf = Buffer.alloc(24);
      fs.readSync(fd, buf, 0, 24, 0);
      if (buf.toString('ascii', 1, 4) !== 'PNG') return null;
      return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return null;
  }
}

async function takeShot(page, file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await page.screenshot({ path: file, fullPage: true });
  const st = fs.statSync(file);
  const dim = pngDimensions(file);
  const dims = dim ? `${dim.width}x${dim.height}` : 'unknown-dims';
  console.log(`SHOT  ${file}  ${dims}  ${(st.size / 1024).toFixed(1)} KiB (${st.size} bytes)`);
  return { file, width: dim?.width ?? null, height: dim?.height ?? null, bytes: st.size };
}

async function runDesktopChecks(page) {
  const countOf = (sel) => page.evaluate((s) => document.querySelectorAll(s).length, sel);

  eq('#now button count', await countOf('#now button'), 8);
  eq('#moments button count', await countOf('#moments button'), 6);
  eq('#wcats button count', await countOf('#wcats button'), 12);
  eq('#wall-rows .wrow count', await countOf('#wall-rows .wrow'), 3);
  eq('#wall-rows .wt count', await countOf('#wall-rows .wt'), 42);
  eq('#race li count', await countOf('#race li'), 7);
  eq('#faq details count', await countOf('#faq details'), 14);
  eq('#hanging .count i count', await countOf('#hanging .count i'), 10);

  // Widget wall: 15 initially, 30 for kind 6, back to 15 for kind 0.
  await page.waitForSelector('#wgrid figure', { state: 'attached', timeout: 5000 }).catch(() => {});
  eq('#wgrid figure count initially', await countOf('#wgrid figure'), 15);

  const clickKind = async (kind, expected) => {
    const sel = `#wcats button[data-kind="${kind}"]`;
    const clicked = await clickFirst(page, sel);
    if (!clicked.ok) {
      record(`click ${sel} -> ${expected} figures`, false, `click failed: ${clicked.error}`);
      return;
    }
    await waitFor(page, ([s, n]) => document.querySelectorAll(s).length === n, ['#wgrid figure', expected], 3000);
    const actual = await countOf('#wgrid figure');
    record(`click ${sel} -> ${expected} figures`, actual === expected, `got ${actual}`);
  };
  await clickKind('6', 30);
  await clickKind('0', 15);

  // Pill state list: clicking state 1 lights it and updates #now-say.
  {
    const sel = '#now button[data-i="1"]';
    const clicked = await clickFirst(page, sel);
    if (!clicked.ok) {
      record(`click ${sel} -> class "on"`, false, `click failed: ${clicked.error}`);
      record(`click ${sel} -> #now-say contains "with its cover"`, false, 'not clicked');
    } else {
      await waitFor(
        page,
        () => {
          const b = document.querySelector('#now button[data-i="1"]');
          const say = document.querySelector('#now-say');
          return !!b && b.classList.contains('on') && !!say && (say.textContent || '').includes('with its cover');
        },
        null,
        3000,
      );
      const state = await page.evaluate(() => {
        const b = document.querySelector('#now button[data-i="1"]');
        const say = document.querySelector('#now-say');
        return {
          on: !!b && b.classList.contains('on'),
          cls: b ? b.className : '',
          say: say ? say.textContent || '' : '',
        };
      });
      record(`click ${sel} -> class "on"`, state.on, `class="${state.cls}"`);
      record(
        `click ${sel} -> #now-say contains "with its cover"`,
        state.say.includes('with its cover'),
        `text=${JSON.stringify(state.say.slice(0, 140))}`,
      );
    }
  }

  // Race rows: clicking row 2 opens it, closes row 1, and sets its video src.
  {
    const sel = '#race li:nth-child(2)';
    const clicked = await clickFirst(page, sel);
    if (!clicked.ok) {
      record(`click ${sel} -> class "open"`, false, `click failed: ${clicked.error}`);
      record(`click ${sel} -> first li not open`, false, 'not clicked');
      record(`click ${sel} -> video has src`, false, 'not clicked');
    } else {
      await waitFor(
        page,
        () => {
          const li = document.querySelector('#race li:nth-child(2)');
          const v = li && li.querySelector('video');
          return !!li && li.classList.contains('open') && !!v && !!v.getAttribute('src');
        },
        null,
        3000,
      );
      const state = await page.evaluate(() => {
        const second = document.querySelector('#race li:nth-child(2)');
        const first = document.querySelector('#race li:nth-child(1)');
        const v = second ? second.querySelector('video') : null;
        return {
          secondOpen: !!second && second.classList.contains('open'),
          secondCls: second ? second.className : '',
          firstOpen: !!first && first.classList.contains('open'),
          src: v ? v.getAttribute('src') : null,
        };
      });
      record(`click ${sel} -> class "open"`, state.secondOpen, `class="${state.secondCls}"`);
      record(`click ${sel} -> first li not open`, !state.firstOpen, `firstOpen=${state.firstOpen}`);
      record(`click ${sel} -> video has src`, !!state.src, `src=${JSON.stringify(state.src)}`);
    }
  }

  // FAQ: clicking the first summary opens its details.
  {
    const clicked = await clickFirst(page, '#faq summary');
    if (!clicked.ok) {
      record('click first #faq summary -> details open', false, `click failed: ${clicked.error}`);
    } else {
      await waitFor(
        page,
        () => {
          const d = document.querySelector('#faq details');
          return !!d && d.hasAttribute('open');
        },
        null,
        3000,
      );
      const open = await page.evaluate(() => {
        const d = document.querySelector('#faq details');
        return !!d && d.hasAttribute('open');
      });
      record('click first #faq summary -> details open', open, `open=${open}`);
    }
  }

  // Hanging painting caption: sample for 1800ms and require a change or a
  // caption other than the first painting. Scroll back to the top first: the
  // hero film pauses while it is off screen, just like the original.
  {
    await page.evaluate(() => {
      const doc = document.documentElement;
      const prev = doc.style.scrollBehavior;
      doc.style.scrollBehavior = 'auto';
      window.scrollTo(0, 0);
      doc.style.scrollBehavior = prev;
    });
    await page.waitForTimeout(400);
    const readTtl = () =>
      page.evaluate(() => {
        const el = document.querySelector('#hanging .ttl');
        return el ? (el.textContent || '').trim() : null;
      });
    const initial = await readTtl();
    let after = initial;
    let changed = false;
    for (let i = 0; i < 18; i++) {
      await page.waitForTimeout(100);
      after = await readTtl();
      if (after !== initial) changed = true;
    }
    const pass = after !== null && (after !== 'The Starry Night' || changed);
    record(
      '#hanging .ttl changes from "The Starry Night"',
      pass,
      `initial=${JSON.stringify(initial)} after=${JSON.stringify(after)} changed=${changed}`,
    );
  }

  // Canvas / WebGL / lazy image checks.
  {
    await page.locator('#pill-film').scrollIntoViewIfNeeded().catch(() => {});
    await page.waitForSelector('#pill-film canvas.rim', { state: 'attached', timeout: 5000 }).catch(() => {});
    const n = await countOf('#pill-film canvas.rim');
    record('#pill-film canvas.rim exists', n > 0, `count=${n}`);
  }
  {
    await page.locator('#metal-mark').scrollIntoViewIfNeeded().catch(() => {});
    await waitFor(
      page,
      () => {
        const m = document.querySelector('#metal-mark');
        return !!m && (!!m.querySelector('canvas') || m.classList.contains('on'));
      },
      null,
      6000,
    );
    const state = await page.evaluate(() => {
      const m = document.querySelector('#metal-mark');
      return {
        exists: !!m,
        canvas: !!m && !!m.querySelector('canvas'),
        on: !!m && m.classList.contains('on'),
      };
    });
    record(
      '#metal-mark has canvas or class "on"',
      state.canvas || state.on,
      `exists=${state.exists} canvas=${state.canvas} on=${state.on}`,
    );
  }
  {
    await page.locator('#wall-rows .wt img').first().scrollIntoViewIfNeeded().catch(() => {});
    await waitFor(
      page,
      () => {
        const img = document.querySelector('#wall-rows .wt img');
        return !!img && img.complete && img.naturalWidth > 0;
      },
      null,
      6000,
    );
    const nw = await page.evaluate(() => {
      const img = document.querySelector('#wall-rows .wt img');
      return img ? img.naturalWidth : -1;
    });
    record('#wall-rows .wt img first has naturalWidth > 0', nw > 0, `naturalWidth=${nw}`);
  }
}

async function runMobileChecks(page) {
  const nav = await page.evaluate(() => {
    const el = document.querySelector('.nav-links') || document.querySelector('header nav');
    if (!el) return { exists: false };
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return {
      exists: true,
      display: cs.display,
      visibility: cs.visibility,
      width: r.width,
      height: r.height,
      hidden: cs.display === 'none' || cs.visibility === 'hidden' || r.width === 0 || r.height === 0,
    };
  });
  record(
    'mobile: nav links hidden',
    nav.exists && nav.hidden,
    nav.exists ? `display=${nav.display} rect=${Math.round(nav.width)}x${Math.round(nav.height)}` : 'nav not found',
  );

  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    bodyScrollWidth: document.body ? document.body.scrollWidth : 0,
  }));
  record(
    'mobile: no horizontal overflow',
    overflow.scrollWidth <= overflow.innerWidth + 2,
    `scrollWidth=${overflow.scrollWidth}, innerWidth=${overflow.innerWidth}, bodyScrollWidth=${overflow.bodyScrollWidth}`,
  );
}

async function runHttpChecks(baseUrl) {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const get = async (pathname) => {
    const url = new URL(pathname, base).href;
    try {
      const res = await fetch(url, { redirect: 'follow' });
      const buf = Buffer.from(await res.arrayBuffer());
      return {
        ok: true,
        status: res.status,
        type: res.headers.get('content-type') || '',
        body: buf.toString('utf8'),
        bytes: buf.length,
      };
    } catch (e) {
      return { ok: false, error: String(e.message || e) };
    }
  };

  {
    const r = await get('/health');
    if (!r.ok) record('GET /health -> 200 "ok"', false, `fetch failed: ${r.error}`);
    else
      record(
        'GET /health -> 200 "ok"',
        r.status === 200 && r.body.trim() === 'ok',
        `status=${r.status} body=${JSON.stringify(r.body.trim().slice(0, 60))}`,
      );
  }
  {
    const r = await get('/api/widgets');
    if (!r.ok) record('GET /api/widgets -> JSON with 115 widgets', false, `fetch failed: ${r.error}`);
    else {
      let json = null;
      let parseErr = null;
      try {
        json = JSON.parse(r.body);
      } catch (e) {
        parseErr = String(e.message || e);
      }
      const widgets = json && Array.isArray(json.widgets) ? json.widgets : null;
      const kinds = json && Array.isArray(json.kinds) ? json.kinds : null;
      const pass = r.status === 200 && !!widgets && widgets.length === 115;
      record(
        'GET /api/widgets -> JSON with 115 widgets',
        pass,
        parseErr
          ? `invalid JSON: ${parseErr}`
          : `status=${r.status} widgets=${widgets ? widgets.length : 'n/a'} kinds=${kinds ? kinds.length : 'n/a'}`,
      );
    }
  }
  {
    const r = await get('/privacy/');
    if (!r.ok) record('GET /privacy/ -> 200 contains "Privacy"', false, `fetch failed: ${r.error}`);
    else
      record(
        'GET /privacy/ -> 200 contains "Privacy"',
        r.status === 200 && r.body.includes('Privacy'),
        `status=${r.status} type=${r.type}`,
      );
  }
  {
    const r = await get('/site.css');
    if (!r.ok) record('GET /site.css -> 200 contains "--bg"', false, `fetch failed: ${r.error}`);
    else
      record(
        'GET /site.css -> 200 contains "--bg"',
        r.status === 200 && r.body.includes('--bg'),
        `status=${r.status} type=${r.type}`,
      );
  }
  {
    const r = await get('/media/hero.jpg');
    if (!r.ok) record('GET /media/hero.jpg -> 200 image/jpeg', false, `fetch failed: ${r.error}`);
    else
      record(
        'GET /media/hero.jpg -> 200 image/jpeg',
        r.status === 200 && r.type.toLowerCase().startsWith('image/jpeg'),
        `status=${r.status} type=${r.type} bytes=${r.bytes}`,
      );
  }
  {
    const r = await get('/bloodforge.wasm');
    if (!r.ok) record('GET /bloodforge.wasm -> 200 application/wasm', false, `fetch failed: ${r.error}`);
    else
      record(
        'GET /bloodforge.wasm -> 200 application/wasm',
        r.status === 200 && r.type.toLowerCase().startsWith('application/wasm'),
        `status=${r.status} type=${r.type} bytes=${r.bytes}`,
      );
  }
}

async function captureReference(browser, refUrl, outDir) {
  console.log(`\n--- Reference screenshots: ${refUrl} ---`);
  const refErrors = [];
  const shoot = async (label, contextOptions, outName) => {
    const ctx = await browser.newContext(contextOptions);
    const page = await ctx.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error') refErrors.push(`[reference-${label}] console.error: ${msg.text()}`);
    });
    page.on('pageerror', (err) => {
      refErrors.push(`[reference-${label}] pageerror: ${err?.message || String(err)}`);
    });
    try {
      await page.goto(refUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForLoadState('load', { timeout: 20000 }).catch(() => {});
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
      await waitForFonts(page);
      await page.waitForTimeout(1200);
      await scrollThrough(page);
      await page.waitForTimeout(500);
      await takeShot(page, path.join(outDir, outName));
    } catch (e) {
      console.log(`WARN  reference ${label} screenshot failed: ${String(e.message || e).split('\n')[0]}`);
    } finally {
      await ctx.close();
    }
  };
  await shoot('desktop', { viewport: DESKTOP_VIEWPORT, deviceScaleFactor: 1 }, 'original-desktop.png');
  await shoot(
    'mobile',
    { viewport: MOBILE_VIEWPORT, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
    'original-mobile.png',
  );
  if (refErrors.length) {
    console.log('Reference page console/page errors (informational, not counted):');
    for (const e of refErrors) console.log(`  ${e}`);
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const outDir = expandHome(args.out);
  fs.mkdirSync(outDir, { recursive: true });
  console.log(
    `verify: url=${args.url} out=${outDir}${args.reference ? ` reference=${args.reference}` : ''}`,
  );

  if (!fs.existsSync(CHROMIUM_PATH)) {
    console.error(`Chromium not found at ${CHROMIUM_PATH} (set CHROMIUM_PATH to override)`);
    process.exit(1);
  }

  const browser = await chromium.launch({
    executablePath: CHROMIUM_PATH,
    args: ['--no-sandbox'],
  });

  try {
    // --- Desktop ---
    console.log('\n--- Desktop (1440x900) ---');
    const desktopCtx = await browser.newContext({ viewport: DESKTOP_VIEWPORT, deviceScaleFactor: 1 });
    const desktop = await desktopCtx.newPage();
    attachErrorCollectors(desktop, 'desktop');
    const desktopLoaded = await gotoAndSettle(desktop, args.url, 'desktop');
    if (desktopLoaded) {
      const missing = await waitForSelectors(desktop, REQUIRED_SELECTORS);
      for (const sel of REQUIRED_SELECTORS) {
        record(`selector ${sel} present`, !missing.includes(sel), missing.includes(sel) ? 'missing' : 'ok');
      }
      await runDesktopChecks(desktop);
      await waitForFonts(desktop);
      await scrollThrough(desktop);
      await desktop.waitForTimeout(300);
      await takeShot(desktop, path.join(outDir, 'rewrite-desktop.png'));
    }
    await desktopCtx.close();

    // --- Mobile ---
    console.log('\n--- Mobile (390x844) ---');
    const mobileCtx = await browser.newContext({
      viewport: MOBILE_VIEWPORT,
      deviceScaleFactor: 1,
      isMobile: true,
      hasTouch: true,
    });
    const mobile = await mobileCtx.newPage();
    attachErrorCollectors(mobile, 'mobile');
    const mobileLoaded = await gotoAndSettle(mobile, args.url, 'mobile');
    if (mobileLoaded) {
      const missing = await waitForSelectors(mobile, REQUIRED_SELECTORS);
      record(
        'mobile: required selectors present',
        missing.length === 0,
        missing.length ? `missing: ${missing.join(', ')}` : 'ok',
      );
      await runMobileChecks(mobile);
      await waitForFonts(mobile);
      await scrollThrough(mobile);
      await mobile.waitForTimeout(300);
      await takeShot(mobile, path.join(outDir, 'rewrite-mobile.png'));
    }
    await mobileCtx.close();

    // --- HTTP checks ---
    console.log('\n--- HTTP checks ---');
    await runHttpChecks(args.url);

    // --- Reference screenshots ---
    if (args.reference) {
      await captureReference(browser, args.reference, outDir);
    }
  } finally {
    await browser.close();
  }

  // --- Console / page errors ---
  console.log('\n--- Console / page errors ---');
  if (pageErrors.length === 0) {
    console.log('PASS  no console errors or page errors');
  } else {
    for (const e of pageErrors) console.log(`ERROR ${e}`);
    record('no console errors or page errors', false, `${pageErrors.length} error(s)`);
  }

  const passed = results.filter((r) => r.pass).length;
  const failed = results.length - passed;
  console.log(`\nSummary: ${passed} passed, ${failed} failed, ${pageErrors.length} console/page error(s)`);
  process.exit(failed === 0 && pageErrors.length === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(`verify: fatal: ${err?.stack || err}`);
  process.exit(1);
});
