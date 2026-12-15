// Colour maths: seasonal colour analysis, palette matching, outfit harmony.
const Color = (() => {

  function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return { r: 128, g: 128, b: 128 };
    const n = parseInt(m[1], 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function rgbToHex({ r, g, b }) {
    const c = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
    return '#' + c(r) + c(g) + c(b);
  }

  function rgbToHsl({ r, g, b }) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = ((g - b) / d + (g < b ? 6 : 0));
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
    }
    return { h, s, l };
  }

  function dist(a, b) {
    return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
  }

  // ---- Seasonal palettes (curated, prototype-level) ----
  const SEASONS = {
    spring: {
      name: 'Warm Spring', emoji: '🌷',
      desc: 'Warm and light. You glow in fresh, sunny colours with golden undertones — think a garden in May.',
      best: ['#ff6f61', '#ffb07c', '#f88379', '#f5c242', '#7fd1c5', '#40c4b0', '#7cb854', '#ff8c69', '#ffd166', '#66cdaa'],
      neutrals: ['#f8f1e4', '#c19a6b', '#b8afa4', '#5b7065'],
      avoid: ['#101010', '#6e1e3c', '#a9849b', '#3a3f45'],
    },
    summer: {
      name: 'Cool Summer', emoji: '🫐',
      desc: 'Cool and soft. Dusty, misty colours with blue undertones flatter you most — like a seaside morning.',
      best: ['#a3c7e8', '#e8a9b8', '#b79fd4', '#a8d8c8', '#b3446c', '#8898d8', '#6d9bc3', '#c9a0dc', '#7fb2b8', '#d8909f'],
      neutrals: ['#f5f5f2', '#9aa0a6', '#8d8299', '#33415c'],
      avoid: ['#e86a17', '#d99e2b', '#c1541b', '#b08860'],
    },
    autumn: {
      name: 'Warm Autumn', emoji: '🍁',
      desc: 'Warm and deep. Rich, earthy colours with golden warmth suit you best — spices, leaves and amber.',
      best: ['#b7410e', '#708238', '#d4a017', '#c86f4a', '#3e5f3c', '#2f6f6a', '#c1541b', '#7c2e2b', '#9c6615', '#8a9a5b'],
      neutrals: ['#f3e9d2', '#5c4033', '#b08860', '#4a4a3a'],
      avoid: ['#f6c6d8', '#a9b0bc', '#d62598', '#a3c7e8'],
    },
    winter: {
      name: 'Cool Winter', emoji: '❄️',
      desc: 'Cool and deep. Clear, high-contrast colours with blue undertones make you shine — jewel tones and true black and white.',
      best: ['#c8102e', '#2242a8', '#009b77', '#d0208c', '#6c3fa0', '#1f2a56', '#00868b', '#e0115f', '#4b0082', '#0f52ba'],
      neutrals: ['#101010', '#ffffff', '#3a3f45', '#8c93a1'],
      avoid: ['#d4a017', '#b7410e', '#c19a6b', '#ffb07c'],
    },
  };

  // Estimate a colour season from tapped samples of skin, hair and eyes.
  function analyzeSeason(skin, hair, eyes) {
    const sh = rgbToHsl(skin), hh = rgbToHsl(hair), eh = rgbToHsl(eyes);
    const sum = skin.r + skin.g + skin.b || 1;
    const warmth = (skin.r - skin.b) / sum; // golden vs rosy undertone
    let warmScore = 0;
    warmScore += warmth > 0.115 ? 1 : -1;
    warmScore += (sh.h >= 20 && sh.h <= 55) ? 1 : -1;
    if (hh.s > 0.18 && hh.h >= 15 && hh.h <= 45) warmScore += 1;       // golden / auburn hair
    else if (hh.s < 0.10 || hh.h > 180) warmScore -= 1;                 // ash / black / cool hair
    const warm = warmScore > 0;
    const depth = 0.55 * hh.l + 0.25 * sh.l + 0.20 * eh.l;
    const light = depth > 0.42;
    const season = warm ? (light ? 'spring' : 'autumn') : (light ? 'summer' : 'winter');
    return { season, warm, light };
  }

  // How well does an item colour sit within a season's palette?
  // Returns 'great' | 'ok' | 'clash' | 'neutral'
  function paletteVerdict(hex, seasonKey) {
    const p = SEASONS[seasonKey];
    if (!p || !hex) return 'ok';
    const rgb = hexToRgb(hex);
    const hsl = rgbToHsl(rgb);
    if (hsl.s < 0.14 || hsl.l > 0.93 || hsl.l < 0.09) return 'neutral';
    const dBest = Math.min(...p.best.map((c) => dist(rgb, hexToRgb(c))));
    const dAvoid = Math.min(...p.avoid.map((c) => dist(rgb, hexToRgb(c))));
    if (dBest < 95 && dBest <= dAvoid) return 'great';
    if (dAvoid < 80 && dAvoid < dBest * 0.8) return 'clash';
    return 'ok';
  }

  // Do two item colours work together? 2 = lovely, 1 = bold but fine, 0 = risky.
  function harmony(hexA, hexB) {
    const A = rgbToHsl(hexToRgb(hexA)), B = rgbToHsl(hexToRgb(hexB));
    const neutral = (c) => c.s < 0.16 || c.l > 0.9 || c.l < 0.12;
    if (neutral(A) || neutral(B)) return 2;
    let d = Math.abs(A.h - B.h);
    if (d > 180) d = 360 - d;
    if (d < 45) return 2;
    if (d > 140) return 1;
    return 0;
  }

  // Dominant colour of an item cut-out (ignores transparent pixels).
  function dominantColor(canvas) {
    const ctx = canvas.getContext('2d');
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const bins = new Map();
    for (let i = 0; i < data.length; i += 16) {
      if (data[i + 3] < 200) continue;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const hsl = rgbToHsl({ r, g, b });
      if (hsl.l > 0.97) continue;
      const key = `${Math.round(hsl.h / 24)}|${Math.round(hsl.s * 4)}|${Math.round(hsl.l * 5)}`;
      const e = bins.get(key) || { n: 0, r: 0, g: 0, b: 0 };
      e.n++; e.r += r; e.g += g; e.b += b;
      bins.set(key, e);
    }
    let best = null;
    for (const e of bins.values()) if (!best || e.n > best.n) best = e;
    if (!best) return '#cccccc';
    return rgbToHex({ r: best.r / best.n, g: best.g / best.n, b: best.b / best.n });
  }

  // Friendly name for a colour, for labels.
  function colorName(hex) {
    const { h, s, l } = rgbToHsl(hexToRgb(hex));
    if (s < 0.14) {
      if (l < 0.15) return 'black';
      if (l < 0.35) return 'charcoal';
      if (l < 0.65) return 'grey';
      if (l < 0.92) return 'light grey';
      return 'white';
    }
    if (l < 0.35 && h >= 15 && h <= 50) return 'brown';
    if (h < 15 || h >= 345) return 'red';
    if (h < 40) return 'orange';
    if (h < 65) return 'yellow';
    if (h < 150) return 'green';
    if (h < 200) return 'teal';
    if (h < 250) return 'blue';
    if (h < 290) return 'purple';
    return 'pink';
  }

  return { hexToRgb, rgbToHex, rgbToHsl, dist, SEASONS, analyzeSeason, paletteVerdict, harmony, dominantColor, colorName };
})();
