// Photo magic: find separate clothing items in one photo taken against a
// plain-ish background (a bed, floor or wall), and cut them out with the
// background removed. No AI service needed — it works by comparing every
// pixel against the background colour sampled from the photo's edges.
const Segment = (() => {

  // Draw an image onto a canvas, capped at maxDim pixels on the long side.
  function toCanvas(img, maxDim = 1400) {
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    const scale = Math.min(1, maxDim / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * scale));
    c.height = Math.max(1, Math.round(h * scale));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c;
  }

  // Median colour of the border pixels = our best guess at the background.
  function borderColor(data, w, h) {
    const rs = [], gs = [], bs = [];
    const push = (i) => { rs.push(data[i]); gs.push(data[i + 1]); bs.push(data[i + 2]); };
    for (let x = 0; x < w; x += 2) { push(x * 4); push(((h - 1) * w + x) * 4); }
    for (let y = 0; y < h; y += 2) { push(y * w * 4); push((y * w + w - 1) * 4); }
    const med = (a) => a.sort((p, q) => p - q)[a.length >> 1];
    return { r: med(rs), g: med(gs), b: med(bs) };
  }

  // Find bounding boxes of distinct items. Returns { bg, boxes } in canvas coords.
  function detect(canvas, sensitivity = 42) {
    const sw = 220;
    const sh = Math.max(1, Math.round(canvas.height * sw / canvas.width));
    const sc = document.createElement('canvas');
    sc.width = sw; sc.height = sh;
    const sctx = sc.getContext('2d');
    sctx.drawImage(canvas, 0, 0, sw, sh);
    const data = sctx.getImageData(0, 0, sw, sh).data;
    const bg = borderColor(data, sw, sh);

    // Mark pixels that differ enough from the background.
    const mask = new Uint8Array(sw * sh);
    for (let p = 0, i = 0; p < sw * sh; p++, i += 4) {
      const d = Math.hypot(data[i] - bg.r, data[i + 1] - bg.g, data[i + 2] - bg.b);
      mask[p] = d > sensitivity ? 1 : 0;
    }

    // Connected components via flood fill.
    const seen = new Uint8Array(sw * sh);
    const boxes = [];
    const stack = [];
    for (let p = 0; p < sw * sh; p++) {
      if (!mask[p] || seen[p]) continue;
      let minX = sw, minY = sh, maxX = 0, maxY = 0, n = 0;
      stack.length = 0;
      stack.push(p); seen[p] = 1;
      while (stack.length) {
        const q = stack.pop(); n++;
        const x = q % sw, y = (q / sw) | 0;
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
        if (x > 0 && mask[q - 1] && !seen[q - 1]) { seen[q - 1] = 1; stack.push(q - 1); }
        if (x < sw - 1 && mask[q + 1] && !seen[q + 1]) { seen[q + 1] = 1; stack.push(q + 1); }
        if (y > 0 && mask[q - sw] && !seen[q - sw]) { seen[q - sw] = 1; stack.push(q - sw); }
        if (y < sh - 1 && mask[q + sw] && !seen[q + sw]) { seen[q + sw] = 1; stack.push(q + sw); }
      }
      if (n > sw * sh * 0.004) boxes.push({ x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 });
    }

    // Merge boxes that overlap or nearly touch (one garment can split into parts).
    const gap = Math.round(sw * 0.03);
    let merged = true;
    while (merged) {
      merged = false;
      outer:
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i], b = boxes[j];
          if (a.x < b.x + b.w + gap && b.x < a.x + a.w + gap &&
              a.y < b.y + b.h + gap && b.y < a.y + a.h + gap) {
            const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
            const w = Math.max(a.x + a.w, b.x + b.w) - x;
            const h = Math.max(a.y + a.h, b.y + b.h) - y;
            boxes.splice(j, 1);
            boxes[i] = { x, y, w, h };
            merged = true;
            break outer;
          }
        }
      }
    }

    // Scale back up to full canvas coordinates, with a little padding.
    const k = canvas.width / sw;
    const pad = 0.02 * canvas.width;
    return {
      bg,
      boxes: boxes.map((b) => {
        const x = Math.max(0, b.x * k - pad);
        const y = Math.max(0, b.y * k - pad);
        return {
          x, y,
          w: Math.min(canvas.width, (b.x + b.w) * k + pad) - x,
          h: Math.min(canvas.height, (b.y + b.h) * k + pad) - y,
        };
      }),
    };
  }

  // Cut one box out of the photo; optionally make the background transparent.
  function crop(canvas, box, opts = {}) {
    const { removeBg = true, bg = null, sensitivity = 42, maxDim = 700 } = opts;
    const scale = Math.min(1, maxDim / Math.max(box.w, box.h));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(box.w * scale));
    c.height = Math.max(1, Math.round(box.h * scale));
    const ctx = c.getContext('2d');
    ctx.drawImage(canvas, box.x, box.y, box.w, box.h, 0, 0, c.width, c.height);
    if (removeBg && bg) {
      const id = ctx.getImageData(0, 0, c.width, c.height);
      const d = id.data;
      const lo = sensitivity * 0.75, hi = sensitivity * 1.5;
      for (let i = 0; i < d.length; i += 4) {
        const dd = Math.hypot(d[i] - bg.r, d[i + 1] - bg.g, d[i + 2] - bg.b);
        if (dd <= lo) d[i + 3] = 0;
        else if (dd < hi) d[i + 3] = Math.round(255 * (dd - lo) / (hi - lo)); // soft edge
      }
      ctx.putImageData(id, 0, 0);
    }
    return c;
  }

  return { toCanvas, borderColor, detect, crop };
})();
