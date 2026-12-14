import { DEFAULT_BOX_LAYOUT } from './templates/boxLayoutDefaults';

export const UNIT_TO_PX_96 = {
  px: 1,
  mm: 96 / 25.4,
  cm: 96 / 2.54,
  in: 96,
};

export const UNIT_TO_PX_300 = {
  px: 1,
  mm: 300 / 25.4,
  cm: 300 / 2.54,
  in: 300,
};

export function toExportPixels(value, unit) {
  const num = Number(value) || 0;
  if (unit === 'px') return Math.max(120, Math.round(num));
  return Math.max(180, Math.round(num * (UNIT_TO_PX_300[unit] || 1)));
}

export function toLogicalPixels(value, unit) {
  const num = Number(value) || 0;
  if (unit === 'px') return Math.max(120, num);
  return Math.max(120, num * (UNIT_TO_PX_96[unit] || 1));
}

export function convertUnitValue(value, fromUnit, toUnit) {
  const px = (Number(value) || 0) * (UNIT_TO_PX_96[fromUnit] || 1);
  const converted = px / (UNIT_TO_PX_96[toUnit] || 1);
  return toUnit === 'px' ? Math.round(converted) : Number(converted.toFixed(2));
}

export const CARD_SIZE_PRESETS = [
  { id: 'box-14-7', name: 'Box Label (14×7 cm)', width: 14, height: 7, unit: 'cm' },
  { id: 'catalog-4-5', name: 'Catalog Card (4:5)', width: 1080, height: 1350, unit: 'px' },
  { id: 'square-1-1', name: 'Square Post (1:1)', width: 1080, height: 1080, unit: 'px' },
  { id: 'wide-banner', name: 'Wide Card (3:2)', width: 1200, height: 800, unit: 'px' },
  { id: 'box-sticker', name: 'Box Sticker (100×60 mm)', width: 100, height: 60, unit: 'mm' },
  { id: 'hang-tag', name: 'Hang Tag (50×90 mm)', width: 50, height: 90, unit: 'mm' },
  { id: 'compact-label', name: 'Compact Label (60×40 mm)', width: 60, height: 40, unit: 'mm' },
  { id: 'a5-flyer', name: 'A5 Sheet (148×210 mm)', width: 148, height: 210, unit: 'mm' },
  { id: 'custom', name: 'Custom Size…', width: 900, height: 1100, unit: 'px' },
];

export const DEFAULT_PRODUCT_SIZES = ['6', '7', '8', '9', '10', '11', '12', '13', '14'];

export const PRODUCT_SIZE_PRESETS = [
  { id: 'box-6-14', label: 'Box 6–14', sizes: [...DEFAULT_PRODUCT_SIZES] },
  { id: 'uk-footwear', label: 'Footwear 6–10', sizes: ['6', '7', '8', '9', '10'] },
  { id: 'eu-footwear', label: 'EU 39–44', sizes: ['39', '40', '41', '42', '43', '44'] },
  { id: 'apparel', label: 'Apparel S–XXL', sizes: ['S', 'M', 'L', 'XL', 'XXL'] },
  { id: 'free', label: 'Free Size', sizes: ['Free Size'] },
];

export const COLOUR_PRESETS = [
  { name: 'Jet Black', hex: '#111827' },
  { name: 'Pure White', hex: '#F8FAFC' },
  { name: 'Navy Blue', hex: '#1E3A8A' },
  { name: 'Olive Green', hex: '#4D7C0F' },
  { name: 'Tan Brown', hex: '#B45309' },
  { name: 'Crimson Red', hex: '#DC2626' },
  { name: 'Slate Grey', hex: '#64748B' },
  { name: 'Beige Cream', hex: '#D6C7B2' },
  { name: 'Royal Blue', hex: '#2563EB' },
  { name: 'Maroon', hex: '#881337' },
];

export const CARD_THEMES = {
  light: {
    id: 'light',
    name: 'Clean Light',
    cardBg: '#FFFFFF',
    infoBg: '#FFFFFF',
    photoBg: '#F1F5F9',
    text: '#0F172A',
    muted: '#64748B',
    border: '#E2E8F0',
    pillBg: '#F1F5F9',
    pillText: '#1E293B',
  },
  dark: {
    id: 'dark',
    name: 'Dark Studio',
    cardBg: '#0F172A',
    infoBg: '#0F172A',
    photoBg: '#1E293B',
    text: '#F8FAFC',
    muted: '#94A3B8',
    border: '#334155',
    pillBg: '#1E293B',
    pillText: '#E2E8F0',
  },
  warm: {
    id: 'warm',
    name: 'Warm Retail',
    cardBg: '#FFFBF5',
    infoBg: '#FFFBF5',
    photoBg: '#F5EFE6',
    text: '#292524',
    muted: '#78716C',
    border: '#E7E0D6',
    pillBg: '#F3ECE2',
    pillText: '#44403C',
  },
  minimal: {
    id: 'minimal',
    name: 'Minimal Tag',
    cardBg: '#FFFFFF',
    infoBg: '#FFFFFF',
    photoBg: '#FFFFFF',
    text: '#111827',
    muted: '#6B7280',
    border: '#111827',
    pillBg: '#FFFFFF',
    pillText: '#111827',
  },
};

export const MFG_MONTHS = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
];

export function getCurrentMfgDate(date = new Date()) {
  return `${MFG_MONTHS[date.getMonth()]}-${date.getFullYear()}`;
}

export function createDefaultProduct() {
  return {
    id: 'draft-new',
    brandTitle: '',
    photo: '',
    secondaryPhoto: '',
    article: '',
    subtitle: '',
    colourName: '',
    colourHex: '#111827',
    currency: '₹',
    mrp: '',
    mrpSlashDash: true,
    showTaxNote: false,
    sizes: [...DEFAULT_PRODUCT_SIZES],
    sizeMarks: {}, // { '6': 'X', '7': '/', ... } or blank '' for hand-marking
    manufacturer: 'SB',
    mfgDate: getCurrentMfgDate(),
    originText: 'MADE IN INDIA',
    showQr: true,
    qrCustomText: '',
    photoFit: 'contain',
    photoZoom: 1,
    photoRotate: 0,
  };
}

export const DEFAULT_PRODUCT = createDefaultProduct();

export const DEFAULT_DESIGN = {
  templateId: 'box-label', // 'box-label' | 'modern-card' | 'minimal-tag'
  presetId: 'box-14-7',
  width: 14,
  height: 7,
  unit: 'cm',
  lockAspect: false,
  layout: 'vertical', // for modern-card: 'vertical' | 'horizontal' | 'sticker' | 'overlay'
  theme: 'light',
  accentColor: '#2563EB',
  photoRatio: 44, // percent (photo column width on box-label, or split on modern-card)
  fontScale: 100, // percent
  borderRadius: 0,
  padding: 16,
  showBrandBadge: false,
  brandName: '',
  showSizeLabel: true,
  showBorderFrame: true,
  snapToGrid: false,
  boxLayout: DEFAULT_BOX_LAYOUT,
};
