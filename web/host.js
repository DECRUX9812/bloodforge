// Browser runtime for the Blood client (bloodforge.wasm).
// This file is only the browser binding: it loads the Wasm module, exposes raw
// DOM / Canvas2D / WebGL / video calls as `env.js_*` imports, and forwards
// browser events and animation frames into the Blood exports. All site logic
// lives in Blood (client/*.blood).
(() => {
  'use strict';

  const decoder = new TextDecoder();
  const encoder = new TextEncoder();

  let wasm = null;
  let memory = null;
  let handle = 0n;

  // ---- element / list / context handle tables ----
  const els = [null];
  const elIds = new WeakMap();
  const lists = [null];
  const ctxs = [null];
  const gls = [null];
  const shaders = [null];
  const programs = [null];
  const uniforms = [null];

  const h = (el) => {
    if (!el) return 0;
    let id = elIds.get(el);
    if (!id) {
      id = els.length;
      els.push(el);
      elIds.set(el, id);
    }
    return id;
  };
  const el = (id) => (id > 0 && id < els.length ? els[id] : null);

  const readStr = (ptr, len) => {
    if (!memory || len <= 0) return '';
    return decoder.decode(new Uint8Array(memory.buffer, ptr >>> 0, len >>> 0));
  };
  const writeStr = (ptr, len, s) => {
    if (!memory || len <= 0) return 0;
    const bytes = encoder.encode(s);
    const n = Math.min(bytes.length, len >>> 0);
    new Uint8Array(memory.buffer, ptr >>> 0, n).set(bytes.subarray(0, n));
    return n;
  };

  const c2dOf = (id) => {
    const c = ctxs[id];
    return c || null;
  };
  const glOf = (id) => {
    const g = gls[id];
    return g || null;
  };

  // ---- event dispatch ----
  const dispatch = (cb, elHandle, targetHandle, e) => {
    if (!wasm || !handle) return;
    let a = 0, b = 0, c = 0;
    const type = e.type;
    if (type === 'pointerover' || type === 'pointerenter' || type === 'pointerleave') {
      a = e.pointerType === 'mouse' ? 0 : 1;
    } else if (type === 'pointermove' || type === 'pointerdown') {
      a = e.clientX; b = e.clientY; c = e.pointerType === 'mouse' ? 0 : 1;
    } else if (type === 'wheel') {
      a = e.deltaY; b = e.deltaMode; c = e.ctrlKey ? 1 : 0;
    } else if (type === 'keydown') {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const tg = e.target;
      if (tg && (tg.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON|SUMMARY|VIDEO|AUDIO)$/.test(tg.tagName || ''))) return;
      const map = { PageDown: 1, ArrowDown: 2, ' ': 3, PageUp: 4, ArrowUp: 5 };
      a = map[e.key] || 0;
      if (!a) return;
      b = e.shiftKey ? 1 : 0;
      c = e.repeat ? 1 : 0;
    } else if (type === 'scroll') {
      a = window.scrollY; b = window.innerHeight;
    } else if (type === 'resize') {
      a = window.innerWidth; b = window.innerHeight;
    }
    let ret = 0;
    try {
      ret = wasm.bloodforge_event(handle, cb >>> 0, elHandle >>> 0, targetHandle >>> 0, a, b, c) >>> 0;
    } catch (err) {
      console.error('Bloodforge: event handler trapped', err);
    }
    if (ret && e.cancelable) e.preventDefault();
  };

  const listenerOpts = (type) => ({ passive: type !== 'wheel' && type !== 'keydown' });

  // ---- env imports ----
  const env = {
    // DOM
    js_query: (p, l) => h(document.querySelector(readStr(p, l))),
    js_query_all: (p, l) => {
      const arr = Array.from(document.querySelectorAll(readStr(p, l)));
      const id = lists.length;
      lists.push(arr);
      return id;
    },
    js_query_in: (root, p, l) => { const r = el(root); return h(r ? r.querySelector(readStr(p, l)) : null); },
    js_query_all_in: (root, p, l) => {
      const r = el(root);
      const arr = r ? Array.from(r.querySelectorAll(readStr(p, l))) : [];
      const id = lists.length;
      lists.push(arr);
      return id;
    },
    js_list_len: (id) => (lists[id] ? lists[id].length : 0),
    js_list_get: (id, i) => (lists[id] && i < lists[id].length ? h(lists[id][i]) : 0),
    js_create: (p, l) => {
      const d = document.createElement('div');
      d.className = readStr(p, l);
      return h(d);
    },
    js_create_canvas: (p, l) => {
      const c = document.createElement('canvas');
      c.className = readStr(p, l);
      return h(c);
    },
    js_create_img: (p, l) => {
      const im = document.createElement('img');
      im.className = readStr(p, l);
      im.decoding = 'async';
      return h(im);
    },
    js_create_video: (p, l) => {
      const v = document.createElement('video');
      v.className = readStr(p, l);
      v.muted = true;
      v.loop = true;
      v.playsInline = true;
      v.preload = 'none';
      v.setAttribute('muted', '');
      v.setAttribute('playsinline', '');
      return h(v);
    },
    js_reflow: (id) => { const e = el(id); if (e) void e.offsetWidth; },
    js_attr_remove: (id, p, l) => { const e = el(id); if (e) e.removeAttribute(readStr(p, l)); },
    js_append: (parent, child) => { const p = el(parent), c = el(child); if (p && c) p.appendChild(c); },
    js_insert_after: (ref, child) => { const r = el(ref), c = el(child); if (r && c) r.after(c); },
    js_remove: (id) => { const e = el(id); if (e) e.remove(); },
    js_text: (id, p, l) => { const e = el(id); if (e) e.textContent = readStr(p, l); },
    js_html: (id, p, l) => { const e = el(id); if (e) e.innerHTML = readStr(p, l); },
    js_class_add: (id, p, l) => { const e = el(id); if (e) e.classList.add(readStr(p, l)); },
    js_class_remove: (id, p, l) => { const e = el(id); if (e) e.classList.remove(readStr(p, l)); },
    js_class_toggle: (id, p, l, on) => { const e = el(id); if (e) e.classList.toggle(readStr(p, l), !!on); },
    js_class_has: (id, p, l) => { const e = el(id); return !!(e && e.classList.contains(readStr(p, l))); },
    js_attr: (id, np, nl, vp, vl) => { const e = el(id); if (e) e.setAttribute(readStr(np, nl), readStr(vp, vl)); },
    js_attr_get: (id, np, nl, out, outLen) => {
      const e = el(id);
      if (!e) return 0;
      const v = e.getAttribute(readStr(np, nl));
      if (v == null) return 0;
      return writeStr(out, outLen, v);
    },
    js_style: (id, pp, pl, vp, vl) => { const e = el(id); if (e) e.style.setProperty(readStr(pp, pl), readStr(vp, vl)); },
    js_style_remove: (id, pp, pl) => { const e = el(id); if (e) e.style.removeProperty(readStr(pp, pl)); },
    js_on: (id, ep, elen, cb) => {
      const e = el(id);
      if (!e) return;
      const type = readStr(ep, elen);
      e.addEventListener(type, (ev) => dispatch(cb, id, 0, ev), listenerOpts(type));
    },
    js_on_delegate: (id, ep, elen, sp, slen, cb) => {
      const e = el(id);
      if (!e) return;
      const type = readStr(ep, elen);
      const sel = readStr(sp, slen);
      e.addEventListener(type, (ev) => {
        const t = ev.target instanceof Element ? ev.target.closest(sel) : null;
        if (t && e.contains(t)) dispatch(cb, id, h(t), ev);
      }, listenerOpts(type));
    },
    js_on_window: (ep, elen, cb) => {
      const type = readStr(ep, elen);
      window.addEventListener(type, (ev) => dispatch(cb, 0, 0, ev), listenerOpts(type));
    },
    js_on_document: (ep, elen, cb) => {
      const type = readStr(ep, elen);
      document.addEventListener(type, (ev) => dispatch(cb, 0, 0, ev), listenerOpts(type));
    },
    js_timeout: (cb, ms) => {
      setTimeout(() => { if (wasm && handle) { try { wasm.bloodforge_event(handle, cb >>> 0, 0, 0, 0, 0, 0); } catch (err) { console.error(err); } } }, ms);
    },
    js_focus: (id) => { const e = el(id); if (e) e.focus({ preventScroll: true }); },
    js_matches: (id, sp, slen) => { const e = el(id); return !!(e && e.matches(readStr(sp, slen))); },
    js_tag: (id, out, outLen) => { const e = el(id); if (!e) return 0; return writeStr(out, outLen, (e.tagName || '').toLowerCase()); },
    js_scroll_to: (y) => window.scrollTo(0, y),
    js_scroll_y: () => window.scrollY,
    js_scroll_h: () => document.documentElement.scrollHeight,
    js_inner_w: () => window.innerWidth,
    js_inner_h: () => window.innerHeight,
    js_rect_top: (id) => { const e = el(id); return e ? e.getBoundingClientRect().top : 0; },
    js_rect_left: (id) => { const e = el(id); return e ? e.getBoundingClientRect().left : 0; },
    js_rect_w: (id) => { const e = el(id); return e ? e.getBoundingClientRect().width : 0; },
    js_rect_h: (id) => { const e = el(id); return e ? e.getBoundingClientRect().height : 0; },
    js_client_w: (id) => { const e = el(id); return e ? e.clientWidth : 0; },
    js_client_h: (id) => { const e = el(id); return e ? e.clientHeight : 0; },
    js_offset_w: (id) => { const e = el(id); return e ? e.offsetWidth : 0; },
    js_offset_h: (id) => { const e = el(id); return e ? e.offsetHeight : 0; },
    js_dpr: () => window.devicePixelRatio || 1,
    js_now: () => performance.now(),
    js_calm: () => matchMedia('(prefers-reduced-motion: reduce)').matches,
    js_hidden: () => document.hidden,
    js_pointer_fine: () => matchMedia('(hover: hover) and (pointer: fine)').matches,
    js_hash_get: (out, outLen) => writeStr(out, outLen, location.hash.replace(/^#/, '')),
    js_query_get: (out, outLen) => writeStr(out, outLen, location.search.replace(/^\?/, '')),
    js_replace_hash: (p, l) => history.replaceState(null, '', readStr(p, l)),
    js_scroll_behavior_auto: (on) => { document.documentElement.style.scrollBehavior = on ? 'auto' : ''; },
    js_doc_class_add: (p, l) => document.documentElement.classList.add(readStr(p, l)),
    js_log: (p, l) => console.log(readStr(p, l)),
    js_console_error: (p, l) => console.error(readStr(p, l)),

    // video / image
    js_video_time: (id) => { const e = el(id); return e ? e.currentTime : 0; },
    js_video_duration: (id) => { const e = el(id); return e && isFinite(e.duration) ? e.duration : 0; },
    js_video_paused: (id) => { const e = el(id); return e ? e.paused : true; },
    js_video_play: (id) => { const e = el(id); if (e) { const p = e.play(); if (p && p.catch) p.catch(() => {}); } },
    js_video_pause: (id) => { const e = el(id); if (e) e.pause(); },
    js_video_seek: (id, t) => { const e = el(id); if (e) { try { e.currentTime = t; } catch (_) {} } },
    js_video_src: (id, p, l) => { const e = el(id); if (e) { e.src = readStr(p, l); try { e.load(); } catch (_) {} } },
    js_video_ready: (id) => { const e = el(id); return !!(e && e.readyState >= 2); },
    js_video_w: (id) => { const e = el(id); return e ? e.videoWidth : 0; },
    js_video_h: (id) => { const e = el(id); return e ? e.videoHeight : 0; },
    js_video_remove_autoplay: (id) => { const e = el(id); if (e) e.removeAttribute('autoplay'); },
    js_img_ready: (id) => { const e = el(id); return !!(e && e.complete && e.naturalWidth > 0); },
    js_img_w: (id) => { const e = el(id); return e ? e.naturalWidth : 0; },
    js_img_h: (id) => { const e = el(id); return e ? e.naturalHeight : 0; },
    js_img_src: (id, p, l) => { const e = el(id); if (e) e.src = readStr(p, l); },

    // canvas 2d
    js_c2d: (id, alpha) => {
      const c = el(id);
      if (!c) return 0;
      const key = alpha ? 'a' : 'o';
      if (!c._c2d) c._c2d = {};
      if (!c._c2d[key]) c._c2d[key] = c.getContext('2d', { alpha: !!alpha });
      const ctx = c._c2d[key];
      if (!ctx) return 0;
      const cid = ctxs.length;
      ctxs.push(ctx);
      return cid;
    },
    js_c2d_size: (cid, w, h) => { const ctx = c2dOf(cid); if (ctx) { ctx.canvas.width = w >>> 0; ctx.canvas.height = h >>> 0; } },
    js_c2d_css_size: (cid, w, h) => { const ctx = c2dOf(cid); if (ctx) { ctx.canvas.style.width = w + 'px'; ctx.canvas.style.height = h + 'px'; } },
    js_c2d_fill: (cid, r, g, b, a) => { const ctx = c2dOf(cid); if (ctx) ctx.fillStyle = `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${a})`; },
    js_c2d_fill_rect: (cid, x, y, w, h) => { const ctx = c2dOf(cid); if (ctx) ctx.fillRect(x, y, w, h); },
    js_c2d_clear_rect: (cid, x, y, w, h) => { const ctx = c2dOf(cid); if (ctx) ctx.clearRect(x, y, w, h); },
    js_c2d_global_alpha: (cid, a) => { const ctx = c2dOf(cid); if (ctx) ctx.globalAlpha = a; },
    js_c2d_draw_image: (cid, srcId, sx, sy, sw, sh, dx, dy, dw, dh) => {
      const ctx = c2dOf(cid), src = el(srcId);
      if (!ctx || !src) return;
      try { ctx.drawImage(src, sx, sy, sw, sh, dx, dy, dw, dh); } catch (_) {}
    },
    js_c2d_smoothing: (cid, on, high) => {
      const ctx = c2dOf(cid);
      if (ctx) { ctx.imageSmoothingEnabled = !!on; ctx.imageSmoothingQuality = high ? 'high' : 'low'; }
    },
    js_c2d_font: (cid, p, l) => { const ctx = c2dOf(cid); if (ctx) ctx.font = readStr(p, l); },
    js_c2d_fill_text: (cid, p, l, x, y) => { const ctx = c2dOf(cid); if (ctx) ctx.fillText(readStr(p, l), x, y); },
    js_c2d_stroke_text: (cid, p, l, x, y) => { const ctx = c2dOf(cid); if (ctx) ctx.strokeText(readStr(p, l), x, y); },
    js_c2d_line_width: (cid, w) => { const ctx = c2dOf(cid); if (ctx) ctx.lineWidth = w; },
    js_c2d_line_join: (cid, round) => { const ctx = c2dOf(cid); if (ctx) ctx.lineJoin = round ? 'round' : 'miter'; },
    js_c2d_measure: (cid, p, l, out, outLen) => {
      const ctx = c2dOf(cid);
      if (!ctx) return;
      const m = ctx.measureText(readStr(p, l));
      const arr = new Float64Array(memory.buffer, out >>> 0, outLen >>> 0);
      if (arr.length >= 5) {
        arr[0] = m.width;
        arr[1] = m.actualBoundingBoxAscent || 0;
        arr[2] = m.actualBoundingBoxDescent || 0;
        arr[3] = m.actualBoundingBoxLeft || 0;
        arr[4] = m.actualBoundingBoxRight || m.width;
      }
    },
    js_c2d_get_alpha: (cid, x, y, w, h, out, outLen) => {
      const ctx = c2dOf(cid);
      if (!ctx) return;
      const d = ctx.getImageData(x, y, w, h).data;
      const arr = new Uint8Array(memory.buffer, out >>> 0, outLen >>> 0);
      const n = Math.min(arr.length, w * h);
      for (let i = 0; i < n; i++) arr[i] = d[i * 4 + 3];
    },
    js_c2d_put_image_data: (cid, x, y, w, h, p, l) => {
      const ctx = c2dOf(cid);
      if (!ctx) return;
      const copy = new Uint8ClampedArray(memory.buffer.slice(p >>> 0, (p >>> 0) + (l >>> 0)));
      ctx.putImageData(new ImageData(copy, w, h), x, y);
    },

    // webgl
    js_gl: (id) => {
      const c = el(id);
      if (!c) return 0;
      if (!c._gl) c._gl = c.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false });
      const gl = c._gl;
      if (!gl) return 0;
      const gid = gls.length;
      gls.push(gl);
      return gid;
    },
    js_gl_shader: (gid, kind, p, l) => {
      const gl = glOf(gid);
      if (!gl) return 0;
      const s = gl.createShader(kind === 0 ? gl.VERTEX_SHADER : gl.FRAGMENT_SHADER);
      gl.shaderSource(s, readStr(p, l));
      gl.compileShader(s);
      const id = shaders.length;
      shaders.push(s);
      return id;
    },
    js_gl_program: (gid, vs, fs) => {
      const gl = glOf(gid);
      if (!gl) return 0;
      const prog = gl.createProgram();
      gl.attachShader(prog, shaders[vs]);
      gl.attachShader(prog, shaders[fs]);
      gl.linkProgram(prog);
      const id = programs.length;
      programs.push(prog);
      return id;
    },
    js_gl_use: (gid, prog) => { const gl = glOf(gid); if (gl) gl.useProgram(programs[prog]); },
    js_gl_buffer: (gid) => {
      const gl = glOf(gid);
      if (!gl) return;
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    },
    js_gl_attrib: (gid, prog, p, l) => {
      const gl = glOf(gid);
      if (!gl) return -1;
      const loc = gl.getAttribLocation(programs[prog], readStr(p, l));
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      return loc;
    },
    js_gl_uniform: (gid, prog, p, l) => {
      const gl = glOf(gid);
      if (!gl) return -1;
      const loc = gl.getUniformLocation(programs[prog], readStr(p, l));
      const id = uniforms.length;
      uniforms.push(loc);
      return id;
    },
    js_gl_u1: (gid, loc, a) => { const gl = glOf(gid); if (gl) gl.uniform1f(uniforms[loc], a); },
    js_gl_u2: (gid, loc, a, b) => { const gl = glOf(gid); if (gl) gl.uniform2f(uniforms[loc], a, b); },
    js_gl_u3: (gid, loc, a, b, c) => { const gl = glOf(gid); if (gl) gl.uniform3f(uniforms[loc], a, b, c); },
    js_gl_viewport: (gid, w, h) => { const gl = glOf(gid); if (gl) gl.viewport(0, 0, w >>> 0, h >>> 0); },
    js_gl_scissor: (gid, x, y, w, h) => { const gl = glOf(gid); if (gl) gl.scissor(x, y, w, h); },
    js_gl_clear: (gid, r, g, b, a) => { const gl = glOf(gid); if (gl) { gl.clearColor(r, g, b, a); gl.clear(gl.COLOR_BUFFER_BIT); } },
    js_gl_enable_scissor: (gid) => { const gl = glOf(gid); if (gl) gl.enable(gl.SCISSOR_TEST); },
    js_gl_draw: (gid) => { const gl = glOf(gid); if (gl) gl.drawArrays(gl.TRIANGLES, 0, 3); },
    js_gl_canvas_size: (gid, w, h) => { const gl = glOf(gid); if (gl) { gl.canvas.width = w >>> 0; gl.canvas.height = h >>> 0; } },
    js_gl_css_size: (gid, w, h) => { const gl = glOf(gid); if (gl) { gl.canvas.style.width = w + 'px'; gl.canvas.style.height = h + 'px'; } },
    js_gl_client_w: (gid) => { const gl = glOf(gid); return gl ? gl.canvas.clientWidth : 0; },
    js_gl_client_h: (gid) => { const gl = glOf(gid); return gl ? gl.canvas.clientHeight : 0; },
    js_gl_ok: (gid, prog) => { const gl = glOf(gid); return !!(gl && gl.getProgramParameter(programs[prog], gl.LINK_STATUS)); },
  };

  // ---- boot ----
  const boot = async () => {
    const script = document.currentScript;
    const base = script && script.src ? new URL('.', script.src) : new URL('/', location.href);
    const wasmUrl = new URL('bloodforge.wasm', base).href;
    try {
      const res = await fetch(wasmUrl);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const bytes = await res.arrayBuffer();
      const { instance } = await WebAssembly.instantiate(bytes, { env });
      wasm = instance.exports;
      memory = wasm.memory;
      if (wasm.__wasm_call_ctors) wasm.__wasm_call_ctors();
      handle = wasm.bloodforge_init();
    } catch (err) {
      console.error('Bloodforge: failed to start the Blood client', err);
      return;
    }

    const frame = (now) => {
      if (wasm && handle) {
        try { wasm.bloodforge_tick(handle, now); } catch (err) { console.error('Bloodforge: tick trapped', err); }
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);

    window.addEventListener('scroll', () => {
      if (wasm && handle) { try { wasm.bloodforge_scroll(handle); } catch (err) { console.error(err); } }
    }, { passive: true });
    window.addEventListener('resize', () => {
      if (wasm && handle) { try { wasm.bloodforge_resize(handle); } catch (err) { console.error(err); } }
    }, { passive: true });

    const fonts = document.fonts && document.fonts.ready
      ? Promise.race([
          Promise.all([document.fonts.load('500 40px "Plus Jakarta Sans"'), document.fonts.ready]),
          new Promise((r) => setTimeout(r, 2500)),
        ])
      : Promise.resolve();
    fonts.then(() => {
      if (wasm && handle) { try { wasm.bloodforge_fonts_ready(handle); } catch (err) { console.error(err); } }
    });
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();
