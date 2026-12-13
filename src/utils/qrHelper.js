import QRCode from 'qrcode';

/**
 * Generates a crisp QR data URL synchronously-friendly (cached/async) for both
 * React preview and Canvas export.
 */
export async function generateQrDataUrl(text, sizePx = 240) {
  const payload = (text || '').trim() || 'PRODUCT';
  return QRCode.toDataURL(payload, {
    width: sizePx,
    margin: 1,
    color: {
      dark: '#0B0F19',
      light: '#FFFFFF',
    },
    errorCorrectionLevel: 'M',
  });
}

export function buildDefaultQrPayload(product) {
  const parts = [];
  if (product.brandTitle?.trim()) parts.push(product.brandTitle.trim());
  if (product.article?.trim()) parts.push(`ART:${product.article.trim()}`);
  if (product.colourName?.trim()) parts.push(`CLR:${product.colourName.trim()}`);
  if (product.mrp !== '' && product.mrp !== undefined) {
    parts.push(`MRP:${product.currency || '₹'}${product.mrp}`);
  }
  return parts.join(' | ') || 'PRODUCT-LABEL';
}
