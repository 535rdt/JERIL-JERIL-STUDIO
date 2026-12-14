export const BOX_PART_LABELS = {
  brandTitle: 'Brand Name',
  photo: 'Product Photo',
  secondaryPhoto: 'Side Photo',
  artNo: 'ART NO',
  colour: 'COLOUR',
  mrp: 'MRP',
  sizes: 'Sizes Grid',
  manufacturedBy: 'Manufactured By',
  mfgDate: 'Date of Mfg',
  madeInIndia: 'Made in India',
  qr: 'QR Code',
};

export const TEXT_PARTS_ORDER = [
  'brandTitle',
  'artNo',
  'colour',
  'mrp',
  'sizes',
  'manufacturedBy',
  'mfgDate',
  'madeInIndia',
];

const BASE_W = 529; // ~14cm (140mm) at 96dpi
const BASE_H = 265; // ~7cm (70mm) at 96dpi

/**
 * Fixed logical-pixel positions (96 DPI) and independent font sizes.
 * Changing page width or height ONLY changes the page box dimensions;
 * parts and text sizes stay at their own configured sizes.
 */
export const DEFAULT_BOX_LAYOUT = {
  brandTitle: { x: 16, y: 10, w: 224, h: 34, fontSize: 24 },
  photo: { x: 18, y: 48, w: 220, h: 204 },
  secondaryPhoto: { x: 152, y: 186, w: 86, h: 66 },
  artNo: { x: 266, y: 12, w: 246, h: 28, fontSize: 16 },
  colour: { x: 266, y: 42, w: 246, h: 36, fontSize: 16 },
  mrp: { x: 266, y: 80, w: 246, h: 30, fontSize: 18 },
  sizes: { x: 266, y: 116, w: 246, h: 48, fontSize: 11 },
  manufacturedBy: { x: 266, y: 172, w: 158, h: 26, fontSize: 10.5 },
  mfgDate: { x: 266, y: 200, w: 158, h: 26, fontSize: 10 },
  madeInIndia: { x: 266, y: 228, w: 158, h: 24, fontSize: 12 },
  qr: { x: 432, y: 172, w: 80, h: 80 },
};

export function mergeBoxLayout(customLayout) {
  const merged = {};
  for (const key of Object.keys(DEFAULT_BOX_LAYOUT)) {
    const def = DEFAULT_BOX_LAYOUT[key];
    const saved = customLayout && customLayout[key] ? customLayout[key] : null;

    if (saved && typeof saved.x === 'number') {
      merged[key] = { ...def, ...saved };
    } else if (saved && typeof saved.xPct === 'number') {
      // Migrate legacy percentage layout cleanly
      merged[key] = {
        ...def,
        x: Math.round((saved.xPct / 100) * BASE_W),
        y: Math.round((saved.yPct / 100) * BASE_H),
        w: Math.round(((saved.wPct || 30) / 100) * BASE_W),
        h: Math.round(((saved.hPct || 15) / 100) * BASE_H),
        ...(def.fontSize
          ? { fontSize: Number((def.fontSize * (saved.scale || 1)).toFixed(1)) }
          : {}),
      };
    } else {
      merged[key] = { ...def };
    }
  }
  return merged;
}
