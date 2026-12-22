import { CARD_THEMES, toExportPixels, toLogicalPixels } from './constants';
import { formatMrp } from './components/ProductCardPreview';
import { formatBoxMrp } from './components/BoxLabelPreview';
import { buildDefaultQrPayload, generateQrDataUrl } from './utils/qrHelper';
import { mergeBoxLayout, resolveCustomElementText } from './templates/boxLayoutDefaults';

function loadImage(src) {
  return new Promise((resolve, reject) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function wrapTextLines(ctx, text, maxWidth) {
  if (!text) return [];
  const words = text.split(/\s+/);
  const lines = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawPhotoInBox(ctx, img, box, bg, fit, zoom, rotateDeg, badgeText, accent, fScale, pad) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.w, box.h);
  ctx.clip();

  if (bg && bg !== 'transparent') {
    ctx.fillStyle = bg;
    ctx.fillRect(box.x, box.y, box.w, box.h);
  }

  if (img) {
    const iw = img.naturalWidth || img.width || 800;
    const ih = img.naturalHeight || img.height || 650;
    const scaleBase =
      fit === 'cover'
        ? Math.max(box.w / iw, box.h / ih)
        : Math.min(box.w / iw, box.h / ih);
    const finalScale = scaleBase * (zoom || 1);

    ctx.save();
    ctx.translate(box.x + box.w / 2, box.y + box.h / 2);
    if (rotateDeg) {
      ctx.rotate((rotateDeg * Math.PI) / 180);
    }
    const drawW = iw * finalScale;
    const drawH = ih * finalScale;
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();
  }

  if (badgeText) {
    const badgeFont = `700 ${Math.max(10, 11 * fScale)}px Inter, sans-serif`;
    ctx.font = badgeFont;
    const textW = ctx.measureText(badgeText.toUpperCase()).width;
    const bw = textW + Math.max(16, 22 * fScale);
    const bh = Math.max(20, 24 * fScale);
    const bx = box.x + Math.max(8, pad * 0.65);
    const by = box.y + Math.max(8, pad * 0.65);

    ctx.fillStyle = accent;
    drawRoundedRect(ctx, bx, by, bw, bh, bh / 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(badgeText.toUpperCase(), bx + (bw - textW) / 2, by + bh / 2 + 0.5);
  }

  ctx.restore();
}

export async function exportProductCardPng(product, design) {
  const logicalW = toLogicalPixels(design.width, design.unit);
  const logicalH = toLogicalPixels(design.height, design.unit);
  const exportW = toExportPixels(design.width, design.unit);
  const exportH = toExportPixels(design.height, design.unit);

  // Render at exportW x exportH using logical coordinate scaling for 1:1 fidelity
  const scaleFactor = exportW / logicalW;

  const canvas = document.createElement('canvas');
  canvas.width = exportW;
  canvas.height = exportH;
  const ctx = canvas.getContext('2d');
  ctx.scale(scaleFactor, scaleFactor);

  if (design.templateId === 'box-label') {
    await drawBoxLabelOnCanvas(ctx, product, design, logicalW, logicalH);
    return new Promise((resolve) => {
      canvas.toBlob((blob) => {
        resolve({ blob, width: exportW, height: exportH });
      }, 'image/png');
    });
  }

  if (design.templateId === 'minimal-tag') {
    await drawMinimalTagOnCanvas(ctx, product, design, logicalW, logicalH);
    return new Promise((resolve) => {
      canvas.toBlob((blob) => {
        resolve({ blob, width: exportW, height: exportH });
      }, 'image/png');
    });
  }

  const theme = CARD_THEMES[design.theme] || CARD_THEMES.light;
  const accent = design.accentColor || '#2563EB';
  const minSide = Math.min(logicalW, logicalH);
  const fScale = (minSide / 420) * (design.fontScale / 100);
  const pad = Math.round((design.padding / 100) * minSide * 0.25);
  const radius = Math.round((design.borderRadius / 100) * minSide * 0.14);
  const photoPct = Math.min(80, Math.max(28, design.photoRatio || 58)) / 100;

  const img = await loadImage(product.photo);

  // Outer card clip & fill
  ctx.save();
  drawRoundedRect(ctx, 0, 0, logicalW, logicalH, radius);
  ctx.clip();
  ctx.fillStyle = theme.cardBg;
  ctx.fillRect(0, 0, logicalW, logicalH);

  let photoBox = { x: 0, y: 0, w: logicalW, h: logicalH * photoPct };
  let infoBox = { x: 0, y: logicalH * photoPct, w: logicalW, h: logicalH * (1 - photoPct) };
  const isHorizontal =
    design.layout === 'horizontal' ||
    (design.layout === 'sticker' && logicalW >= logicalH);

  if (design.layout === 'overlay') {
    photoBox = { x: 0, y: 0, w: logicalW, h: logicalH };
    infoBox = { x: 0, y: logicalH * 0.42, w: logicalW, h: logicalH * 0.58 };
  } else if (isHorizontal) {
    photoBox = { x: 0, y: 0, w: logicalW * photoPct, h: logicalH };
    infoBox = { x: logicalW * photoPct, y: 0, w: logicalW * (1 - photoPct), h: logicalH };
  }

  const badgeText = design.showBrandBadge && design.brandName?.trim() ? design.brandName.trim() : '';
  drawPhotoInBox(
    ctx,
    img,
    photoBox,
    theme.photoBg,
    product.photoFit || 'contain',
    product.photoZoom || 1,
    product.photoRotate || 0,
    badgeText,
    accent,
    fScale,
    pad
  );

  if (design.layout === 'overlay') {
    const grad = ctx.createLinearGradient(0, logicalH * 0.35, 0, logicalH);
    grad.addColorStop(0, 'rgba(15,23,42,0.03)');
    grad.addColorStop(0.45, 'rgba(15,23,42,0.52)');
    grad.addColorStop(1, 'rgba(15,23,42,0.94)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, logicalW, logicalH);
  } else {
    ctx.fillStyle = theme.infoBg;
    ctx.fillRect(infoBox.x, infoBox.y, infoBox.w, infoBox.h);
  }

  if (design.layout === 'sticker') {
    ctx.save();
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    if (isHorizontal) {
      ctx.moveTo(photoBox.w, 0);
      ctx.lineTo(photoBox.w, logicalH);
    } else {
      ctx.moveTo(0, photoBox.h);
      ctx.lineTo(logicalW, photoBox.h);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Draw Info Content
  const isOverlay = design.layout === 'overlay';
  const isSticker = design.layout === 'sticker';
  const textColor = isOverlay ? '#FFFFFF' : theme.text;
  const mutedColor = isOverlay ? 'rgba(255,255,255,0.78)' : theme.muted;

  const ix = infoBox.x + pad;
  const iy = infoBox.y + pad;
  const iw = infoBox.w - pad * 2;
  const ih = infoBox.h - pad * 2;

  // Measure MRP badge
  const mrpText = formatMrp(product.mrp, product.currency || '₹');
  const mrpLabelSize = Math.max(8, 9.5 * fScale);
  const mrpValSize = Math.max(13, (isSticker ? 17 : 21) * fScale);
  const taxSize = Math.max(7, 8.5 * fScale);

  ctx.font = `800 ${mrpValSize}px "Plus Jakarta Sans", Inter, sans-serif`;
  const mrpValW = ctx.measureText(mrpText).width;
  ctx.font = `700 ${mrpLabelSize}px Inter, sans-serif`;
  const mrpLblW = ctx.measureText('MRP').width;
  ctx.font = `400 ${taxSize}px Inter, sans-serif`;
  const taxW = product.showTaxNote ? ctx.measureText('Incl. of all taxes').width : 0;

  const mrpPadX = Math.max(8, 12 * fScale);
  const mrpPadY = Math.max(5, 7 * fScale);
  const mrpBoxW = Math.max(mrpValW, mrpLblW, taxW) + mrpPadX * 2;
  const mrpBoxH =
    mrpPadY * 2 + mrpLabelSize + mrpValSize * 1.15 + (product.showTaxNote ? taxSize + 3 : 0);

  const mrpBoxX = ix + iw - mrpBoxW;
  const mrpBoxY = iy;

  ctx.fillStyle = isOverlay ? 'rgba(15,23,42,0.72)' : `${accent}14`;
  drawRoundedRect(ctx, mrpBoxX, mrpBoxY, mrpBoxW, mrpBoxH, Math.max(6, 10 * fScale));
  ctx.fill();
  ctx.strokeStyle = isOverlay ? 'rgba(255,255,255,0.22)' : `${accent}33`;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillStyle = isOverlay ? 'rgba(255,255,255,0.78)' : mutedColor;
  ctx.font = `700 ${mrpLabelSize}px Inter, sans-serif`;
  ctx.fillText('MRP', mrpBoxX + mrpBoxW - mrpPadX, mrpBoxY + mrpPadY);

  ctx.fillStyle = isOverlay ? '#FFFFFF' : accent;
  ctx.font = `800 ${mrpValSize}px "Plus Jakarta Sans", Inter, sans-serif`;
  ctx.fillText(mrpText, mrpBoxX + mrpBoxW - mrpPadX, mrpBoxY + mrpPadY + mrpLabelSize + 3);

  if (product.showTaxNote) {
    ctx.fillStyle = mutedColor;
    ctx.font = `500 ${taxSize}px Inter, sans-serif`;
    ctx.fillText(
      'Incl. of all taxes',
      mrpBoxX + mrpBoxW - mrpPadX,
      mrpBoxY + mrpPadY + mrpLabelSize + 3 + mrpValSize * 1.12
    );
  }

  // Left: Article & Subtitle
  const artLabelSize = Math.max(8, 10 * fScale);
  const artValSize = Math.max(13, (isSticker ? 18 : 22) * fScale);
  const subSize = Math.max(10, 12.5 * fScale);
  const maxArtW = Math.max(80, iw - mrpBoxW - Math.max(10, 14 * fScale));

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = isOverlay ? 'rgba(255,255,255,0.75)' : accent;
  ctx.font = `700 ${artLabelSize}px Inter, sans-serif`;
  ctx.fillText('ARTICLE', ix, iy);

  ctx.fillStyle = textColor;
  ctx.font = `800 ${artValSize}px "Plus Jakarta Sans", Inter, sans-serif`;
  const artLines = wrapTextLines(ctx, product.article?.trim() || '', maxArtW).slice(0, 2);
  let curY = iy + artLabelSize + Math.max(3, 4 * fScale);
  for (const line of artLines) {
    ctx.fillText(line, ix, curY);
    curY += artValSize * 1.15;
  }

  if (product.subtitle?.trim()) {
    ctx.fillStyle = mutedColor;
    ctx.font = `500 ${subSize}px Inter, sans-serif`;
    ctx.fillText(product.subtitle.trim(), ix, curY + 2);
    curY += subSize * 1.25;
  }

  const topBlockEnd = Math.max(curY, mrpBoxY + mrpBoxH);

  // Colour Row (middle)
  const colourBlockH = Math.max(20, 26 * fScale);
  const sizes = design.showSizeLabel ? product.sizes || [] : [];

  // Calculate size rows height to anchor cleanly inside infoBox
  const sizeLabelSize = Math.max(8, 10 * fScale);
  const pillFontSize = Math.max(9, (isSticker ? 11 : 12.5) * fScale);
  const pillPadX = Math.max(6, (isSticker ? 7 : 10) * fScale);
  const pillPadY = Math.max(2, (isSticker ? 3 : 4) * fScale);
  const pillH = pillFontSize * 1.2 + pillPadY * 2;
  const pillGap = Math.max(4, (isSticker ? 4 : 6) * fScale);

  ctx.font = `700 ${pillFontSize}px Inter, sans-serif`;
  const sizeRows = [];
  if (sizes.length > 0) {
    let row = [];
    let rowW = 0;
    for (const sz of sizes) {
      const pw = ctx.measureText(sz).width + pillPadX * 2;
      if (row.length > 0 && rowW + pillGap + pw > iw) {
        sizeRows.push(row);
        row = [{ text: sz, w: pw }];
        rowW = pw;
      } else {
        row.push({ text: sz, w: pw });
        rowW += (row.length > 1 ? pillGap : 0) + pw;
      }
    }
    if (row.length > 0) sizeRows.push(row);
  }

  const sizesTotalH =
    sizeRows.length > 0
      ? sizeLabelSize + Math.max(4, 6 * fScale) + sizeRows.length * pillH + (sizeRows.length - 1) * pillGap
      : 0;

  // Position Colour Row and Sizes cleanly
  const remainingH = Math.max(0, iy + ih - topBlockEnd - colourBlockH - sizesTotalH);
  const colourY = topBlockEnd + Math.min(remainingH * 0.45, 16 * fScale);

  ctx.strokeStyle = isOverlay ? 'rgba(255,255,255,0.2)' : theme.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(ix, colourY);
  ctx.lineTo(ix + iw, colourY);
  ctx.stroke();

  const dotR = Math.max(5, 7 * fScale);
  const rowCenterY = colourY + Math.max(8, 10 * fScale) + dotR;

  ctx.fillStyle = product.colourHex || '#111827';
  ctx.beginPath();
  ctx.arc(ix + dotR, rowCenterY, dotR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const lblFontSize = Math.max(9, 11 * fScale);
  ctx.font = `700 ${lblFontSize}px Inter, sans-serif`;
  ctx.fillStyle = mutedColor;
  const colLabel = 'COLOUR:';
  const colLabelX = ix + dotR * 2 + Math.max(6, 8 * fScale);
  ctx.fillText(colLabel, colLabelX, rowCenterY);

  const colValX = colLabelX + ctx.measureText(colLabel).width + Math.max(5, 7 * fScale);
  ctx.font = `700 ${Math.max(11, 13 * fScale)}px Inter, sans-serif`;
  ctx.fillStyle = textColor;
  ctx.fillText(product.colourName?.trim() || '', colValX, rowCenterY);

  // Draw Sizes
  if (sizeRows.length > 0) {
    let sy = Math.max(
      rowCenterY + dotR + Math.max(8, 10 * fScale),
      iy + ih - sizesTotalH
    );

    ctx.textBaseline = 'top';
    ctx.fillStyle = mutedColor;
    ctx.font = `700 ${sizeLabelSize}px Inter, sans-serif`;
    ctx.fillText('AVAILABLE SIZES', ix, sy);
    sy += sizeLabelSize + Math.max(4, 6 * fScale);

    ctx.font = `700 ${pillFontSize}px Inter, sans-serif`;
    for (const row of sizeRows) {
      let px = ix;
      for (const item of row) {
        ctx.fillStyle = theme.pillBg;
        drawRoundedRect(ctx, px, sy, item.w, pillH, Math.max(4, 6 * fScale));
        ctx.fill();
        ctx.strokeStyle = theme.border;
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = theme.pillText;
        ctx.textBaseline = 'middle';
        ctx.fillText(item.text, px + pillPadX, sy + pillH / 2 + 0.5);
        px += item.w + pillGap;
      }
      sy += pillH + pillGap;
    }
  }

  ctx.restore();

  // Card border
  if (design.layout === 'sticker') {
    ctx.strokeStyle = theme.text;
    ctx.lineWidth = Math.max(2, 3 * fScale);
    drawRoundedRect(ctx, 1, 1, logicalW - 2, logicalH - 2, radius);
    ctx.stroke();
  } else {
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = design.theme === 'minimal' ? 2 : 1;
    drawRoundedRect(ctx, 0.5, 0.5, logicalW - 1, logicalH - 1, radius);
    ctx.stroke();
  }

  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      resolve({ blob, width: exportW, height: exportH });
    }, 'image/png');
  });
}

export async function drawBoxLabelOnCanvas(ctx, product, design, logicalW, logicalH, fitToCell = false) {
  const layout = mergeBoxLayout(design.boxLayout);

  const toRect = (box) => ({
    x: box.x,
    y: box.y,
    w: box.w,
    h: box.h,
  });

  const cardBgColor = design.cardBgColor || '#FFFFFF';
  const frameRadius = Math.max(0, Number(design.frameRadius) || 0);

  // Card background & clip to card boundary (anything outside on gray board stays unprinted)
  ctx.save();
  if (frameRadius > 0) {
    drawRoundedRect(ctx, 0, 0, logicalW, logicalH, frameRadius);
  } else {
    ctx.beginPath();
    ctx.rect(0, 0, logicalW, logicalH);
  }
  ctx.clip();

  ctx.fillStyle = cardBgColor;
  ctx.fillRect(0, 0, logicalW, logicalH);

  if (fitToCell) {
    const scale = Math.min(logicalW / 529, logicalH / 265);
    const offsetX = (logicalW - 529 * scale) / 2;
    const offsetY = (logicalH - 265 * scale) / 2;
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);
  }

  const drawBoxBg = (box, r) => {
    if (box.bgColor && box.bgColor !== 'transparent') {
      ctx.fillStyle = box.bgColor;
      if (box.borderRadius > 0) {
        drawRoundedRect(ctx, r.x, r.y, r.w, r.h, box.borderRadius);
        ctx.fill();
      } else {
        ctx.fillRect(r.x, r.y, r.w, r.h);
      }
    }
  };

  const mainImg = layout.photo?.visible !== false ? await loadImage(product.photo) : null;
  const secImg =
    product.secondaryPhoto && layout.secondaryPhoto?.visible !== false
      ? await loadImage(product.secondaryPhoto)
      : null;
  let qrImg = null;
  if (product.showQr && layout.qr?.visible !== false) {
    const qrPayload = product.qrCustomText?.trim() || buildDefaultQrPayload(product);
    const qrUrl = await generateQrDataUrl(qrPayload, 260);
    qrImg = await loadImage(qrUrl);
  }

  // 1 & 2. Background Media Layer (Main Photo & Side Photo drawn first so white margins never cover text)
  if (mainImg && layout.photo?.visible !== false) {
    const r = toRect(layout.photo);
    drawPhotoInBox(
      ctx,
      mainImg,
      r,
      layout.photo.bgColor && layout.photo.bgColor !== 'transparent' ? layout.photo.bgColor : 'transparent',
      product.photoFit || 'contain',
      product.photoZoom || 1,
      product.photoRotate || 0,
      '',
      '#0B0F19',
      1,
      0
    );
  }

  // 2. Secondary Side Photo (also in background media layer)
  if (secImg && layout.secondaryPhoto?.visible !== false) {
    const r = toRect(layout.secondaryPhoto);
    drawBoxBg(layout.secondaryPhoto, r);
    const iw = secImg.naturalWidth || 100;
    const ih = secImg.naturalHeight || 100;
    const sc = Math.min(r.w / iw, r.h / ih);
    ctx.drawImage(secImg, r.x + (r.w - iw * sc) / 2, r.y + (r.h - ih * sc) / 2, iw * sc, ih * sc);
  }

  // 3. Brand Title (drawn above background photo layer)
  if (product.brandTitle?.trim() && layout.brandTitle?.visible !== false) {
    const r = toRect(layout.brandTitle);
    drawBoxBg(layout.brandTitle, r);
    const fs = layout.brandTitle.fontSize || 28;
    const align = layout.brandTitle.align || 'left';
    ctx.fillStyle = layout.brandTitle.color || '#0B0F19';
    ctx.font = `800 ${fs}px "Plus Jakarta Sans", Arial, sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    const tx = align === 'center' ? r.x + r.w / 2 : align === 'right' ? r.x + r.w : r.x;
    ctx.fillText(product.brandTitle.trim().toUpperCase(), tx, r.y + r.h / 2, r.w);
  }

  // 4, 5, 6. ART NO, COLOUR, MRP
  const kvItems = [
    { key: 'artNo', label: 'ART NO', value: product.article?.trim() || '', isMrp: false },
    { key: 'colour', label: 'COLOUR', value: product.colourName?.trim() || '', isMrp: false },
    { key: 'mrp', label: 'MRP', value: formatBoxMrp(product), isMrp: true },
  ];

  for (const item of kvItems) {
    const box = layout[item.key];
    if (!box || box.visible === false) continue;
    const r = toRect(box);
    drawBoxBg(box, r);
    const fs = box.fontSize || (item.isMrp ? 19 : 17);
    const lblSize = item.isMrp ? Math.max(8, fs * 0.9) : fs;
    const labelColW = item.isMrp ? Math.round(fs * 3.1) : Math.round(fs * 5.2);
    const colonColW = item.isMrp ? Math.round(fs * 0.65) : Math.round(fs * 0.75);

    ctx.fillStyle = box.color || '#0B0F19';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const cy = r.y + r.h / 2;

    ctx.font = `800 ${lblSize}px "Plus Jakarta Sans", Arial, sans-serif`;
    ctx.fillText(item.label, r.x, cy, labelColW);
    ctx.fillText(':', r.x + labelColW, cy);

    const valX = r.x + labelColW + colonColW;
    const valMaxW = Math.max(20, r.x + r.w - valX);
    ctx.font = `800 ${fs}px "Plus Jakarta Sans", Arial, sans-serif`;
    const lines = wrapTextLines(ctx, item.value, valMaxW).slice(0, 2);
    if (lines.length <= 1) {
      ctx.fillText(item.value, valX, cy, valMaxW);
    } else {
      ctx.textBaseline = 'top';
      let ly = r.y + Math.max(0, (r.h - lines.length * fs * 1.15) / 2);
      for (const ln of lines) {
        ctx.fillText(ln, valX, ly, valMaxW);
        ly += fs * 1.15;
      }
    }
  }

  // 7. Sizes Matrix
  const sizes = design.showSizeLabel ? product.sizes || [] : [];
  if (sizes.length > 0 && layout.sizes?.visible !== false) {
    const r = toRect(layout.sizes);
    drawBoxBg(layout.sizes, r);
    const fs = layout.sizes.fontSize || 12;
    const cellGap = Math.max(1.5, Math.round(fs * 0.2));
    const cellW = (r.w - cellGap * (sizes.length - 1)) / sizes.length;
    const hdrH = fs * 1.1 + Math.max(4, Math.round(fs * 0.44));
    const boxH = Math.max(12, Math.round(fs * 1.7));
    const totalMatrixH = hdrH + cellGap + boxH;
    const matrixY = r.y + (r.h - totalMatrixH) / 2;
    const marks = product.sizeMarks || {};

    for (let i = 0; i < sizes.length; i++) {
      const sz = sizes[i];
      const cx = r.x + i * (cellW + cellGap);

      ctx.fillStyle = '#0B0F19';
      ctx.fillRect(cx, matrixY, cellW, hdrH);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${fs}px Inter, Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(sz, cx + cellW / 2, matrixY + hdrH / 2 + 0.5, cellW - 2);

      const by = matrixY + hdrH + cellGap;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(cx, by, cellW, boxH);
      ctx.strokeStyle = '#0B0F19';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(cx, by, cellW, boxH);

      const mark = marks[sz] || '';
      if (mark === '/' || mark === 'X') {
        ctx.fillStyle = mark === 'X' ? '#047857' : '#0F172A';
        ctx.font = `800 ${Math.round(fs * 1.12)}px Inter, Arial, sans-serif`;
        ctx.fillText(mark === '/' ? '|' : '✕', cx + cellW / 2, by + boxH / 2 + 0.5);
      }
    }
  }

  // 8, 9, 10. Manufactured By, Date of Mfg, Made in India
  const textBlocks = [
    {
      key: 'manufacturedBy',
      text: product.manufacturer?.trim()
        ? `MANUFACTURED BY : ${product.manufacturer.trim().toUpperCase()}`
        : '',
      defFs: 11,
    },
    {
      key: 'mfgDate',
      text: product.mfgDate?.trim()
        ? `DATE OF MFG : ${product.mfgDate.trim().toUpperCase()}`
        : '',
      defFs: 10.5,
    },
    {
      key: 'madeInIndia',
      text: product.originText?.trim() ? product.originText.trim().toUpperCase() : '',
      defFs: 13,
    },
  ];

  for (const tb of textBlocks) {
    const box = layout[tb.key];
    if (!tb.text || !box || box.visible === false) continue;
    const r = toRect(box);
    drawBoxBg(box, r);
    const fontSize = box.fontSize || tb.defFs;
    const align = box.align || 'left';
    const tx = align === 'center' ? r.x + r.w / 2 : align === 'right' ? r.x + r.w : r.x;
    ctx.fillStyle = box.color || '#0B0F19';
    ctx.font = `800 ${fontSize}px Inter, Arial, sans-serif`;
    ctx.textAlign = align;
    const lines = wrapTextLines(ctx, tb.text, r.w).slice(0, 2);
    if (lines.length <= 1) {
      ctx.textBaseline = 'middle';
      ctx.fillText(tb.text, tx, r.y + r.h / 2, r.w);
    } else {
      ctx.textBaseline = 'top';
      let ly = r.y + Math.max(0, (r.h - lines.length * fontSize * 1.18) / 2);
      for (const ln of lines) {
        ctx.fillText(ln, tx, ly, r.w);
        ly += fontSize * 1.18;
      }
    }
  }

  // 11. QR Code
  if (qrImg && layout.qr?.visible !== false) {
    const r = toRect(layout.qr);
    drawBoxBg(layout.qr, r);
    const side = Math.min(r.w, r.h);
    ctx.drawImage(qrImg, r.x + (r.w - side) / 2, r.y + (r.h - side) / 2, side, side);
  }

  // 12. User-Created Custom Elements
  const customElements = Array.isArray(design.customElements) ? design.customElements : [];
  for (const el of customElements) {
    if (el.visible === false) continue;
    const r = toRect(el);
    const rad = Math.max(0, Number(el.borderRadius) || 0);
    if (el.bgColor && el.bgColor !== 'transparent') {
      ctx.fillStyle = el.bgColor;
      if (rad > 0) {
        drawRoundedRect(ctx, r.x, r.y, r.w, r.h, rad);
        ctx.fill();
      } else {
        ctx.fillRect(r.x, r.y, r.w, r.h);
      }
    }
    if (el.borderColor) {
      ctx.strokeStyle = el.borderColor;
      ctx.lineWidth = 1.5;
      if (rad > 0) {
        drawRoundedRect(ctx, r.x + 0.75, r.y + 0.75, r.w - 1.5, r.h - 1.5, rad);
        ctx.stroke();
      } else {
        ctx.strokeRect(r.x + 0.75, r.y + 0.75, r.w - 1.5, r.h - 1.5);
      }
    }
    const raw = resolveCustomElementText(el.text, product);
    const display = el.uppercase ? raw.toUpperCase() : raw;
    if (display) {
      const fs = Math.max(6, Number(el.fontSize) || 13);
      const padX = el.bgColor && el.bgColor !== 'transparent' ? 6 : 0;
      const maxTextW = Math.max(10, r.w - padX * 2);
      const align = el.align || 'left';
      const tx =
        align === 'center'
          ? r.x + r.w / 2
          : align === 'right'
            ? r.x + r.w - padX
            : r.x + padX;
      ctx.fillStyle = el.color || '#0B0F19';
      ctx.font = `${el.bold === false ? 500 : 800} ${fs}px "Plus Jakarta Sans", Inter, Arial, sans-serif`;
      ctx.textAlign = align;
      const lines = wrapTextLines(ctx, display, maxTextW).slice(0, 3);
      if (lines.length <= 1) {
        ctx.textBaseline = 'middle';
        ctx.fillText(display, tx, r.y + r.h / 2, maxTextW);
      } else {
        ctx.textBaseline = 'top';
        let ly = r.y + Math.max(0, (r.h - lines.length * fs * 1.18) / 2);
        for (const ln of lines) {
          ctx.fillText(ln, tx, ly, maxTextW);
          ly += fs * 1.18;
        }
      }
    }
  }

  ctx.restore();

  if (design.showBorderFrame) {
    const borderColor = design.frameBorderColor || '#0B0F19';
    const borderWidth = Number.isFinite(Number(design.frameBorderWidth))
      ? Number(design.frameBorderWidth)
      : 1.5;
    const hasCustomBorder =
      Boolean(design.frameBorderColor && design.frameBorderColor !== '#0B0F19') ||
      Number(design.frameBorderWidth) !== 1.5 ||
      design.frameBorderStyle === 'dashed' ||
      frameRadius > 0;

    if (hasCustomBorder) {
      if (borderWidth > 0) {
        ctx.save();
        ctx.strokeStyle = borderColor;
        ctx.lineWidth = borderWidth;
        if (design.frameBorderStyle === 'dashed') {
          ctx.setLineDash([6, 4]);
        }
        if (frameRadius > 0) {
          drawRoundedRect(
            ctx,
            borderWidth / 2,
            borderWidth / 2,
            logicalW - borderWidth,
            logicalH - borderWidth,
            frameRadius
          );
          ctx.stroke();
        } else {
          ctx.strokeRect(
            borderWidth / 2,
            borderWidth / 2,
            logicalW - borderWidth,
            logicalH - borderWidth
          );
        }
        ctx.restore();
      }
    } else {
      ctx.strokeStyle = '#0B0F19';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(0.75, 0.75, logicalW - 1.5, logicalH - 1.5);
      ctx.fillStyle = '#0B0F19';
      ctx.fillRect(0, 0, logicalW, 2.5);
    }
  }
}

async function drawMinimalTagOnCanvas(ctx, product, design, logicalW, logicalH) {
  const minSide = Math.min(logicalW, logicalH);
  const fScale = (minSide / 260) * ((design.fontScale || 100) / 100);
  const pad = Math.round(((design.padding ?? 16) / 100) * minSide * 0.22);

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, logicalW, logicalH);

  const mainImg = await loadImage(product.photo);
  let qrImg = null;
  if (product.showQr) {
    const qrPayload = product.qrCustomText?.trim() || buildDefaultQrPayload(product);
    const qrUrl = await generateQrDataUrl(qrPayload, 220);
    qrImg = await loadImage(qrUrl);
  }

  const innerW = logicalW - pad * 2;
  const headerH = Math.max(20, 24 * fScale);
  ctx.fillStyle = '#0B0F19';
  ctx.font = `800 ${Math.max(12, 16 * fScale)}px "Plus Jakarta Sans", Arial, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText((product.brandTitle?.trim() || '').toUpperCase(), pad, pad + headerH / 2);

  const artText = product.article?.trim() || '';
  if (artText) {
    const artFont = Math.max(9, 11 * fScale);
    ctx.font = `700 ${artFont}px Inter, sans-serif`;
    const artW = ctx.measureText(artText).width + 14;
    const artH = artFont + 8;
    ctx.fillStyle = '#0B0F19';
    drawRoundedRect(ctx, pad + innerW - artW, pad + (headerH - artH) / 2, artW, artH, 4);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.fillText(artText, pad + innerW - artW / 2, pad + headerH / 2);
  }

  const qrSize = qrImg ? Math.max(32, 46 * fScale) : 0;
  const footerH = Math.max(qrSize, 58 * fScale);
  const photoY = pad + headerH + Math.max(6, 8 * fScale);
  const photoH = Math.max(40, logicalH - pad * 2 - headerH - footerH - Math.max(12, 16 * fScale));

  drawPhotoInBox(
    ctx,
    mainImg,
    { x: pad, y: photoY, w: innerW, h: photoH },
    '#F8FAFC',
    product.photoFit || 'contain',
    product.photoZoom || 1,
    product.photoRotate || 0,
    '',
    '#0B0F19',
    fScale,
    pad
  );

  const fy = photoY + photoH + Math.max(6, 8 * fScale);
  const textW = qrImg ? innerW - qrSize - 8 : innerW;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#0B0F19';
  ctx.font = `700 ${Math.max(9, 11 * fScale)}px Inter, sans-serif`;
  ctx.fillText(`COLOUR: ${product.colourName?.trim() || ''}`, pad, fy, textW);

  const mrpSize = Math.max(14, 19 * fScale);
  ctx.font = `800 ${mrpSize}px "Plus Jakarta Sans", Arial, sans-serif`;
  ctx.fillText(`MRP: ${formatBoxMrp(product)}`, pad, fy + Math.max(13, 15 * fScale), textW);

  const sizes = design.showSizeLabel ? product.sizes || [] : [];
  if (sizes.length > 0) {
    ctx.font = `700 ${Math.max(8, 10 * fScale)}px Inter, sans-serif`;
    ctx.fillText(`SIZES: ${sizes.join(' · ')}`, pad, fy + Math.max(13, 15 * fScale) + mrpSize + 4, textW);
  }

  if (qrImg) {
    ctx.drawImage(qrImg, pad + innerW - qrSize, logicalH - pad - qrSize, qrSize, qrSize);
  }

  ctx.strokeStyle = '#0B0F19';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, logicalW - 2, logicalH - 2);
}
