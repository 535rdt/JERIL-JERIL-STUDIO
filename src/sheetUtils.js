import { drawBoxLabelOnCanvas } from './canvasExport';
import { DEFAULT_DESIGN, DEFAULT_PRODUCT } from './constants';

export const PAPER_SIZES_MM = {
  A4: { name: 'A4', width: 210, height: 297 },
  A3: { name: 'A3', width: 297, height: 420 },
};

export function getPaperDimensionsMm(paperSize, orientation) {
  const base = PAPER_SIZES_MM[paperSize] || PAPER_SIZES_MM.A4;
  if (orientation === 'landscape') {
    return { widthMm: base.height, heightMm: base.width };
  }
  return { widthMm: base.width, heightMm: base.height };
}

/**
 * Computes optimal (cols, rows) to fill an A4/A3 sheet cleanly.
 * When gridMode === 'auto', chooses cols & rows based on itemCount and sheet aspect ratio
 * so the cells stay well-proportioned (near 3:4 or 4:3) and fill the page.
 */
export function computeSheetGrid(itemCount, settings) {
  const { widthMm, heightMm } = getPaperDimensionsMm(
    settings.paperSize,
    settings.orientation
  );
  const margin = Number(settings.marginMm) || 8;
  const headerH = settings.showHeader && settings.headerTitle?.trim() ? 12 : 0;
  const footerH = settings.showPageNumbers ? 6 : 0;
  const usableW = Math.max(40, widthMm - margin * 2);
  const usableH = Math.max(40, heightMm - margin * 2 - headerH - footerH);

  if (settings.gridMode === 'custom') {
    const cols = Math.max(1, Math.min(10, Number(settings.customCols) || 3));
    const rows = Math.max(1, Math.min(12, Number(settings.customRows) || 4));
    return { cols, rows, widthMm, heightMm, usableW, usableH };
  }

  if (settings.gridMode === 'preset' && settings.presetCols && settings.presetRows) {
    return {
      cols: settings.presetCols,
      rows: settings.presetRows,
      widthMm,
      heightMm,
      usableW,
      usableH,
    };
  }

  // Auto-fit mode: fill sheet nicely for the current item count (up to sensible per-page density)
  const count = Math.max(1, itemCount);
  const maxPerPage = settings.paperSize === 'A3' ? 30 : 20;
  const targetOnFirstPage = Math.min(count, maxPerPage);

  let bestCols = settings.orientation === 'landscape' ? 4 : 3;
  let bestRows = settings.orientation === 'landscape' ? 3 : 4;
  let bestScore = Infinity;

  const minCols = 1;
  const maxCols = settings.paperSize === 'A3' ? 7 : 5;
  const maxRows = settings.paperSize === 'A3' ? 8 : 7;

  for (let c = minCols; c <= maxCols; c++) {
    for (let r = 1; r <= maxRows; r++) {
      const cap = c * r;
      if (cap < targetOnFirstPage && cap < maxPerPage) continue;
      if (count <= maxPerPage && cap < count) continue;

      const cellW = usableW / c;
      const cellH = usableH / r;
      const cellAspect = cellW / cellH;
      // Ideal catalog cell aspect is slightly portrait (~0.78) or square (~1.0)
      const aspectPenalty = Math.abs(Math.log(cellAspect / 0.82));
      const emptySlots = count <= maxPerPage ? cap - count : 0;
      const wastePenalty = emptySlots * 0.25;
      // Avoid 1-col tall strips when > 2 items
      const stripPenalty = count > 2 && (c === 1 || r === 1) ? 1.5 : 0;

      const score = aspectPenalty + wastePenalty + stripPenalty;
      if (score < bestScore) {
        bestScore = score;
        bestCols = c;
        bestRows = r;
      }
    }
  }

  return { cols: bestCols, rows: bestRows, widthMm, heightMm, usableW, usableH };
}

export const SHEET_GRID_PRESETS = [
  { id: 'auto', label: 'Auto Fill (Smart)', mode: 'auto' },
  { id: '2x2', label: '2 × 2 (4 / page)', mode: 'preset', cols: 2, rows: 2 },
  { id: '2x3', label: '2 × 3 (6 / page)', mode: 'preset', cols: 2, rows: 3 },
  { id: '3x3', label: '3 × 3 (9 / page)', mode: 'preset', cols: 3, rows: 3 },
  { id: '3x4', label: '3 × 4 (12 / page)', mode: 'preset', cols: 3, rows: 4 },
  { id: '4x4', label: '4 × 4 (16 / page)', mode: 'preset', cols: 4, rows: 4 },
  { id: '4x5', label: '4 × 5 (20 / page)', mode: 'preset', cols: 4, rows: 5 },
  { id: '4x6', label: '4 × 6 (24 / page)', mode: 'preset', cols: 4, rows: 6 },
  { id: '5x6', label: '5 × 6 (30 / page)', mode: 'preset', cols: 5, rows: 6 },
  { id: 'custom', label: 'Custom Grid…', mode: 'custom' },
];

export const DEFAULT_SHEET_SETTINGS = {
  cellTemplate: 'simple', // 'simple' | 'box-label'
  paperSize: 'A4', // 'A4' | 'A3'
  orientation: 'portrait', // 'portrait' | 'landscape'
  gridPresetId: 'auto',
  gridMode: 'auto', // 'auto' | 'preset' | 'custom'
  presetCols: 3,
  presetRows: 4,
  customCols: 3,
  customRows: 4,
  marginMm: 8,
  gapMm: 4,
  photoFit: 'contain',
  currency: '₹',
  labelStyle: 'footer', // 'footer' | 'overlay' | 'compact'
  showCutLines: true,
  showHeader: false,
  headerTitle: 'Product Catalog Sheet',
  showPageNumbers: true,
  accentColor: '#2563EB',
};

function loadImage(src) {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export function formatSheetMrp(mrp, currency) {
  if (!mrp && mrp !== 0) return '';
  const cleaned = String(mrp).replace(/,/g, '').trim();
  const num = Number(cleaned);
  if (!Number.isNaN(num) && cleaned !== '') {
    const formatted =
      currency === '₹' ? num.toLocaleString('en-IN') : num.toLocaleString('en-US');
    return `${currency} ${formatted}`;
  }
  return `${currency} ${mrp}`;
}

/**
 * Exports a single A4/A3 page of the product grid to a high-res PNG (200 DPI).
 */
export async function exportSheetPagePng(pageItems, pageIndex, totalPages, settings, gridInfo) {
  const DPI = 200;
  const MM_TO_PX = DPI / 25.4;

  const { widthMm, heightMm, cols, rows } = gridInfo;
  const pxW = Math.round(widthMm * MM_TO_PX);
  const pxH = Math.round(heightMm * MM_TO_PX);

  const canvas = document.createElement('canvas');
  canvas.width = pxW;
  canvas.height = pxH;
  const ctx = canvas.getContext('2d');

  // White paper background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, pxW, pxH);

  const margin = (Number(settings.marginMm) || 8) * MM_TO_PX;
  const gap = (Number(settings.gapMm) || 4) * MM_TO_PX;
  const headerH =
    settings.showHeader && settings.headerTitle?.trim() ? 12 * MM_TO_PX : 0;
  const footerH = settings.showPageNumbers ? 6 * MM_TO_PX : 0;

  if (headerH > 0) {
    ctx.fillStyle = '#0F172A';
    ctx.font = `800 ${Math.round(5.2 * MM_TO_PX)}px "Plus Jakarta Sans", Inter, sans-serif`;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText(settings.headerTitle.trim(), margin, margin);

    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = Math.max(1, 0.3 * MM_TO_PX);
    ctx.beginPath();
    ctx.moveTo(margin, margin + headerH - 3 * MM_TO_PX);
    ctx.lineTo(pxW - margin, margin + headerH - 3 * MM_TO_PX);
    ctx.stroke();
  }

  const gridTop = margin + headerH;
  const gridW = pxW - margin * 2;
  const gridH = pxH - margin * 2 - headerH - footerH;

  const cellW = (gridW - gap * (cols - 1)) / cols;
  const cellH = (gridH - gap * (rows - 1)) / rows;
  const cellRadius = Math.min(cellW, cellH) * 0.045;

  // Load images in parallel
  const images = await Promise.all(pageItems.map((it) => loadImage(it.photo)));

  for (let i = 0; i < pageItems.length; i++) {
    const item = pageItems[i];
    const img = images[i];
    const col = i % cols;
    const row = Math.floor(i / cols);

    const cx = margin + col * (cellW + gap);
    const cy = gridTop + row * (cellH + gap);

    if (settings.cellTemplate === 'box-label') {
      const mergedProduct = {
        ...DEFAULT_PRODUCT,
        ...item,
        currency: settings.currency || item.currency || '₹',
        photoFit: settings.photoFit || 'contain',
      };
      const boxDesign = {
        ...DEFAULT_DESIGN,
        templateId: 'box-label',
        showBorderFrame: !settings.showCutLines,
      };
      ctx.save();
      ctx.translate(cx, cy);
      ctx.beginPath();
      ctx.rect(0, 0, cellW, cellH);
      ctx.clip();
      await drawBoxLabelOnCanvas(ctx, mergedProduct, boxDesign, cellW, cellH, true);
      ctx.restore();

      if (settings.showCutLines) {
        ctx.save();
        ctx.setLineDash([2 * MM_TO_PX, 1.5 * MM_TO_PX]);
        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = Math.max(1, 0.3 * MM_TO_PX);
        ctx.strokeRect(cx, cy, cellW, cellH);
        ctx.restore();
      }
      continue;
    }

    ctx.save();
    drawRoundedRect(ctx, cx, cy, cellW, cellH, cellRadius);
    ctx.clip();

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(cx, cy, cellW, cellH);

    const isOverlay = settings.labelStyle === 'overlay';
    const labelBarH = isOverlay
      ? 0
      : Math.max(11 * MM_TO_PX, Math.min(cellH * 0.25, 22 * MM_TO_PX));
    const photoH = cellH - labelBarH;

    // Photo background
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(cx, cy, cellW, photoH);

    if (img) {
      const iw = img.naturalWidth || img.width || 100;
      const ih = img.naturalHeight || img.height || 100;
      const scale =
        settings.photoFit === 'cover'
          ? Math.max(cellW / iw, photoH / ih)
          : Math.min((cellW * 0.94) / iw, (photoH * 0.94) / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      ctx.drawImage(img, cx + (cellW - dw) / 2, cy + (photoH - dh) / 2, dw, dh);
    }

    const padX = Math.max(2.5 * MM_TO_PX, cellW * 0.05);
    const artText = (item.article || '').trim() || 'ARTICLE';
    const mrpText = item.mrp ? `MRP ${formatSheetMrp(item.mrp, settings.currency)}` : '';

    const minCell = Math.min(cellW, cellH);
    const artFontSize = Math.max(8, Math.min(minCell * 0.095, 4.2 * MM_TO_PX));
    const mrpFontSize = Math.max(8, Math.min(minCell * 0.095, 4.2 * MM_TO_PX));

    if (isOverlay) {
      const barH = Math.max(12 * MM_TO_PX, cellH * 0.22);
      const grad = ctx.createLinearGradient(0, cy + cellH - barH * 1.4, 0, cy + cellH);
      grad.addColorStop(0, 'rgba(15,23,42,0)');
      grad.addColorStop(0.5, 'rgba(15,23,42,0.72)');
      grad.addColorStop(1, 'rgba(15,23,42,0.94)');
      ctx.fillStyle = grad;
      ctx.fillRect(cx, cy + cellH - barH * 1.4, cellW, barH * 1.4);

      ctx.textBaseline = 'middle';
      const ty = cy + cellH - barH * 0.45;
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${artFontSize}px "Plus Jakarta Sans", Inter, sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(artText, cx + padX, ty, cellW * 0.56);

      if (mrpText) {
        ctx.fillStyle = '#FDE68A';
        ctx.font = `800 ${mrpFontSize}px "Plus Jakarta Sans", Inter, sans-serif`;
        ctx.textAlign = 'right';
        ctx.fillText(mrpText, cx + cellW - padX, ty, cellW * 0.4);
      }
    } else {
      // Footer bar
      const by = cy + photoH;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(cx, by, cellW, labelBarH);

      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = Math.max(1, 0.25 * MM_TO_PX);
      ctx.beginPath();
      ctx.moveTo(cx, by);
      ctx.lineTo(cx + cellW, by);
      ctx.stroke();

      if (settings.labelStyle === 'compact') {
        const midY = by + labelBarH / 2;
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#0F172A';
        ctx.font = `800 ${artFontSize}px "Plus Jakarta Sans", Inter, sans-serif`;
        ctx.textAlign = 'left';
        ctx.fillText(artText, cx + padX, midY, cellW * 0.54);

        if (mrpText) {
          ctx.fillStyle = settings.accentColor || '#2563EB';
          ctx.font = `800 ${mrpFontSize}px "Plus Jakarta Sans", Inter, sans-serif`;
          ctx.textAlign = 'right';
          ctx.fillText(mrpText, cx + cellW - padX, midY, cellW * 0.42);
        }
      } else {
        // Two-line clear footer: Article on left, MRP badge on right
        const midY = by + labelBarH / 2;
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#0F172A';
        ctx.font = `800 ${artFontSize}px "Plus Jakarta Sans", Inter, sans-serif`;
        ctx.textAlign = 'left';
        ctx.fillText(artText, cx + padX, midY, mrpText ? cellW * 0.52 : cellW - padX * 2);

        if (mrpText) {
          ctx.font = `800 ${mrpFontSize * 0.92}px "Plus Jakarta Sans", Inter, sans-serif`;
          const mrpW = Math.min(cellW * 0.44, ctx.measureText(mrpText).width + padX * 1.4);
          const mrpH = Math.min(labelBarH * 0.68, mrpFontSize * 1.85);
          const mx = cx + cellW - padX - mrpW;
          const my = midY - mrpH / 2;

          ctx.fillStyle = `${settings.accentColor || '#2563EB'}15`;
          drawRoundedRect(ctx, mx, my, mrpW, mrpH, mrpH * 0.25);
          ctx.fill();

          ctx.fillStyle = settings.accentColor || '#2563EB';
          ctx.textAlign = 'center';
          ctx.fillText(mrpText, mx + mrpW / 2, midY, mrpW - padX * 0.6);
        }
      }
    }

    ctx.restore();

    // Cell border / cut lines
    ctx.save();
    drawRoundedRect(ctx, cx, cy, cellW, cellH, cellRadius);
    if (settings.showCutLines) {
      ctx.setLineDash([2 * MM_TO_PX, 1.5 * MM_TO_PX]);
      ctx.strokeStyle = '#94A3B8';
    } else {
      ctx.strokeStyle = '#E2E8F0';
    }
    ctx.lineWidth = Math.max(1, 0.3 * MM_TO_PX);
    ctx.stroke();
    ctx.restore();
  }

  if (settings.showPageNumbers) {
    ctx.fillStyle = '#64748B';
    ctx.font = `600 ${Math.round(2.8 * MM_TO_PX)}px Inter, sans-serif`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText(
      `Page ${pageIndex + 1} of ${totalPages} • ${settings.paperSize} ${settings.orientation}`,
      pxW - margin,
      pxH - margin * 0.45
    );
  }

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}
