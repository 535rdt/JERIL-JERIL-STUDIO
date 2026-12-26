import {
  colorDist,
  computeOpaqueBounds,
  removeBackgroundFromDataUrl,
  samplePerimeterBgColor,
} from './bgRemover';

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

/**
 * Computes tight content bounds for either transparent PNGs or uniform-studio-background photos.
 * Only trims opaque backgrounds when >= 80% of the perimeter matches the dominant border color
 * so textured/real-scene photos are never accidentally cropped.
 */
export function computeSubjectFitBounds(imageData, padRatio = 0.025) {
  const { width: w, height: h, data } = imageData;
  if (!w || !h) return null;

  // 1. Check transparent border density first
  let transparentEdge = 0;
  let edgeSamples = 0;
  const stepX = Math.max(1, Math.floor(w / 40));
  const stepY = Math.max(1, Math.floor(h / 40));
  for (let x = 0; x < w; x += stepX) {
    edgeSamples += 2;
    if (data[x * 4 + 3] < 24) transparentEdge += 1;
    if (data[((h - 1) * w + x) * 4 + 3] < 24) transparentEdge += 1;
  }
  for (let y = 0; y < h; y += stepY) {
    edgeSamples += 2;
    if (data[(y * w) * 4 + 3] < 24) transparentEdge += 1;
    if (data[(y * w + (w - 1)) * 4 + 3] < 24) transparentEdge += 1;
  }

  if (edgeSamples > 0 && transparentEdge / edgeSamples > 0.65) {
    const bounds = computeOpaqueBounds(imageData, 40);
    if (!bounds) return null;
    const marginX = (w - bounds.cropW) / w;
    const marginY = (h - bounds.cropH) / h;
    if (marginX <= 0.05 && marginY <= 0.05) return null;
    const pad = Math.max(4, Math.round(Math.max(bounds.cropW, bounds.cropH) * padRatio));
    return {
      ...bounds,
      pad,
      kind: 'transparent',
    };
  }

  // 2. Opaque image: check if outer perimeter is a uniform solid studio backdrop
  const bg = samplePerimeterBgColor(data, w, h);
  if (bg.hasAlreadyTransparent) return null;

  let bgMatches = 0;
  let totalEdge = 0;
  const edgeTol = 28;
  for (let x = 0; x < w; x += stepX) {
    totalEdge += 2;
    const pTop = x * 4;
    const pBot = ((h - 1) * w + x) * 4;
    if (colorDist(data[pTop], data[pTop + 1], data[pTop + 2], bg.r, bg.g, bg.b) <= edgeTol) {
      bgMatches += 1;
    }
    if (colorDist(data[pBot], data[pBot + 1], data[pBot + 2], bg.r, bg.g, bg.b) <= edgeTol) {
      bgMatches += 1;
    }
  }
  for (let y = 0; y < h; y += stepY) {
    totalEdge += 2;
    const pLeft = (y * w) * 4;
    const pRight = (y * w + (w - 1)) * 4;
    if (colorDist(data[pLeft], data[pLeft + 1], data[pLeft + 2], bg.r, bg.g, bg.b) <= edgeTol) {
      bgMatches += 1;
    }
    if (colorDist(data[pRight], data[pRight + 1], data[pRight + 2], bg.r, bg.g, bg.b) <= edgeTol) {
      bgMatches += 1;
    }
  }

  if (totalEdge === 0 || bgMatches / totalEdge < 0.8) {
    return null;
  }

  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  const fgTol = 24;
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    for (let x = 0; x < w; x++) {
      const p = row + x * 4;
      if (data[p + 3] < 24) continue;
      if (colorDist(data[p], data[p + 1], data[p + 2], bg.r, bg.g, bg.b) > fgTol) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) return null;
  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;
  if (cropW < w * 0.15 || cropH < h * 0.15) return null;

  const marginX = (w - cropW) / w;
  const marginY = (h - cropH) / h;
  if (marginX <= 0.06 && marginY <= 0.06) return null;

  const pad = Math.max(6, Math.round(Math.max(cropW, cropH) * padRatio));
  return {
    minX,
    minY,
    maxX,
    maxY,
    cropW,
    cropH,
    pad,
    bg,
    kind: 'solid',
  };
}

/**
 * Auto-fits a product photo by trimming excess outer margins so the product
 * centers cleanly and fills the label photo frame without clipping.
 */
export async function autoFitPhotoDataUrl(srcUrl, maxSide = 1000) {
  if (!srcUrl || typeof document === 'undefined') return srcUrl;
  try {
    const img = await loadImageElement(srcUrl);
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
    const bounds = computeSubjectFitBounds(imgData);
    if (!bounds) return srcUrl;

    const outW = bounds.cropW + bounds.pad * 2;
    const outH = bounds.cropH + bounds.pad * 2;
    if (outW >= w && outH >= h) return srcUrl;

    const outCanvas = document.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) return srcUrl;

    if (bounds.kind === 'solid' && bounds.bg) {
      outCtx.fillStyle = `rgb(${bounds.bg.r}, ${bounds.bg.g}, ${bounds.bg.b})`;
      outCtx.fillRect(0, 0, outW, outH);
    }

    outCtx.drawImage(
      canvas,
      bounds.minX,
      bounds.minY,
      bounds.cropW,
      bounds.cropH,
      bounds.pad,
      bounds.pad,
      bounds.cropW,
      bounds.cropH
    );

    return bounds.kind === 'transparent'
      ? outCanvas.toDataURL('image/png')
      : outCanvas.toDataURL('image/jpeg', 0.9);
  } catch {
    return srcUrl;
  }
}

/**
 * Runs optional automatic background removal followed by optional auto-fit
 * border trimming so the product fills its frame cleanly on upload/paste.
 */
export async function prepareProductPhotoUrl(
  origUrl,
  { removeBg = true, autoFit = true, maxSide = 1000 } = {}
) {
  let url = origUrl;
  if (removeBg) {
    url = await removeBackgroundFromDataUrl(url, { maxSide });
  }
  const bgRemoved = url !== origUrl;
  const beforeFit = url;
  if (autoFit) {
    url = await autoFitPhotoDataUrl(url, maxSide);
  }
  const autoFitted = url !== beforeFit;
  return { url, bgRemoved, autoFitted };
}

