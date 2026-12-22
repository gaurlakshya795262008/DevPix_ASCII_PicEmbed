/*
 * DevPix — Animated ASCII Portrait Studio
 * -----------------------------------------
 * Turns any portrait into living, breathing ASCII characters on a <canvas>,
 * with a monochrome studio workspace: 3D stippled prism landing canvas,
 * live grading, custom glyph ramps, wind vector control, 3-point eye calibration,
 * PNG & standalone JS export.
 *
 * Plain JavaScript, zero dependencies, runs 100% locally.
 */
(() => {
  "use strict";

  const BG_RAMP = " .,:;~-";
  const SCRAMBLE = "!<>-_\\/[]{}=+*^?#%@$&01";
  const FONT = "'Geist Mono', 'JetBrains Mono', ui-monospace, Menlo, monospace";
  const CHAR_ASPECT = 0.6;
  const STORAGE_KEY = "devpix-ascii-studio-v2";
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const PALETTES = {
    obsidian: {
      name: "Obsidian",
      bg: "#000000",
      dark: true,
      mode: "photo",
      glow: "#ffffff",
      swatch: "linear-gradient(135deg, #09090b 0%, #3f3f46 100%)"
    },
    paper: {
      name: "Paper",
      bg: "#f6f6f5",
      dark: false,
      mode: "photo",
      glow: "#000000",
      swatch: "linear-gradient(135deg, #ffffff 0%, #d4d4d8 100%)"
    },
    mono: {
      name: "Monochrome",
      bg: "#000000",
      dark: true,
      mode: "tint",
      rgb: [236, 236, 236],
      glow: "#ffffff",
      swatch: "linear-gradient(135deg, #18181b 0%, #f4f4f5 100%)"
    },
    phosphor: {
      name: "Phosphor",
      bg: "#020604",
      dark: true,
      mode: "tint",
      rgb: [52, 211, 153],
      glow: "#d1fae5",
      swatch: "linear-gradient(135deg, #064e3b 0%, #34d399 100%)"
    },
    amber: {
      name: "Amber",
      bg: "#060402",
      dark: true,
      mode: "tint",
      rgb: [245, 166, 35],
      glow: "#fef3c7",
      swatch: "linear-gradient(135deg, #78350f 0%, #fbbf24 100%)"
    },
    glacier: {
      name: "Glacier",
      bg: "#020508",
      dark: true,
      mode: "tint",
      rgb: [56, 189, 248],
      glow: "#e0f2fe",
      swatch: "linear-gradient(135deg, #0c4a6e 0%, #38bdf8 100%)"
    }
  };

  const RAMP_PRESETS = {
    classic: { label: "Classic", ramp: "  .:-~=+*?!7%8@0" },
    fine: { label: "Fine", ramp: "  .,':;!|+*%#$@" },
    blocks: { label: "Blocks", ramp: "  .░▒▓█" },
    binary: { label: "Binary", ramp: "  .·:01" },
    minimal: { label: "Minimal", ramp: "  .oO@" },
    custom: { label: "Custom", ramp: null }
  };

  const DEFAULT_CONFIG = {
    palette: "obsidian",
    lastDarkPalette: "obsidian",
    rampPreset: "classic",
    customRamp: "  .:-~=+*?!7%8@0",
    charSize: 9.5,
    contrast: 1.6,
    bgThreshold: 0.80,
    featherPx: 60,
    bloom: 0.6,
    grain: 0.05,
    vignette: 0.6,
    backdropAlpha: 1.0,
    revealSeconds: 3.4,
    breathAmount: 1.0,
    windStrength: 1.0,
    enableBlink: true,
    enableGaze: true,
    enableCursorFx: true,
    enableDust: true,
    studioName: "DevPix",
    signature: "",
    signaturePos: "br"
  };

  function loadConfig() {
    const cfg = Object.assign({}, DEFAULT_CONFIG);
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (saved && typeof saved === "object") Object.assign(cfg, saved);
      else if (localStorage.getItem("ascii-theme") === "paper") cfg.palette = "paper";
    } catch (_) {}
    if (!PALETTES[cfg.palette]) cfg.palette = "obsidian";
    if (!RAMP_PRESETS[cfg.rampPreset]) cfg.rampPreset = "classic";
    return cfg;
  }

  let config = loadConfig();
  let saveTimer = null;
  function persistConfig() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
        localStorage.setItem("ascii-theme", PALETTES[config.palette].dark ? "dark" : "paper");
      } catch (_) {}
    }, 120);
  }

  // ---------- Canvas & Scene State ----------
  const canvas = document.getElementById("portrait");
  const ctx = canvas.getContext("2d");

  let settings = Object.assign({}, window.PORTRAIT_SETTINGS || {});
  if (settings.wind) settings.wind = Object.assign({}, settings.wind);
  let image = null;
  let cells = [];
  let grid = [];
  let eyes = [];
  let cols = 0, rows = 0, cellW = 0, cellH = 0, offsetX = 0, offsetY = 0;
  let stage = { x: 0, y: 0, w: 0, h: 0 };
  let bg = { cols: 0, rows: 0, w: 0, h: 0, skip: null };
  let mouseRadius = 180;
  let grainPattern = null;

  let animTime = 0;
  let lastNow = performance.now();
  let paused = false;
  let debug = false;
  let peekOriginal = false;
  let zenMode = false;
  let calib = null;
  let toastTimer = null;

  const mouse = { x: 0, y: 0, sx: 0, sy: 0, active: false, presence: 0 };
  const gaze = { x: 0, y: 0 };
  const ripples = [];
  const dust = Array.from({ length: 90 }, () => ({
    x: Math.random(),
    y: Math.random(),
    s: 0.2 + Math.random() * 0.8,
    p: Math.random() * 6.28
  }));

  // ---------- 3D Stippled Tetrahedron for Landing Hero ----------
  const PRISM_VERTS = [
    [0, -1.08, 0],
    [-0.96, 0.72, 0.54],
    [0.96, 0.72, 0.54],
    [0, 0.54, -1.02]
  ];
  const PRISM_EDGES = [[0, 1], [0, 2], [0, 3], [1, 2], [2, 3], [3, 1]];
  const PRISM_FACES = [[0, 1, 2], [0, 2, 3], [0, 3, 1], [1, 3, 2]];
  const prismParticles = (() => {
    const pts = [];
    const rng = (i) => {
      const s = Math.sin(i * 91.7 + 13.3) * 43758.5453;
      return s - Math.floor(s);
    };
    for (let i = 0; i < 1900; i++) {
      const fi = i < 1300 ? (i % 2 === 0 ? 1 : 0) : i % 4;
      const [a, b, c] = PRISM_FACES[fi];
      let u = rng(i * 3 + 1), v = rng(i * 3 + 2);
      if (u + v > 1) { u = 1 - u; v = 1 - v; }
      const w = 1 - u - v;
      // Concentrate points toward edges & upper ridge for crisp atmospheric shading
      const edgeBias = Math.pow(rng(i * 3 + 3), 1.45);
      const va = PRISM_VERTS[a], vb = PRISM_VERTS[b], vc = PRISM_VERTS[c];
      const px = (va[0] * w + vb[0] * u + vc[0] * v) * (0.35 + 0.65 * edgeBias);
      const py = (va[1] * w + vb[1] * u + vc[1] * v) * (0.35 + 0.65 * edgeBias);
      const pz = (va[2] * w + vb[2] * u + vc[2] * v) * (0.35 + 0.65 * edgeBias);
      pts.push({ x: px, y: py, z: pz, a: 0.15 + rng(i * 5 + 4) * 0.72, s: rng(i * 7) > 0.85 ? 1.5 : 1 });
    }
    return pts;
  })();

  function drawLandingPrism(W, H, t, dark) {
    const cx = W * 0.5;
    const cy = W < 900 ? H * 0.52 : H * 0.49;
    const scale = Math.min(W, H) * (W < 900 ? 0.21 : 0.24);
    const tiltX = 0.24 + (mouse.active ? ((mouse.sy / H) - 0.5) * 0.25 : 0);
    const rotY = t * 0.16 + (mouse.active ? ((mouse.sx / W) - 0.5) * 0.45 : 0.42);
    const cosY = Math.cos(rotY), sinY = Math.sin(rotY);
    const cosX = Math.cos(tiltX), sinX = Math.sin(tiltX);

    const project = ([x, y, z]) => {
      const rx = x * cosY - z * sinY;
      const rz = x * sinY + z * cosY;
      const ry = y * cosX - rz * sinX;
      const fz = y * sinX + rz * cosX;
      const k = 3.4 / (3.4 + fz);
      return [cx + rx * scale * k, cy + ry * scale * k, fz];
    };

    const projVerts = PRISM_VERTS.map(project);

    // Subtle radial shadow/backlight behind pyramid
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, scale * 1.45);
    glow.addColorStop(0, dark ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.03)");
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(cx - scale * 1.5, cy - scale * 1.5, scale * 3, scale * 3);

    // Draw stippled particles
    const ink = dark ? "255,255,255" : "20,20,20";
    for (let i = 0; i < prismParticles.length; i++) {
      const p = prismParticles[i];
      const [sx, sy, fz] = project([p.x, p.y, p.z]);
      const depthAlpha = clamp((1.2 - fz) * 0.55, 0.08, 1);
      const ridgeBoost = clamp((sx - cx) / scale + 0.45, 0.15, 1.15);
      ctx.fillStyle = `rgba(${ink},${(p.a * depthAlpha * ridgeBoost).toFixed(3)})`;
      ctx.fillRect(sx, sy, p.s, p.s);
    }

    // Crisp hairline wireframe edges
    ctx.strokeStyle = dark ? "rgba(255,255,255,0.28)" : "rgba(0,0,0,0.28)";
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    for (const [i, j] of PRISM_EDGES) {
      ctx.moveTo(projVerts[i][0], projVerts[i][1]);
      ctx.lineTo(projVerts[j][0], projVerts[j][1]);
    }
    ctx.stroke();
  }

  // ---------- Math Helpers ----------
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const easeOut = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
  const hash = (a, b, c = 0) => {
    const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };

  const pointInPoly = (x, y, poly) => {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };

  const activeRamp = () => {
    if (config.rampPreset === "custom") {
      const raw = config.customRamp || "";
      return raw.length >= 2 ? raw : RAMP_PRESETS.classic.ramp;
    }
    return RAMP_PRESETS[config.rampPreset].ramp || RAMP_PRESETS.classic.ramp;
  };

  // ---------- Layout & ASCII Matrix Build ----------
  function build() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = window.innerWidth, H = window.innerHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width = W + "px";
    canvas.style.height = H + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    stage = { x: 0, y: 0, w: W, h: H };
    mouseRadius = Math.max(100, stage.h * 0.16);

    if (!image) {
      cells = [];
      grid = [];
      eyes = [];
      applyTheme();
      return;
    }

    const imgAspect = image.width / image.height;
    const portraitH = W >= H
      ? stage.h * (imgAspect > 1 ? 1.0 : 1.06)
      : Math.min(stage.h * 0.9, (stage.w * 0.96) / imgAspect);
    rows = clamp(Math.round(portraitH / config.charSize), 36, 175);
    cols = Math.round((rows * imgAspect) / CHAR_ASPECT);
    cellH = portraitH / rows;
    cellW = cellH * CHAR_ASPECT;
    offsetX = stage.x + (stage.w - cols * cellW) / 2;
    offsetY = W >= H ? stage.y + stage.h * 0.05 : stage.y + (stage.h - rows * cellH) / 2;

    const off = document.createElement("canvas");
    off.width = cols;
    off.height = rows;
    const octx = off.getContext("2d", { willReadFrequently: true });
    octx.imageSmoothingQuality = "high";
    octx.drawImage(image, 0, 0, cols, rows);
    const px = octx.getImageData(0, 0, cols, rows).data;

    const lumAt = (c, r) => {
      const j = (clamp(r, 0, rows - 1) * cols + clamp(c, 0, cols - 1)) * 4;
      return (0.299 * px[j] + 0.587 * px[j + 1] + 0.114 * px[j + 2]) / 255;
    };
    const localMean = (c, r) => {
      let sum = 0, n = 0;
      for (let y = r - 2; y <= r + 2; y++) {
        for (let x = c - 4; x <= c + 4; x++) {
          sum += lumAt(x, y);
          n++;
        }
      }
      return sum / n;
    };

    const bgCut = config.bgThreshold;
    const isBackdrop = (c, r) => {
      const j = (r * cols + c) * 4;
      if (px[j + 3] < 200) return true;
      const sat = Math.max(px[j], px[j + 1], px[j + 2]) - Math.min(px[j], px[j + 1], px[j + 2]);
      return lumAt(c, r) > bgCut && sat < 34;
    };
    const bgMask = new Uint8Array(cols * rows);
    const stack = [];
    for (let c = 0; c < cols; c++) stack.push(c, 0, c, rows - 1);
    for (let r = 0; r < rows; r++) stack.push(0, r, cols - 1, r);
    while (stack.length) {
      const r = stack.pop(), c = stack.pop();
      if (c < 0 || r < 0 || c >= cols || r >= rows || bgMask[r * cols + c] || !isBackdrop(c, r)) continue;
      bgMask[r * cols + c] = 1;
      stack.push(c + 1, r, c - 1, r, c, r + 1, c, r - 1);
    }
    const bgAt = (c, r) => (c < 0 || r < 0 || c >= cols || r >= rows ? r < rows : bgMask[r * cols + c]);

    const hand = settings.hand && settings.hand.length > 2 ? settings.hand : null;
    const fingers = (settings.fingers || []).map((line) => line.map(([x, y]) => [x * cols, y * rows]));
    const distToLine = (c, r, pts) => {
      let best = 1e9, bestU = 0, total = 0, run = 0;
      for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      for (let i = 1; i < pts.length; i++) {
        const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
        const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy, len = Math.sqrt(len2);
        const k = clamp(((c - ax) * dx + (r - ay) * dy) / (len2 || 1), 0, 1);
        const d = Math.hypot((ax + dx * k - c) * CHAR_ASPECT, ay + dy * k - r);
        if (d < best) { best = d; bestU = (run + k * len) / (total || 1); }
        run += len;
      }
      return [best, bestU];
    };

    const face = settings.face || { x: 0.5, y: 0.35, w: 0.22, h: 0.28 };
    const fcx = face.x * cols, fcy = face.y * rows;
    const contrastBoost = config.contrast;
    const revealSpan = Math.max(0.8, config.revealSeconds);
    cells = [];
    grid = Array.from({ length: rows }, () => new Array(cols).fill(null));

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = (r * cols + c) * 4;
        if (bgAt(c, r) || bgAt(c - 1, r) || bgAt(c + 1, r) || bgAt(c, r - 1) || bgAt(c, r + 1)) continue;
        const R = px[i], G = px[i + 1], B = px[i + 2];
        const base = lumAt(c, r);
        const detail = base - localMean(c, r);
        const inHand = hand && pointInPoly(c / cols, r / rows, hand);
        const lum = clamp(base + detail * contrastBoost, 0, 1);

        const cell = { c, r, R, G, B, lum };
        const fd = Math.hypot((c - fcx) / (face.w * cols), (r - fcy) / (face.h * rows));
        const onBody = (settings.body || []).some((poly) => pointInPoly(c / cols, r / rows, poly));
        cell.hair = fd > 1 && lum < 0.33 && !onBody
          ? clamp((fd - 1) * 1.4, 0, 1) * smooth(fcy - face.h * rows, rows * 0.7, r)
          : 0;
        cell.body = r / rows;
        cell.delay = 0.25 + clamp(fd / 3.2, 0, 1) * Math.max(0.4, revealSpan - 1.0) + hash(c, r) * 0.5;
        cell.seed = hash(r, c, 7);

        if (inHand && fingers.length) {
          let d1 = 1e9, d2 = 1e9, best = -1, along = 0;
          fingers.forEach((line, fi) => {
            const [d, u] = distToLine(c, r, line);
            if (d < d1) { d2 = d1; d1 = d; best = fi; along = u; }
            else if (d < d2) d2 = d;
          });
          if (d1 < 2.2) {
            cell.finger = best;
            cell.along = along;
            cell.crease = d2 - d1 < 0.6;
            cell.core = d1 < 0.7;
          }
        }

        if (cell.hair) {
          const strand = Math.floor((c + Math.sin(r * 0.08) * 2.5) / 1.5);
          cell.sPhase = hash(strand, 1) * 6.283;
          cell.sSpeed = 0.6 + hash(strand, 2) * 0.8;
          cell.strand = strand;
          cell.windSide = smooth(face.x - 0.05, face.x + 0.3, c / cols);
        }
        cells.push(cell);
        grid[r][c] = cell;
      }
    }

    bg.h = cellH * 2;
    bg.w = bg.h * CHAR_ASPECT;
    bg.cols = Math.ceil(stage.w / bg.w);
    bg.rows = Math.ceil(stage.h / bg.h);
    bg.skip = new Uint8Array(bg.cols * bg.rows);
    for (let r = 0; r < bg.rows; r++) {
      for (let c = 0; c < bg.cols; c++) {
        const gc = Math.floor((stage.x + (c + 0.5) * bg.w - offsetX) / cellW);
        const gr = Math.floor((stage.y + (r + 0.5) * bg.h - offsetY) / cellH);
        if (grid[gr] && grid[gr][gc]) bg.skip[r * bg.cols + c] = 1;
      }
    }

    const sorted = cells.map((k) => k.lum).sort((a, b) => a - b);
    const lo = sorted[Math.floor(sorted.length * 0.03)] || 0;
    const hi = sorted[Math.floor(sorted.length * 0.97)] || 1;
    for (const k of cells) if (!k.hand) k.lum = clamp((k.lum - lo) / (hi - lo || 1), 0, 1);

    const FEATHER = Math.max(1, Math.round(config.featherPx / cellH));
    const dist = new Float32Array(cols * rows).fill(FEATHER);
    const queue = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        if (bgMask[i]) { dist[i] = 0; queue.push(i); }
        else {
          const edge = Math.min(c + 1, cols - c, r + 1, rows - r);
          if (edge < FEATHER) { dist[i] = edge; queue.push(i); }
        }
      }
    }
    for (let q = 0; q < queue.length; q++) {
      const i = queue[q], c = i % cols, r = (i / cols) | 0, d = dist[i] + 1;
      if (d >= FEATHER) continue;
      for (const j of [c > 0 ? i - 1 : -1, c < cols - 1 ? i + 1 : -1, r > 0 ? i - cols : -1, r < rows - 1 ? i + cols : -1]) {
        if (j >= 0 && dist[j] > d) { dist[j] = d; queue.push(j); }
      }
    }
    for (const k of cells) {
      const f = config.featherPx <= 0 ? 1 : smooth(0, FEATHER, dist[k.r * cols + k.c]);
      k.fade = f;
      if (k.hair) {
        const loose = f < 0.9;
        const active = hash(k.strand, 4) > 0.75 || (loose && hash(k.strand, 5) > 0.4);
        k.sAmp = active ? (0.6 + hash(k.strand, 3) * 0.9) * (0.3 + 0.7 * k.windSide) : 0.08;
      }
    }

    addFlyaways();
    applyTheme();
    buildEyes();
    updateHudMeta();
  }

  function addFlyaways() {
    const SUB = 4, w = cols * SUB, h = rows * SUB;
    const hi = document.createElement("canvas");
    hi.width = w;
    hi.height = h;
    const hctx = hi.getContext("2d", { willReadFrequently: true });
    hctx.drawImage(image, 0, 0, w, h);
    const d = hctx.getImageData(0, 0, w, h).data;
    const dark = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const j = i * 4;
      if (d[j + 3] < 128) continue;
      if ((0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2]) / 255 < config.bgThreshold) dark[i] = 1;
    }
    const face = settings.face || { x: 0.5 };
    const revealSpan = Math.max(0.8, config.revealSeconds);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (grid[r][c]) continue;
        let touching = false;
        for (let y = r - 1; y <= r + 1 && !touching; y++) {
          for (let x = c - 1; x <= c + 1; x++) {
            if (grid[y]?.[x]) { touching = true; break; }
          }
        }
        if (touching) continue;
        let n = 0, R = 0, G = 0, B = 0;
        for (let y = r * SUB; y < (r + 1) * SUB; y++) {
          for (let x = c * SUB; x < (c + 1) * SUB; x++) {
            const i = y * w + x;
            if (dark[i]) { n++; R += d[i * 4]; G += d[i * 4 + 1]; B += d[i * 4 + 2]; }
          }
        }
        const cover = n / (SUB * SUB);
        if (cover < 0.06 || cover > 0.55) continue;

        let m = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
        for (let y = (r - 1) * SUB; y < (r + 2) * SUB; y++) {
          for (let x = (c - 1) * SUB; x < (c + 2) * SUB; x++) {
            if (x < 0 || y < 0 || x >= w || y >= h || !dark[y * w + x]) continue;
            const X = x * CHAR_ASPECT, Y = y;
            m++; sx += X; sy += Y; sxx += X * X; syy += Y * Y; sxy += X * Y;
          }
        }
        const mx = sx / m, my = sy / m;
        const cxx = sxx / m - mx * mx, cyy = syy / m - my * my, cxy = sxy / m - mx * my;
        const angle = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
        const spread = Math.sqrt((cxx - cyy) ** 2 + 4 * cxy * cxy) / (cxx + cyy + 1e-6);
        let ch = "~";
        if (spread > 0.35) {
          const a = ((angle % Math.PI) + Math.PI) % Math.PI;
          ch = a < Math.PI / 8 || a > (7 * Math.PI) / 8 ? "-" : a < (3 * Math.PI) / 8 ? "\\" : a < (5 * Math.PI) / 8 ? "|" : "/";
        }
        const strand = Math.floor((c + Math.sin(r * 0.08) * 2.5) / 1.5);
        cells.push({
          c, r, R: R / n, G: G / n, B: B / n, lum: 0.3, wisp: ch,
          fade: clamp(cover * 2.2, 0.25, 0.85),
          hair: 1, strand, body: r / rows,
          sPhase: hash(strand, 1) * 6.283, sSpeed: 0.6 + hash(strand, 2) * 0.8,
          sAmp: (0.7 + hash(strand, 3) * 0.8) * (0.4 + 0.6 * smooth(face.x - 0.05, face.x + 0.3, c / cols)),
          delay: 0.25 + Math.max(0.4, revealSpan - 1.0) + hash(c, r) * 0.5,
          seed: hash(r, c, 7)
        });
      }
    }
  }

  function applyTheme() {
    const pal = PALETTES[config.palette] || PALETTES.obsidian;
    const isDark = pal.dark;
    const ramp = activeRamp();
    document.body.dataset.theme = isDark ? "dark" : "paper";

    for (const cell of cells) {
      const { lum, R, G, B } = cell;
      const n = clamp(((isDark ? lum : 1 - lum) - 0.04) / 0.92, 0, 1);
      const ink = (0.2 + 0.8 * Math.pow(n, 0.85)) * (0.45 + 0.55 * cell.fade);
      cell.ink = ink;
      cell.ch = cell.wisp || ramp[clamp(Math.round(ink * (ramp.length - 1)), 0, ramp.length - 1)];

      if (pal.mode === "tint") {
        const [pr, pg, pb] = pal.rgb;
        const boost = ink > 0.85 ? (ink - 0.85) * 2.2 : 0;
        const gain = 0.25 + ink * 0.78;
        const r = clamp(pr * gain + (255 - pr) * boost, 0, 255) | 0;
        const g = clamp(pg * gain + (255 - pg) * boost, 0, 255) | 0;
        const b = clamp(pb * gain + (255 - pb) * boost, 0, 255) | 0;
        cell.color = `rgb(${r},${g},${b})`;
      } else {
        const grey = (R + G + B) / 3, sat = 1.35;
        let r = grey + (R - grey) * sat, g = grey + (G - grey) * sat, b = grey + (B - grey) * sat;
        const m = Math.max(r, g, b, 1);
        const value = isDark ? 120 + ink * 135 : 110 - ink * 100;
        r = clamp((r / m) * value, 0, 255) | 0;
        g = clamp((g / m) * value, 0, 255) | 0;
        b = clamp((b / m) * value, 0, 255) | 0;
        cell.color = `rgb(${r},${g},${b})`;
      }
    }

    if (!grainPattern) {
      const gCanvas = document.createElement("canvas");
      gCanvas.width = gCanvas.height = 160;
      const gctx = gCanvas.getContext("2d");
      const img = gctx.createImageData(160, 160);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.random() * 255;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
      gctx.putImageData(img, 0, 0);
      grainPattern = ctx.createPattern(gCanvas, "repeat");
    }
  }

  function buildEyes() {
    eyes = (settings.eyes || []).map((e) => {
      const cx = e.x * cols, cy = e.y * rows;
      const rx = (e.w * cols) / 2, ry = Math.max((e.h * rows) / 2, 1.5);
      const list = [];
      for (let r = Math.floor(cy - ry); r <= Math.ceil(cy + ry); r++) {
        for (let c = Math.floor(cx - rx); c <= Math.ceil(cx + rx); c++) {
          const cell = grid[r] && grid[r][c];
          if (!cell) continue;
          const u = (c - cx) / rx, v = (r - cy) / ry;
          if (u * u + v * v <= 1) {
            cell.eye = { u, v };
            list.push(cell);
          }
        }
      }
      const lid = grid[Math.round(cy - ry - 1.5)]?.[Math.round(cx)] || list[0];
      for (const cell of list) cell.eye.lid = lid;
      return { cells: list, cx, cy, rx, ry };
    });
  }

  function blinkAmount(t) {
    if (!config.enableBlink) return 0;
    const period = 4.2;
    const n = Math.floor(t / period);
    const local = t - n * period - hash(n, 3) * 1.5;
    const one = (x) => (x > 0 && x < 0.22 ? Math.sin((x / 0.22) * Math.PI) : 0);
    return Math.max(one(local), hash(n, 9) > 0.7 ? one(local - 0.3) : 0);
  }

  // ---------- Frame Render Loop ----------
  const bloomCanvas = document.createElement("canvas");
  const bctx = bloomCanvas.getContext("2d");

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
    lastNow = now;
    if (!paused && !(calib && !calib.done)) animTime += dt;

    const W = window.innerWidth, H = window.innerHeight;
    const t = animTime;
    const isCalibrating = calib && !calib.done;
    const motion = isCalibrating ? 0 : paused ? 0 : reduceMotion ? 0.2 : 1;
    const pal = PALETTES[config.palette] || PALETTES.obsidian;
    const dark = pal.dark;
    const S = stage;

    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath();
    ctx.rect(S.x, S.y, S.w, S.h);
    ctx.clip();

    mouse.sx += (mouse.x - mouse.sx) * 0.14;
    mouse.sy += (mouse.y - mouse.sy) * 0.14;
    mouse.presence += ((mouse.active && config.enableCursorFx ? 1 : 0) - mouse.presence) * 0.06;

    if (!cells.length) {
      drawLandingPrism(W, H, t, dark);
      ctx.restore();
      return;
    }

    drawBackdrop(t, isCalibrating ? 0 : paused ? 0.08 : motion, pal);

    const revealSpan = Math.max(0.8, config.revealSeconds);
    const face = settings.face || { x: 0.5, y: 0.35 };
    const eyeY = eyes.length ? eyes[0].cy / rows : face.y;
    const intro = isCalibrating ? 1 : easeOut(t / (revealSpan + 1.4));
    const fx = offsetX + face.x * cols * cellW;
    const fy = offsetY + (eyeY + (face.y - eyeY) * intro) * rows * cellH;
    const zoom = isCalibrating
      ? 1
      : (1 + (1 - intro) * 0.9 * (reduceMotion ? 0.2 : 1)) *
        (1 + motion * 0.05 * smooth(revealSpan, revealSpan + 5, t) * (0.5 - 0.5 * Math.cos(t * 0.14)));
    const driftX = Math.sin(t * 0.21) * 8 * motion;
    const driftY = Math.cos(t * 0.17) * 5 * motion;
    const breathe = Math.sin(t * 1.25) * motion * config.breathAmount;

    ctx.save();
    ctx.translate(fx + driftX, fy + driftY);
    ctx.scale(zoom, zoom);
    ctx.translate(-fx, -fy);

    if (peekOriginal && image) {
      ctx.save();
      ctx.globalAlpha = isCalibrating ? 0.65 : 0.85;
      ctx.drawImage(image, offsetX, offsetY, cols * cellW, rows * cellH);
      ctx.restore();
    }

    const toWorld = (sx, sy) => [(sx - fx - driftX) / zoom + fx, (sy - fy - driftY) / zoom + fy];
    const [mx, my] = toWorld(mouse.sx, mouse.sy);
    const R = mouseRadius / zoom, pres = mouse.presence;

    if (pres > 0.01) {
      const spot = ctx.createRadialGradient(mx, my, 0, mx, my, R * 1.3);
      spot.addColorStop(0, dark ? `rgba(255,255,255,${0.12 * pres})` : `rgba(255,255,255,${0.5 * pres})`);
      spot.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = spot;
      ctx.fillRect(mx - R * 1.3, my - R * 1.3, R * 2.6, R * 2.6);
    }

    const eyeMidX = offsetX + (eyes.length ? eyes.reduce((s, e) => s + e.cx, 0) / eyes.length : 0) * cellW;
    const eyeMidY = offsetY + (eyes.length ? eyes[0].cy : 0) * cellH;
    const wanderX = Math.sin(t * 0.4) * 0.4, wanderY = Math.sin(t * 0.3) * 0.2;
    const activeGaze = config.enableGaze && !isCalibrating;
    const targetX = activeGaze ? wanderX + (clamp((mx - eyeMidX) / 300, -1, 1) - wanderX) * (mouse.active ? 1 : 0) : 0;
    const targetY = activeGaze ? wanderY + (clamp((my - eyeMidY) / 300, -1, 1) - wanderY) * (mouse.active ? 1 : 0) : 0;
    gaze.x += (targetX - gaze.x) * 0.08;
    gaze.y += (targetY - gaze.y) * 0.08;

    const blink = isCalibrating ? 0 : blinkAmount(t);
    const wind = settings.wind || { x: 1, y: -0.2 };
    const windScale = config.windStrength;
    const chestX = offsetX + cols * cellW * 0.5;

    for (let i = ripples.length - 1; i >= 0; i--) if (t - ripples[i].t > 2.5) ripples.splice(i, 1);
    const rippleWorld = ripples.map((rp) => {
      const [x, y] = toWorld(rp.x, rp.y);
      return { x, y, age: t - rp.t };
    });

    ctx.font = `bold ${cellH * 1.1}px ${FONT}`;
    ctx.textBaseline = "top";
    let lastStyle = "";
    const glowing = [];
    const asciiAlphaScale = peekOriginal ? (isCalibrating ? 0.45 : 0.18) : 1;

    for (const cell of cells) {
      const p = isCalibrating ? 1 : (t - cell.delay) / 0.7;
      if (p <= 0) continue;
      let ch = cell.ch, color = cell.color, alpha = cell.fade * asciiAlphaScale;
      if (p < 1) {
        alpha *= p;
        ch = SCRAMBLE[(Math.floor(t * 30 + cell.seed * 100)) % SCRAMBLE.length];
      }

      let x = offsetX + cell.c * cellW;
      let y = offsetY + cell.r * cellH;
      let glow = 0;

      const lower = smooth(0.45, 1, cell.body);
      y -= breathe * 3.2 * lower;
      x += (x - chestX) * 0.006 * breathe * lower + Math.sin(t * 0.55) * 1.6 * lower * motion * config.breathAmount;

      if (cell.hair && windScale > 0) {
        const w = cell.hair * motion * cell.sAmp * windScale;
        const sp = cell.sSpeed, ph = cell.sPhase;
        const gust = Math.pow(0.5 + 0.5 * Math.sin(t * sp + ph - cell.r * 0.09), 2);
        const flutter = Math.sin(t * sp * 3.1 + cell.r * 0.35 + ph * 2) * 0.25;
        x += (wind.x * gust * 2.4 + flutter) * w * cellW;
        y += (wind.y * gust * 2.4) * w * cellH * 0.6;
      }

      if (cell.finger !== undefined && p >= 1) {
        if (cell.crease) { ch = ":"; alpha *= 0.5; }
        else {
          if (cell.core) ch = "@";
          const wave = (t * 0.7 - cell.finger * 0.18) % 2.5;
          const glint = 1 - Math.abs(wave * 1.6 - cell.along) * 4;
          glow = Math.max(glow, cell.core ? 0.25 : 0.1, glint > 0 ? glint * 0.9 : 0);
        }
      }

      if (cell.eye && p >= 1) {
        if (activeGaze) {
          const src = grid[cell.r - Math.round(gaze.y)]?.[cell.c - Math.round(gaze.x * 2)];
          if (src && src.eye && Math.abs(cell.eye.u) < 0.85) {
            ch = src.ch;
            color = src.color;
          }
        }
        const lidLine = -1 + 2.2 * blink;
        if (cell.eye.v < lidLine - 0.35) {
          ch = cell.eye.lid.ch;
          color = cell.eye.lid.color;
        } else if (cell.eye.v < lidLine + 0.35 && blink > 0.05) {
          ch = "-";
          color = dark ? "#2a2a2a" : "#111";
        }
      }

      if (pres > 0.01) {
        const dx = x - mx, dy = y - my, d2 = dx * dx + dy * dy;
        if (d2 < R * R) {
          const d = Math.sqrt(d2) || 1;
          const f = Math.pow(1 - d2 / (R * R), 2) * pres;
          const wave = Math.sin(d * 0.09 - t * 6);
          const push = wave * f * 4.5 * (reduceMotion ? 0.2 : 1);
          x += (dx / d) * push;
          y += (dy / d) * push;
          glow = Math.max(0, wave) * f * 0.6;
        }
      }

      for (const rp of rippleWorld) {
        const radius = rp.age * 420;
        const rdx = x - rp.x, rdy = y - rp.y, rd = Math.hypot(rdx, rdy);
        const band = 1 - Math.abs(rd - radius) / 50;
        if (band > 0) {
          const k = band * band * (1 - rp.age / 2.5);
          x += (rdx / (rd || 1)) * k * 10;
          y += (rdy / (rd || 1)) * k * 10;
          glow = Math.max(glow, k);
        }
      }

      if (p >= 1 && !paused && hash(cell.c, cell.r, Math.floor(t * 4)) > 0.996) glow = Math.max(glow, 0.6);

      if (ch === " ") continue;
      if (color + alpha !== lastStyle) {
        ctx.fillStyle = color;
        ctx.globalAlpha = alpha;
        lastStyle = color + alpha;
      }
      ctx.fillText(ch, x, y);
      if (glow > 0.03) glowing.push(ch, x, y, glow * cell.fade * asciiAlphaScale);
    }

    ctx.fillStyle = pal.glow;
    for (let i = 0; i < glowing.length; i += 4) {
      ctx.globalAlpha = Math.min(1, glowing[i + 3] * 0.8);
      ctx.fillText(glowing[i], glowing[i + 1], glowing[i + 2]);
    }
    ctx.globalAlpha = 1;

    if (debug) drawDebugShapes();
    if (isCalibrating) drawCalibrationOverlay();
    ctx.restore();

    if (dark && config.bloom > 0.01) drawBloom(W, H);
    drawLens(t, dark);
    drawSignatureWatermark(W, H, dark);
    ctx.restore();
  }

  function drawDebugShapes() {
    ctx.save();
    ctx.globalAlpha = 0.42;
    ctx.drawImage(image, offsetX, offsetY, cols * cellW, rows * cellH);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.25;
    const f = settings.face || {};
    ctx.beginPath();
    ctx.ellipse(offsetX + f.x * cols * cellW, offsetY + f.y * rows * cellH, f.w * cols * cellW, f.h * rows * cellH, 0, 0, 6.29);
    for (const e of eyes) {
      ctx.moveTo(offsetX + (e.cx + e.rx) * cellW, offsetY + e.cy * cellH);
      ctx.ellipse(offsetX + e.cx * cellW, offsetY + e.cy * cellH, e.rx * cellW, e.ry * cellH, 0, 0, 6.29);
    }
    for (const poly of settings.body || []) {
      poly.forEach(([hx, hy], i) => ctx[i ? "lineTo" : "moveTo"](offsetX + hx * cols * cellW, offsetY + hy * rows * cellH));
      ctx.closePath();
    }
    for (const line of settings.fingers || []) {
      line.forEach(([hx, hy], i) => ctx[i ? "lineTo" : "moveTo"](offsetX + hx * cols * cellW, offsetY + hy * rows * cellH));
    }
    if (settings.hand && settings.hand.length) {
      settings.hand.forEach(([hx, hy], i) => ctx[i ? "lineTo" : "moveTo"](offsetX + hx * cols * cellW, offsetY + hy * rows * cellH));
      ctx.closePath();
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawCalibrationOverlay() {
    ctx.save();
    const labels = ["L", "R", "CHIN"];
    calib.pts.forEach(([px, py], idx) => {
      const sx = offsetX + px * cols * cellW;
      const sy = offsetY + py * rows * cellH;
      ctx.strokeStyle = "#ffffff";
      ctx.fillStyle = "#ffffff";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(sx, sy, 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(sx, sy, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = `600 10px ${FONT}`;
      ctx.fillText(labels[idx] || String(idx + 1), sx + 13, sy - 6);
    });

    if (mouse.active) {
      ctx.strokeStyle = "rgba(255,255,255,0.45)";
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(mouse.x - 16, mouse.y);
      ctx.lineTo(mouse.x + 16, mouse.y);
      ctx.moveTo(mouse.x, mouse.y - 16);
      ctx.lineTo(mouse.x, mouse.y + 16);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawBackdrop(t, motion, pal) {
    const S = stage;
    const dark = pal.dark;
    const fogAlpha = config.backdropAlpha;
    if (fogAlpha > 0.01 && bg.skip) {
      ctx.font = `${bg.h * 0.95}px ${FONT}`;
      ctx.textBaseline = "top";
      if (pal.mode === "tint") {
        const [pr, pg, pb] = pal.rgb;
        ctx.fillStyle = `rgb(${pr},${pg},${pb})`;
      } else {
        ctx.fillStyle = dark ? "rgb(200,200,200)" : "rgb(90,90,90)";
      }
      const tm = t * motion;
      const fade = smooth(0, 1.4, t + 0.5);
      for (let r = 0; r < bg.rows; r++) {
        for (let c = 0; c < bg.cols; c++) {
          if (bg.skip[r * bg.cols + c]) continue;
          const n = Math.sin(c * 0.09 + tm * 0.35) + Math.sin(r * 0.15 - tm * 0.25 + c * 0.03) +
                    Math.sin((c + r) * 0.05 + tm * 0.2);
          const v = (n + 3) / 6;
          const u = c / bg.cols, w = r / bg.rows;
          const beam = Math.exp(-Math.pow((u - 0.15 - w * 0.55) * 4.2, 2)) * (1 - w * 0.5);
          const level = v * (0.35 + beam * 0.9);
          if (level < 0.26) continue;
          ctx.globalAlpha = fade * clamp((level - 0.26) * (dark ? 0.9 : 0.6) * fogAlpha, 0, 0.45);
          ctx.fillText(BG_RAMP[clamp(Math.floor(level * BG_RAMP.length), 1, BG_RAMP.length - 1)], S.x + c * bg.w, S.y + r * bg.h);
        }
      }
      ctx.globalAlpha = 1;
    }

    if (config.enableDust) {
      ctx.fillStyle = dark ? "rgba(255,255,255,0.35)" : "rgba(0,0,0,0.2)";
      for (const d of dust) {
        const x = S.x + ((d.x + t * 0.004 * d.s) % 1) * S.w;
        const y = S.y + ((d.y - t * 0.006 * d.s + 1) % 1) * S.h + Math.sin(t * 0.5 + d.p) * 8;
        ctx.fillRect(x, y, d.s * 1.8, d.s * 1.8);
      }
    }
  }

  function drawBloom(W, H) {
    const bw = Math.ceil(W / 3), bh = Math.ceil(H / 3);
    if (bloomCanvas.width !== bw || bloomCanvas.height !== bh) {
      bloomCanvas.width = bw;
      bloomCanvas.height = bh;
    }
    bctx.drawImage(canvas, 0, 0, bloomCanvas.width, bloomCanvas.height);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = clamp(config.bloom, 0, 1.4);
    ctx.filter = "blur(5px)";
    ctx.drawImage(bloomCanvas, 0, 0, W, H);
    ctx.restore();
  }

  function drawLens(t, dark) {
    const S = stage, cx = S.x + S.w / 2, cy = S.y + S.h / 2;
    if (config.vignette > 0.01) {
      const vig = ctx.createRadialGradient(cx, cy, S.h * 0.45, cx, cy, S.w * 0.66);
      vig.addColorStop(0, "rgba(0,0,0,0)");
      vig.addColorStop(1, dark ? `rgba(0,0,0,${config.vignette})` : `rgba(0,0,0,${config.vignette * 0.42})`);
      ctx.fillStyle = vig;
      ctx.fillRect(S.x, S.y, S.w, S.h);
    }

    if (grainPattern && config.grain > 0.003) {
      ctx.save();
      ctx.globalAlpha = config.grain;
      ctx.globalCompositeOperation = "overlay";
      ctx.translate(Math.random() * 160, Math.random() * 160);
      ctx.fillStyle = grainPattern;
      ctx.fillRect(S.x - 160, S.y - 160, S.w + 160, S.h + 160);
      ctx.restore();
    }

    const fadeIn = 1 - smooth(0, 0.9, t);
    if (fadeIn > 0) {
      ctx.fillStyle = `rgba(0,0,0,${fadeIn})`;
      ctx.fillRect(S.x, S.y, S.w, S.h);
    }
  }

  function drawSignatureWatermark(W, H, dark) {
    const text = (config.signature || "").trim();
    if (!text || config.signaturePos === "off" || !cells.length) return;
    ctx.save();
    ctx.font = `500 11px ${FONT}`;
    ctx.textBaseline = "bottom";
    ctx.fillStyle = dark ? "rgba(255,255,255,0.45)" : "rgba(17,24,39,0.5)";
    const padX = 20, padY = 20;
    if (config.signaturePos === "bl") {
      ctx.textAlign = "left";
      ctx.fillText(text, padX, H - padY);
    } else {
      ctx.textAlign = "right";
      const rightOffset = drawerEl && !drawerEl.classList.contains("is-closed") && window.innerWidth > 900 ? 328 : padX;
      ctx.fillText(text, W - rightOffset, H - padY);
    }
    ctx.restore();
  }

  // ---------- Procedural Local Demo Portrait ----------
  function generateDemoPortrait() {
    const W = 560, H = 680;
    const off = document.createElement("canvas");
    off.width = W;
    off.height = H;
    const c = off.getContext("2d");

    c.fillStyle = "#ffffff";
    c.fillRect(0, 0, W, H);

    c.save();
    c.fillStyle = "#141620";
    c.beginPath();
    c.moveTo(155, 510);
    c.bezierCurveTo(105, 360, 125, 130, 280, 92);
    c.bezierCurveTo(430, 118, 455, 340, 412, 510);
    c.closePath();
    c.fill();

    const hairRim = c.createRadialGradient(385, 220, 20, 345, 260, 210);
    hairRim.addColorStop(0, "rgba(110, 155, 225, 0.55)");
    hairRim.addColorStop(1, "rgba(20, 22, 32, 0)");
    c.fillStyle = hairRim;
    c.fillRect(110, 85, 350, 430);

    c.strokeStyle = "rgba(24, 28, 40, 0.72)";
    c.lineCap = "round";
    const strands = [
      [410, 195, 458, 175, 488, 190, 2.2],
      [418, 232, 470, 218, 502, 234, 1.8],
      [422, 278, 466, 270, 495, 290, 2.0],
      [415, 330, 458, 326, 484, 348, 1.6],
      [148, 230, 116, 240, 102, 265, 1.7],
      [142, 295, 112, 315, 104, 348, 1.5]
    ];
    for (const [x1, y1, cx1, cy1, x2, y2, lw] of strands) {
      c.lineWidth = lw;
      c.beginPath();
      c.moveTo(x1, y1);
      c.quadraticCurveTo(cx1, cy1, x2, y2);
      c.stroke();
    }
    c.restore();

    c.save();
    const coatGrad = c.createLinearGradient(120, 480, 440, 680);
    coatGrad.addColorStop(0, "#2f3648");
    coatGrad.addColorStop(0.55, "#1a1e28");
    coatGrad.addColorStop(1, "#0d0f15");
    c.fillStyle = coatGrad;
    c.beginPath();
    c.moveTo(40, 680);
    c.quadraticCurveTo(60, 520, 200, 485);
    c.lineTo(360, 485);
    c.quadraticCurveTo(500, 520, 520, 680);
    c.closePath();
    c.fill();

    c.strokeStyle = "rgba(180, 205, 240, 0.35)";
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(195, 495);
    c.lineTo(280, 595);
    c.lineTo(365, 495);
    c.stroke();
    c.restore();

    const neckGrad = c.createLinearGradient(225, 385, 335, 515);
    neckGrad.addColorStop(0, "#d9a282");
    neckGrad.addColorStop(0.65, "#9c6348");
    neckGrad.addColorStop(1, "#5c3324");
    c.fillStyle = neckGrad;
    c.beginPath();
    c.moveTo(234, 388);
    c.lineTo(326, 388);
    c.lineTo(342, 505);
    c.quadraticCurveTo(280, 540, 218, 505);
    c.closePath();
    c.fill();

    const chinShadow = c.createRadialGradient(280, 412, 10, 280, 425, 70);
    chinShadow.addColorStop(0, "rgba(45, 20, 15, 0.72)");
    chinShadow.addColorStop(1, "rgba(45, 20, 15, 0)");
    c.fillStyle = chinShadow;
    c.fillRect(210, 385, 140, 85);

    c.save();
    c.beginPath();
    c.moveTo(192, 238);
    c.bezierCurveTo(190, 150, 370, 150, 368, 238);
    c.bezierCurveTo(368, 332, 334, 416, 280, 420);
    c.bezierCurveTo(226, 416, 192, 332, 192, 238);
    c.closePath();

    const faceGrad = c.createRadialGradient(246, 240, 25, 285, 285, 165);
    faceGrad.addColorStop(0, "#f5cfb8");
    faceGrad.addColorStop(0.45, "#dfaa8c");
    faceGrad.addColorStop(0.82, "#a3684f");
    faceGrad.addColorStop(1, "#663a2b");
    c.fillStyle = faceGrad;
    c.fill();
    c.clip();

    const keyLight = c.createRadialGradient(236, 215, 12, 242, 238, 95);
    keyLight.addColorStop(0, "rgba(255, 238, 224, 0.55)");
    keyLight.addColorStop(1, "rgba(255, 238, 224, 0)");
    c.fillStyle = keyLight;
    c.fillRect(175, 140, 190, 220);

    const cheekShadow = c.createRadialGradient(345, 315, 8, 332, 315, 78);
    cheekShadow.addColorStop(0, "rgba(75, 36, 26, 0.55)");
    cheekShadow.addColorStop(1, "rgba(75, 36, 26, 0)");
    c.fillStyle = cheekShadow;
    c.fillRect(250, 230, 130, 180);

    c.fillStyle = "rgba(255, 242, 230, 0.55)";
    c.beginPath();
    c.ellipse(277, 290, 7, 36, 0.05, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = "rgba(95, 50, 38, 0.48)";
    c.beginPath();
    c.ellipse(291, 296, 9, 34, 0.08, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = "rgba(72, 34, 24, 0.65)";
    c.beginPath();
    c.ellipse(280, 329, 16, 6, 0, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = "#914d43";
    c.beginPath();
    c.moveTo(250, 362);
    c.quadraticCurveTo(268, 353, 280, 358);
    c.quadraticCurveTo(292, 353, 310, 362);
    c.quadraticCurveTo(280, 368, 250, 362);
    c.fill();

    c.fillStyle = "#b5695d";
    c.beginPath();
    c.moveTo(252, 364);
    c.quadraticCurveTo(280, 378, 308, 364);
    c.quadraticCurveTo(280, 368, 252, 364);
    c.fill();

    c.strokeStyle = "rgba(52, 22, 18, 0.72)";
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(250, 363);
    c.quadraticCurveTo(280, 367, 310, 363);
    c.stroke();

    for (const side of [-1, 1]) {
      const ex = 280 + side * 48;
      const ey = 255;

      const socket = c.createRadialGradient(ex, ey, 4, ex, ey, 34);
      socket.addColorStop(0, "rgba(80, 42, 32, 0.55)");
      socket.addColorStop(1, "rgba(80, 42, 32, 0)");
      c.fillStyle = socket;
      c.fillRect(ex - 36, ey - 30, 72, 55);

      c.strokeStyle = "#1b1d28";
      c.lineWidth = 6.5;
      c.lineCap = "round";
      c.beginPath();
      c.moveTo(ex - 24 * side, ey - 18);
      c.quadraticCurveTo(ex, ey - 26, ex + 26 * side, ey - 15);
      c.stroke();

      c.fillStyle = "#f4ece6";
      c.beginPath();
      c.ellipse(ex, ey, 19, 10, 0, 0, Math.PI * 2);
      c.fill();

      c.fillStyle = "#2b4257";
      c.beginPath();
      c.arc(ex, ey, 8.5, 0, Math.PI * 2);
      c.fill();

      c.fillStyle = "#0b0d12";
      c.beginPath();
      c.arc(ex, ey, 4.4, 0, Math.PI * 2);
      c.fill();

      c.fillStyle = "#ffffff";
      c.beginPath();
      c.arc(ex - 2.6, ey - 2.6, 2.2, 0, Math.PI * 2);
      c.fill();

      c.strokeStyle = "#171820";
      c.lineWidth = 3.2;
      c.beginPath();
      c.moveTo(ex - 20, ey + 1);
      c.quadraticCurveTo(ex, ey - 12, ex + 20, ey + 1);
      c.stroke();
    }
    c.restore();

    c.fillStyle = "#161924";
    c.beginPath();
    c.moveTo(182, 240);
    c.bezierCurveTo(185, 130, 295, 115, 368, 175);
    c.bezierCurveTo(320, 155, 232, 178, 192, 255);
    c.closePath();
    c.fill();

    return {
      src: off.toDataURL("image/png"),
      settings: {
        eyes: [
          { x: 0.414, y: 0.375, w: 0.078, h: 0.044 },
          { x: 0.586, y: 0.375, w: 0.078, h: 0.044 }
        ],
        face: { x: 0.5, y: 0.455, w: 0.175, h: 0.255 },
        wind: { x: 1, y: -0.2 },
        body: [[[0.10, 0.72], [0.90, 0.72], [0.96, 1.0], [0.04, 1.0]]],
        hand: [],
        fingers: []
      }
    };
  }

  // ---------- Photo Loading & Exports ----------
  function load(src, newSettings) {
    const img = new Image();
    img.onload = () => {
      image = img;
      if (newSettings) {
        settings = Object.assign({}, newSettings);
        if (newSettings.wind) settings.wind = Object.assign({}, newSettings.wind);
      }
      animTime = 0;
      paused = false;
      updatePlayStateUI();
      showStudioWorkspace();
      build();
      syncAllControls();
    };
    img.src = src;
  }

  function loadFile(file) {
    if (!file || !file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => {
      const base = window.PORTRAIT_SETTINGS || {};
      load(reader.result, {
        eyes: [],
        face: base.face || { x: 0.5, y: 0.42, w: 0.18, h: 0.28 },
        wind: Object.assign({}, settings.wind || base.wind || { x: 1, y: -0.2 }),
        body: [],
        hand: [],
        fingers: []
      });
      showToast("Photo loaded locally. Press <b>C</b> or click <b>Calibrate</b> to map eyes &amp; chin.", 6000);
    };
    reader.readAsDataURL(file);
  }

  function exportPNG() {
    if (!image) return;
    const dpr = canvas.width / window.innerWidth;
    const out = document.createElement("canvas");
    out.width = Math.round(stage.w * dpr);
    out.height = Math.round(stage.h * dpr);
    out.getContext("2d").drawImage(canvas, stage.x * dpr, stage.y * dpr, out.width, out.height, 0, 0, out.width, out.height);
    const a = document.createElement("a");
    const slug = (config.studioName || "devpix").toLowerCase().replace(/[^a-z0-9]+/g, "-");
    a.download = `${slug}-ascii-portrait.png`;
    a.href = out.toDataURL("image/png");
    a.click();
    showToast("Saved PNG snapshot.", 2400);
  }

  function formatSettingsSnippet() {
    const clean = {
      eyes: settings.eyes || [],
      face: settings.face || { x: 0.5, y: 0.42, w: 0.18, h: 0.28 },
      wind: settings.wind || { x: 1, y: -0.2 },
      body: settings.body || [],
      hand: settings.hand || [],
      fingers: settings.fingers || []
    };
    return JSON.stringify(clean, null, 2);
  }

  function downloadMyPortraitJS() {
    if (!image) return;
    let src = image.src || "";
    if (!src.startsWith("data:")) {
      const tmp = document.createElement("canvas");
      tmp.width = image.width;
      tmp.height = image.height;
      tmp.getContext("2d").drawImage(image, 0, 0);
      src = tmp.toDataURL("image/png");
    }
    const payload = formatSettingsSnippet();
    const content =
      `// Your portrait: settings + embedded photo. Exported from ${config.studioName || "DevPix"}.\n` +
      `window.PORTRAIT_SETTINGS = ${payload};\n\n` +
      `window.PORTRAIT_SRC = ${JSON.stringify(src)};\n`;

    const blob = new Blob([content], { type: "application/javascript" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "my-portrait.js";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast("Downloaded <b>my-portrait.js</b>.", 4200);
  }

  function copySettingsSnippet() {
    const code = formatSettingsSnippet();
    if (navigator.clipboard) {
      navigator.clipboard.writeText(code).then(
        () => showToast("Settings copied to clipboard.", 2400),
        () => showToast("Copy failed.", 2400)
      );
    }
  }

  // ---------- 3-Point Calibration Workflow ----------
  const CALIB_PROMPTS = [
    "Click the centre of the eye on the <b>left</b> side of the screen.",
    "Click the centre of the eye on the <b>right</b> side of the screen.",
    "Click the <b>bottom of the chin</b>."
  ];

  function updateCalibHUD() {
    const hud = document.getElementById("calib-hud");
    if (!calib || calib.done) {
      hud.hidden = true;
      updateStatusPill();
      return;
    }
    hud.hidden = false;
    const step = calib.pts.length;
    for (let i = 1; i <= 3; i++) {
      const el = document.getElementById(`calib-step-${i}`);
      el.classList.toggle("is-active", step === i - 1);
      el.classList.toggle("is-done", step > i - 1);
    }
    document.getElementById("calib-instruction").innerHTML = CALIB_PROMPTS[step] || "";
    document.getElementById("btn-calib-undo").disabled = step === 0;
    document.getElementById("btn-calib-peek").classList.toggle("is-active", peekOriginal);
    updateStatusPill();
  }

  function startCalib() {
    if (!image) return;
    const revealSpan = Math.max(0.8, config.revealSeconds);
    animTime = Math.max(animTime, revealSpan + 6);
    calib = { pts: [], done: false };
    peekOriginal = true;
    showToast("");
    updateCalibHUD();
  }

  function cancelCalib() {
    calib = null;
    peekOriginal = false;
    document.getElementById("btn-peek").classList.remove("is-active");
    updateCalibHUD();
  }

  function calibClick(x, y) {
    calib.pts.push([(x - offsetX) / (cols * cellW), (y - offsetY) / (rows * cellH)]);
    const n = calib.pts.length;
    if (n < 3) {
      updateCalibHUD();
      return;
    }
    const [[lx, ly], [rx, ry], [, chinY]] = calib.pts;
    const dx = Math.abs(rx - lx), eyeY = (ly + ry) / 2, aspect = image.width / image.height;
    const r3 = (v) => Math.round(v * 1000) / 1000;
    const ew = r3(dx * 0.45), eh = r3(dx * 0.45 * aspect * 0.42);
    const eyesSet = [{ x: r3(lx), y: r3(ly), w: ew, h: eh }, { x: r3(rx), y: r3(ry), w: ew, h: eh }];
    const faceSet = { x: r3((lx + rx) / 2), y: r3(eyeY + (chinY - eyeY) * 0.25), w: r3(dx), h: r3((chinY - eyeY) * 0.83) };
    settings = Object.assign({}, settings, { eyes: eyesSet, face: faceSet });
    calib = { pts: [], done: true };
    peekOriginal = false;
    document.getElementById("btn-peek").classList.remove("is-active");
    updateCalibHUD();
    build();
    syncCalibReadout();

    const code = `eyes: [\n  ${JSON.stringify(eyesSet[0])},\n  ${JSON.stringify(eyesSet[1])}\n],\nface: ${JSON.stringify(faceSet)},`
      .replace(/"(\w+)":/g, "$1: ").replace(/,(?=\w)/g, ", ");
    if (navigator.clipboard) navigator.clipboard.writeText(code).catch(() => {});

    showToast(
      `Calibration applied — blinking &amp; eye tracking enabled.<pre>${code}</pre>` +
      `<div class="toast-actions">` +
      `<button type="button" class="v-btn-sm v-btn-solid" id="toast-dl-js">Download my-portrait.js</button>` +
      `<button type="button" class="v-btn-sm v-btn-outline" id="toast-toggle-debug">Overlay (D)</button>` +
      `<button type="button" class="v-btn-sm v-btn-outline" id="toast-dismiss">Done</button>` +
      `</div>`,
      0
    );
    document.getElementById("toast-dl-js")?.addEventListener("click", downloadMyPortraitJS);
    document.getElementById("toast-toggle-debug")?.addEventListener("click", () => {
      debug = !debug;
      document.getElementById("chk-debug").checked = debug;
      updateStatusPill();
    });
    document.getElementById("toast-dismiss")?.addEventListener("click", () => {
      calib = null;
      showToast("");
    });
  }

  // ---------- UI Initialization & Binding ----------
  const welcomeEl = document.getElementById("welcome");
  const studioUiEl = document.getElementById("studio-ui");
  const drawerEl = document.getElementById("studio-drawer");
  const toastEl = document.getElementById("toast");
  const dropOverlayEl = document.getElementById("drop-overlay");
  const shortcutsModalEl = document.getElementById("shortcuts-modal");
  const zenExitEl = document.getElementById("zen-exit");

  function applyBranding() {
    const name = (config.studioName || "DevPix").trim() || "DevPix";
    document.title = `${name} — ASCII Portraits`;
    const welcomeName = document.getElementById("welcome-studio-name");
    if (welcomeName) {
      welcomeName.textContent = name;
      welcomeName.hidden = name.toLowerCase() === "devpix";
    }
    document.getElementById("hud-studio-name").textContent = name;
  }

  function showStudioWorkspace() {
    welcomeEl.hidden = true;
    studioUiEl.hidden = zenMode;
    zenExitEl.hidden = !zenMode;
  }

  function showToast(html, duration = 4200) {
    clearTimeout(toastTimer);
    if (!html) {
      toastEl.hidden = true;
      toastEl.innerHTML = "";
      return;
    }
    toastEl.innerHTML = html;
    toastEl.hidden = false;
    if (duration > 0) {
      toastTimer = setTimeout(() => {
        if (!calib) showToast("");
      }, duration);
    }
  }

  function updateHudMeta() {
    const meta = document.getElementById("hud-stats");
    if (!image) meta.textContent = "NO PHOTO";
    else meta.textContent = `${cols}×${rows} · ${cells.length.toLocaleString()} glyphs`;
  }

  function updateStatusPill() {
    const pill = document.getElementById("status-pill");
    const txt = document.getElementById("status-text");
    if (calib && !calib.done) {
      pill.hidden = false;
      txt.textContent = `CALIBRATING ${calib.pts.length + 1}/3`;
    } else if (paused) {
      pill.hidden = false;
      txt.textContent = "PAUSED";
    } else if (debug) {
      pill.hidden = false;
      txt.textContent = "GEOMETRY";
    } else if (peekOriginal) {
      pill.hidden = false;
      txt.textContent = "ORIGINAL";
    } else {
      pill.hidden = true;
    }
  }

  function updatePlayStateUI() {
    document.getElementById("label-play-pause").textContent = paused ? "Play" : "Pause";
    document.getElementById("btn-play-pause").classList.toggle("is-active", paused);
    updateStatusPill();
  }

  function syncCalibReadout() {
    const box = document.getElementById("calib-readout");
    if (box) box.textContent = formatSettingsSnippet();
  }

  function updateWindPadUI() {
    const w = settings.wind || { x: 1, y: -0.2 };
    const maxR = 32;
    const mag = Math.hypot(w.x, w.y);
    const scale = mag > 1.5 ? 1.5 / mag : 1;
    const nx = (w.x * scale) / 1.5;
    const ny = (w.y * scale) / 1.5;
    const px = nx * maxR, py = ny * maxR;

    const dot = document.getElementById("wind-dot");
    const line = document.getElementById("wind-vector-line");
    dot.style.left = `calc(50% + ${px}px)`;
    dot.style.top = `calc(50% + ${py}px)`;
    const len = Math.hypot(px, py);
    const ang = Math.atan2(py, px) * (180 / Math.PI);
    line.style.width = `${len}px`;
    line.style.transform = `translateY(-50%) rotate(${ang}deg)`;
    document.getElementById("val-wind-vec").textContent = `x: ${w.x.toFixed(2)}, y: ${w.y.toFixed(2)}`;
  }

  function buildDynamicSelectors() {
    const pGrid = document.getElementById("palette-grid");
    pGrid.innerHTML = "";
    Object.entries(PALETTES).forEach(([key, pal]) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "palette-card";
      btn.dataset.palette = key;
      btn.innerHTML = `<span class="palette-swatch" style="background:${pal.swatch}"></span><span class="palette-name">${pal.name}</span>`;
      btn.addEventListener("click", () => {
        config.palette = key;
        if (pal.dark) config.lastDarkPalette = key;
        persistConfig();
        applyTheme();
        syncAllControls();
      });
      pGrid.appendChild(btn);
    });

    const rGrid = document.getElementById("ramp-presets");
    rGrid.innerHTML = "";
    Object.entries(RAMP_PRESETS).forEach(([key, item]) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chip-btn";
      btn.dataset.ramp = key;
      btn.textContent = item.label;
      btn.addEventListener("click", () => {
        config.rampPreset = key;
        if (item.ramp) config.customRamp = item.ramp;
        persistConfig();
        applyTheme();
        syncAllControls();
      });
      rGrid.appendChild(btn);
    });
  }

  function syncAllControls() {
    applyBranding();

    document.querySelectorAll(".palette-card").forEach((el) => {
      el.classList.toggle("is-active", el.dataset.palette === config.palette);
    });
    document.querySelectorAll(".chip-btn").forEach((el) => {
      el.classList.toggle("is-active", el.dataset.ramp === config.rampPreset);
    });

    document.getElementById("input-custom-ramp").value = activeRamp();
    document.getElementById("ctrl-char-size").value = config.charSize;
    document.getElementById("val-char-size").textContent = `${config.charSize} px`;
    document.getElementById("ctrl-contrast").value = config.contrast;
    document.getElementById("val-contrast").textContent = config.contrast.toFixed(1);
    document.getElementById("ctrl-bg-cutoff").value = config.bgThreshold;
    document.getElementById("val-bg-cutoff").textContent = config.bgThreshold.toFixed(2);
    document.getElementById("ctrl-feather").value = config.featherPx;
    document.getElementById("val-feather").textContent = `${config.featherPx} px`;

    document.getElementById("ctrl-bloom").value = config.bloom;
    document.getElementById("val-bloom").textContent = `${Math.round(config.bloom * 100)}%`;
    document.getElementById("ctrl-grain").value = config.grain;
    document.getElementById("val-grain").textContent = `${Math.round(config.grain * 100)}%`;
    document.getElementById("ctrl-vignette").value = config.vignette;
    document.getElementById("val-vignette").textContent = `${Math.round(config.vignette * 100)}%`;
    document.getElementById("ctrl-backdrop").value = config.backdropAlpha;
    document.getElementById("val-backdrop").textContent = `${Math.round(config.backdropAlpha * 100)}%`;

    document.getElementById("ctrl-reveal").value = config.revealSeconds;
    document.getElementById("val-reveal").textContent = `${config.revealSeconds.toFixed(1)} s`;
    document.getElementById("ctrl-breath").value = config.breathAmount;
    document.getElementById("val-breath").textContent = `${config.breathAmount.toFixed(1)}x`;
    document.getElementById("ctrl-wind-power").value = config.windStrength;
    document.getElementById("val-wind-power").textContent = `${config.windStrength.toFixed(1)}x`;

    document.getElementById("chk-blink").checked = config.enableBlink;
    document.getElementById("chk-gaze").checked = config.enableGaze;
    document.getElementById("chk-cursor-fx").checked = config.enableCursorFx;
    document.getElementById("chk-dust").checked = config.enableDust;
    document.getElementById("chk-debug").checked = debug;

    document.getElementById("input-studio-name").value = config.studioName;
    document.getElementById("wp-studio-name").value = config.studioName;
    document.getElementById("input-signature").value = config.signature;
    document.getElementById("wp-signature").value = config.signature;
    document.getElementById("select-sig-pos").value = config.signaturePos;

    updateWindPadUI();
    syncCalibReadout();
    updateHudMeta();
  }

  function setDrawerOpen(open) {
    drawerEl.classList.toggle("is-closed", !open);
    document.getElementById("btn-toggle-drawer").classList.toggle("is-active", open);
  }

  function switchTab(tabName) {
    document.querySelectorAll(".tab-btn").forEach((b) => {
      const active = b.dataset.tab === tabName;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-selected", active ? "true" : "false");
    });
    document.querySelectorAll(".tab-pane").forEach((p) => {
      const active = p.id === `tab-${tabName}`;
      p.classList.toggle("is-active", active);
      p.hidden = !active;
    });
  }

  function toggleZen() {
    if (!image) return;
    zenMode = !zenMode;
    studioUiEl.hidden = zenMode;
    zenExitEl.hidden = !zenMode;
  }

  function toggleDarkPaper() {
    const isCurrentlyDark = (PALETTES[config.palette] || PALETTES.obsidian).dark;
    config.palette = isCurrentlyDark ? "paper" : (config.lastDarkPalette || "obsidian");
    persistConfig();
    applyTheme();
    syncAllControls();
  }

  function replayReveal() {
    animTime = 0;
    paused = false;
    updatePlayStateUI();
  }

  function launchDemo() {
    const demo = generateDemoPortrait();
    load(demo.src, demo.settings);
  }

  function bindControls() {
    let rebuildTimer = null;
    const scheduleRebuild = () => {
      clearTimeout(rebuildTimer);
      rebuildTimer = setTimeout(() => build(), 55);
    };

    const bindRange = (id, key, onInput, rebuild = false) => {
      const el = document.getElementById(id);
      el.addEventListener("input", () => {
        config[key] = parseFloat(el.value);
        persistConfig();
        onInput(config[key]);
        if (rebuild) scheduleRebuild();
      });
    };

    bindRange("ctrl-char-size", "charSize", (v) => {
      document.getElementById("val-char-size").textContent = `${v} px`;
    }, true);
    bindRange("ctrl-contrast", "contrast", (v) => {
      document.getElementById("val-contrast").textContent = v.toFixed(1);
    }, true);
    bindRange("ctrl-bg-cutoff", "bgThreshold", (v) => {
      document.getElementById("val-bg-cutoff").textContent = v.toFixed(2);
    }, true);
    bindRange("ctrl-feather", "featherPx", (v) => {
      document.getElementById("val-feather").textContent = `${v} px`;
    }, true);

    bindRange("ctrl-bloom", "bloom", (v) => {
      document.getElementById("val-bloom").textContent = `${Math.round(v * 100)}%`;
    });
    bindRange("ctrl-grain", "grain", (v) => {
      document.getElementById("val-grain").textContent = `${Math.round(v * 100)}%`;
    });
    bindRange("ctrl-vignette", "vignette", (v) => {
      document.getElementById("val-vignette").textContent = `${Math.round(v * 100)}%`;
    });
    bindRange("ctrl-backdrop", "backdropAlpha", (v) => {
      document.getElementById("val-backdrop").textContent = `${Math.round(v * 100)}%`;
    });

    bindRange("ctrl-reveal", "revealSeconds", (v) => {
      document.getElementById("val-reveal").textContent = `${v.toFixed(1)} s`;
    }, true);
    bindRange("ctrl-breath", "breathAmount", (v) => {
      document.getElementById("val-breath").textContent = `${v.toFixed(1)}x`;
    });
    bindRange("ctrl-wind-power", "windStrength", (v) => {
      document.getElementById("val-wind-power").textContent = `${v.toFixed(1)}x`;
    });

    document.getElementById("input-custom-ramp").addEventListener("input", (e) => {
      config.rampPreset = "custom";
      config.customRamp = e.target.value;
      persistConfig();
      applyTheme();
      document.querySelectorAll(".chip-btn").forEach((el) => {
        el.classList.toggle("is-active", el.dataset.ramp === "custom");
      });
    });

    const bindCheck = (id, key) => {
      document.getElementById(id).addEventListener("change", (e) => {
        config[key] = e.target.checked;
        persistConfig();
      });
    };
    bindCheck("chk-blink", "enableBlink");
    bindCheck("chk-gaze", "enableGaze");
    bindCheck("chk-cursor-fx", "enableCursorFx");
    bindCheck("chk-dust", "enableDust");

    document.getElementById("chk-debug").addEventListener("change", (e) => {
      debug = e.target.checked;
      updateStatusPill();
    });

    const windPad = document.getElementById("wind-pad");
    let draggingWind = false;
    const setWindFromPointer = (ev) => {
      const rect = windPad.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const maxR = rect.width * 0.4;
      let dx = (ev.clientX - cx) / maxR;
      let dy = (ev.clientY - cy) / maxR;
      const len = Math.hypot(dx, dy);
      if (len > 1) { dx /= len; dy /= len; }
      settings.wind = {
        x: Math.round(dx * 1.5 * 100) / 100,
        y: Math.round(dy * 1.5 * 100) / 100
      };
      updateWindPadUI();
    };
    windPad.addEventListener("pointerdown", (e) => {
      draggingWind = true;
      windPad.setPointerCapture(e.pointerId);
      setWindFromPointer(e);
    });
    windPad.addEventListener("pointermove", (e) => {
      if (draggingWind) setWindFromPointer(e);
    });
    windPad.addEventListener("pointerup", () => { draggingWind = false; });
    document.getElementById("btn-reset-wind").addEventListener("click", () => {
      settings.wind = { x: 1, y: -0.2 };
      updateWindPadUI();
    });

    const bindText = (id, key, mirrorId = null) => {
      document.getElementById(id).addEventListener("input", (e) => {
        config[key] = e.target.value;
        if (mirrorId) document.getElementById(mirrorId).value = e.target.value;
        persistConfig();
        applyBranding();
      });
    };
    bindText("input-studio-name", "studioName", "wp-studio-name");
    bindText("wp-studio-name", "studioName", "input-studio-name");
    bindText("input-signature", "signature", "wp-signature");
    bindText("wp-signature", "signature", "input-signature");

    document.getElementById("select-sig-pos").addEventListener("change", (e) => {
      config.signaturePos = e.target.value;
      persistConfig();
    });

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });
    document.getElementById("btn-toggle-drawer").addEventListener("click", () => {
      setDrawerOpen(drawerEl.classList.contains("is-closed"));
    });
    document.getElementById("btn-close-drawer").addEventListener("click", () => setDrawerOpen(false));
    document.getElementById("brand-pill").addEventListener("click", () => {
      setDrawerOpen(true);
      switchTab("personal");
    });

    document.getElementById("btn-peek").addEventListener("click", () => {
      peekOriginal = !peekOriginal;
      document.getElementById("btn-peek").classList.toggle("is-active", peekOriginal);
      updateStatusPill();
    });
    document.getElementById("btn-zen").addEventListener("click", toggleZen);
    zenExitEl.addEventListener("click", toggleZen);

    document.getElementById("btn-play-pause").addEventListener("click", () => {
      paused = !paused;
      updatePlayStateUI();
    });
    document.getElementById("btn-replay").addEventListener("click", replayReveal);
    document.getElementById("btn-calibrate").addEventListener("click", startCalib);
    document.getElementById("btn-start-calib").addEventListener("click", startCalib);
    document.getElementById("btn-cycle-theme").addEventListener("click", toggleDarkPaper);
    document.getElementById("btn-export-png").addEventListener("click", exportPNG);
    document.getElementById("btn-save-png-panel").addEventListener("click", exportPNG);
    document.getElementById("btn-download-js").addEventListener("click", downloadMyPortraitJS);
    document.getElementById("btn-copy-config").addEventListener("click", copySettingsSnippet);

    document.getElementById("btn-reset-all").addEventListener("click", () => {
      config = Object.assign({}, DEFAULT_CONFIG);
      try { localStorage.removeItem(STORAGE_KEY); localStorage.removeItem("ascii-theme"); } catch (_) {}
      debug = false;
      build();
      syncAllControls();
      showToast("Defaults restored.", 2200);
    });

    document.getElementById("btn-calib-peek").addEventListener("click", () => {
      peekOriginal = !peekOriginal;
      updateCalibHUD();
    });
    document.getElementById("btn-calib-undo").addEventListener("click", () => {
      if (calib && calib.pts.length) {
        calib.pts.pop();
        updateCalibHUD();
      }
    });
    document.getElementById("btn-calib-cancel").addEventListener("click", cancelCalib);

    // Landing navigation & buttons
    const toggleWelcomePersonalize = () => {
      const box = document.getElementById("welcome-personalize");
      box.hidden = !box.hidden;
    };
    document.getElementById("btn-demo").addEventListener("click", launchDemo);
    document.getElementById("btn-top-demo").addEventListener("click", launchDemo);
    document.getElementById("nav-demo").addEventListener("click", launchDemo);
    document.getElementById("nav-personalize").addEventListener("click", toggleWelcomePersonalize);
    document.getElementById("btn-top-personalize").addEventListener("click", toggleWelcomePersonalize);
    document.getElementById("nav-theme").addEventListener("click", toggleDarkPaper);
    document.getElementById("nav-shortcuts").addEventListener("click", () => { shortcutsModalEl.hidden = false; });

    document.getElementById("btn-shortcuts").addEventListener("click", () => {
      shortcutsModalEl.hidden = false;
    });
    document.getElementById("btn-close-shortcuts").addEventListener("click", () => {
      shortcutsModalEl.hidden = true;
    });
    shortcutsModalEl.addEventListener("click", (e) => {
      if (e.target === shortcutsModalEl) shortcutsModalEl.hidden = true;
    });
  }

  // ---------- Drag & Drop + Canvas Interaction + Shortcuts ----------
  let dragDepth = 0;
  window.addEventListener("dragenter", (e) => {
    e.preventDefault();
    dragDepth++;
    dropOverlayEl.hidden = false;
  });
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("dragleave", () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dropOverlayEl.hidden = true;
  });
  window.addEventListener("drop", (e) => {
    e.preventDefault();
    dragDepth = 0;
    dropOverlayEl.hidden = true;
    loadFile(e.dataTransfer.files[0]);
  });

  const picker = document.getElementById("picker");
  if (picker) {
    picker.addEventListener("change", () => {
      if (picker.files[0]) loadFile(picker.files[0]);
      picker.value = "";
    });
  }

  const setMouse = (x, y) => {
    if (!mouse.active && mouse.presence < 0.05) { mouse.sx = x; mouse.sy = y; }
    mouse.x = x;
    mouse.y = y;
    mouse.active = true;
  };
  window.addEventListener("pointermove", (e) => setMouse(e.clientX, e.clientY));
  document.addEventListener("pointerleave", () => { mouse.active = false; });
  window.addEventListener("blur", () => { mouse.active = false; });

  canvas.addEventListener("pointerdown", (e) => {
    if (calib && calib.done) { calib = null; showToast(""); return; }
    if (calib) { calibClick(e.clientX, e.clientY); return; }
    setMouse(e.clientX, e.clientY);
    if (config.enableCursorFx && cells.length) {
      ripples.push({ x: e.clientX, y: e.clientY, t: animTime });
    }
  });

  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    if (k === "escape") {
      if (!shortcutsModalEl.hidden) { shortcutsModalEl.hidden = true; return; }
      if (calib && !calib.done) { cancelCalib(); return; }
      if (calib && calib.done) { calib = null; showToast(""); return; }
      if (zenMode) { toggleZen(); return; }
      return;
    }

    if (e.target && e.target.matches && e.target.matches("input, textarea, select")) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    if (k === " ") {
      if (image) { e.preventDefault(); paused = !paused; updatePlayStateUI(); }
    } else if (k === "t") {
      toggleDarkPaper();
    } else if (k === "s") {
      exportPNG();
    } else if (k === "r") {
      if (image) replayReveal();
    } else if (k === "d") {
      if (image) {
        debug = !debug;
        document.getElementById("chk-debug").checked = debug;
        updateStatusPill();
      }
    } else if (k === "c") {
      startCalib();
    } else if (k === "h") {
      toggleZen();
    } else if (e.key === "?") {
      shortcutsModalEl.hidden = !shortcutsModalEl.hidden;
    }
  });

  let resizeTimer;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(build, 150);
  });

  // ---------- Boot ----------
  buildDynamicSelectors();
  bindControls();
  syncAllControls();
  if (window.innerWidth <= 900) setDrawerOpen(false);
  build();

  if (window.PORTRAIT_SRC) {
    load(window.PORTRAIT_SRC);
  } else {
    welcomeEl.hidden = false;
    studioUiEl.hidden = true;
  }
  requestAnimationFrame(frame);
})();
