import { DEFAULT_DESIGN, DEFAULT_PRODUCT, toLogicalPixels } from './constants';
import { drawBoxLabelOnCanvas, exportProductCardPng } from './canvasExport';

export const SHEET_WIDTH_IN = 11.5;
export const SHEET_HEIGHT_IN = 17.5;

const UNIT_TO_IN = {
  in: 1,
  cm: 1 / 2.54,
  mm: 1 / 25.4,
  px: 1 / 96,
};

export function toInches(value, unit) {
  const num = Number(value) || 0;
  return Math.max(0.25, num * (UNIT_TO_IN[unit] || 1 / 25.4));
}

export function getDesignSizeInches(designObj) {
  const d = designObj || DEFAULT_DESIGN;
  return {
    wIn: toInches(d.width, d.unit),
    hIn: toInches(d.height, d.unit),
  };
}

export const DEFAULT_PRINT_SHEET_SETTINGS = {
  orientationMode: 'auto', // 'auto' | 'portrait' | 'landscape'
  marginIn: 0.15,
  gapIn: 0.08,
  allowRotateLabel: false,
  showCutLines: true,
};

function tryPackItems(itemsToPlace, pageW, pageH, marginIn, gapIn, allowRotateLabel, splitPreference) {
  const usableW = Math.max(0.5, pageW - marginIn * 2);
  const usableH = Math.max(0.5, pageH - marginIn * 2);

  let freeRects = [{ x: marginIn, y: marginIn, w: usableW, h: usableH }];
  const placements = [];

  for (const item of itemsToPlace) {
    let bestChoice = null;

    const orientations = [{ w: item.wIn, h: item.hIn, rotated: false }];
    if (allowRotateLabel && Math.abs(item.wIn - item.hIn) > 0.01) {
      orientations.push({ w: item.hIn, h: item.wIn, rotated: true });
    }

    for (let rIdx = 0; rIdx < freeRects.length; rIdx++) {
      const fr = freeRects[rIdx];
      for (const ori of orientations) {
        if (ori.w <= fr.w + 1e-6 && ori.h <= fr.h + 1e-6) {
          // Top-left preference (min y, then min x), slight bonus for tighter fit
          const score = fr.y * 1000 + fr.x * 10 + (ori.rotated ? 0.5 : 0);
          if (!bestChoice || score < bestChoice.score) {
            bestChoice = { rIdx, fr, ori, score };
          }
        }
      }
    }

    if (!bestChoice) {
      return { placedAll: false, placements, freeRects };
    }

    const { rIdx, fr, ori } = bestChoice;
    placements.push({
      ...item,
      xIn: fr.x,
      yIn: fr.y,
      placedWIn: ori.w,
      placedHIn: ori.h,
      rotated: ori.rotated,
    });

    // Guillotine split of the chosen freeRect (accounting for gapIn between labels)
    freeRects.splice(rIdx, 1);
    const remW = fr.w - ori.w - gapIn;
    const remH = fr.h - ori.h - gapIn;

    const addRect = (x, y, w, h) => {
      if (w > 0.15 && h > 0.15) {
        freeRects.push({ x, y, w, h });
      }
    };

    if (splitPreference === 'horizontal') {
      // Right remainder has height = ori.h; Bottom remainder spans full fr.w
      addRect(fr.x + ori.w + gapIn, fr.y, remW, ori.h);
      addRect(fr.x, fr.y + ori.h + gapIn, fr.w, remH);
    } else {
      // Right remainder spans full fr.h; Bottom remainder has width = ori.w
      addRect(fr.x + ori.w + gapIn, fr.y, remW, fr.h);
      addRect(fr.x, fr.y + ori.h + gapIn, ori.w, remH);
    }
  }

  return { placedAll: true, placements, freeRects };
}

function packForDimensions(items, pageW, pageH, settings) {
  const resH = tryPackItems(
    items,
    pageW,
    pageH,
    settings.marginIn,
    settings.gapIn,
    settings.allowRotateLabel,
    'horizontal'
  );
  if (resH.placedAll) return resH;

  const resV = tryPackItems(
    items,
    pageW,
    pageH,
    settings.marginIn,
    settings.gapIn,
    settings.allowRotateLabel,
    'vertical'
  );
  if (resV.placedAll) return resV;

  return resH.placements.length >= resV.placements.length ? resH : resV;
}

/**
 * Expands committed batches into individual label instances.
 */
export function expandBatchesToItems(batches) {
  const expanded = [];
  for (const batch of batches) {
    const { wIn, hIn } = getDesignSizeInches(batch.designSnapshot);
    const count = Math.max(0, Number(batch.copies) || 0);
    for (let i = 0; i < count; i++) {
      expanded.push({
        uid: `${batch.id}-copy-${i}`,
        batchId: batch.id,
        wIn,
        hIn,
        designSnapshot: batch.designSnapshot,
        productData: batch.productData,
      });
    }
  }
  return expanded;
}

/**
 * Packs all committed batches onto the 11.5 x 17.5 inch page.
 * If orientationMode === 'auto', picks Portrait or Landscape depending on which fits all
 * (or maximizes placed items).
 */
export function packCommittedBatches(batches, settings) {
  const items = expandBatchesToItems(batches);

  if (settings.orientationMode === 'portrait') {
    const res = packForDimensions(items, SHEET_WIDTH_IN, SHEET_HEIGHT_IN, settings);
    return { ...res, orientation: 'portrait', pageWIn: SHEET_WIDTH_IN, pageHIn: SHEET_HEIGHT_IN };
  }

  if (settings.orientationMode === 'landscape') {
    const res = packForDimensions(items, SHEET_HEIGHT_IN, SHEET_WIDTH_IN, settings);
    return { ...res, orientation: 'landscape', pageWIn: SHEET_HEIGHT_IN, pageHIn: SHEET_WIDTH_IN };
  }

  const pRes = packForDimensions(items, SHEET_WIDTH_IN, SHEET_HEIGHT_IN, settings);
  const lRes = packForDimensions(items, SHEET_HEIGHT_IN, SHEET_WIDTH_IN, settings);

  if (pRes.placedAll && !lRes.placedAll) {
    return { ...pRes, orientation: 'portrait', pageWIn: SHEET_WIDTH_IN, pageHIn: SHEET_HEIGHT_IN };
  }
  if (lRes.placedAll && !pRes.placedAll) {
    return { ...lRes, orientation: 'landscape', pageWIn: SHEET_HEIGHT_IN, pageHIn: SHEET_WIDTH_IN };
  }
  if (lRes.placements.length > pRes.placements.length) {
    return { ...lRes, orientation: 'landscape', pageWIn: SHEET_HEIGHT_IN, pageHIn: SHEET_WIDTH_IN };
  }
  return { ...pRes, orientation: 'portrait', pageWIn: SHEET_WIDTH_IN, pageHIn: SHEET_HEIGHT_IN };
}

/**
 * Computes the MAXIMUM number of copies of `candidateDesign` that can fit in the
 * REST of the 11.5 x 17.5 inch page after all `existingBatches` are placed.
 */
export function computeMaxRemainingCopies(existingBatches, candidateDesign, settings) {
  const existingItems = expandBatchesToItems(existingBatches);
  const { wIn, hIn } = getDesignSizeInches(candidateDesign);

  const countFitForPage = (pageW, pageH) => {
    const maxTheoretical = Math.min(
      200,
      Math.floor((pageW * pageH) / Math.max(0.2, wIn * hIn)) + 2
    );

    // Test both split preferences and keep max fitted candidate copies
    let best = 0;
    for (const split of ['horizontal', 'vertical']) {
      // First place existing items
      const base = tryPackItems(
        existingItems,
        pageW,
        pageH,
        settings.marginIn,
        settings.gapIn,
        settings.allowRotateLabel,
        split
      );
      if (!base.placedAll) continue;

      // Binary or incremental search on remaining freeRects (fast & exact!)
      let placedExtra = 0;
      const testList = [];
      for (let k = 1; k <= maxTheoretical; k++) {
        testList.push({ wIn, hIn });
        const full = tryPackItems(
          [...existingItems, ...testList],
          pageW,
          pageH,
          settings.marginIn,
          settings.gapIn,
          settings.allowRotateLabel,
          split
        );
        if (full.placedAll) {
          placedExtra = k;
        } else {
          break;
        }
      }
      if (placedExtra > best) best = placedExtra;
    }
    return best;
  };

  const portraitMax = countFitForPage(SHEET_WIDTH_IN, SHEET_HEIGHT_IN);
  const landscapeMax = countFitForPage(SHEET_HEIGHT_IN, SHEET_WIDTH_IN);

  if (settings.orientationMode === 'portrait') {
    return {
      maxCopies: portraitMax,
      portraitMax,
      landscapeMax,
      bestOrientation: 'portrait',
    };
  }
  if (settings.orientationMode === 'landscape') {
    return {
      maxCopies: landscapeMax,
      portraitMax,
      landscapeMax,
      bestOrientation: 'landscape',
    };
  }

  const bestOrientation = landscapeMax > portraitMax ? 'landscape' : 'portrait';
  return {
    maxCopies: Math.max(portraitMax, landscapeMax),
    portraitMax,
    landscapeMax,
    bestOrientation,
  };
}

/**
 * Exports the entire 11.5 x 17.5 inch sheet at 200 DPI as a crisp PNG.
 */
export async function exportPrintSheet11x17Png(packResult, settings) {
  const DPI = 200;
  const pxW = Math.round(packResult.pageWIn * DPI);
  const pxH = Math.round(packResult.pageHIn * DPI);

  const canvas = document.createElement('canvas');
  canvas.width = pxW;
  canvas.height = pxH;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, pxW, pxH);

  for (const placed of packResult.placements) {
    const d = placed.designSnapshot || DEFAULT_DESIGN;
    const p = { ...DEFAULT_PRODUCT, ...placed.productData };
    const logicalW = toLogicalPixels(d.width, d.unit);
    const logicalH = toLogicalPixels(d.height, d.unit);

    const xPx = placed.xIn * DPI;
    const yPx = placed.yIn * DPI;
    const wPx = placed.placedWIn * DPI;
    const hPx = placed.placedHIn * DPI;

    ctx.save();
    ctx.translate(xPx, yPx);
    if (placed.rotated) {
      ctx.translate(wPx, 0);
      ctx.rotate(Math.PI / 2);
      const scaleX = hPx / logicalW;
      const scaleY = wPx / logicalH;
      ctx.scale(scaleX, scaleY);
    } else {
      const scaleX = wPx / logicalW;
      const scaleY = hPx / logicalH;
      ctx.scale(scaleX, scaleY);
    }

    if (d.templateId === 'box-label') {
      await drawBoxLabelOnCanvas(ctx, p, d, logicalW, logicalH, false);
    } else {
      // Fallback via full PNG render for non-box-label templates
      const { blob } = await exportProductCardPng(p, d);
      if (blob) {
        const url = URL.createObjectURL(blob);
        const img = await new Promise((res) => {
          const im = new Image();
          im.onload = () => res(im);
          im.onerror = () => res(null);
          im.src = url;
        });
        if (img) ctx.drawImage(img, 0, 0, logicalW, logicalH);
        URL.revokeObjectURL(url);
      }
    }
    ctx.restore();

    if (settings.showCutLines) {
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1;
      ctx.strokeRect(xPx, yPx, wPx, hPx);
      ctx.restore();
    }
  }

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}
