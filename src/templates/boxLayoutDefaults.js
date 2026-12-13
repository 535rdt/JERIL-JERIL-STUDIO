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

const BASE_W = 529; // ~140mm at 96dpi
const BASE_H = 359; // ~95mm at 96dpi

/**
 * Fixed logical-pixel positions (96 DPI) and independent font sizes.
 * Changing page width or height ONLY changes the page box dimensions;
 * parts and text sizes stay at their own configured sizes.
 */
export const DEFAULT_BOX_LAYOUT = {
  brandTitle: { x: 18, y: 14, w: 225, h: 42, fontSize: 28 },
  photo: { x: 20, y: 64, w: 225, h: 274 },
  secondaryPhoto: { x: 154, y: 258, w: 92, h: 78 },
  artNo: { x: 280, y: 16, w: 230, h: 34, fontSize: 17 },
  colour: { x: 280, y: 54, w: 230, h: 48, fontSize: 17 },
  mrp: { x: 280, y: 106, w: 230, h: 36, fontSize: 19 },
  sizes: { x: 280, y: 168, w: 230, h: 58, fontSize: 12 },
  manufacturedBy: { x: 280, y: 244, w: 140, h: 32, fontSize: 11 },
  mfgDate: { x: 280, y: 280, w: 140, h: 32, fontSize: 10.5 },
  madeInIndia: { x: 280, y: 316, w: 140, h: 28, fontSize: 13 },
  qr: { x: 426, y: 244, w: 86, h: 86 },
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
