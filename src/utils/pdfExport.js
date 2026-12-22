import { jsPDF } from 'jspdf';
import { exportProductCardPng } from '../canvasExport';
import { exportAllPrintSheetPagesPng, toInches } from '../sheetPacker';
import { saveBlobFile } from './androidBridge';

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
  const pdfBlob = pdf.output('blob');
  await saveBlobFile(pdfBlob, fileName, 'application/pdf');
  return fileName;
}

export async function exportCatalogAllPdf(catalogItems, design) {
  if (!catalogItems || catalogItems.length === 0) {
    throw new Error('Catalog is empty');
  }

  const firstDesign = catalogItems[0].designSnapshot || design;
  const firstWIn = Math.max(0.2, toInches(firstDesign.width, firstDesign.unit));
  const firstHIn = Math.max(0.2, toInches(firstDesign.height, firstDesign.unit));
  const firstOrientation = firstWIn > firstHIn ? 'landscape' : 'portrait';

  const pdf = new jsPDF({
    orientation: firstOrientation,
    unit: 'in',
    format: [firstWIn, firstHIn],
    compress: true,
  });

  for (let i = 0; i < catalogItems.length; i++) {
    const item = catalogItems[i];
    const itemDesign = item.designSnapshot || design;
    const wIn = Math.max(0.2, toInches(itemDesign.width, itemDesign.unit));
    const hIn = Math.max(0.2, toInches(itemDesign.height, itemDesign.unit));
    const orientation = wIn > hIn ? 'landscape' : 'portrait';
    if (i > 0) {
      pdf.addPage([wIn, hIn], orientation);
    }
    const { blob } = await exportProductCardPng(item, itemDesign);
    if (!blob) continue;
    const dataUrl = await blobToDataUrl(blob);
    pdf.addImage(dataUrl, 'PNG', 0, 0, wIn, hIn, undefined, 'FAST');
  }

  const fileName = `catalog-labels-${firstDesign.width}x${firstDesign.height}${firstDesign.unit}.pdf`;
  const pdfBlob = pdf.output('blob');
  await saveBlobFile(pdfBlob, fileName, 'application/pdf');
  return fileName;
}

export async function exportPrintSheetPdf(packResult, settings) {
  const renderedPages = await exportAllPrintSheetPagesPng(packResult, settings);
  if (!renderedPages || renderedPages.length === 0) {
    throw new Error('Could not render print sheet for PDF');
  }

  const first = renderedPages[0];
  const firstOrientation = first.pageWIn > first.pageHIn ? 'landscape' : 'portrait';

  const pdf = new jsPDF({
    orientation: firstOrientation,
    unit: 'in',
    format: [first.pageWIn, first.pageHIn],
    compress: true,
  });

  for (let i = 0; i < renderedPages.length; i++) {
    const pg = renderedPages[i];
    const pgOrientation = pg.pageWIn > pg.pageHIn ? 'landscape' : 'portrait';
    if (i > 0) {
      pdf.addPage([pg.pageWIn, pg.pageHIn], pgOrientation);
    }
    const dataUrl = await blobToDataUrl(pg.blob);
    pdf.addImage(dataUrl, 'PNG', 0, 0, pg.pageWIn, pg.pageHIn, undefined, 'FAST');
  }

  const paperTag = safeFileName(settings?.paperPresetId || 'sheet');
  const sizeTag = `${first.pageWIn}x${first.pageHIn}in`;
  const fileName =
    renderedPages.length > 1
      ? `print-sheets-${renderedPages.length}pages-${paperTag}-${sizeTag}.pdf`
      : `print-sheet-${paperTag}-${sizeTag}-${first.orientation}.pdf`;
  const pdfBlob = pdf.output('blob');
  await saveBlobFile(pdfBlob, fileName, 'application/pdf');
  return fileName;
}
