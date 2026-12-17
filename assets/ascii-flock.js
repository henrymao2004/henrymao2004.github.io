(() => {
  const sky = document.getElementById('sky-flock');
  if (!sky) return;
  const pen = sky.getContext('2d');
  if (!pen) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const root = document.documentElement;
  const tau = Math.PI * 2;
  const clamp = n => Math.min(1, Math.max(0, n));
  const ripples = [];
  let w = 0, h = 0, flock = [], motes = [], clock = 0, frame = 0, last = 0;

  // Sample a sculpted origami paper-crane silhouette into stable ASCII glyphs once per size.
  function makeOrigamiCrane(length, side, role, phase, offsetX, offsetY) {
    const mask = document.createElement('canvas');
    mask.width = 400;
    mask.height = 240;
    const g = mask.getContext('2d', { willReadFrequently: true });

    function facet(path, gray) {
      g.fillStyle = `rgb(${gray},${gray},${gray})`;
      g.fill(new Path2D(path));
    }

    // Far (upper-rear) swept origami wing — crisp triangular facets
    facet('M186 122 L106 32 L162 84 L224 114 Z', 112);
    facet('M106 32 L132 104 L186 122 L162 84 Z', 148);

    // Origami tail spire (swept gracefully upward-left)
    facet('M146 130 L42 64 L94 118 L142 142 Z', 164);
    facet('M42 64 L78 128 L142 142 L94 118 Z', 120);

    // Central diamond folded torso
    facet('M138 142 L205 112 L274 128 L206 158 Z', 202);
    facet('M138 142 L206 158 L266 134 L198 140 Z', 152);

    // Long slender origami neck and pointed head/beak (facing right)
    facet('M258 128 L328 70 L340 82 L276 136 Z', 214);
    facet('M328 70 L378 86 L342 94 L335 80 Z', 238);
    // Crisp fold accent at crown
    facet('M329 76 a4.5 4.5 0 1 0 9 0 a4.5 4.5 0 1 0 -9 0', 252);

    // Near (foreground) broad swept origami wing with inner shadow fold
    facet('M162 128 L224 16 L246 82 L226 132 Z', 194);
    facet('M224 16 L278 66 L246 82 Z', 136);
    facet('M162 128 L226 132 L252 104 L212 114 Z', 92);

    // Subtle lower origami belly fold
    facet('M176 154 L232 184 L254 146 L206 158 Z', 126);

    const pixels = g.getImageData(0, 0, 400, 240).data;
    const size = Math.max(6.8, Math.min(9.6, length / 30));
    const scale = length / 400;
    const glyphs = [];
    for (let y = 0; y < 240; y += (size * 0.92) / scale) {
      for (let x = 0; x < 400; x += (size * 0.64) / scale) {
        const i = 4 * (Math.floor(y) * 400 + Math.floor(x));
        if (pixels[i + 3] < 115) continue;
        const tone = pixels[i];
        const seed = Math.random();
        const set =
          tone > 242 ? '●' :
          tone > 210 ? 'WM8#%&' :
          tone > 165 ? 'rxSxo+' :
          tone > 118 ? 'v/=\\~' :
          '·:;~';
        const nx = (x - 200) / 200;
        const ny = (y - 125) / 120;
        // Mark wingtips (high above body) so they flex gracefully as the crane glides
        const wingHeight = Math.max(0, (124 - y) / 110);
        const tailReach = Math.max(0, (140 - x) / 110);
        glyphs.push({
          x: (x - 200) * scale,
          y: (y - 125) * scale,
          wing: wingHeight,
          tail: tailReach,
          u: nx,
          v: ny,
          letter: set[Math.floor(seed * set.length)],
          alpha: tone > 235 ? 1.35 : 0.54 + seed * 0.36
        });
      }
    }
    return { length, side, role, phase, offsetX, offsetY, glyphs, size };
  }

  function resize() {
    w = sky.clientWidth;
    h = sky.clientHeight;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    sky.width = Math.round(w * ratio);
    sky.height = Math.round(h * ratio);
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';

    const small = w < 780;
    const baseLen = small
      ? Math.min(200, w * 0.48)
      : Math.min(295, Math.max(195, (w - 800) * 0.44));

    if (small) {
      flock = [makeOrigamiCrane(baseLen, 1, 'lead', 0, 0, 0)];
    } else {
      // Multi-agent formation: a lead origami crane + companion glider in each side margin
      flock = [
        makeOrigamiCrane(baseLen, 1, 'lead', 0.0, 0.0, -0.06),
        makeOrigamiCrane(baseLen * 0.56, 1, 'agent', 1.35, -0.14, 0.22),
        makeOrigamiCrane(baseLen * 0.86, -1, 'lead', 2.55, 0.0, 0.05),
        makeOrigamiCrane(baseLen * 0.52, -1, 'agent', 3.9, 0.14, -0.22)
      ];
    }

    motes = Array.from({ length: Math.min(105, Math.floor((w * h) / 14000)) }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: 2.5 + Math.random() * 5,
      vy: -2.2 - Math.random() * 5.5,
      letter: Math.random() < 0.78 ? '·' : '˚'
    }));
    draw();
  }

  // Keep the 800px center reading column quiet and calm, illuminating the side margins.
  function shade(x) {
    const edge = Math.min(x, w - x);
    if (w < 780) return 0.08 + 0.16 * clamp(1 - edge / (w * 0.28));
    const gutter = Math.max(88, (w - 800) / 2);
    return 0.048 + 0.48 * clamp((gutter + 44 - edge) / 104);
  }

  function cranePose(c) {
    const small = w < 780;
    const speed = c.role === 'lead' ? (c.side > 0 ? 0.18 : 0.205) : 0.22;
    const angle = clock * speed + (c.side > 0 ? -1.8 : 1.15) + c.phase * 0.4;
    const margin = Math.max(118, (w - 800) / 2);
    const dx = margin * (c.role === 'lead' ? 0.24 : 0.2);
    const dy = h * (c.role === 'lead' ? 0.25 : 0.2);

    const along = margin * (0.5 + c.offsetX * 0.5) + dx * Math.cos(angle);
    const cx = small
      ? ((clock * 24 + w * 0.22 + c.length * 0.5) % (w + c.length)) - c.length * 0.5
      : c.side > 0 ? along : w - along;
    const cy = small
      ? h * (0.54 + 0.12 * Math.sin(clock * 0.44))
      : h * (0.5 + c.offsetY) - dy * Math.sin(angle);

    // Subtle graceful banking along the ellipse tangent
    const tilt = small
      ? 0.18 * Math.cos(clock * 0.44)
      : Math.atan2(-dy * 0.26 * Math.cos(angle), Math.max(36, dx) * (0.85 + 0.2 * Math.sin(angle))) * 0.55;
    return { cx, cy, tilt };
  }

  function drawCrane(c, pose) {
    const { length: L, side, phase, glyphs, size } = c;
    const { cx, cy, tilt } = pose;
    const cos = Math.cos(tilt);
    const sin = Math.sin(tilt);

    pen.font = `600 ${size.toFixed(1)}px ui-monospace, Menlo, monospace`;
    for (const q of glyphs) {
      // Smooth origami wingbeat & gentle tail shimmer
      const wingWave = Math.sin(clock * 2.15 + phase - q.wing * 1.45);
      const liftY = -L * 0.088 * (q.wing ** 1.65) * wingWave;
      const pullX = L * 0.022 * (q.wing ** 1.5) * Math.cos(clock * 2.15 + phase);
      const tailSway = L * 0.024 * (q.tail ** 1.7) * Math.sin(clock * 1.7 + phase + 0.8);

      const lx = q.x + pullX;
      const ly = q.y + liftY + tailSway;
      const px = cx + side * (lx * cos - ly * sin);
      const py = cy + lx * sin + ly * cos;

      pen.globalAlpha = shade(px) * q.alpha;
      pen.fillText(q.letter, px, py);
    }

    // Whisper-soft wind sparks drifting off the trailing tail/wingtip
    pen.font = '10px ui-monospace, monospace';
    for (let i = 0; i < 4; i++) {
      const age = (clock * 0.26 + i * 0.25 + phase) % 1;
      const tx = cx - side * L * (0.28 + age * 0.26);
      const ty = cy - L * 0.08 + 7 * Math.sin(age * 9 + i) - age * 16;
      pen.globalAlpha = shade(tx) * Math.sin(age * Math.PI) * 0.52;
      pen.fillText(i % 2 ? '·' : '˚', tx, ty);
    }
  }

  function drawHandoff(a, b, idx) {
    const dist = Math.hypot(a.cx - b.cx, a.cy - b.cy);
    if (dist > 340 || dist < 60) return;
    const strength = clamp(1 - (dist - 80) / 260) * 0.52;
    const midX = (a.cx + b.cx) * 0.5 + (idx === 0 ? -18 : 18);
    const midY = (a.cy + b.cy) * 0.5 - 24;
    const steps = 11;
    const pulse = (clock * 0.55 + idx * 0.5) % 1;

    pen.font = '10px ui-monospace, monospace';
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const omt = 1 - t;
      const x = omt * omt * a.cx + 2 * omt * t * midX + t * t * b.cx;
      const y = omt * omt * a.cy + 2 * omt * t * midY + t * t * b.cy;
      const nearPulse = Math.abs(t - pulse) < 0.09;
      pen.globalAlpha = shade(x) * strength * (nearPulse ? 1.45 : 0.62);
      pen.fillText(nearPulse ? '◦' : '·', x, y);
    }
  }

  function draw() {
    pen.clearRect(0, 0, w, h);
    pen.fillStyle = root.dataset.theme === 'dark' ? '#e2ab92' : '#8c5640';

    pen.font = '11px ui-monospace, monospace';
    for (const m of motes) {
      const x = ((m.x + clock * m.vx + 8 * Math.sin(clock * 0.38 + m.vy)) % w + w) % w;
      const y = ((m.y + clock * m.vy) % h + h) % h;
      pen.globalAlpha = shade(x) * 0.48;
      pen.fillText(m.letter, x, y);
    }

    const poses = flock.map(c => cranePose(c));
    if (poses.length >= 4) {
      drawHandoff(poses[0], poses[1], 0);
      drawHandoff(poses[2], poses[3], 1);
    }
    flock.forEach((c, i) => drawCrane(c, poses[i]));

    // Click breeze ripples
    pen.font = '11px ui-monospace, monospace';
    for (let i = ripples.length - 1; i >= 0; i--) {
      const r = ripples[i];
      const age = clock - r.time;
      if (age > 1.25) {
        ripples.splice(i, 1);
        continue;
      }
      pen.globalAlpha = 0.34 * ((1 - age / 1.25) ** 2);
      const radius = 108 * Math.sqrt(age);
      for (let j = 0; j < 32; j++) {
        const a = (tau * j) / 32;
        pen.fillText(j % 3 ? '·' : '˚', r.x + radius * Math.cos(a), r.y + 0.66 * radius * Math.sin(a));
      }
    }
    pen.globalAlpha = 1;
  }

  function animate(now) {
    if (now - last >= 1000 / 26) {
      if (last) clock += Math.min(0.1, (now - last) / 1000);
      last = now;
      draw();
    }
    frame = requestAnimationFrame(animate);
  }

  function play() {
    cancelAnimationFrame(frame);
    last = 0;
    if (document.hidden || document.querySelector('dialog[open]')) return;
    draw();
    if (!still.matches) frame = requestAnimationFrame(animate);
  }

  window.addEventListener('pointerdown', e => {
    if (still.matches || e.button !== 0 || e.target.closest('a,button,dialog,input,select,textarea')) return;
    if (ripples.length >= 4) ripples.shift();
    ripples.push({ x: e.clientX, y: e.clientY, time: clock });
  }, { passive: true });

  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', play);
  still.addEventListener('change', play);
  const watch = new MutationObserver(play);
  watch.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  document.querySelectorAll('dialog').forEach(el => watch.observe(el, { attributes: true, attributeFilter: ['open'] }));
  resize();
  play();
})();
