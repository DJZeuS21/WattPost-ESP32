/* Pulse view. All rendering uses the existing Dashboard telemetry stream.
 * No simulated readings, network calls or persistent writes to the ESP. */
(function (global) {
  'use strict';

  const key = 'wattpost.dashboard.design';
  const tr = (name) => global.WattPostI18n.t(name);
  let choice = 'pulse';
  try {
    if (global.localStorage.getItem(key) === 'classic') choice = 'classic';
  } catch (_) {
    /* Storage disabled. Keep this tab's choice. */
  }

  // The device header and Cloud account live on separate pages.
  function applyChoice(value, save = false) {
    choice = value === 'classic' ? 'classic' : 'pulse';
    if (save) {
      try {
        global.localStorage.setItem(key, choice);
      } catch (_) { /* Keep the choice in this tab. */ }
    }
    const select = document.getElementById('panel-design');
    if (select) select.value = choice;
    const radio = document.querySelector('#panel-switch input[value="' + choice + '"]');
    if (radio) radio.checked = true;
    if (global.app?.tab === 'dashboard') global.app._setTab('dashboard', false);
  }

  function bindSwitch(host) {
    if (!host) return;
    for (const input of host.querySelectorAll('input')) {
      input.checked = input.value === choice;
      input.addEventListener('change', () => applyChoice(input.value, true));
    }
  }

  function bind(host) {
    if (!host || host.childElementCount) return;
    const label = document.createElement('label');
    label.htmlFor = 'panel-design';
    label.textContent = tr('dashboard.style');
    const hint = document.createElement('small');
    hint.textContent = tr('dashboard.browser');
    label.append(hint);
    const select = document.createElement('select');
    select.id = label.htmlFor;
    select.add(new Option('Pulse', 'pulse'));
    select.add(new Option('Classic', 'classic'));
    select.value = choice;
    select.addEventListener('change', () => applyChoice(select.value, true));
    host.append(label, select);
    host.hidden = false;
  }

  global.addEventListener('storage', (event) => {
    if (event.key !== key && event.key !== null) return;
    applyChoice(event.newValue);
  });
  global.WattPostPanel = {
    bind,
    bindSwitch,
    get design() {
      return choice;
    },
    create,
  };

  function create(root) {
    const $ = (selector) => root.querySelector(selector);
    const stage = $('.wp-focus'),
      readout = $('.wp-copy'),
      vessel = $('.wp-battery');
    const wire = $('.wp-cable'),
      fluid = $('.wp-water'),
      graph = $('#wp-power-plot');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const state = { dir: 0, w: 0, soc: 0, paused: reduced.matches };
    let known = false;
    const tau = Math.PI * 2;
    const clamp = (n, a = 0, b = 1) => Math.max(a, Math.min(n, b));
    const tint = {
      1: { h: '110,246,77', light: '#e7ffac', lip: '#b7ff4e', mid: '#83dc42', deep: '#43952d' },
      '-1': { h: '168,139,255', light: '#f9eaff', lip: '#d0afff', mid: '#a689f8', deep: '#6d4cca' },
      0: { h: '135,157,175', light: '#eff9ff', lip: '#becdd8', mid: '#90a0b2', deep: '#5c7289' },
    };
    let time = 0,
      wave = 0,
      pulseAge = 1.7,
      age = 4,
      speed = 0.32,
      level = state.soc / 100,
      levelV = 0;
    let frame = 0,
      last = 0,
      visible = true,
      animationDone = false,
      inlet = 0,
      flowEnd = 0;
    let cable, liquid, plot;
    const pulseCount = 3, sweepSeconds = 2.4;
    let stream = 0, distance = 0, elapsed = 0, drain = 0, stopping = false;
    const bubbles = [];
    const digits = $('.wp-level');
    const ink = digits.cloneNode(true);
    ink.classList.add('wp-submerged');
    ink.setAttribute('aria-hidden', 'true');
    fluid.after(ink);
    const surfaceY = new Float32Array(17);
    let lastMask = '';
    let liquidTint = tint[0];
    let previousTint = null;
    let viaTeal = false;
    const transitionTint = { lip: '#72ffe0', mid: '#39cbd4', deep: '#206eab' };
    function surface(el) {
      const box = el.getBoundingClientRect();
      const ratio = clamp(window.devicePixelRatio || 1, 1.5, 2.25);
      el.width = Math.max(1, Math.round(box.width * ratio));
      el.height = Math.max(1, Math.round(box.height * ratio));
      const ctx = el.getContext('2d');
      ctx.setTransform(el.width / box.width, 0, 0, el.height / box.height, 0, 0);
      return { ctx, w: box.width, h: box.height, x: box.left, y: box.top };
    }
    function addBubble() {
      if (bubbles.length >= 26) return;
      const s = Math.random();
      bubbles.push({
        x: 0.045 + Math.random() * 0.21,
        y: 1 - Math.min(level * 0.35, 0.04 + Math.random() * 0.14),
        vx: 0.21 + Math.random() * 1.16,
        drift: Math.random() * tau,
        radius: 0.007 + 0.016 * s * s,
        vel: 0.106 + 0.118 * s,
        life: 0,
      });
    }
    function ignite() {
      pulseAge = 0;
      if (state.dir > 0 && level > 0.055 && level < 0.997) {
        addBubble();
        addBubble();
        if (speed > 0.43) addBubble();
      }
    }
    function launch(settled = false) {
      stream = state.dir;
      wire.classList.remove('wp-reversing');
      stopping = false;
      elapsed = drain = 0;
      distance = settled && stream ? 1.15 : 0;
      pulseAge = 3;
    }
    function advanceStream(dt) {
      if (!stream) return;
      if (stopping) {
        const previous = drain;
        elapsed += dt;
        const p = clamp(elapsed / 0.95);
        drain = p * (0.4 + p * (2.2 - 1.6 * p));
        distance += drain - previous;
        if (p === 1) launch();
        return;
      }
      const before = distance;
      if (distance < 1) {
        // First trip: accelerate for the first fifth, then coast to the destination.
        elapsed += dt;
        const p = clamp(elapsed / sweepSeconds);
        distance = (p < 0.2 ? 2.5 * p * p : p - 0.1) / 0.9;
      } else {
        distance += dt * speed;
      }
      const crossed = Math.floor(distance * pulseCount) > Math.floor(before * pulseCount);
      const atBattery = stream > 0 ? distance >= 1 && crossed : before === 0 || crossed;
      if (atBattery) ignite();
    }
    function advance(dt) {
      time += dt;
      age += dt;
      pulseAge += dt;
      const rate = Math.sqrt(clamp(state.w / 3000));
      speed += (0.215 + rate * 0.45 - speed) * (1 - Math.exp(-dt * 4.8));
      const active = state.dir !== 0;
      const fade = active ? 1 : Math.exp(-age * 3.8);
      wave += dt * fade * (1.2 + rate * 1.5);
      advanceStream(dt);
      const target = state.soc / 100;
      if (Math.abs(target - level) + Math.abs(levelV) > 0.0002) {
        levelV += (84 * (target - level) - 16.5 * levelV) * dt;
        level = clamp(level + levelV * dt);
      } else {
        level = target;
        levelV = 0;
      }
      for (let i = bubbles.length - 1; i >= 0; i--) {
        const b = bubbles[i];
        b.life += dt * 4;
        b.vx *= Math.exp(-dt * 2.3);
        b.x += dt * (b.vx + 0.016 * Math.sin(time * 1.8 + b.drift));
        b.y -= dt * (b.vel * (0.78 + speed) + 0.15 * Math.exp(-b.life * 1.3));
        if (b.y < 1 - level - 0.025 || b.x > 1.03 || (state.dir !== 1 && age > 0.4)) bubbles.splice(i, 1);
      }
    }
    function gradient(ctx, x, y, u, v, stops) {
      const g = ctx.createLinearGradient(x, y, u, v);
      for (let i = 0; i < stops.length; i += 2) g.addColorStop(stops[i], stops[i + 1]);
      return g;
    }
    const sprites = {};
    for (const key of ['1', '-1', '0']) {
      const sprite = document.createElement('canvas');
      sprite.width = sprite.height = 96;
      const c = sprite.getContext('2d'),
        g = c.createRadialGradient(48, 48, 0, 48, 48, 48);
      const hue = tint[key].h;
      g.addColorStop(0, 'rgba(' + hue + ',1)');
      g.addColorStop(0.13, 'rgba(' + hue + ',.71)');
      g.addColorStop(0.33, 'rgba(' + hue + ',.32)');
      g.addColorStop(0.62, 'rgba(' + hue + ',.095)');
      g.addColorStop(1, 'rgba(' + hue + ',0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 96, 96);
      sprites[key] = sprite;
    }
    function bloom(c, x, y, r, alpha, dir = state.dir) {
      c.globalAlpha = clamp(alpha);
      c.drawImage(sprites[dir], x - r, y - r, 2 * r, 2 * r);
      c.globalAlpha = 1;
    }
    function disk(c, x, y, r, col) {
      c.beginPath();
      c.arc(x, y, r, 0, tau);
      c.fillStyle = col;
      c.fill();
    }
    function yOf(u) {
      return (
        cable.h *
        (0.568 -
          0.095 * Math.sin(u * 6.98 - 0.49) -
          0.026 * u +
          0.014 * Math.sin(u * 8 + wave * 1.52) * Math.sin(u * Math.PI))
      );
    }
    function drawWire() {
      const { ctx: c, w, h } = cable;
      const start = w * 0.065, span = flowEnd - start;
      const z = clamp(h / 117, 0.81, 1.48);
      const at = (u) => start + span * u;
      const fromSource = (p) => stream > 0 ? p : 1 - p;
      function trace(from, to) {
        c.beginPath();
        const steps = Math.ceil(Math.abs(to - from) * 88) || 1;
        for (let i = 0; i <= steps; i++) {
          const u = from + (to - from) * (i / steps);
          c.lineTo(at(u), yOf(u));
        }
      }
      c.clearRect(0, 0, w, h);
      c.save();
      c.lineCap = 'round';
      trace(0, 1);
      c.strokeStyle = gradient(c, start, 0, flowEnd, 0, [0, '#879daf00', 1, '#879daf4a']);
      c.lineWidth = z * 1.2;
      c.stroke();
      if (stream && distance > 0) {
        const color = tint[stream];
        const front = Math.min(distance, 1);
        const opacity = clamp((front - drain) * 9) * (1 - drain * drain);
        const a = fromSource(drain), b = fromSource(front);
        const haze = 'rgba(' + color.h + ',0)';
        trace(a, b);
        c.strokeStyle = gradient(c, at(a), 0, at(b), 0, [
          0, drain || stream > 0 ? haze : color.light,
          0.28, 'rgba(' + color.h + ',.68)',
          0.72, 'rgb(' + color.h + ')',
          1, stream < 0 && distance >= 1 ? haze : color.light,
        ]);
        c.globalAlpha = opacity * 0.12;
        c.lineWidth = z * 7;
        c.stroke();
        c.globalAlpha = opacity * 0.9;
        c.lineWidth = z * 1.6;
        c.stroke();
        c.globalCompositeOperation = 'lighter';
        const flare = stopping ? 0 : Math.exp(-pulseAge * 6.5);
        const contact = opacity * clamp((stream > 0 ? front - 0.96 : 0.08 - drain) * 18);
        if (contact) {
          bloom(c, flowEnd, yOf(1), 33 * z, contact * (0.23 + 0.74 * flare), stream);
          bloom(c, flowEnd - 3 * z, yOf(1), 9 * z, contact * (0.44 + 0.48 * flare), stream);
        }
        // Spacing is measured from the source. No particle exists before it enters.
        for (let i = 0; i < pulseCount; i++) {
          const p = (i + (distance * pulseCount) % 1) / pulseCount;
          if (p > front + 1e-6 || p <= drain) continue;
          const u = fromSource(p), x = at(u), y = yOf(u);
          const f = opacity * clamp(22 * (p - drain)) * clamp((1 - p) * (stream > 0 ? 42 : 10));
          const tail = fromSource(Math.max(drain, p - 0.14));
          trace(tail, u);
          c.strokeStyle = gradient(c, x, y, at(tail), yOf(tail), [
            0, color.light, 0.25, 'rgba(' + color.h + ',.72)', 1, haze,
          ]);
          c.globalAlpha = f;
          c.lineWidth = z * 2.1;
          c.stroke();
          bloom(c, x, y, 20 * z, 0.56 * f, stream);
          bloom(c, x, y, 8 * z, 0.95 * f, stream);
          c.globalAlpha = f;
          disk(c, x, y, 2.1 * z, '#f8fff9');
          for (let k = 1; k <= 3; k++) {
            const trail = fromSource(Math.max(drain, p - k * 0.013));
            c.globalAlpha = f * (0.58 - k * 0.12);
            disk(c, at(trail), yOf(trail) + z * Math.sin(time * 5 + k) * k,
              z * (1.1 - k * 0.16), color.light);
          }
        }
      }
      c.restore();
    }
    function drawLiquid() {
      const { ctx: c, w, h } = liquid,
        dir = state.dir,
        color = liquidTint;
      const top = h * (1 - level),
        full = level > 0.996,
        dry = level < 0.004;
      const fade = (dir ? 1 : Math.exp(-age * 3.4)) * clamp(Math.min(level, 1 - level) * 15);
      const swell = h * 0.0145 * fade * (0.68 + speed + 0.52 * Math.exp(-age * 4));
      const strength = Math.exp(-pulseAge * 4) * fade;
      c.clearRect(0, 0, w, h);
      if (dry) return;
      function line(layer, trace = false) {
        c.beginPath();
        for (let j = 0; j <= 64; j++) {
          const t = j / 64,
            v = t * 4.9;
          const peak = pulseAge - t * 0.42;
          const ripple = peak < 0 ? 0 : Math.sin(peak * 17) * Math.exp(-peak * 5 - 1.5 * t);
          const sw =
            layer === 0
              ? Math.sin(v - wave * 0.86 + 0.6) * 0.8
              : Math.sin(v + wave * 1.07) + 0.37 * Math.cos(v * 1.66 - wave * 0.81) - dir * 1.23 * ripple;
          const meniscus = 1.25 * (Math.pow(t, 12) + Math.pow(1 - t, 12)) * fade;
          const y = full ? -1 : top + sw * swell - meniscus;
          c.lineTo(t * w, y);
          if (trace && j % 4 === 0) surfaceY[j / 4] = y;
        }
      }
      line(0);
      c.lineTo(w, h);
      c.lineTo(0, h);
      c.closePath();
      c.fillStyle = color.glow || 'rgba(' + color.h + ',.48)';
      c.fill();
      line(1, true);
      c.lineTo(w, h);
      c.lineTo(0, h);
      c.closePath();
      const fill = (palette) =>
        gradient(c, 0, top, 0, h, [0, palette.lip, 0.26, palette.mid, 1, palette.deep]);
      // Cross green and violet via teal. Both fills follow the same live wave.
      const progress = age / (viaTeal ? 0.48 : 0.68);
      const firstHalf = viaTeal && progress < 0.5;
      c.fillStyle = fill(firstHalf ? transitionTint : color);
      c.fill();
      if (previousTint && progress < 1) {
        const t = 0.5 - 0.5 * Math.cos(Math.PI * progress);
        c.globalAlpha = viaTeal ? (firstHalf ? 1 : 2) - 2 * t : 1 - t;
        c.fillStyle = fill(viaTeal && !firstHalf ? transitionTint : previousTint);
        c.fill();
        c.globalAlpha = 1;
      }
      c.save();
      c.clip();
      c.fillStyle = gradient(c, 0, 0, w, 0, [
        0,
        '#0a390820',
        0.1,
        '#ffffff08',
        0.34,
        '#ffffff03',
        0.68,
        '#1617190b',
        0.98,
        '#11172129',
      ]);
      c.fillRect(0, 0, w, h);
      c.globalCompositeOperation = 'screen';
      bloom(c, w * 0.3, top + h * 0.13, w * 1.02, 0.25);
      bloom(c, 1, inlet, w * 0.5, 0.2 + strength * 0.85);
      if (dir && strength > 0.013) {
        c.lineWidth = 1.3;
        c.strokeStyle = color.light;
        c.globalAlpha = 0.48 * strength;
        c.beginPath();
        c.arc(0, inlet, w * (0.02 + pulseAge * 0.94), 0, tau);
        c.stroke();
        c.globalAlpha = 1;
      }
      if (dir && level > 0.1) {
        const k = clamp(pulseAge * 2.2);
        const travel = dir > 0 ? k : 1 - k;
        const px = 0.05 * w + travel * travel * 0.2 * w,
          py = inlet + (top - inlet) * travel;
        bloom(c, px, py, w * 0.4, 0.46 * Math.sin(k * Math.PI));
      }
      if (bubbles.length) {
        c.strokeStyle = '#f8ffea';
        for (const b of bubbles) {
          const x = clamp(b.x + 0.014 * Math.sin(time * 3 + b.drift), 0.015, 0.985) * w,
            y = b.y * h;
          const r = Math.max(0.62, b.radius * w);
          const a = clamp(b.life) * clamp((y - top) / (h * 0.07)) * (dir === 1 ? 1 : clamp(1 - age / 0.4));
          c.globalAlpha = a * 0.95;
          c.lineWidth = clamp(r * 0.38, 0.63, 1.25);
          c.beginPath();
          c.arc(x, y, r, 0, tau);
          c.stroke();
          disk(c, x - r * 0.43, y - r * 0.58, r * 0.33, '#fff');
          c.globalAlpha = a * 0.25;
          disk(c, x + r * 0.18, y + r * 0.32, r * 0.6, color.light);
        }
      }
      if (dir < 0 && stream < 0 && !stopping) {
        for (let i = 0; i < 12; i++) {
          const u = (wave * 0.218 + i * 0.618) % 1;
          const x = w * ((i % 5) * 0.145 + 0.21) * (1 - u) + 0.04 * w * Math.sin(u * 4 + i);
          const y =
            (top + (h - top) * 0.07) * (1 - u) +
            u * inlet +
            Math.sin(Math.PI * u) * Math.sin(i * 6) * h * 0.18;
          c.globalAlpha = 0.78 * Math.sin(Math.PI * u) * clamp(distance * 3);
          disk(c, x, y, 0.7 + w * (i % 3) * 0.0027, color.light);
        }
      }
      c.restore();
      if (!full) {
        line(1);
        c.lineWidth = Math.max(1, 0.009 * h);
        c.strokeStyle = gradient(c, 0, 0, w, 0, [
          0,
          color.mid,
          0.16,
          color.light,
          0.46,
          color.lip,
          0.84,
          color.light,
          1,
          color.mid,
        ]);
        c.stroke();
        c.beginPath();
        for (let j = 0; j <= 48; j++) {
          const t = j / 48;
          c.lineTo(t * w, top + fade * h * 0.018 - Math.sin(t * 5.7 - wave * 0.8) * swell * 0.76);
        }
        c.lineWidth = Math.max(0.8, h * 0.0065);
        c.strokeStyle = gradient(c, 0, 0, w, 0, [
          0,
          '#fff0',
          0.18,
          '#fffffff5',
          0.52,
          '#ffffff57',
          0.85,
          '#ffffffb0',
          1,
          '#fff0',
        ]);
        c.stroke();
        c.save();
        c.globalCompositeOperation = 'screen';
        bloom(c, w * (0.48 + 0.35 * Math.sin(wave * 0.8)), top, w * 0.21, 0.27);
        c.restore();
      }
    }
    function paint() {
      if (!liquid || !liquid.w || !cable.w) return;
      drawWire();
      drawLiquid();
      // The light digits sit behind the water. Only the dark ink follows the front wave.
      let mask = level > 0.5 ? 'none' : 'inset(100%)';
      if (Math.abs(level - 0.5) < 0.23) {
        mask = 'polygon(0 100%';
        for (let i = 0; i < surfaceY.length; i++)
          mask += ', ' + i * 6.25 + '% ' + ((100 * surfaceY[i]) / liquid.h).toFixed(2) + '%';
        mask += ', 100% 100%)';
      }
      if (mask !== lastMask) {
        ink.style.clipPath = mask;
        lastMask = mask;
      }
    }
    function tick(t) {
      frame = 0;
      if (!visible || document.hidden || state.paused) return;
      const dt = last ? clamp((t - last) / 1000, 0, 0.05) : 0.016;
      last = t;
      advance(dt);
      paint();
      animationDone = !stream && age > 1.7 && Math.abs(level - state.soc / 100) < 0.001;
      if (!animationDone) frame = requestAnimationFrame(tick);
    }
    function run() {
      paint();
      if (state.paused || !visible || document.hidden || animationDone) {
        cancelAnimationFrame(frame);
        frame = last = 0;
      } else if (!frame) {
        last = 0;
        frame = requestAnimationFrame(tick);
      }
    }

    function measure() {
      if (!stage.clientWidth) return;
      cable = surface(wire);
      liquid = surface(fluid);
      plot = null;
      flowEnd = vessel.getBoundingClientRect().left - cable.x + 2;
      inlet = cable.y + yOf(1) - liquid.y;
      paint();
      plotHistory();
    }

    // Keep x proportional to actual sample times, including partial days and gaps.
    let samples = [],
      end = 0,
      hover = null;
    const day = 86400;
    function history(records, now) {
      end = now;
      samples = records.map((p) => ({
        t: p.t,
        power: p.chargePower == null || p.dischargePower == null ? null : p.chargePower - p.dischargePower,
      }));
      hover = null;
      graph.hidden = !samples.length;
      $('.wp-tip').hidden = true;
      plotHistory();
    }

    function plotHistory() {
      if (!samples.length) return;
      if (!plot) {
        if (!graph.clientWidth) return;
        plot = surface(graph);
      }
      const { ctx: c, w, h } = plot;
      const left = w < 410 ? 49 : 65,
        right = w - 20,
        mid = h / 2 - 10,
        amp = mid - 12;
      const peak = samples.reduce((value, p) => Math.max(value, Math.abs(p.power || 0)), 0);
      const step = peak > 1000 ? 500 : peak > 200 ? 100 : 20;
      const max = Math.max(step, Math.ceil(peak / step) * step);
      const x = (t) => right - ((end - t) * (right - left)) / day;
      const y = (p) => mid - (amp * p.power) / max;
      c.clearRect(0, 0, w, h);
      c.font = '500 ' + (w < 410 ? 11 : 12) + 'px system-ui,sans-serif';
      c.textAlign = 'right';
      c.textBaseline = 'middle';
      for (let i = -2; i <= 2; i++) {
        const height = mid + (amp * i) / 2;
        c.fillStyle = '#acb5c4';
        const n = (-i * max) / 2;
        c.fillText(String(n) + (i === -2 ? ' W' : ''), left - 6, height, left - 7);
        c.setLineDash(i === 0 ? [] : [2, 4]);
        c.lineWidth = 1;
        c.strokeStyle = i === 0 ? '#9ba7b6' : '#303944';
        c.beginPath();
        c.moveTo(left, height);
        c.lineTo(right, height);
        c.stroke();
      }
      c.setLineDash([]);
      c.textAlign = 'center';
      const ticks = w < 330 ? 3 : 4;
      for (let i = 0; i <= ticks; i++) {
        const t = end - day + (i * day) / ticks;
        const px = x(t);
        c.fillStyle = '#b5bfce';
        c.fillText(
          i === ticks ? tr('dashboard.now') : global.WattCharts.formatTimeShort(t * 1000),
          px,
          h - 7,
          40,
        );
      }
      const line = new Path2D(),
        area = new Path2D();
      let previous = null,
        closest = null;
      for (const p of samples) {
        if (p.power === null) {
          previous = null;
          continue;
        }
        if (
          hover !== null &&
          Math.abs(x(p.t) - hover) < Math.min(30, closest ? Math.abs(x(closest.t) - hover) : Infinity)
        )
          closest = p;
        if (previous && p.t - previous.t <= 1200) {
          line.lineTo(x(p.t), y(p));
          area.moveTo(x(previous.t), mid);
          area.lineTo(x(previous.t), y(previous));
          area.lineTo(x(p.t), y(p));
          area.lineTo(x(p.t), mid);
          area.closePath();
        } else {
          line.moveTo(x(p.t), y(p));
          disk(c, x(p.t), y(p), 1.7, p.power > 0 ? '#6bec64' : p.power < 0 ? '#aa96ff' : '#bbc8db');
        }
        previous = p;
      }
      for (const sign of [1, -1]) {
        const color = sign > 0 ? '#6bec64' : '#aa96ff';
        c.save();
        c.beginPath();
        c.rect(left - 1, mid, right - left + 2, -sign * (amp + 2));
        c.clip();
        c.fillStyle = gradient(c, 0, mid, 0, mid - sign * amp, [
          0,
          color + '19',
          0.68,
          color + '85',
          1,
          color + 'af',
        ]);
        c.fill(area);
        c.strokeStyle = color;
        c.lineWidth = w < 410 ? 1.8 : 2.15;
        c.lineJoin = 'round';
        c.stroke(line);
        c.restore();
      }
      const tip = $('.wp-tip');
      tip.hidden = !closest;
      if (closest) {
        const px = x(closest.t);
        c.strokeStyle = '#aebdcb77';
        c.lineWidth = 1;
        c.beginPath();
        c.moveTo(px, 12);
        c.lineTo(px, mid + amp);
        c.stroke();
        disk(c, px, y(closest), 4.6, '#101620');
        disk(c, px, y(closest), 3.25, closest.power > 0 ? '#6bec64' : '#aa96ff');
        tip.textContent =
          global.WattCharts.formatTimeShort(closest.t * 1000) +
          '  ·  ' +
          (closest.power > 0 ? '+' : '') +
          closest.power +
          ' W';
        tip.style.left = clamp(px - tip.offsetWidth / 2, 0, w - tip.offsetWidth) + 'px';
      }
    }
    function clearReadoutMotion() {
      $('.wp-previous')?.remove();
      readout.getAnimations().forEach(a => a.cancel());
    }
    function switchReadout() {
      clearReadoutMotion();
      const old = readout.cloneNode(true);
      old.classList.add('wp-previous');
      old.setAttribute('aria-hidden', 'true');
      readout.after(old);
      const leave = old.animate([{opacity: 1}, {opacity: 0, transform: 'translateY(-10px)'}],
        {duration: 175, easing: 'ease-in', fill: 'forwards'});
      leave.onfinish = () => old.remove();
      readout.animate([{opacity: 0, transform: 'translateY(12px)'}, {opacity: 1, transform: 'none'}],
        {delay: 135, duration: 345, easing: 'cubic-bezier(.18,.78,.26,1)', fill: 'backwards'});
    }
    function update(data, eta) {
      const stale = data?.is_stale;
      const valid = data != null && !stale && Number.isFinite(data.abs_power_w);
      const dir = !valid ? 0 : data.state === 'charging' ? 1 : data.state === 'discharging' ? -1 : 0;
      const changed = dir !== state.dir;
      const hasSoc = Number.isFinite(data?.soc);
      const soc = hasSoc ? clamp(Math.round(data.soc), 0, 100) : 0;
      const watts = valid ? Math.round(data.abs_power_w) : 0;
      const str = valid ? (dir < 0 ? '−' : '') + watts : '—';
      if (!valid) clearReadoutMotion();
      else if (changed && stage.dataset.telemetryState === 'live' && !state.paused && visible && !document.hidden) {
        switchReadout();
      }
      stage.dataset.flow = readout.dataset.flow = dir;
      stage.dataset.telemetryState = stale ? 'stale' : valid ? 'live' : 'offline';
      stage.dataset.heroState = dir > 0 ? 'charging' : dir < 0 ? 'discharging' : 'idle';
      let name = 'dashboard.idle';
      if (stale) name = 'dashboard.stale';
      else if (!data) name = 'dashboard.offline';
      else if (!valid) name = 'text.no_data';
      else if (dir > 0) name = 'battery.charging';
      else if (dir < 0) name = 'battery.discharging';
      const label = $('.wp-operation span');
      if (label.textContent !== tr(name)) label.textContent = tr(name);
      $('.wp-watts b').textContent = str;
      $('.wp-watts').dataset.length = Math.min(str.length, 7);
      $('.wp-amps').textContent =
        valid && Number.isFinite(data.current_a) ? Math.abs(data.current_a).toFixed(1) + ' A' : '— A';
      const timeLabel =
        dir && eta
          ? (eta.startsWith('≈') ? tr(dir > 0 ? 'dashboard.full' : 'dashboard.empty') + ' ' : '') + eta
          : '';
      $('.wp-eta span').textContent = timeLabel;
      $('.wp-eta').hidden = !timeLabel;
      digits.firstElementChild.textContent = ink.firstElementChild.textContent = hasSoc ? soc : '—';
      vessel.setAttribute('role', hasSoc ? 'meter' : 'img');
      if (hasSoc) vessel.setAttribute('aria-valuenow', soc);
      else vessel.removeAttribute('aria-valuenow');
      if (changed) {
        previousTint = liquidTint;
        // A charged battery also has a green fill at rest.
        viaTeal = state.dir * dir < 0 || (soc >= 60 && (dir < 0 || state.dir < 0));
        age = 0;
        pulseAge = 3;
      }
      // Only the battery shows the live idle SoC. Keep the status and wire neutral.
      const idle = valid && hasSoc && !dir ? global.BatteryColors.getSocColors(soc) : null;
      liquidTint = idle
        ? { lip: idle.top, mid: idle.mid, deep: idle.deep, glow: idle.glow, light: tint[0].light }
        : tint[dir];
      vessel.style.setProperty('--accent', idle?.top || '');
      state.dir = dir;
      state.w = watts;
      state.soc = soc;
      if (!known || !hasSoc || state.paused || !valid) {
        level = soc / 100;
        levelV = 0;
        age = 4;
        pulseAge = 3;
      }
      if (state.paused || !valid) {
        launch(true);
        bubbles.length = 0;
      } else if (changed) {
        if (stream * dir < 0) wire.classList.add('wp-reversing');
        if (!stream) launch();
        else if (!stopping) {
          stopping = true;
          elapsed = 0;
        }
      }
      known = hasSoc;
      animationDone = !stream && age >= 1.7 && level === soc / 100;
      run();
    }

    const controller = new AbortController();
    const opts = { signal: controller.signal };
    function probe(e) {
      hover = e.clientX - graph.getBoundingClientRect().left;
      plotHistory();
    }
    graph.addEventListener('pointermove', probe, opts);
    graph.addEventListener('pointerdown', probe, opts);
    graph.addEventListener(
      'pointerleave',
      () => {
        hover = null;
        plotHistory();
      },
      opts,
    );
    const resize = new ResizeObserver(measure);
    resize.observe(root);
    const intersection = new IntersectionObserver((entries) => {
      visible = entries[0].isIntersecting;
      run();
    });
    intersection.observe(stage);
    reduced.addEventListener(
      'change',
      () => {
        state.paused = reduced.matches;
        if (state.paused) {
          clearReadoutMotion();
          launch(true);
          age = 4;
          pulseAge = 3;
          level = state.soc / 100;
          levelV = 0;
          bubbles.length = 0;
        }
        run();
      },
      opts,
    );
    document.addEventListener('visibilitychange', run, opts);
    measure();
    return {
      update,
      history,
      destroy() {
        clearReadoutMotion();
        controller.abort();
        resize.disconnect();
        intersection.disconnect();
        visible = false;
        cancelAnimationFrame(frame);
      },
    };
  }
})(window);
