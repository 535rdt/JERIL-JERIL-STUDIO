function readFileRawAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function loadHtmlImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

export function colorDist(r1, g1, b1, r2, g2, b2) {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  // Weighted perceptual RGB distance (sensitive to luminance & hue)
  return Math.sqrt(0.3 * dr * dr + 0.59 * dg * dg + 0.11 * db * db);
}

/**
 * Finds the dominant background color from pixels around the 4 outer edges.
 */
export function samplePerimeterBgColor(data, w, h) {
  const buckets = new Map();
  const addPixel = (x, y) => {
    const idx = (y * w + x) * 4;
    const a = data[idx + 3];
    if (a < 20) return;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const key = `${r >> 4},${g >> 4},${b >> 4}`;
    let entry = buckets.get(key);
    if (!entry) {
      entry = { count: 0, sumR: 0, sumG: 0, sumB: 0 };
      buckets.set(key, entry);
    }
    entry.count += 1;
    entry.sumR += r;
    entry.sumG += g;
    entry.sumB += b;
  };

  const stepX = Math.max(1, Math.floor(w / 120));
  const stepY = Math.max(1, Math.floor(h / 120));
  for (let x = 0; x < w; x += stepX) {
    addPixel(x, 0);
    if (h > 1) addPixel(x, 1);
    addPixel(x, h - 1);
    if (h > 2) addPixel(x, h - 2);
  }
  for (let y = 0; y < h; y += stepY) {
    addPixel(0, y);
    if (w > 1) addPixel(1, y);
    addPixel(w - 1, y);
    if (w > 2) addPixel(w - 2, y);
  }

  let best = null;
  for (const entry of buckets.values()) {
    if (!best || entry.count > best.count) {
      best = entry;
    }
  }
  if (!best || best.count === 0) {
    return { r: 255, g: 255, b: 255, hasAlreadyTransparent: true };
  }
  return {
    r: Math.round(best.sumR / best.count),
    g: Math.round(best.sumG / best.count),
    b: Math.round(best.sumB / best.count),
    hasAlreadyTransparent: false,
  };
}

/**
 * Pure Canvas perimeter flood-fill background removal.
 * Seeds from all transparent or background-matching pixels along the 4 edges,
 * preserves bright interior highlights on the product, and feathers silhouette edges.
 */
export function removeBackgroundOnImageData(imageData, options = {}) {
  const { width: w, height: h, data } = imageData;
  const totalPixels = w * h;
  if (totalPixels === 0) return { dataUrl: null, removedRatio: 0 };

  // If image already has significant transparency around borders, leave untouched
  let transparentEdgeCount = 0;
  let edgeSampleCount = 0;
  for (let x = 0; x < w; x += Math.max(1, Math.floor(w / 40))) {
    edgeSampleCount += 2;
    if (data[x * 4 + 3] < 20) transparentEdgeCount += 1;
    if (data[((h - 1) * w + x) * 4 + 3] < 20) transparentEdgeCount += 1;
  }
  if (edgeSampleCount > 0 && transparentEdgeCount / edgeSampleCount > 0.65) {
    return { alreadyTransparent: true, removedRatio: 0 };
  }

  const baseTol = Number(options.tolerance) || 26;
  const stepTol = Number(options.stepTolerance) || 12;
  const bg = samplePerimeterBgColor(data, w, h);

  const runFlood = (tol, sTol) => {
    const visited = new Uint8Array(totalPixels);
    const removed = new Uint8Array(totalPixels);
    const queue = new Int32Array(totalPixels);
    let head = 0;
    let tail = 0;

    const trySeed = (idx) => {
      if (visited[idx]) return;
      visited[idx] = 1;
      const p = idx * 4;
      const a = data[p + 3];
      if (a < 20) {
        removed[idx] = 1;
        queue[tail++] = idx;
        return;
      }
      const d = colorDist(data[p], data[p + 1], data[p + 2], bg.r, bg.g, bg.b);
      if (d <= tol * 1.15) {
        removed[idx] = 1;
        queue[tail++] = idx;
      }
    };

    for (let x = 0; x < w; x++) {
      trySeed(x);
      trySeed((h - 1) * w + x);
    }
    for (let y = 1; y < h - 1; y++) {
      trySeed(y * w);
      trySeed(y * w + (w - 1));
    }

    const maxShadowDist = tol * 1.85;
    while (head < tail) {
      const curr = queue[head++];
      const cx = curr % w;
      const cy = (curr - cx) / w;
      const cp = curr * 4;
      const cr = data[cp];
      const cg = data[cp + 1];
      const cb = data[cp + 2];

      // 4-connected neighbors prevent diagonal edge leaking
      const neighbors = [];
      if (cx > 0) neighbors.push(curr - 1);
      if (cx + 1 < w) neighbors.push(curr + 1);
      if (cy > 0) neighbors.push(curr - w);
      if (cy + 1 < h) neighbors.push(curr + w);

      for (let i = 0; i < neighbors.length; i++) {
        const nIdx = neighbors[i];
        if (visited[nIdx]) continue;
        visited[nIdx] = 1;
        const np = nIdx * 4;
        if (data[np + 3] < 20) {
          removed[nIdx] = 1;
          queue[tail++] = nIdx;
          continue;
        }
        const nr = data[np];
        const ng = data[np + 1];
        const nb = data[np + 2];
        const dBg = colorDist(nr, ng, nb, bg.r, bg.g, bg.b);
        if (dBg <= tol) {
          removed[nIdx] = 1;
          queue[tail++] = nIdx;
        } else if (dBg <= maxShadowDist) {
          const dStep = colorDist(nr, ng, nb, cr, cg, cb);
          if (dStep <= sTol) {
            removed[nIdx] = 1;
            queue[tail++] = nIdx;
          }
        }
      }
    }
    return { removed, removedCount: tail };
  };

  let pass = runFlood(baseTol, stepTol);
  // Safety retry with tighter tolerance if flood-fill consumed nearly the entire product
  if (pass.removedCount / totalPixels > 0.96) {
    pass = runFlood(Math.max(10, Math.round(baseTol * 0.55)), Math.max(5, Math.round(stepTol * 0.55)));
  }
  if (pass.removedCount / totalPixels > 0.97) {
    return { alreadyTransparent: false, skippedSafety: true, removedRatio: 0 };
  }

  const { removed, removedCount } = pass;

  // Apply transparent alpha and soft 1-px edge feathering to remove halos
  const featherTol = baseTol * 1.65;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const p = idx * 4;
      if (removed[idx]) {
        data[p + 3] = 0;
        continue;
      }
      // Check if adjacent to a removed background pixel
      const touchesRemoved =
        (x > 0 && removed[idx - 1]) ||
        (x + 1 < w && removed[idx + 1]) ||
        (y > 0 && removed[idx - w]) ||
        (y + 1 < h && removed[idx + w]);
      if (touchesRemoved) {
        const dBg = colorDist(data[p], data[p + 1], data[p + 2], bg.r, bg.g, bg.b);
        if (dBg < featherTol) {
          const ratio = Math.max(0.18, Math.min(1, dBg / featherTol));
          data[p + 3] = Math.round(data[p + 3] * ratio);
        }
      }
    }
  }

  return {
    alreadyTransparent: false,
    removedRatio: removedCount / totalPixels,
  };
}

/**
 * Finds the tight bounding box of non-transparent product pixels (`alpha >= minAlpha`)
 * so footwear/products with large empty margins scale uniformly inside any photo box.
 */
export function computeOpaqueBounds(imageData, minAlpha = 40) {
  const { width: w, height: h, data } = imageData;
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < h; y++) {
    const rowOffset = y * w * 4;
    for (let x = 0; x < w; x++) {
      if (data[rowOffset + x * 4 + 3] >= minAlpha) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return null;
  }

  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;
  const emptyMarginX = (w - cropW) / Math.max(1, w);
  const emptyMarginY = (h - cropH) / Math.max(1, h);

  return {
    minX,
    minY,
    maxX,
    maxY,
    cropW,
    cropH,
    hasExcessMargin: emptyMarginX > 0.08 || emptyMarginY > 0.08,
  };
}

/**
 * Removes background from an image URL / DataURL, auto-trims excessive empty
 * transparent margins, and returns a crisp PNG DataURL.
 */
export async function removeBackgroundFromDataUrl(srcUrl, options = {}) {
  if (!srcUrl || typeof document === 'undefined') return srcUrl;
  const maxSide = Number(options.maxSide) || 1000;
  try {
    const img = await loadHtmlImage(srcUrl);
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    if (!iw || !ih) return srcUrl;

    const scale = Math.min(1, maxSide / Math.max(iw, ih));
    const w = Math.max(1, Math.round(iw * scale));
    const h = Math.max(1, Math.round(ih * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return srcUrl;

    ctx.drawImage(img, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);
    const res = removeBackgroundOnImageData(imgData, options);
    if (res.skippedSafety) {
      return srcUrl;
    }

    const removedBg = !res.alreadyTransparent && res.removedRatio > 0.01;
    const bounds = computeOpaqueBounds(imgData, 40);
    const shouldTrim = Boolean(bounds && bounds.hasExcessMargin);

    if (!removedBg && !shouldTrim) {
      return srcUrl;
    }

    ctx.putImageData(imgData, 0, 0);

    if (bounds && (shouldTrim || removedBg)) {
      const pad = Math.max(6, Math.round(Math.max(bounds.cropW, bounds.cropH) * 0.035));
      const outW = bounds.cropW + pad * 2;
      const outH = bounds.cropH + pad * 2;
      if (outW < w || outH < h) {
        const outCanvas = document.createElement('canvas');
        outCanvas.width = outW;
        outCanvas.height = outH;
        const outCtx = outCanvas.getContext('2d');
        if (outCtx) {
          outCtx.drawImage(
            canvas,
            bounds.minX,
            bounds.minY,
            bounds.cropW,
            bounds.cropH,
            pad,
            pad,
            bounds.cropW,
            bounds.cropH
          );
          return outCanvas.toDataURL('image/png');
        }
      }
    }

    return canvas.toDataURL('image/png');
  } catch {
    return srcUrl;
  }
}

/**
 * Reads an uploaded image File, scales cleanly if huge, and removes its background.
 */
export async function removeBackgroundFromFile(file, options = {}) {
  const rawUrl = await readFileRawAsDataUrl(file);
  return removeBackgroundFromDataUrl(rawUrl, options);
}
