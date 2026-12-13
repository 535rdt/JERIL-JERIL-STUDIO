import { jsPDF } from 'jspdf';
import { exportProductCardPng } from '../canvasExport';
import { exportPrintSheet11x17Png, toInches } from '../sheetPacker';

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function safeFileName(str) {
  return (str || 'product-label')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export async function exportSingleCardPdf(product, design) {
  const { blob } = await exportProductCardPng(product, design);
  if (!blob) throw new Error('Could not render label image for PDF');

  const dataUrl = await blobToDataUrl(blob);
  const wIn = Math.max(0.5, toInches(design.width, design.unit));
  const hIn = Math.max(0.5, toInches(design.height, design.unit));
  const orientation = wIn > hIn ? 'landscape' : 'portrait';

  const pdf = new jsPDF({
    orientation,
    unit: 'in',
    format: [wIn, hIn],
    compress: true,
  });

  pdf.addImage(dataUrl, 'PNG', 0, 0, wIn, hIn, undefined, 'FAST');
  const fileName = `${safeFileName(product.article)}-${design.width}x${design.height}${design.unit}.pdf`;
  pdf.save(fileName);
  return fileName;
}

export async function exportCatalogAllPdf(catalogItems, design) {
  if (!catalogItems || catalogItems.length === 0) {
    throw new Error('Catalog is empty');
  }

  const wIn = Math.max(0.5, toInches(design.width, design.unit));
  const hIn = Math.max(0.5, toInches(design.height, design.unit));
  const orientation = wIn > hIn ? 'landscape' : 'portrait';

  const pdf = new jsPDF({
    orientation,
    unit: 'in',
    format: [wIn, hIn],
    compress: true,
  });

  for (let i = 0; i < catalogItems.length; i++) {
    if (i > 0) {
      pdf.addPage([wIn, hIn], orientation);
    }
    const { blob } = await exportProductCardPng(catalogItems[i], design);
    if (!blob) continue;
    const dataUrl = await blobToDataUrl(blob);
    pdf.addImage(dataUrl, 'PNG', 0, 0, wIn, hIn, undefined, 'FAST');
  }

  const fileName = `catalog-labels-${design.width}x${design.height}${design.unit}.pdf`;
  pdf.save(fileName);
  return fileName;
}

export async function exportPrintSheetPdf(packResult, settings) {
  const blob = await exportPrintSheet11x17Png(packResult, settings);
  if (!blob) throw new Error('Could not render 11.5×17.5 sheet for PDF');

  const dataUrl = await blobToDataUrl(blob);
  const wIn = packResult.pageWIn;
  const hIn = packResult.pageHIn;
  const orientation = wIn > hIn ? 'landscape' : 'portrait';

  const pdf = new jsPDF({
    orientation,
    unit: 'in',
    format: [wIn, hIn],
    compress: true,
  });

  pdf.addImage(dataUrl, 'PNG', 0, 0, wIn, hIn, undefined, 'FAST');
  const fileName = `print-sheet-11.5x17.5in-${packResult.orientation}.pdf`;
  pdf.save(fileName);
  return fileName;
}
