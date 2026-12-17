import { DEFAULT_DESIGN, DEFAULT_PRODUCT, toLogicalPixels } from './constants';
import { drawBoxLabelOnCanvas, exportProductCardPng } from './canvasExport';

export const SHEET_WIDTH_IN = 11.5;
export const SHEET_HEIGHT_IN = 17.5;

export const SHEET_PAPER_PRESETS = [
  { id: '11.5x17.5', name: '11.5 × 17.5 in (Offset)', width: 11.5, height: 17.5, unit: 'in' },
  { id: 'a1', name: 'A1 (594 × 841 mm)', width: 594, height: 841, unit: 'mm' },
  { id: 'a2', name: 'A2 (420 × 594 mm)', width: 420, height: 594, unit: 'mm' },
  { id: 'a3', name: 'A3 (297 × 420 mm)', width: 297, height: 420, unit: 'mm' },
  { id: 'a4', name: 'A4 (210 × 297 mm)', width: 210, height: 297, unit: 'mm' },
  { id: 'a5', name: 'A5 (148 × 210 mm)', width: 148, height: 210, unit: 'mm' },
  { id: 'a6', name: 'A6 (105 × 148 mm)', width: 105, height: 148, unit: 'mm' },
  { id: 'custom', name: 'Custom Paper Size…', width: 11.5, height: 17.5, unit: 'in' },
];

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

export function convertPaperUnit(value, fromUnit, toUnit) {
  const inches = toInches(value, fromUnit);
  const converted = inches / (UNIT_TO_IN[toUnit] || 1);
  return Number(converted.toFixed(toUnit === 'mm' ? 1 : 2));
}

export function resolvePaperSizeInches(settings = {}, savedPaperSizes = []) {
  const presetId = settings.paperPresetId || '11.5x17.5';
  const savedMatch = (savedPaperSizes || []).find((p) => p.id === presetId);
  if (savedMatch) {
    const rawW = Number(savedMatch.width) || 11.5;
    const rawH = Number(savedMatch.height) || 17.5;
    const unit = savedMatch.unit || 'in';
    const wIn = Number(toInches(rawW, unit).toFixed(2));
    const hIn = Number(toInches(rawH, unit).toFixed(2));
    return {
      presetId: savedMatch.id,
      name: savedMatch.name,
      unit,
      rawWidth: rawW,
      rawHeight: rawH,
      baseWIn: Math.min(wIn, hIn),
      baseHIn: Math.max(wIn, hIn),
      rawWIn: wIn,
      rawHIn: hIn,
    };
  }

  const std = SHEET_PAPER_PRESETS.find((p) => p.id === presetId);
  if (std && std.id !== 'custom') {
    const wIn = Number(toInches(std.width, std.unit).toFixed(2));
    const hIn = Number(toInches(std.height, std.unit).toFixed(2));
    return {
      presetId: std.id,
      name: std.name,
      unit: std.unit,
      rawWidth: std.width,
      rawHeight: std.height,
      baseWIn: Math.min(wIn, hIn),
      baseHIn: Math.max(wIn, hIn),
      rawWIn: wIn,
      rawHIn: hIn,
    };
  }

  const unit = settings.customPaperUnit || 'in';
  const rawW = Math.max(0.5, Number(settings.customPaperWidth) || 11.5);
  const rawH = Math.max(0.5, Number(settings.customPaperHeight) || 17.5);
  const wIn = Number(toInches(rawW, unit).toFixed(2));
  const hIn = Number(toInches(rawH, unit).toFixed(2));
  return {
    presetId: 'custom',
    name: `Custom (${rawW}×${rawH} ${unit})`,
    unit,
    rawWidth: rawW,
    rawHeight: rawH,
    baseWIn: Math.min(wIn, hIn),
    baseHIn: Math.max(wIn, hIn),
    rawWIn: wIn,
    rawHIn: hIn,
  };
}

export function getDesignSizeInches(designObj) {
  const d = designObj || DEFAULT_DESIGN;
  return {
    wIn: toInches(d.width, d.unit),
    hIn: toInches(d.height, d.unit),
  };
}

export const DEFAULT_PRINT_SHEET_SETTINGS = {
  paperPresetId: '11.5x17.5',
  customPaperWidth: 11.5,
  customPaperHeight: 17.5,
  customPaperUnit: 'in',
  orientationMode: 'auto', // 'auto' | 'portrait' | 'landscape'
  marginIn: 0.15,
  gapIn: 0.08,
  allowRotateLabel: false,
  showCutLines: true,
  gridLayoutMode: 'auto', // 'auto' | 'custom'
  customCols: 2,
  customRows: 6,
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

function packSinglePageAuto(items, settings, baseWIn, baseHIn) {
  if (settings.orientationMode === 'portrait') {
    const res = packForDimensions(items, baseWIn, baseHIn, settings);
    return { ...res, orientation: 'portrait', pageWIn: baseWIn, pageHIn: baseHIn };
  }

  if (settings.orientationMode === 'landscape') {
    const res = packForDimensions(items, baseHIn, baseWIn, settings);
    return { ...res, orientation: 'landscape', pageWIn: baseHIn, pageHIn: baseWIn };
  }

  const pRes = packForDimensions(items, baseWIn, baseHIn, settings);
  const lRes = packForDimensions(items, baseHIn, baseWIn, settings);

  if (lRes.placedCount > pRes.placedCount) {
    return { ...lRes, orientation: 'landscape', pageWIn: baseHIn, pageHIn: baseWIn };
  }
  if (pRes.placedCount > lRes.placedCount) {
    return { ...pRes, orientation: 'portrait', pageWIn: baseWIn, pageHIn: baseHIn };
  }

  if (items.length > 0) {
    const pCap = countBlankSheetCapacity(items[0], baseWIn, baseHIn, settings);
    const lCap = countBlankSheetCapacity(items[0], baseHIn, baseWIn, settings);
    if (lCap > pCap) {
      return {
        ...lRes,
        orientation: 'landscape',
        pageWIn: baseHIn,
        pageHIn: baseWIn,
      };
    }
  }

  return { ...pRes, orientation: 'portrait', pageWIn: baseWIn, pageHIn: baseHIn };
}

/**
 * Expands committed batches into individual label instances, merging optional per-copy overrides.
 */
export function expandBatchesToItems(batches) {
  const expanded = [];
  for (const batch of batches) {
    const { wIn: baseW, hIn: baseH } = getDesignSizeInches(batch.designSnapshot);
    const count = Math.max(0, Number(batch.copies) || 0);
    const overrides = batch.copyOverrides || {};
    for (let i = 0; i < count; i++) {
      const ov = overrides[i] || null;
      const mergedProduct = ov?.productPatch
        ? { ...batch.productData, ...ov.productPatch }
        : batch.productData;
      const wIn = ov?.customWIn ? Math.max(0.25, Number(ov.customWIn)) : baseW;
      const hIn = ov?.customHIn ? Math.max(0.25, Number(ov.customHIn)) : baseH;
      expanded.push({
        uid: `${batch.id}-copy-${i}`,
        batchId: batch.id,
        copyIndex: i,
        wIn,
        hIn,
        startCol: i === 0 ? batch.startCol : undefined,
        startRow: i === 0 ? batch.startRow : undefined,
        customCol: ov?.customCol ? Math.max(1, Number(ov.customCol)) : undefined,
        customRow: ov?.customRow ? Math.max(1, Number(ov.customRow)) : undefined,
        customPage: ov?.customPage ? Math.max(1, Number(ov.customPage)) : undefined,
        forceRotate: ov?.rotated,
        designSnapshot: batch.designSnapshot,
        productData: mergedProduct,
      });
    }
  }
  return expanded;
}

function fitItemInCell(item, cellW, cellH, allowRotateLabel) {
  const checkOrientation = (w, h, rotated) => {
    if (w <= cellW + 1e-6 && h <= cellH + 1e-6) {
      return { w, h, rotated, scale: 1 };
    }
    const scale = Math.min(cellW / Math.max(0.1, w), cellH / Math.max(0.1, h));
    return { w: w * scale, h: h * scale, rotated, scale };
  };

  if (typeof item.forceRotate === 'boolean') {
    return item.forceRotate
      ? checkOrientation(item.hIn, item.wIn, true)
      : checkOrientation(item.wIn, item.hIn, false);
  }

  const upright = checkOrientation(item.wIn, item.hIn, false);
  if (!allowRotateLabel || Math.abs(item.wIn - item.hIn) <= 0.01) {
    return upright;
  }
  const rotated = checkOrientation(item.hIn, item.wIn, true);
  return rotated.scale > upright.scale ? rotated : upright;
}

function chooseCustomGridOrientation(leadItem, cols, rows, baseWIn, baseHIn, settings) {
  if (settings.orientationMode === 'portrait') {
    return { orientation: 'portrait', pageWIn: baseWIn, pageHIn: baseHIn };
  }
  if (settings.orientationMode === 'landscape') {
    return { orientation: 'landscape', pageWIn: baseHIn, pageHIn: baseWIn };
  }

  const sample = leadItem || { wIn: 5.5, hIn: 2.75 };
  const marginIn = Number(settings.marginIn) || 0;
  const gapIn = Number(settings.gapIn) || 0;

  const scorePage = (pw, ph) => {
    const cw = Math.max(0.25, (pw - marginIn * 2 - gapIn * (cols - 1)) / cols);
    const ch = Math.max(0.25, (ph - marginIn * 2 - gapIn * (rows - 1)) / rows);
    const fit = fitItemInCell(sample, cw, ch, settings.allowRotateLabel);
    const fillRatio = (fit.w * fit.h) / (cw * ch);
    return fit.scale * 10 + fillRatio;
  };

  const pScore = scorePage(baseWIn, baseHIn);
  const lScore = scorePage(baseHIn, baseWIn);
  if (lScore > pScore) {
    return { orientation: 'landscape', pageWIn: baseHIn, pageHIn: baseWIn };
  }
  return { orientation: 'portrait', pageWIn: baseWIn, pageHIn: baseHIn };
}

function packCustomGrid(allItems, settings, baseWIn, baseHIn) {
  const cols = Math.min(20, Math.max(1, Math.round(Number(settings.customCols) || 2)));
  const rows = Math.min(30, Math.max(1, Math.round(Number(settings.customRows) || 6)));
  const marginIn = Math.max(0, Number(settings.marginIn) || 0);
  const gapIn = Math.max(0, Number(settings.gapIn) || 0);

  const { orientation, pageWIn, pageHIn } = chooseCustomGridOrientation(
    allItems[0],
    cols,
    rows,
    baseWIn,
    baseHIn,
    settings
  );

  const usableW = Math.max(0.5, pageWIn - marginIn * 2);
  const usableH = Math.max(0.5, pageHIn - marginIn * 2);
  const cellW = Math.max(0.2, (usableW - gapIn * (cols - 1)) / cols);
  const cellH = Math.max(0.2, (usableH - gapIn * (rows - 1)) / rows);

  if (allItems.length === 0) {
    return {
      placedAll: true,
      pages: [],
      placements: [],
      orientation,
      pageWIn,
      pageHIn,
      gridCols: cols,
      gridRows: rows,
      cellW,
      cellH,
    };
  }

  const pageMap = new Map();
  const occupiedMap = new Map();

  const ensurePage = (pageIdx) => {
    if (!pageMap.has(pageIdx)) {
      pageMap.set(pageIdx, {
        pageIndex: pageIdx,
        orientation,
        pageWIn,
        pageHIn,
        gridCols: cols,
        gridRows: rows,
        cellW,
        cellH,
        placements: [],
        itemsUsed: [],
      });
      occupiedMap.set(pageIdx, new Set());
    }
    return { pg: pageMap.get(pageIdx), occ: occupiedMap.get(pageIdx) };
  };

  const placeAt = (item, pageIdx, col, row) => {
    const safeCol = Math.min(cols, Math.max(1, col));
    const safeRow = Math.min(rows, Math.max(1, row));
    const { pg, occ } = ensurePage(pageIdx);
    const fit = fitItemInCell(item, cellW, cellH, settings.allowRotateLabel);
    const cellX = marginIn + (safeCol - 1) * (cellW + gapIn);
    const cellY = marginIn + (safeRow - 1) * (cellH + gapIn);
    const xIn = cellX + Math.max(0, (cellW - fit.w) / 2);
    const yIn = cellY + Math.max(0, (cellH - fit.h) / 2);
    occ.add(`${safeCol},${safeRow}`);
    const placed = {
      ...item,
      pageIndex: pageIdx,
      col: safeCol,
      row: safeRow,
      xIn,
      yIn,
      placedWIn: fit.w,
      placedHIn: fit.h,
      rotated: fit.rotated,
      scaledInCell: fit.scale < 0.999,
    };
    pg.placements.push(placed);
    pg.itemsUsed.push(item);
  };

  const unpinned = [];
  for (const item of allItems) {
    if (item.customCol && item.customRow) {
      const targetPage = Math.max(0, (item.customPage || 1) - 1);
      const { occ } = ensurePage(targetPage);
      const key = `${Math.min(cols, item.customCol)},${Math.min(rows, item.customRow)}`;
      if (!occ.has(key)) {
        placeAt(item, targetPage, item.customCol, item.customRow);
      } else {
        unpinned.push(item);
      }
    } else {
      unpinned.push(item);
    }
  }

  let curPage = 0;
  let curSlot = 0;

  for (const item of unpinned) {
    if (item.startCol && item.startRow) {
      const desiredCol = Math.min(cols, Math.max(1, item.startCol));
      const desiredRow = Math.min(rows, Math.max(1, item.startRow));
      const desiredSlot = (desiredRow - 1) * cols + (desiredCol - 1);
      if (desiredSlot > curSlot) {
        curSlot = desiredSlot;
      }
    }

    let placed = false;
    let safety = 0;
    while (!placed && safety < 2000) {
      safety += 1;
      const r = Math.floor(curSlot / cols) + 1;
      const c = (curSlot % cols) + 1;
      const { occ } = ensurePage(curPage);
      if (!occ.has(`${c},${r}`)) {
        placeAt(item, curPage, c, r);
        placed = true;
      }
      curSlot += 1;
      if (curSlot >= cols * rows) {
        curPage += 1;
        curSlot = 0;
      }
    }
  }

  const maxPageIdx = Math.max(0, ...Array.from(pageMap.keys()));
  const pages = [];
  for (let i = 0; i <= maxPageIdx; i++) {
    const pg = ensurePage(i).pg;
    pg.placements.sort((a, b) => a.row - b.row || a.col - b.col);
    pages.push(pg);
  }

  return {
    placedAll: true,
    pages,
    placements: pages.flatMap((pg) => pg.placements),
    orientation,
    pageWIn,
    pageHIn,
    gridCols: cols,
    gridRows: rows,
    cellW,
    cellH,
  };
}

function annotateAutoPlacementsWithColRow(placements, marginIn, gapIn) {
  if (!placements || placements.length === 0) return placements;
  const xs = [];
  const ys = [];
  const tol = 0.08;
  for (const p of placements) {
    if (!xs.some((vx) => Math.abs(vx - p.xIn) <= tol)) xs.push(p.xIn);
    if (!ys.some((vy) => Math.abs(vy - p.yIn) <= tol)) ys.push(p.yIn);
  }
  xs.sort((a, b) => a - b);
  ys.sort((a, b) => a - b);

  return placements.map((p) => {
    const col = xs.findIndex((vx) => Math.abs(vx - p.xIn) <= tol) + 1;
    const row = ys.findIndex((vy) => Math.abs(vy - p.yIn) <= tol) + 1;
    return {
      ...p,
      col: col || 1,
      row: row || 1,
    };
  });
}

/**
 * Packs all committed batches across as many sheets of the chosen paper size as needed.
 * Automatically spawns new pages whenever the current sheet fills up.
 */
export function packCommittedBatches(batches, settings, savedPaperSizes = []) {
  const { baseWIn, baseHIn } = resolvePaperSizeInches(settings, savedPaperSizes);
  const allItems = expandBatchesToItems(batches);

  if (settings.gridLayoutMode === 'custom') {
    return packCustomGrid(allItems, settings, baseWIn, baseHIn);
  }

  if (allItems.length === 0) {
    return {
      placedAll: true,
      pages: [],
      placements: [],
      orientation: settings.orientationMode === 'landscape' ? 'landscape' : 'portrait',
      pageWIn: settings.orientationMode === 'landscape' ? baseHIn : baseWIn,
      pageHIn: settings.orientationMode === 'landscape' ? baseWIn : baseHIn,
    };
  }

  const pages = [];
  let cursor = 0;
  let guard = 0;

  while (cursor < allItems.length && guard < 100) {
    guard += 1;
    const remaining = allItems.slice(cursor);
    const packed = packSinglePageAuto(remaining, settings, baseWIn, baseHIn);
    if (packed.placedCount === 0) {
      break;
    }
    const annotated = annotateAutoPlacementsWithColRow(
      packed.placements,
      settings.marginIn,
      settings.gapIn
    ).map((p) => ({
      ...p,
      pageIndex: pages.length,
    }));
    pages.push({
      pageIndex: pages.length,
      orientation: packed.orientation,
      pageWIn: packed.pageWIn,
      pageHIn: packed.pageHIn,
      placements: annotated,
      itemsUsed: remaining.slice(0, packed.placedCount),
    });
    cursor += packed.placedCount;
  }

  const firstPage = pages[0] || {
    orientation: settings.orientationMode === 'landscape' ? 'landscape' : 'portrait',
    pageWIn: settings.orientationMode === 'landscape' ? baseHIn : baseWIn,
    pageHIn: settings.orientationMode === 'landscape' ? baseWIn : baseHIn,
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

function computeRestFitOnItems(existingItems, candidateDesign, settings, baseWIn, baseHIn) {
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

  const portraitMax = countFitForPage(baseWIn, baseHIn);
  const landscapeMax = countFitForPage(baseHIn, baseWIn);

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
 * Computes capacity on a blank sheet AND remaining capacity on the active last sheet.
 */
export function computeMaxRemainingCopies(existingBatches, candidateDesign, settings, savedPaperSizes = []) {
  const { baseWIn, baseHIn } = resolvePaperSizeInches(settings, savedPaperSizes);
  const packed = packCommittedBatches(existingBatches, settings, savedPaperSizes);

  if (settings.gridLayoutMode === 'custom') {
    const cols = Math.min(20, Math.max(1, Math.round(Number(settings.customCols) || 2)));
    const rows = Math.min(30, Math.max(1, Math.round(Number(settings.customRows) || 6)));
    const perSheetCap = cols * rows;
    if (packed.pages.length === 0) {
      return {
        maxCopies: perSheetCap,
        portraitMax: perSheetCap,
        landscapeMax: perSheetCap,
        bestOrientation: packed.orientation,
        singleSheetMax: perSheetCap,
        activePageNumber: 1,
        lastPageIsFull: false,
      };
    }
    const lastPage = packed.pages[packed.pages.length - 1];
    const remainingOnLast = Math.max(0, perSheetCap - lastPage.placements.length);
    return {
      maxCopies: remainingOnLast > 0 ? remainingOnLast : perSheetCap,
      portraitMax: perSheetCap,
      landscapeMax: perSheetCap,
      bestOrientation: packed.orientation,
      singleSheetMax: perSheetCap,
      activePageNumber: remainingOnLast > 0 ? packed.pages.length : packed.pages.length + 1,
      lastPageIsFull: remainingOnLast === 0,
    };
  }

  const blankFit = computeRestFitOnItems([], candidateDesign, settings, baseWIn, baseHIn);

  if (packed.pages.length === 0) {
    return {
      ...blankFit,
      singleSheetMax: blankFit.maxCopies,
      activePageNumber: 1,
      lastPageIsFull: false,
    };
  }

  const lastPage = packed.pages[packed.pages.length - 1];
  const lastPageFit = computeRestFitOnItems(
    lastPage.itemsUsed,
    candidateDesign,
    settings,
    baseWIn,
    baseHIn
  );

  if (lastPageFit.maxCopies > 0) {
    return {
      ...lastPageFit,
      singleSheetMax: blankFit.maxCopies,
      activePageNumber: packed.pages.length,
      lastPageIsFull: false,
    };
  }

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
