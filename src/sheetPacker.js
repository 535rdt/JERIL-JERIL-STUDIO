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

function packPrefixOnSinglePage(items, pageW, pageH, marginIn, gapIn, allowRotateLabel, splitPreference) {
  const usableW = Math.max(0.5, pageW - marginIn * 2);
  const usableH = Math.max(0.5, pageH - marginIn * 2);

  const freeRects = [{ x: marginIn, y: marginIn, w: usableW, h: usableH }];
  const placements = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    let bestChoice = null;

    const orientations = [{ w: item.wIn, h: item.hIn, rotated: false }];
    if (allowRotateLabel && Math.abs(item.wIn - item.hIn) > 0.01) {
      orientations.push({ w: item.hIn, h: item.wIn, rotated: true });
    }

    for (let rIdx = 0; rIdx < freeRects.length; rIdx++) {
      const fr = freeRects[rIdx];
      for (const ori of orientations) {
        if (ori.w <= fr.w + 1e-6 && ori.h <= fr.h + 1e-6) {
          const score = fr.y * 1000 + fr.x * 10 + (ori.rotated ? 0.5 : 0);
          if (!bestChoice || score < bestChoice.score) {
            bestChoice = { rIdx, fr, ori, score };
          }
        }
      }
    }

    if (!bestChoice) {
      return { placedAll: false, placedCount: placements.length, placements, freeRects };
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

    freeRects.splice(rIdx, 1);
    const remW = fr.w - ori.w - gapIn;
    const remH = fr.h - ori.h - gapIn;

    const addRect = (x, y, w, h) => {
      if (w > 0.15 && h > 0.15) {
        freeRects.push({ x, y, w, h });
      }
    };

    if (splitPreference === 'horizontal') {
      addRect(fr.x + ori.w + gapIn, fr.y, remW, ori.h);
      addRect(fr.x, fr.y + ori.h + gapIn, fr.w, remH);
    } else {
      addRect(fr.x + ori.w + gapIn, fr.y, remW, fr.h);
      addRect(fr.x, fr.y + ori.h + gapIn, ori.w, remH);
    }
  }

  return { placedAll: true, placedCount: placements.length, placements, freeRects };
}

function packForDimensions(items, pageW, pageH, settings) {
  const resH = packPrefixOnSinglePage(
    items,
    pageW,
    pageH,
    settings.marginIn,
    settings.gapIn,
    settings.allowRotateLabel,
    'horizontal'
  );
  if (resH.placedAll) return resH;

  const resV = packPrefixOnSinglePage(
    items,
    pageW,
    pageH,
    settings.marginIn,
    settings.gapIn,
    settings.allowRotateLabel,
    'vertical'
  );
  if (resV.placedAll) return resV;

  return resH.placedCount >= resV.placedCount ? resH : resV;
}

function countBlankSheetCapacity(itemDim, pageW, pageH, settings) {
  const { wIn, hIn } = itemDim;
  const maxTheoretical = Math.min(
    200,
    Math.floor((pageW * pageH) / Math.max(0.2, wIn * hIn)) + 2
  );
  const testList = Array.from({ length: maxTheoretical }, () => ({ wIn, hIn }));
  return packForDimensions(testList, pageW, pageH, settings).placedCount;
}

function packSinglePageAuto(items, settings) {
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

  if (lRes.placedCount > pRes.placedCount) {
    return { ...lRes, orientation: 'landscape', pageWIn: SHEET_HEIGHT_IN, pageHIn: SHEET_WIDTH_IN };
  }
  if (pRes.placedCount > lRes.placedCount) {
    return { ...pRes, orientation: 'portrait', pageWIn: SHEET_WIDTH_IN, pageHIn: SHEET_HEIGHT_IN };
  }

  // Tie-breaker when both fit the same number (e.g. both fit all remaining items):
  // choose whichever orientation gives more capacity for the leading item shape.
  if (items.length > 0) {
    const pCap = countBlankSheetCapacity(items[0], SHEET_WIDTH_IN, SHEET_HEIGHT_IN, settings);
    const lCap = countBlankSheetCapacity(items[0], SHEET_HEIGHT_IN, SHEET_WIDTH_IN, settings);
    if (lCap > pCap) {
      return {
        ...lRes,
        orientation: 'landscape',
        pageWIn: SHEET_HEIGHT_IN,
        pageHIn: SHEET_WIDTH_IN,
      };
    }
  }

  return { ...pRes, orientation: 'portrait', pageWIn: SHEET_WIDTH_IN, pageHIn: SHEET_HEIGHT_IN };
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
 * Packs all committed batches across as many 11.5 x 17.5 inch pages as needed.
 * Automatically spawns new pages whenever the current sheet fills up.
 */
export function packCommittedBatches(batches, settings) {
  const allItems = expandBatchesToItems(batches);
  if (allItems.length === 0) {
    return {
      placedAll: true,
      pages: [],
      placements: [],
      orientation: settings.orientationMode === 'landscape' ? 'landscape' : 'portrait',
      pageWIn: settings.orientationMode === 'landscape' ? SHEET_HEIGHT_IN : SHEET_WIDTH_IN,
      pageHIn: settings.orientationMode === 'landscape' ? SHEET_WIDTH_IN : SHEET_HEIGHT_IN,
    };
  }

  const pages = [];
  let cursor = 0;
  let guard = 0;

  while (cursor < allItems.length && guard < 100) {
    guard += 1;
    const remaining = allItems.slice(cursor);
    const packed = packSinglePageAuto(remaining, settings);
    if (packed.placedCount === 0) {
      // Single item is larger than page bounds; stop safely to avoid infinite loop
      break;
    }
    const pagePlacements = packed.placements.map((p) => ({
      ...p,
      pageIndex: pages.length,
    }));
    pages.push({
      pageIndex: pages.length,
      orientation: packed.orientation,
      pageWIn: packed.pageWIn,
      pageHIn: packed.pageHIn,
      placements: pagePlacements,
      itemsUsed: remaining.slice(0, packed.placedCount),
    });
    cursor += packed.placedCount;
  }

  const firstPage = pages[0] || {
    orientation: settings.orientationMode === 'landscape' ? 'landscape' : 'portrait',
    pageWIn: settings.orientationMode === 'landscape' ? SHEET_HEIGHT_IN : SHEET_WIDTH_IN,
    pageHIn: settings.orientationMode === 'landscape' ? SHEET_WIDTH_IN : SHEET_HEIGHT_IN,
  };

  return {
    placedAll: cursor >= allItems.length,
    pages,
    placements: pages.flatMap((pg) => pg.placements),
    orientation: firstPage.orientation,
    pageWIn: firstPage.pageWIn,
    pageHIn: firstPage.pageHIn,
  };
}

function computeRestFitOnItems(existingItems, candidateDesign, settings) {
  const { wIn, hIn } = getDesignSizeInches(candidateDesign);

  const countFitForPage = (pageW, pageH) => {
    const maxTheoretical = Math.min(
      200,
      Math.floor((pageW * pageH) / Math.max(0.2, wIn * hIn)) + 2
    );

    let best = 0;
    for (const split of ['horizontal', 'vertical']) {
      const base = packPrefixOnSinglePage(
        existingItems,
        pageW,
        pageH,
        settings.marginIn,
        settings.gapIn,
        settings.allowRotateLabel,
        split
      );
      if (!base.placedAll) continue;

      let placedExtra = 0;
      const testList = [];
      for (let k = 1; k <= maxTheoretical; k++) {
        testList.push({ wIn, hIn });
        const full = packPrefixOnSinglePage(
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
 * Computes capacity on a blank 11.5x17.5" sheet AND remaining capacity on the active last sheet.
 * When the last sheet has 0 remaining space for `candidateDesign`, a new sheet is ready automatically.
 */
export function computeMaxRemainingCopies(existingBatches, candidateDesign, settings) {
  const blankFit = computeRestFitOnItems([], candidateDesign, settings);
  const packed = packCommittedBatches(existingBatches, settings);

  if (packed.pages.length === 0) {
    return {
      ...blankFit,
      singleSheetMax: blankFit.maxCopies,
      activePageNumber: 1,
      lastPageIsFull: false,
    };
  }

  const lastPage = packed.pages[packed.pages.length - 1];
  const lastPageFit = computeRestFitOnItems(lastPage.itemsUsed, candidateDesign, settings);

  if (lastPageFit.maxCopies > 0) {
    return {
      ...lastPageFit,
      singleSheetMax: blankFit.maxCopies,
      activePageNumber: packed.pages.length,
      lastPageIsFull: false,
    };
  }

  // Last sheet is full for this design -> a fresh sheet is ready next!
  return {
    ...blankFit,
    singleSheetMax: blankFit.maxCopies,
    activePageNumber: packed.pages.length + 1,
    lastPageIsFull: true,
  };
}

/**
 * Renders a single 11.5 x 17.5 inch page object at 200 DPI as a crisp PNG Blob.
 */
export async function exportSinglePrintSheetPagePng(page, settings) {
  const DPI = 200;
  const pxW = Math.round(page.pageWIn * DPI);
  const pxH = Math.round(page.pageHIn * DPI);

  const canvas = document.createElement('canvas');
  canvas.width = pxW;
  canvas.height = pxH;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, pxW, pxH);

  for (const placed of page.placements) {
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

/**
 * Exports all packed 11.5 x 17.5 inch pages as an array of { pageIndex, orientation, blob }.
 */
export async function exportAllPrintSheetPagesPng(packResult, settings) {
  const pages =
    packResult.pages && packResult.pages.length > 0
      ? packResult.pages
      : [
          {
            pageIndex: 0,
            orientation: packResult.orientation,
            pageWIn: packResult.pageWIn,
            pageHIn: packResult.pageHIn,
            placements: packResult.placements || [],
          },
        ];

  const results = [];
  for (const page of pages) {
    const blob = await exportSinglePrintSheetPagePng(page, settings);
    if (blob) {
      results.push({
        pageIndex: page.pageIndex,
        orientation: page.orientation,
        pageWIn: page.pageWIn,
        pageHIn: page.pageHIn,
        blob,
      });
    }
  }
  return results;
}

export async function exportPrintSheet11x17Png(packResult, settings) {
  const pages = await exportAllPrintSheetPagesPng(packResult, settings);
  return pages[0]?.blob || null;
}
