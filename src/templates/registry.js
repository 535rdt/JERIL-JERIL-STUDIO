/**
 * Extensible Design Template Registry.
 * To add a new label or catalog card design in the future, register a template
 * object here with `id`, `name`, `badge`, `description`, `recommendedSize`, and `features`.
 */

const TEMPLATE_LIST = [
  {
    id: 'box-label',
    name: 'Footwear Box Label (Classic)',
    badge: 'Current Design',
    description:
      'Classic carton/box sticker with Brand, Photo, ART NO, COLOUR, MRP, Size Matrix Grid, Manufacturer, MFG Date, Origin & QR Code.',
    recommendedSize: { presetId: 'custom', width: 140, height: 95, unit: 'mm' },
    features: {
      brandTitle: true,
      secondaryPhoto: true,
      sizeMatrix: true,
      manufacturer: true,
      mfgDate: true,
      originText: true,
      qrCode: true,
      slashDashMrp: true,
      layoutVariant: false,
      themeVariant: false,
    },
  },
  {
    id: 'modern-card',
    name: 'Modern Retail Card',
    badge: 'Catalog / Social',
    description:
      'Clean catalog card with Vertical, Horizontal, Sticker, and Overlay layouts, themes, and accent colours.',
    recommendedSize: { presetId: 'catalog-4-5', width: 1080, height: 1350, unit: 'px' },
    features: {
      brandTitle: false,
      secondaryPhoto: false,
      sizeMatrix: false,
      manufacturer: false,
      mfgDate: false,
      originText: false,
      qrCode: false,
      slashDashMrp: false,
      layoutVariant: true,
      themeVariant: true,
    },
  },
  {
    id: 'minimal-tag',
    name: 'Compact Price Tag',
    badge: 'Hang Tag / Barcode',
    description:
      'Minimal vertical/horizontal price tag with bold Article, MRP, Colour swatch, Sizes & QR Code.',
    recommendedSize: { presetId: 'hang-tag', width: 55, height: 90, unit: 'mm' },
    features: {
      brandTitle: true,
      secondaryPhoto: false,
      sizeMatrix: false,
      manufacturer: false,
      mfgDate: false,
      originText: true,
      qrCode: true,
      slashDashMrp: true,
      layoutVariant: false,
      themeVariant: false,
    },
  },
];

export function getAllTemplates() {
  return [...TEMPLATE_LIST];
}

export function getTemplateById(id) {
  return TEMPLATE_LIST.find((t) => t.id === id) || TEMPLATE_LIST[0];
}

export function registerTemplate(templateDef) {
  if (!templateDef?.id) return;
  const idx = TEMPLATE_LIST.findIndex((t) => t.id === templateDef.id);
  if (idx >= 0) {
    TEMPLATE_LIST[idx] = templateDef;
  } else {
    TEMPLATE_LIST.push(templateDef);
  }
}
