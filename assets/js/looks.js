/*
 * Cyro looks — app themes and opening animations, in one place.
 * Used by the app (real theme + real opening), the in-app shop and the pricing page (previews),
 * so a preview always matches what people get. Exposes window.CyroLooks.
 * Needs assets/js/auth.js for the per-account choices (getChoice / setChoice).
 */
(function () {
  'use strict';

  // ── data ──
  var THEMES = [
    { id: 'frost', name: 'Frost', icon: '🧊', product: null, blurb: 'The classic Cyro look: cool ice blues on soft white.',
      vars: { ice: '#F4F8FB', ice1: '#E2EDF4', frost: '#8FC3DD', 'frost-deep': '#2F6A8F', ink: '#101D2B', 'ink-soft': '#5B6F80', ring: '#DDE8EF', paper: '#FFFFFF' } },
    { id: 'dawn', name: 'Dawn', icon: '🌅', product: 'theme_dawn', blurb: 'A warm, peachy morning look for the app.',
      vars: { ice: '#FBF5EF', ice1: '#F6E6DA', frost: '#F0B89A', 'frost-deep': '#B4603C', ink: '#2E1D17', 'ink-soft': '#7D6559', ring: '#EEDCCF', paper: '#FFFDFB' } },
    { id: 'midnight', name: 'Midnight', icon: '🌙', product: 'theme_midnight', blurb: 'A deep night-sky look, easy on the eyes.', dark: true,
      vars: { ice: '#0B1620', ice1: '#16283A', frost: '#7FC4E6', 'frost-deep': '#7FC4E6', ink: '#EAF3F8', 'ink-soft': '#8AA1B0', ring: '#1E3245', paper: '#121F2C', 'gold-bg': '#2A2412', 'err-bg': '#2A1615' } }
  ];
  var ANIMS = [
    { id: 'frost', name: 'Frost', icon: '❄️', product: null, blurb: 'The classic: the ice cracks and warmth floods in.',
      warm: 'radial-gradient(ellipse at 50% 42%,#f3c07e 0%,#c98250 38%,#3d2427 100%)' },
    { id: 'bloom', name: 'Bloom', icon: '🌸', product: 'anim_bloom', blurb: 'The capsule bursts into petals, flowers unfold across the screen and light pours through. Made for weddings and anniversaries.',
      warm: 'radial-gradient(ellipse at 50% 42%,#ffe4ec 0%,#ee9db8 32%,#9a3f63 70%,#3a1428 100%)' },
    { id: 'aurora', name: 'Aurora', icon: '🌌', product: 'anim_aurora', blurb: 'A starry night over the mountains. The capsule\'s light rises into rippling northern lights, with shooting stars.',
      warm: 'radial-gradient(ellipse at 50% 15%,#12324a 0%,#0a1a2e 45%,#03070f 100%)' },
    { id: 'fireworks', name: 'Fireworks', icon: '🎆', product: 'anim_fireworks', blurb: 'Rockets launch from the capsule into bursts, rings, golden willows, crackling glitter and a heart, ending in a finale.',
      warm: 'radial-gradient(ellipse at 50% 45%,#2a2350 0%,#140f2c 55%,#05040d 100%)' }
  ];
  var VAR_NAMES = ['ice', 'ice1', 'frost', 'frost-deep', 'ink', 'ink-soft', 'ring', 'paper', 'gold-bg', 'err-bg'];

  function theme(id) { return THEMES.filter(function (t) { return t.id === id; })[0] || THEMES[0]; }
  function anim(id) { return ANIMS.filter(function (a) { return a.id === id; })[0] || ANIMS[0]; }
  function owned(item) { return !item.product || (window.CyroPay && CyroPay.owns(item.product)); }

  // ── per-account choices: 'theme' and 'animation' (the default for new capsules) ──
  function getChoice(type) {
    try {
      var id = window.CyroAuth && CyroAuth.currentUser() ? localStorage.getItem(CyroAuth.key(type)) : null;
      var item = type === 'theme' ? theme(id) : anim(id);
      return owned(item) ? item.id : 'frost';
    } catch (e) { return 'frost'; }
  }
  function setChoice(type, id) {
    try { if (window.CyroAuth && CyroAuth.currentUser()) localStorage.setItem(CyroAuth.key(type), id); } catch (e) {}
  }

  // Apply a theme to a page (or to one element, for mock-ups).
  function applyTheme(id, target) {
    var t = theme(id), el = target || document.documentElement;
    VAR_NAMES.forEach(function (v) { el.style.removeProperty('--' + v); });
    if (t.id === 'frost' && !target) { delete el.dataset.theme; return; }
    Object.keys(t.vars).forEach(function (v) { el.style.setProperty('--' + v, t.vars[v]); });
    if (!target) el.dataset.theme = t.id;
  }

  // ── opening-animation effects ─────────────────────────────────────────────
  // startFx(canvas, kind, { origin:{x,y} (0–1, where the orb was), still:seconds })
  // Plays the scene and returns stop(). With `still`, renders the frame at that moment
  // (used for shop thumbnails) and returns right away.
  var TAU = Math.PI * 2;
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pick(list) { return list[Math.floor(Math.random() * list.length)]; }
  function easeOutBack(x) { var c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); }
  function easeOut(x) { return 1 - Math.pow(1 - x, 3); }

  // Petal shapes: a teardrop centred on 0,0, and one growing out from 0,0 (for flowers).
  function teardrop(c, r) {
    c.beginPath(); c.moveTo(0, -r);
    c.bezierCurveTo(r * 0.85, -r * 0.55, r * 0.55, r * 0.7, 0, r);
    c.bezierCurveTo(-r * 0.55, r * 0.7, -r * 0.85, -r * 0.55, 0, -r); c.closePath();
  }
  function petalOut(c, L, w) {
    c.beginPath(); c.moveTo(0, 0);
    c.bezierCurveTo(L * w, -L * 0.25, L * w * 0.8, -L * 0.9, 0, -L);
    c.bezierCurveTo(-L * w * 0.8, -L * 0.9, -L * w, -L * 0.25, 0, 0); c.closePath();
  }
  function star4(c, x, y, r) {
    c.beginPath(); c.moveTo(x, y - r); c.quadraticCurveTo(x, y, x + r, y); c.quadraticCurveTo(x, y, x, y + r);
    c.quadraticCurveTo(x, y, x - r, y); c.quadraticCurveTo(x, y, x, y - r); c.fill();
  }

  // The moment the orb breaks: a white flash and a shockwave ring.
  function drawIntro(c, t, O, W, H, S, rgb) {
    if (t > 1.6) return;
    c.save(); c.globalCompositeOperation = 'lighter';
    if (t < 0.7) {
      var f = 1 - t / 0.7, g = c.createRadialGradient(O.x, O.y, 0, O.x, O.y, 220 * S);
      g.addColorStop(0, 'rgba(255,255,255,' + (0.9 * f) + ')'); g.addColorStop(0.35, 'rgba(' + rgb + ',' + (0.5 * f) + ')'); g.addColorStop(1, 'rgba(' + rgb + ',0)');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
    }
    var k = t / 1.6, R = easeOut(k) * Math.max(W, H) * 0.8;
    c.lineWidth = (10 - 8 * k) * S; c.strokeStyle = 'rgba(' + rgb + ',' + (0.7 * (1 - k)) + ')';
    c.beginPath(); c.arc(O.x, O.y, R, 0, TAU); c.stroke();
    c.lineWidth = 2 * S; c.strokeStyle = 'rgba(255,255,255,' + (0.6 * (1 - k)) + ')';
    c.beginPath(); c.arc(O.x, O.y, R * 0.82, 0, TAU); c.stroke();
    c.restore();
  }

  // ── Bloom: petals burst from the orb, flowers unfold, light rays turn ──
  function bloomScene(c, W, H, S, O) {
    var PAL = ['#ffd1df', '#ffb3c9', '#fff0f4', '#f7a1bd', '#ffe3ec', '#f48fb1', '#ffc4a8'];
    var parts = [], flowers = [], sparkles = [], nextFlower = 0.25, acc = 0, i;
    function petal(x, y, vx, vy, burst) {
      return { x: x, y: y, vx: vx, vy: vy, burst: burst, s: rnd(5, 11) * S, rot: rnd(0, TAU), vr: rnd(-3, 3),
        flip: rnd(0, TAU), vf: rnd(2, 5), sw: rnd(0, TAU), col: pick(PAL), z: rnd(0.6, 1.3) };
    }
    for (i = 0; i < Math.round(70 * S + 24); i++) {
      var a = rnd(0, TAU), sp = rnd(140, 460) * S;
      parts.push(petal(O.x, O.y, Math.cos(a) * sp, Math.sin(a) * sp - 80 * S, true));
    }
    for (i = 0; i < Math.round(26 * S + 8); i++) sparkles.push({ x: rnd(0, W), y: rnd(0, H), r: rnd(2, 5) * S, ph: rnd(0, TAU), sp: rnd(1.5, 3.5) });
    // flower spots spread over the screen, avoiding the letter in the middle
    function spot() {
      for (var k = 0; k < 12; k++) {
        var x = rnd(0.06, 0.94) * W, y = rnd(0.05, 0.95) * H;
        if (Math.abs(x - W / 2) > W * 0.3 || Math.abs(y - H * 0.5) > H * 0.24) return { x: x, y: y };
      }
      return { x: rnd(0, W), y: rnd(0, H * 0.2) };
    }
    return {
      rgb: '255,190,215',
      frame: function (t, dt) {
        c.clearRect(0, 0, W, H);
        // slow light rays behind everything
        var k = Math.min(1, t / 1.2);
        c.save(); c.globalCompositeOperation = 'lighter'; c.translate(O.x, O.y); c.rotate(t * 0.07);
        var R = Math.max(W, H), g = c.createRadialGradient(0, 0, 0, 0, 0, R);
        g.addColorStop(0, 'rgba(255,235,242,0.28)'); g.addColorStop(0.5, 'rgba(255,190,215,0.08)'); g.addColorStop(1, 'rgba(255,190,215,0)');
        c.fillStyle = g;
        for (i = 0; i < 12; i++) {
          c.globalAlpha = k * (0.45 + 0.55 * Math.sin(t * 0.8 + i * 1.7) * Math.sin(t * 0.8 + i * 1.7));
          c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, R, i * TAU / 12, i * TAU / 12 + 0.16); c.closePath(); c.fill();
        }
        c.restore();
        // flowers unfold at spots around the screen
        if (t > nextFlower && flowers.length < 10) {
          var p = spot();
          flowers.push({ x: p.x, y: p.y, r: rnd(18, 40) * S, born: t, n: Math.random() < 0.4 ? 6 : 5, col: pick(PAL), rot: rnd(0, TAU), w: rnd(0.45, 0.6) });
          nextFlower = t + rnd(0.3, 0.75);
        }
        flowers = flowers.filter(function (f) { return t - f.born < 7.5; });
        flowers.forEach(function (f) {
          var age = t - f.born, gr = easeOutBack(Math.min(1, age / 1.2)), fade = age > 5.5 ? 1 - (age - 5.5) / 2 : 1;
          c.save(); c.translate(f.x, f.y); c.rotate(f.rot + age * 0.08); c.globalAlpha = Math.max(0, fade);
          for (var j = 0; j < f.n; j++) {
            c.save(); c.rotate(j * TAU / f.n);
            petalOut(c, f.r * gr, f.w); c.fillStyle = f.col; c.fill();
            c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 1 * S; c.beginPath(); c.moveTo(0, -f.r * 0.15 * gr); c.lineTo(0, -f.r * 0.7 * gr); c.stroke();
            c.restore();
          }
          c.fillStyle = '#ffd76b'; c.beginPath(); c.arc(0, 0, f.r * 0.24 * gr, 0, TAU); c.fill();
          c.fillStyle = '#e9a93b';
          for (var d = 0; d < 6; d++) { var da = d * TAU / 6; c.beginPath(); c.arc(Math.cos(da) * f.r * 0.12 * gr, Math.sin(da) * f.r * 0.12 * gr, 1.4 * S, 0, TAU); c.fill(); }
          c.restore();
        });
        // a gentle snowfall of petals after the burst
        acc += dt * (10 * S + 4);
        while (acc > 1) { acc -= 1; parts.push(petal(rnd(-20, W + 20), -20, rnd(-20, 20) * S, rnd(40, 90) * S, false)); }
        parts = parts.filter(function (p) { return p.y < H + 40 && p.x > -60 && p.x < W + 60; }).slice(-320);
        parts.forEach(function (p) {
          if (p.burst) { var drag = Math.exp(-1.9 * dt); p.vx *= drag; p.vy = p.vy * drag + 90 * S * dt; }
          p.x += (p.vx + Math.sin(t * 1.7 + p.sw) * 26 * S) * dt; p.y += p.vy * dt; p.rot += p.vr * dt; p.flip += p.vf * dt;
          c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.scale(Math.max(0.15, Math.abs(Math.cos(p.flip))), 1);
          c.globalAlpha = 0.95; teardrop(c, p.s * p.z); c.fillStyle = p.col; c.fill();
          c.globalAlpha = 0.5; c.strokeStyle = '#fff'; c.lineWidth = 0.8 * S; c.beginPath(); c.moveTo(0, -p.s * p.z * 0.6); c.lineTo(0, p.s * p.z * 0.5); c.stroke();
          c.restore();
        });
        // twinkles
        c.save(); c.globalCompositeOperation = 'lighter'; c.fillStyle = '#fff';
        sparkles.forEach(function (s) { c.globalAlpha = Math.pow(Math.max(0, Math.sin(t * s.sp + s.ph)), 3) * k; star4(c, s.x, s.y, s.r); });
        c.restore();
      }
    };
  }

  // ── Aurora: a starry night, curtains of light, the orb rising into the sky ──
  function auroraScene(c, W, H, S, O) {
    var stars = [], motes = [], shooting = [], nextShoot = 1.6, i;
    for (i = 0; i < Math.round(160 * S + 50); i++) {
      stars.push({ x: rnd(0, W), y: rnd(0, H * 0.8), r: rnd(0.4, 1.4) * Math.max(0.7, S), ph: rnd(0, TAU), sp: rnd(0.8, 2.5), big: Math.random() < 0.06 });
    }
    for (i = 0; i < Math.round(60 * S + 20); i++) {
      motes.push({ x: O.x + rnd(-20, 20) * S, y: O.y, vx: rnd(-40, 40) * S, vy: -rnd(60, 220) * S, life: rnd(1.5, 3.5), age: 0, r: rnd(1, 2.6) * S });
    }
    // two mountain ridges
    function ridge(base, rough) {
      var pts = [], n = 14;
      for (var j = 0; j <= n; j++) pts.push([j / n * W, H * (base + rnd(-rough, rough))]);
      return pts;
    }
    var ridges = [{ pts: ridge(0.8, 0.05), col: '#0a1424' }, { pts: ridge(0.88, 0.035), col: '#050a14' }];
    // vertical light strips the curtains are painted with (fast to draw)
    function strip(rgb, edge) {
      var cv = document.createElement('canvas'); cv.width = 1; cv.height = 256;
      var x = cv.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0, 'rgba(' + rgb + ',0)'); g.addColorStop(0.55, 'rgba(' + rgb + ',0.35)');
      g.addColorStop(0.88, 'rgba(' + edge + ',0.95)'); g.addColorStop(1, 'rgba(' + edge + ',0)');
      x.fillStyle = g; x.fillRect(0, 0, 1, 256); return cv;
    }
    var curtains = [
      { img: strip('80,255,170', '200,255,225'), base: 0.42, amp: 0.07, ph: 0, alpha: 0.85 },
      { img: strip('170,110,255', '255,150,220'), base: 0.34, amp: 0.06, ph: 2.2, alpha: 0.55 },
      { img: strip('70,210,255', '190,245,255'), base: 0.5, amp: 0.05, ph: 4.1, alpha: 0.45 }
    ];
    // curtains are painted on a small canvas and scaled up: soft edges, no stripes, fewer draws
    var off = document.createElement('canvas'), OW = Math.max(60, Math.ceil(W / 4)), OH = Math.max(80, Math.ceil(H / 3));
    off.width = OW; off.height = OH; var oc = off.getContext('2d');
    return {
      rgb: '150,255,210',
      frame: function (t, dt) {
        c.clearRect(0, 0, W, H);
        var k = Math.min(1, t / 2);
        stars.forEach(function (s) {
          var a = 0.35 + 0.65 * Math.abs(Math.sin(t * s.sp + s.ph));
          c.fillStyle = 'rgba(255,255,255,' + a + ')';
          if (s.big) star4(c, s.x, s.y, s.r * 4); else { c.beginPath(); c.arc(s.x, s.y, s.r, 0, TAU); c.fill(); }
        });
        oc.clearRect(0, 0, OW, OH); oc.globalCompositeOperation = 'lighter';
        curtains.forEach(function (cu) {
          for (var x = 0; x < OW; x++) {
            var u = x / OW * 6.0;
            var n = Math.sin(u * 1.3 + t * 0.35 + cu.ph) * 0.55 + Math.sin(u * 3.1 - t * 0.6 + cu.ph) * 0.3 + Math.sin(u * 5.0 + t * 1.1) * 0.15;
            var bottom = OH * (cu.base + cu.amp * n);
            var h = OH * (0.2 + 0.18 * (0.5 + 0.5 * Math.sin(u * 2.2 + t * 0.5 + cu.ph * 1.5)));
            var fold = 0.5 + 0.5 * Math.sin(u * 4.2 + t * 0.9 + cu.ph * 2);
            oc.globalAlpha = cu.alpha * k * (0.35 + 0.65 * fold * fold);
            oc.drawImage(cu.img, 0, 0, 1, 256, x, bottom - h, 1.6, h);
          }
        });
        c.save(); c.globalCompositeOperation = 'lighter';
        c.imageSmoothingEnabled = true; c.drawImage(off, 0, 0, W, H);
        // the orb's light drifts up into the sky
        c.globalAlpha = 1;
        motes.forEach(function (m) {
          m.age += dt; if (m.age > m.life) return;
          m.x += (m.vx + Math.sin(t * 2 + m.y * 0.02) * 15 * S) * dt; m.y += m.vy * dt; m.vy *= Math.exp(-0.3 * dt);
          var a = 1 - m.age / m.life, g = c.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r * 5);
          g.addColorStop(0, 'rgba(220,255,240,' + a + ')'); g.addColorStop(1, 'rgba(120,255,200,0)');
          c.fillStyle = g; c.beginPath(); c.arc(m.x, m.y, m.r * 5, 0, TAU); c.fill();
        });
        // shooting stars
        if (t > nextShoot) {
          shooting.push({ x: rnd(0.05, 0.6) * W, y: rnd(0.03, 0.25) * H, vx: rnd(380, 560) * S, vy: rnd(120, 220) * S, age: 0 });
          nextShoot = t + rnd(2.2, 4.5);
        }
        shooting = shooting.filter(function (s) { return s.age < 0.9; });
        shooting.forEach(function (s) {
          s.age += dt; s.x += s.vx * dt; s.y += s.vy * dt;
          var a = Math.sin(Math.PI * s.age / 0.9), len = 0.16;
          var g = c.createLinearGradient(s.x, s.y, s.x - s.vx * len, s.y - s.vy * len);
          g.addColorStop(0, 'rgba(255,255,255,' + a + ')'); g.addColorStop(1, 'rgba(180,230,255,0)');
          c.strokeStyle = g; c.lineWidth = 2 * S; c.beginPath(); c.moveTo(s.x, s.y); c.lineTo(s.x - s.vx * len, s.y - s.vy * len); c.stroke();
        });
        c.restore();
        ridges.forEach(function (r) {
          c.fillStyle = r.col; c.beginPath(); c.moveTo(0, H);
          r.pts.forEach(function (p) { c.lineTo(p[0], p[1]); }); c.lineTo(W, H); c.closePath(); c.fill();
        });
      }
    };
  }

  // ── Fireworks: rockets, five kinds of bursts, sky flashes and a finale ──
  function fireworksScene(c, W, H, S, O) {
    var COLS = ['#ff5e7e', '#ffd86b', '#7fd8ff', '#b98bff', '#7dffb2', '#ff9f5a', '#ffffff'];
    var rockets = [], sparks = [], flashes = [];
    // a strong opening, a steady middle, a finale, then a calm repeat
    var schedule = [0.05, 0.45, 0.85, 1.3, 1.8, 2.3, 2.9, 3.6, 4.3, 5.0, 5.15, 5.3, 5.5, 5.7];
    var types = ['peony', 'ring', 'willow', 'peony', 'heart', 'crackle', 'ring', 'willow', 'peony', 'crackle', 'peony', 'ring', 'willow', 'heart'];
    var si = 0, nextRandom = 7;
    function launch(x, type, fromOrb) {
      var ty = rnd(0.16, 0.36) * H;
      var y0 = fromOrb ? O.y : H + 10;
      var vy = -Math.sqrt(2 * 520 * S * Math.max(40, y0 - ty));
      rockets.push({ x: x, y: y0, vx: rnd(-30, 30) * S, vy: vy, type: type, col: pick(COLS) });
    }
    function spark(x, y, vx, vy, col, life, opt) {
      sparks.push({ x: x, y: y, vx: vx, vy: vy, col: col, life: life, L: life, size: (opt.size || 2) * Math.max(0.8, S),
        drag: opt.drag || 1.3, g: (opt.g || 90) * S, crackle: !!opt.crackle, twinkle: !!opt.twinkle, tail: opt.tail || 0.07 });
    }
    function explode(r) {
      var n, i, a, sp, col = r.col, P = 360 * S;
      flashes.push({ x: r.x, y: r.y, age: 0, col: col });
      if (r.type === 'heart') r.x = Math.max(W * 0.3, Math.min(W * 0.7, r.x)); // keep the heart whole
      if (r.type === 'ring') {
        n = Math.round(56 * S + 24);
        for (i = 0; i < n; i++) { a = i / n * TAU; spark(r.x, r.y, Math.cos(a) * P, Math.sin(a) * P, col, rnd(1.3, 1.6), {}); }
        var col2 = pick(COLS);
        for (i = 0; i < n / 2; i++) { a = i / (n / 2) * TAU; spark(r.x, r.y, Math.cos(a) * P * 0.5, Math.sin(a) * P * 0.5, col2, rnd(1.2, 1.5), {}); }
      } else if (r.type === 'willow') {
        n = Math.round(70 * S + 30);
        for (i = 0; i < n; i++) { a = rnd(0, TAU); sp = Math.sqrt(Math.random()) * P * 0.9; spark(r.x, r.y, Math.cos(a) * sp, Math.sin(a) * sp, '#ffd28a', rnd(2.4, 3.2), { drag: 2.2, g: 55, size: 1.7, twinkle: true, tail: 0.22 }); }
      } else if (r.type === 'heart') {
        n = Math.round(70 * S + 30);
        for (i = 0; i < n; i++) {
          a = i / n * TAU;
          var hx = 16 * Math.pow(Math.sin(a), 3), hy = -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a));
          spark(r.x, r.y, hx * 16 * S, hy * 16 * S, i % 3 ? '#ff6b9a' : '#ffd1e0', rnd(1.7, 2.0), { drag: 1.4, g: 28 });
        }
      } else {
        n = Math.round(100 * S + 40);
        var outer = pick(COLS);
        for (i = 0; i < n; i++) {
          a = rnd(0, TAU); sp = Math.sqrt(Math.random()) * P;
          var cc = r.type === 'crackle' ? '#fff3c4' : (sp > P * 0.6 ? outer : col);
          spark(r.x, r.y, Math.cos(a) * sp, Math.sin(a) * sp, cc, rnd(1.5, 2.1), { crackle: r.type === 'crackle', drag: 1.15, tail: 0.09 });
        }
      }
    }
    return {
      rgb: '255,230,160',
      frame: function (t, dt) {
        c.clearRect(0, 0, W, H);
        while (si < schedule.length && t >= schedule[si]) { launch(si === 0 ? O.x : rnd(0.22, 0.78) * W, types[si], si === 0); si++; }
        if (t > nextRandom) { launch(rnd(0.22, 0.78) * W, pick(['peony', 'ring', 'willow', 'crackle', 'heart']), false); nextRandom = t + rnd(0.7, 1.3); }
        c.save(); c.globalCompositeOperation = 'lighter';
        // sky flashes
        flashes = flashes.filter(function (f) { f.age += dt; return f.age < 0.45; });
        flashes.forEach(function (f) {
          var a = 0.22 * (1 - f.age / 0.45), g = c.createRadialGradient(f.x, f.y, 0, f.x, f.y, 200 * S);
          g.addColorStop(0, 'rgba(255,240,220,' + a + ')'); g.addColorStop(1, 'rgba(255,240,220,0)');
          c.fillStyle = g; c.fillRect(f.x - 240 * S, f.y - 240 * S, 480 * S, 480 * S);
        });
        // rockets climb with a spark trail, then burst at the top
        rockets = rockets.filter(function (r) {
          r.vy += 520 * S * dt; r.x += r.vx * dt; r.y += r.vy * dt;
          spark(r.x, r.y, rnd(-20, 20) * S, rnd(20, 60) * S, '#ffcf8a', rnd(0.3, 0.6), { size: 1.3, g: 40, tail: 0.04 });
          c.fillStyle = '#fff'; c.beginPath(); c.arc(r.x, r.y, 2.2 * S, 0, TAU); c.fill();
          if (r.vy >= -20 * S) { explode(r); return false; }
          return true;
        });
        var born = [];
        sparks = sparks.filter(function (p) {
          p.life -= dt; if (p.life <= 0) return false;
          var drag = Math.exp(-p.drag * dt);
          p.vx *= drag; p.vy = p.vy * drag + p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
          if (p.crackle && p.life < p.L * 0.45) {
            for (var j = 0; j < 3; j++) born.push([p.x, p.y, rnd(-70, 70) * S, rnd(-70, 70) * S]);
            return false;
          }
          var a = Math.min(1, p.life / (p.L * 0.6));
          if (p.twinkle) a *= 0.55 + 0.45 * Math.sin(t * 30 + p.x);
          // a motion streak behind each spark, with a soft glow around it
          var tx = p.x - p.vx * p.tail, ty = p.y - p.vy * p.tail;
          c.strokeStyle = p.col; c.lineCap = 'round';
          c.globalAlpha = a * 0.22; c.lineWidth = p.size * 3.2; c.beginPath(); c.moveTo(tx, ty); c.lineTo(p.x, p.y); c.stroke();
          c.globalAlpha = a; c.lineWidth = p.size; c.beginPath(); c.moveTo(tx, ty); c.lineTo(p.x, p.y); c.stroke();
          return true;
        });
        born.forEach(function (b) { spark(b[0], b[1], b[2], b[3], '#ffffff', rnd(0.25, 0.45), { size: 1.2, drag: 3, g: 40 }); });
        if (sparks.length > 2600) sparks = sparks.slice(-2600);
        c.restore();
      }
    };
  }

  var SCENES = { bloom: bloomScene, aurora: auroraScene, fireworks: fireworksScene };

  function startFx(canvas, kind, opts) {
    opts = opts || {};
    if (!canvas || !SCENES[kind]) return function () {};
    var reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var W = canvas.clientWidth || opts.width || window.innerWidth;
    var H = canvas.clientHeight || opts.height || window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    var c = canvas.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    var S = Math.max(0.35, Math.min(1.4, Math.min(W, H) / 420));
    var O = { x: W * (opts.origin ? opts.origin.x : 0.5), y: H * (opts.origin ? opts.origin.y : 0.44) };
    var scene = SCENES[kind](c, W, H, S, O), t = 0;
    function step(dt) { t += dt; scene.frame(t, dt); drawIntro(c, t, O, W, H, S, scene.rgb); }
    // Still frame (thumbnails), or reduced motion: run quietly to a nice moment, draw once.
    if (opts.still || reduced) {
      var until = opts.still || 2.2;
      while (t < until) step(1 / 30);
      return function () { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, canvas.width, canvas.height); };
    }
    var stopped = false, raf = 0, last = 0;
    function tick(ts) {
      if (stopped) return;
      step(last ? Math.min(0.05, (ts - last) / 1000) : 0.016); last = ts;
      raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
    return function stop() {
      stopped = true; cancelAnimationFrame(raf);
      c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, canvas.width, canvas.height);
    };
  }

  // ── preview pieces ──
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  // A small mock of the app's home screen in a theme's colors.
  function themeMock(id, size) {
    var t = theme(id), phone = el('div', 'lk-phone' + (size === 'small' ? ' small' : ''));
    applyTheme(t.id, phone);
    phone.setAttribute('aria-hidden', 'true');
    phone.innerHTML =
      '<div class="lk-nav"><span class="lk-dot"></span>Cyro<span class="lk-av">M</span></div>' +
      '<div class="lk-eyebrow">WELCOME, MAYA</div>' +
      '<div class="lk-h">What will you seal today?</div>' +
      '<div class="lk-btn lk-primary">✨ Let Cy guide you</div>' +
      '<div class="lk-btn">🔒 Seal a new capsule</div>' +
      '<div class="lk-card"><div class="lk-chip">JAN 1, 2028</div><div class="lk-ct">Letter to future me</div><div class="lk-cm">🔒 Sealed · 377 days away</div></div>';
    return phone;
  }

  // A looping mini version of the opening: frozen orb → crack → the animation plays.
  // Returns { el, stop }. With {still:true} it shows the opened frame without moving.
  function animStage(id, opts) {
    var a = anim(id), stage = el('div', 'lk-stage' + (opts && opts.small ? ' small' : ''));
    stage.setAttribute('aria-hidden', 'true');
    stage.innerHTML = '<div class="lk-cold"></div><div class="lk-warm"></div><canvas class="lk-fx"></canvas>' +
      '<div class="lk-orb"><span class="lk-shine"></span></div><div class="lk-letter"><b></b><span>Opened today · promise kept</span></div>';
    stage.querySelector('.lk-warm').style.background = a.warm;
    stage.querySelector('.lk-letter b').textContent = a.icon + ' Dear future me,';
    if (opts && opts.still) {
      stage.classList.add('open', 'still');
      // draw a real frame of the animation once the thumbnail is on the page
      setTimeout(function () { startFx(stage.querySelector('.lk-fx'), a.id, { still: a.id === 'fireworks' ? 2.7 : 2.4, origin: { x: 0.5, y: 0.42 } }); }, 30);
      return { el: stage, stop: function () {} };
    }
    var timers = [], stopFxFn = function () {}, alive = true;
    function cycle() {
      if (!alive) return;
      stopFxFn(); stage.classList.remove('open', 'crack');
      void stage.offsetWidth; stage.classList.add('charge');
      timers.push(setTimeout(function () { stage.classList.add('crack'); }, 1300));
      timers.push(setTimeout(function () {
        stage.classList.remove('charge'); stage.classList.add('open');
        stopFxFn = startFx(stage.querySelector('.lk-fx'), a.id, { origin: { x: 0.5, y: 0.42 } });
      }, 1600));
      timers.push(setTimeout(cycle, 8600));
    }
    // start once it is in the document (canvas needs a size)
    timers.push(setTimeout(cycle, 60));
    return { el: stage, stop: function () { alive = false; timers.forEach(clearTimeout); stopFxFn(); } };
  }

  /*
   * Preview dialog for one shop item.
   * opts: { type: 'theme'|'animation', id,
   *         state(): { owned, inUse, price }   // re-read after every action
   *         onBuy(): Promise, onUse(): void, extra: [{ label, fn }] }
   */
  function openPreview(opts) {
    var item = opts.type === 'theme' ? theme(opts.id) : anim(opts.id);
    var prev = document.activeElement, stopStage = function () {};
    var back = el('div', 'lk-backdrop'), box = el('div', 'lk-dialog');
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'lk-title');
    box.innerHTML = '<button type="button" class="lk-x" aria-label="Close preview">✕</button>' +
      '<div class="lk-kind"></div><h2 id="lk-title"></h2><div class="lk-view"></div><p class="lk-blurb"></p>' +
      '<div class="lk-actions"></div><div class="lk-msg" role="status"></div>';
    box.querySelector('.lk-kind').textContent = opts.type === 'theme' ? 'App theme · preview' : 'Opening animation · preview';
    box.querySelector('#lk-title').textContent = item.icon + ' ' + item.name;
    box.querySelector('.lk-blurb').textContent = item.blurb;
    back.appendChild(box); document.body.appendChild(back);
    var view = box.querySelector('.lk-view');
    if (opts.type === 'theme') view.appendChild(themeMock(item.id));
    else { var s = animStage(item.id); view.appendChild(s.el); stopStage = s.stop; }

    function render() {
      var st = opts.state(), row = box.querySelector('.lk-actions');
      row.textContent = '';
      var main = el('button', 'lk-btn-main');
      main.type = 'button';
      if (st.inUse) {
        main.textContent = opts.type === 'theme' ? '✓ Your app theme' : '✓ Your default animation';
        main.disabled = true;
      } else if (st.owned) {
        main.textContent = opts.type === 'theme' ? 'Use this theme' : 'Make it my default';
        main.onclick = function () { opts.onUse(); render(); box.querySelector('.lk-msg').textContent = item.name + ' is now ' + (opts.type === 'theme' ? 'your app theme.' : 'your default opening animation.'); };
      } else {
        main.textContent = 'Buy · ' + st.price;
        main.onclick = function () {
          opts.onBuy().then(function () {
            render();
            box.querySelector('.lk-msg').textContent = 'Bought. ' + item.name + ' is now ' + (opts.type === 'theme' ? 'your app theme.' : 'your default opening animation.');
          }, function () {});
        };
      }
      row.appendChild(main);
      (opts.extra || []).forEach(function (x) {
        var b = el('button', 'lk-btn-ghost', x.label); b.type = 'button';
        b.onclick = function () { close(); x.fn(); };
        row.appendChild(b);
      });
    }
    function onKey(e) { if (e.key === 'Escape' && !document.querySelector('.co-backdrop')) close(); }
    function close() {
      stopStage(); back.remove(); document.removeEventListener('keydown', onKey);
      if (!document.querySelector('.co-backdrop')) document.body.style.overflow = '';
      if (prev && prev.focus) prev.focus();
    }
    box.querySelector('.lk-x').onclick = close;
    back.addEventListener('click', function (e) { if (e.target === back) close(); });
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    render();
    box.querySelector('.lk-x').focus();
    return close;
  }

  window.CyroLooks = {
    THEMES: THEMES, ANIMS: ANIMS, theme: theme, anim: anim,
    getChoice: getChoice, setChoice: setChoice, applyTheme: applyTheme,
    startFx: startFx, themeMock: themeMock, animStage: animStage, openPreview: openPreview
  };
})();
