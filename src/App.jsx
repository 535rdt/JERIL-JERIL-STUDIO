import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  BookmarkPlus,
  Check,
  ChevronRight,
  Copy,
  Download,
  Eye,
  FileDown,
  Grid,
  ImagePlus,
  LayoutTemplate,
  Layers,
  Lock,
  Maximize2,
  Move,
  Package,
  PenLine,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
  RotateCw,
  Ruler,
  Save,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import {
  CARD_SIZE_PRESETS,
  CARD_THEMES,
  COLOUR_PRESETS,
  DEFAULT_DESIGN,
  DEFAULT_PRODUCT,
  DEFAULT_PRODUCT_SIZES,
  createDefaultProduct,
  PRODUCT_SIZE_PRESETS,
  convertUnitValue,
  toExportPixels,
} from './constants';
import ProductCardPreview, { formatMrp } from './components/ProductCardPreview';
import SheetGridStudio from './components/SheetGridStudio';
import MfgDateField from './components/MfgDateField';
import BatchEditCatalogModal from './components/BatchEditCatalogModal';
import DesignBuilderModal from './components/DesignBuilderModal';
import { NumericDraftInput } from './components/CopiesStepper';
import BrandInputWithDropdown, {
  normalizeSavedBrandsList,
  removeSavedBrandList,
  upsertSavedBrandList,
} from './components/BrandInputWithDropdown';
import { exportProductCardPng } from './canvasExport';
import { exportCatalogAllPdf, exportSingleCardPdf } from './utils/pdfExport';
import { filterCatalogItems } from './utils/catalogFilter';
import { saveBlobFile, triggerPrint } from './utils/androidBridge';
import {
  DEFAULT_PRINT_SHEET_SETTINGS,
  SHEET_HEIGHT_IN,
  SHEET_WIDTH_IN,
  resolvePaperSizeInches,
} from './sheetPacker';
import { getAllTemplates, getTemplateById } from './templates/registry';
import {
  STORAGE_KEYS,
  getLsTimestamps,
  idbGetStamped,
  idbSetStamped,
  optimizeImageFileToDataUrl,
  setLsTimestamp,
  writeLocalStorageSafe,
} from './utils/appStorage';
import { removeBackgroundFromDataUrl } from './utils/bgRemover';
import { autoFitPhotoDataUrl, prepareProductPhotoUrl } from './utils/photoFit';
import {
  BOX_PART_LABELS,
  DEFAULT_BOX_LAYOUT,
  TEXT_PARTS_ORDER,
  mergeBoxLayout,
} from './templates/boxLayoutDefaults';

const STORAGE_KEY_CATALOG = STORAGE_KEYS.CATALOG;
const STORAGE_KEY_DESIGN = STORAGE_KEYS.DESIGN;
const STORAGE_KEY_SAVED_DESIGNS = STORAGE_KEYS.SAVED_DESIGNS;
const STORAGE_KEY_SHEET_BATCHES = STORAGE_KEYS.SHEET_BATCHES;
const STORAGE_KEY_SHEET_SETTINGS = STORAGE_KEYS.SHEET_SETTINGS;
const STORAGE_KEY_SAVED_PAPER_SIZES = STORAGE_KEYS.SAVED_PAPER_SIZES;
const STORAGE_KEY_ACTIVE_PRODUCT = STORAGE_KEYS.ACTIVE_PRODUCT;
const STORAGE_KEY_ACTIVE_CATALOG_ID = STORAGE_KEYS.ACTIVE_CATALOG_ID;
const STORAGE_KEY_SAVED_BRANDS = STORAGE_KEYS.SAVED_BRANDS;
const STORAGE_KEY_AUTO_REMOVE_BG = 'jeril_auto_remove_bg_v1';
const STORAGE_KEY_AUTO_FIT_PHOTO = 'jeril_auto_fit_photo_v1';
const HEAVY_STORAGE_KEYS = [STORAGE_KEY_CATALOG, STORAGE_KEY_SHEET_BATCHES];

function safeFileName(str) {
  return (str || 'product-card')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export default function App() {
  const [product, setProduct] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_ACTIVE_PRODUCT);
      if (saved) {
        return { ...createDefaultProduct(), ...JSON.parse(saved) };
      }
    } catch {
      // ignore
    }
    return createDefaultProduct();
  });
  const [design, setDesign] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_DESIGN);
      if (!saved) return DEFAULT_DESIGN;
      const parsed = JSON.parse(saved);
      return { ...DEFAULT_DESIGN, ...parsed };
    } catch {
      return DEFAULT_DESIGN;
    }
  });
  const [catalog, setCatalog] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_CATALOG);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [mode, setMode] = useState('single'); // 'single' | 'sheet'
  const [sheetBatches, setSheetBatches] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_SHEET_BATCHES);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [sheetSettings, setSheetSettings] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_SHEET_SETTINGS);
      return saved
        ? { ...DEFAULT_PRINT_SHEET_SETTINGS, ...JSON.parse(saved) }
        : DEFAULT_PRINT_SHEET_SETTINGS;
    } catch {
      return DEFAULT_PRINT_SHEET_SETTINGS;
    }
  });
  const [savedPaperSizes, setSavedPaperSizes] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_SAVED_PAPER_SIZES);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [resolvedSheetMetrics, setResolvedSheetMetrics] = useState({
    orientation: 'portrait',
    pageWIn: SHEET_WIDTH_IN,
    pageHIn: SHEET_HEIGHT_IN,
  });

  const [activeCatalogId, setActiveCatalogId] = useState(() => {
    try {
      const savedId = localStorage.getItem(STORAGE_KEY_ACTIVE_CATALOG_ID);
      if (savedId) return savedId;
      const savedProd = JSON.parse(localStorage.getItem(STORAGE_KEY_ACTIVE_PRODUCT) || 'null');
      const savedCat = JSON.parse(localStorage.getItem(STORAGE_KEY_CATALOG) || '[]');
      if (savedProd?.id && Array.isArray(savedCat) && savedCat.some((c) => c.id === savedProd.id)) {
        return savedProd.id;
      }
    } catch {
      // ignore
    }
    return null;
  });
  const [savedDesigns, setSavedDesigns] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_SAVED_DESIGNS);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [savedBrands, setSavedBrands] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY_SAVED_BRANDS) || '[]');
      const cat = JSON.parse(localStorage.getItem(STORAGE_KEY_CATALOG) || '[]');
      const actProd = JSON.parse(localStorage.getItem(STORAGE_KEY_ACTIVE_PRODUCT) || 'null');
      return normalizeSavedBrandsList([
        ...(Array.isArray(stored) ? stored : []),
        actProd?.brandTitle,
        ...(Array.isArray(cat) ? cat.map((c) => c?.brandTitle) : []),
      ]);
    } catch {
      return [];
    }
  });
  const [activeSavedDesignId, setActiveSavedDesignId] = useState(() => {
    try {
      const savedList = JSON.parse(localStorage.getItem(STORAGE_KEY_SAVED_DESIGNS) || '[]');
      const curDesign = JSON.parse(localStorage.getItem(STORAGE_KEY_DESIGN) || '{}');
      const matched = savedList.find((d) => d.id === curDesign.presetId);
      return matched ? matched.id : null;
    } catch {
      return null;
    }
  });
  const [saveDesignName, setSaveDesignName] = useState('');
  const [presetNameInput, setPresetNameInput] = useState(() => {
    try {
      const savedList = JSON.parse(localStorage.getItem(STORAGE_KEY_SAVED_DESIGNS) || '[]');
      const curDesign = JSON.parse(localStorage.getItem(STORAGE_KEY_DESIGN) || '{}');
      const matched = savedList.find((d) => d.id === curDesign.presetId);
      if (matched) return matched.name;
      const std = CARD_SIZE_PRESETS.find((p) => p.id === curDesign.presetId);
      if (std && std.id !== 'custom') return std.name;
      if (curDesign.width && curDesign.height) {
        return `Custom (${curDesign.width}×${curDesign.height} ${curDesign.unit || 'cm'})`;
      }
    } catch {
      // ignore
    }
    return 'Box Label (14×7 cm)';
  });
  const [selectedPart, setSelectedPart] = useState(null);
  const [customSizeInput, setCustomSizeInput] = useState('');
  const [dragging, setDragging] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [printAllMode, setPrintAllMode] = useState(false);
  const [batchEditOpen, setBatchEditOpen] = useState(false);
  const [batchModalMode, setBatchModalMode] = useState('edit'); // 'new' | 'edit'
  const [designBuilderOpen, setDesignBuilderOpen] = useState(false);
  const [designBuilderMode, setDesignBuilderMode] = useState('create'); // 'create' | 'edit'
  const [designBuilderEntry, setDesignBuilderEntry] = useState(null);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [mobileTab, setMobileTab] = useState('preview'); // 'preview' | 'details' | 'design' | 'catalog'
  const [toast, setToast] = useState('');
  const [idbHydrated, setIdbHydrated] = useState(false);
  const [autoRemoveBg, setAutoRemoveBg] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_AUTO_REMOVE_BG);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [autoFitPhoto, setAutoFitPhoto] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_AUTO_FIT_PHOTO);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [originalPhotoBackup, setOriginalPhotoBackup] = useState('');
  const fileInputRef = useRef(null);
  const secondaryFileRef = useRef(null);

  const templates = getAllTemplates();
  const activeTemplate = getTemplateById(design.templateId);
  const filteredCatalog = filterCatalogItems(catalog, catalogSearch);

  const handleToggleSizeMark = (sizeKey) => {
    setProduct((prev) => {
      const current = (prev.sizeMarks && prev.sizeMarks[sizeKey]) || '';
      const nextMark = current === '' ? '/' : current === '/' ? 'X' : '';
      return {
        ...prev,
        sizeMarks: {
          ...(prev.sizeMarks || {}),
          [sizeKey]: nextMark,
        },
      };
    });
  };

  const handleSelectTemplate = (tplId) => {
    const tpl = getTemplateById(tplId);
    setActiveSavedDesignId(null);
    setSelectedPart(null);
    setDesign((prev) => ({
      ...prev,
      templateId: tpl.id,
      ...(tpl.recommendedSize || {}),
    }));
    showToast(`Switched design to ${tpl.name}`);
  };

  const handleSaveCustomDesign = (asNew = true, explicitName = '') => {
    const id = !asNew && activeSavedDesignId ? activeSavedDesignId : `des-${Date.now()}`;
    const existingSaved =
      !asNew && activeSavedDesignId
        ? savedDesigns.find((d) => d.id === activeSavedDesignId)
        : null;
    const rawName = (explicitName || saveDesignName || existingSaved?.name || presetNameInput).trim();
    const fallbackName = `Custom Preset ${savedDesigns.length + 1} (${design.width}×${design.height} ${design.unit})`;
    const name = rawName || fallbackName;
    const entry = {
      id,
      name,
      design: JSON.parse(JSON.stringify({ ...design, presetId: id })),
      updatedAt: Date.now(),
    };
    setSavedDesigns((prev) => {
      const idx = prev.findIndex((d) => d.id === id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = entry;
        return copy;
      }
      return [entry, ...prev];
    });
    setActiveSavedDesignId(id);
    setDesign((prev) => ({ ...prev, presetId: id }));
    setPresetNameInput(entry.name);
    setSaveDesignName('');
    showToast(
      !asNew && activeSavedDesignId
        ? `Updated preset "${entry.name}"`
        : `Saved preset "${entry.name}"`
    );
  };

  const handleLoadSavedDesign = (entry) => {
    setDesign({ ...DEFAULT_DESIGN, ...entry.design, presetId: entry.id });
    setActiveSavedDesignId(entry.id);
    setPresetNameInput(entry.name);
    setSelectedPart(null);
    showToast(`Loaded preset "${entry.name}"`);
  };

  const handleDeleteSavedDesign = (id) => {
    setSavedDesigns((prev) => prev.filter((d) => d.id !== id));
    if (activeSavedDesignId === id) {
      setActiveSavedDesignId(null);
      setDesign((prev) => ({ ...prev, presetId: 'custom' }));
      setPresetNameInput(`Custom (${design.width}×${design.height} ${design.unit})`);
    }
    showToast('Deleted saved preset');
  };

  const handleResetAllPositions = () => {
    setDesign((prev) => ({
      ...prev,
      boxLayout: DEFAULT_BOX_LAYOUT,
    }));
    setSelectedPart(null);
    showToast('Reset all part positions');
  };

  const handleResetSinglePart = (key) => {
    if (!key || !DEFAULT_BOX_LAYOUT[key]) return;
    setDesign((prev) => ({
      ...prev,
      boxLayout: {
        ...mergeBoxLayout(prev.boxLayout),
        [key]: { ...DEFAULT_BOX_LAYOUT[key] },
      },
    }));
  };

  const handleChangePartFontSize = (partKey, nextValue) => {
    if (!partKey) return;
    const clamped = Math.min(96, Math.max(6, Number(nextValue) || 12));
    if (String(partKey).startsWith('ce:')) {
      const ceId = String(partKey).slice(3);
      setDesign((prev) => ({
        ...prev,
        customElements: (prev.customElements || []).map((el) =>
          el.id === ceId ? { ...el, fontSize: Number(clamped.toFixed(1)) } : el
        ),
      }));
      return;
    }
    setDesign((prev) => {
      const current = mergeBoxLayout(prev.boxLayout);
      const part = current[partKey];
      if (!part) return prev;
      return {
        ...prev,
        boxLayout: {
          ...current,
          [partKey]: { ...part, fontSize: Number(clamped.toFixed(1)) },
        },
      };
    });
  };

  const openDesignBuilder = (targetMode = 'create', entry = null) => {
    setDesignBuilderMode(targetMode);
    setDesignBuilderEntry(entry);
    setDesignBuilderOpen(true);
  };

  const handleSaveFromBuilder = ({ id, name, design: builtDesign, asNew }) => {
    const targetId = !asNew && id ? id : `custom-design-${Date.now()}`;
    const entry = {
      id: targetId,
      name,
      design: {
        ...JSON.parse(JSON.stringify(builtDesign)),
        presetId: targetId,
      },
      updatedAt: Date.now(),
    };
    setSavedDesigns((prev) => {
      const exists = prev.some((d) => d.id === targetId);
      if (exists) {
        return prev.map((d) => (d.id === targetId ? entry : d));
      }
      return [entry, ...prev];
    });
    setActiveSavedDesignId(targetId);
    setDesign(entry.design);
    setPresetNameInput(name);
    setSaveDesignName('');
    showToast(asNew ? `Created label design "${name}"` : `Updated label design "${name}"`);
  };

  const showToast = (msg) => {
    setToast(msg);
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  // Recover heavy/evicted or newer IndexedDB data on mount using timestamps
  useEffect(() => {
    let active = true;
    const lsTs = getLsTimestamps();
    (async () => {
      const [idbCatalog, idbBatches, idbProduct, idbDesign, idbSavedDesigns, idbSavedBrands] = await Promise.all([
        idbGetStamped(STORAGE_KEY_CATALOG),
        idbGetStamped(STORAGE_KEY_SHEET_BATCHES),
        idbGetStamped(STORAGE_KEY_ACTIVE_PRODUCT),
        idbGetStamped(STORAGE_KEY_DESIGN),
        idbGetStamped(STORAGE_KEY_SAVED_DESIGNS),
        idbGetStamped(STORAGE_KEY_SAVED_BRANDS),
      ]);
      if (!active) return;

      const shouldUseIdb = (lsKey, idbEntry) => {
        if (!idbEntry) return false;
        if (localStorage.getItem(lsKey) === null) return true;
        return (idbEntry.ts || 0) > (lsTs[lsKey] || 0);
      };

      if (shouldUseIdb(STORAGE_KEY_CATALOG, idbCatalog) && Array.isArray(idbCatalog.value)) {
        setCatalog(idbCatalog.value);
      }
      if (shouldUseIdb(STORAGE_KEY_SHEET_BATCHES, idbBatches) && Array.isArray(idbBatches.value)) {
        setSheetBatches(idbBatches.value);
      }
      if (shouldUseIdb(STORAGE_KEY_ACTIVE_PRODUCT, idbProduct) && idbProduct.value) {
        setProduct((prev) => ({ ...createDefaultProduct(), ...prev, ...idbProduct.value }));
      }
      if (shouldUseIdb(STORAGE_KEY_DESIGN, idbDesign) && idbDesign.value) {
        setDesign({ ...DEFAULT_DESIGN, ...idbDesign.value });
      }
      if (shouldUseIdb(STORAGE_KEY_SAVED_DESIGNS, idbSavedDesigns) && Array.isArray(idbSavedDesigns.value)) {
        setSavedDesigns(idbSavedDesigns.value);
      }
      if (Array.isArray(idbSavedBrands?.value) || Array.isArray(idbCatalog?.value)) {
        setSavedBrands((prev) =>
          normalizeSavedBrandsList([
            ...prev,
            ...(Array.isArray(idbSavedBrands?.value) ? idbSavedBrands.value : []),
            idbProduct?.value?.brandTitle,
            ...(Array.isArray(idbCatalog?.value)
              ? idbCatalog.value.map((c) => c?.brandTitle)
              : []),
          ])
        );
      }
      setIdbHydrated(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    try {
      if (activeCatalogId) {
        localStorage.setItem(STORAGE_KEY_ACTIVE_CATALOG_ID, activeCatalogId);
      } else {
        localStorage.removeItem(STORAGE_KEY_ACTIVE_CATALOG_ID);
      }
    } catch {
      // ignore
    }
  }, [activeCatalogId]);

  useEffect(() => {
    if (!idbHydrated) return;
    const ts = Date.now();
    writeLocalStorageSafe(STORAGE_KEY_ACTIVE_PRODUCT, product, HEAVY_STORAGE_KEYS);
    setLsTimestamp(STORAGE_KEY_ACTIVE_PRODUCT, ts);
    idbSetStamped(STORAGE_KEY_ACTIVE_PRODUCT, product, ts);
  }, [product, idbHydrated]);

  useEffect(() => {
    if (!idbHydrated) return;
    const ts = Date.now();
    const ok = writeLocalStorageSafe(STORAGE_KEY_DESIGN, design, HEAVY_STORAGE_KEYS);
    if (ok) setLsTimestamp(STORAGE_KEY_DESIGN, ts);
    idbSetStamped(STORAGE_KEY_DESIGN, design, ts);
    if (!ok) {
      showToast('Design saved locally (storage tight — clear old photos if needed)');
    }
  }, [design, idbHydrated]);

  useEffect(() => {
    if (!idbHydrated) return;
    const ts = Date.now();
    const ok = writeLocalStorageSafe(STORAGE_KEY_SAVED_DESIGNS, savedDesigns, HEAVY_STORAGE_KEYS);
    if (ok) setLsTimestamp(STORAGE_KEY_SAVED_DESIGNS, ts);
    idbSetStamped(STORAGE_KEY_SAVED_DESIGNS, savedDesigns, ts);
    if (!ok) {
      showToast('Saved designs tight on storage — clear old photos if needed');
    }
  }, [savedDesigns, idbHydrated]);

  useEffect(() => {
    if (!idbHydrated) return;
    const ts = Date.now();
    const ok = writeLocalStorageSafe(STORAGE_KEY_SAVED_BRANDS, savedBrands, HEAVY_STORAGE_KEYS);
    if (ok) setLsTimestamp(STORAGE_KEY_SAVED_BRANDS, ts);
    idbSetStamped(STORAGE_KEY_SAVED_BRANDS, savedBrands, ts);
  }, [savedBrands, idbHydrated]);

  const registerSavedBrand = useCallback((rawBrand) => {
    const clean = String(rawBrand || '').trim();
    if (!clean) return;
    setSavedBrands((prev) => upsertSavedBrandList(prev, clean));
  }, []);

  const deleteSavedBrand = useCallback((targetBrand) => {
    setSavedBrands((prev) => removeSavedBrandList(prev, targetBrand));
  }, []);

  useEffect(() => {
    if (!idbHydrated) return;
    const ts = Date.now();
    idbSetStamped(STORAGE_KEY_CATALOG, catalog, ts);
    try {
      localStorage.setItem(STORAGE_KEY_CATALOG, JSON.stringify(catalog));
      setLsTimestamp(STORAGE_KEY_CATALOG, ts);
    } catch {
      try {
        localStorage.removeItem(STORAGE_KEY_CATALOG);
      } catch {
        // ignore
      }
    }
  }, [catalog, idbHydrated]);

  useEffect(() => {
    if (!idbHydrated) return;
    const ts = Date.now();
    idbSetStamped(STORAGE_KEY_SHEET_BATCHES, sheetBatches, ts);
    try {
      localStorage.setItem(STORAGE_KEY_SHEET_BATCHES, JSON.stringify(sheetBatches));
      setLsTimestamp(STORAGE_KEY_SHEET_BATCHES, ts);
    } catch {
      try {
        localStorage.removeItem(STORAGE_KEY_SHEET_BATCHES);
      } catch {
        // ignore
      }
    }
  }, [sheetBatches, idbHydrated]);

  useEffect(() => {
    writeLocalStorageSafe(STORAGE_KEY_SHEET_SETTINGS, sheetSettings, HEAVY_STORAGE_KEYS);
  }, [sheetSettings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_AUTO_REMOVE_BG, String(autoRemoveBg));
    } catch {
      // ignore
    }
  }, [autoRemoveBg]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_AUTO_FIT_PHOTO, String(autoFitPhoto));
    } catch {
      // ignore
    }
  }, [autoFitPhoto]);

  // Clipboard image paste support
  useEffect(() => {
    const onPaste = async (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            const origUrl = await optimizeImageFileToDataUrl(file);
            setOriginalPhotoBackup(origUrl);
            const { url: finalUrl, bgRemoved, autoFitted } = await prepareProductPhotoUrl(origUrl, {
              removeBg: autoRemoveBg,
              autoFit: autoFitPhoto,
            });
            setProduct((prev) => ({
              ...prev,
              photo: finalUrl,
              ...(autoFitPhoto ? { photoFit: 'contain', photoZoom: 1, photoRotate: 0 } : {}),
            }));
            showToast(
              bgRemoved && autoFitted
                ? 'Pasted photo (background removed & auto-fitted)'
                : bgRemoved
                  ? 'Pasted photo (background removed)'
                  : autoFitPhoto
                    ? 'Pasted & auto-fitted photo'
                    : 'Pasted product photo from clipboard'
            );
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [autoRemoveBg, autoFitPhoto]);

  const handlePhotoFile = async (file) => {
    if (!file || !file.type.startsWith('image/')) {
      showToast('Please select a valid image file (PNG, JPG, WebP)');
      return;
    }
    try {
      const origUrl = await optimizeImageFileToDataUrl(file);
      setOriginalPhotoBackup(origUrl);
      const { url: finalUrl, bgRemoved, autoFitted } = await prepareProductPhotoUrl(origUrl, {
        removeBg: autoRemoveBg,
        autoFit: autoFitPhoto,
      });
      setProduct((prev) => ({
        ...prev,
        photo: finalUrl,
        ...(autoFitPhoto ? { photoFit: 'contain' } : {}),
        photoZoom: 1,
        photoRotate: 0,
      }));
      showToast(
        bgRemoved && autoFitted
          ? 'Photo uploaded (BG removed & auto-fitted)'
          : bgRemoved
            ? 'Photo uploaded (background removed automatically)'
            : autoFitPhoto
              ? 'Photo uploaded & auto-fitted to frame'
              : 'Product photo uploaded'
      );
    } catch {
      showToast('Failed to read image file');
    }
  };

  const handleManualRemoveBg = async () => {
    const sourceUrl = originalPhotoBackup || product.photo;
    if (!sourceUrl) return;
    if (!originalPhotoBackup) {
      setOriginalPhotoBackup(product.photo);
    }
    const cleaned = await removeBackgroundFromDataUrl(sourceUrl);
    const finalUrl = autoFitPhoto ? await autoFitPhotoDataUrl(cleaned) : cleaned;
    setProduct((prev) => ({
      ...prev,
      photo: finalUrl,
      ...(autoFitPhoto ? { photoFit: 'contain', photoZoom: 1 } : {}),
    }));
    showToast(cleaned !== sourceUrl ? 'Background removed' : 'Background already clean');
  };

  const handleAutoFitCurrentPhoto = async () => {
    if (!product.photo) return;
    const fitted = await autoFitPhotoDataUrl(product.photo);
    setProduct((prev) => ({
      ...prev,
      photo: fitted,
      photoFit: 'contain',
      photoZoom: 1,
      photoRotate: 0,
    }));
    showToast(fitted !== product.photo ? 'Auto-fitted photo to frame' : 'Fitted photo cleanly to frame');
  };

  const handleRestoreOriginalPhoto = () => {
    if (!originalPhotoBackup) return;
    setProduct((prev) => ({ ...prev, photo: originalPhotoBackup }));
    showToast('Restored original photo background');
  };

  const handleAddCustomSizes = () => {
    const raw = customSizeInput.trim();
    if (!raw) return;
    const parts = raw
      .split(/[,;/]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;

    setProduct((prev) => {
      const existing = new Set(prev.sizes);
      const next = [...prev.sizes];
      for (const p of parts) {
        if (!existing.has(p)) {
          existing.add(p);
          next.push(p);
        }
      }
      return { ...prev, sizes: next };
    });
    setCustomSizeInput('');
  };

  const handleRemoveSize = (sizeToRemove) => {
    setProduct((prev) => ({
      ...prev,
      sizes: prev.sizes.filter((s) => s !== sizeToRemove),
    }));
  };

  const handleApplySizePreset = (sizes) => {
    setProduct((prev) => ({ ...prev, sizes: [...sizes] }));
  };

  const handleSelectCardPreset = (presetId) => {
    const savedPreset = savedDesigns.find((d) => d.id === presetId);
    if (savedPreset) {
      handleLoadSavedDesign(savedPreset);
      return;
    }
    const found = CARD_SIZE_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setActiveSavedDesignId(null);
    if (presetId === 'custom') {
      setDesign((prev) => ({ ...prev, presetId: 'custom' }));
      setPresetNameInput(`Custom (${design.width}×${design.height} ${design.unit})`);
      return;
    }
    setDesign((prev) => ({
      ...prev,
      presetId: found.id,
      width: found.width,
      height: found.height,
      unit: found.unit,
    }));
    setPresetNameInput(found.name);
  };

  const handleDimensionChange = (axis, rawValue) => {
    setDesign((prev) => {
      const minDim = prev.unit === 'px' ? 20 : 0.2;
      const parsed = Number(rawValue);
      const val = Number.isFinite(parsed) && parsed >= minDim ? parsed : minDim;
      const ratio = prev.width / (prev.height || 1);
      if (axis === 'width') {
        const nextH = prev.lockAspect
          ? prev.unit === 'px'
            ? Math.max(20, Math.round(val / ratio))
            : Number(Math.max(0.2, val / ratio).toFixed(2))
          : prev.height;
        return { ...prev, presetId: 'custom', width: val, height: nextH };
      } else {
        const nextW = prev.lockAspect
          ? prev.unit === 'px'
            ? Math.max(20, Math.round(val * ratio))
            : Number(Math.max(0.2, val * ratio).toFixed(2))
          : prev.width;
        return { ...prev, presetId: 'custom', width: nextW, height: val };
      }
    });
  };

  const handleUnitChange = (newUnit) => {
    setDesign((prev) => {
      if (prev.unit === newUnit) return prev;
      return {
        ...prev,
        presetId: 'custom',
        unit: newUnit,
        width: convertUnitValue(prev.width, prev.unit, newUnit),
        height: convertUnitValue(prev.height, prev.unit, newUnit),
      };
    });
  };

  const handleSwapOrientation = () => {
    setDesign((prev) => ({
      ...prev,
      presetId: 'custom',
      width: prev.height,
      height: prev.width,
    }));
  };

  const cloneDesignSnapshot = (srcDesign = design) =>
    JSON.parse(JSON.stringify({ ...DEFAULT_DESIGN, ...(srcDesign || DEFAULT_DESIGN) }));

  const resolveDesignDisplayName = (srcDesign = design) => {
    const saved = savedDesigns.find((d) => d.id === srcDesign?.presetId);
    if (saved) return saved.name;
    const std = CARD_SIZE_PRESETS.find((p) => p.id === srcDesign?.presetId);
    if (std && std.id !== 'custom') return std.name;
    if (srcDesign?.width && srcDesign?.height) {
      return `Custom (${srcDesign.width}×${srcDesign.height} ${srcDesign.unit || 'cm'})`;
    }
    return 'Box Label (14×7 cm)';
  };

  const loadCatalogEntryIntoStudio = (item, targetTab, toastMsg) => {
    setOriginalPhotoBackup('');
    setProduct({
      ...createDefaultProduct(),
      ...item,
      sizes: Array.isArray(item.sizes) ? [...item.sizes] : [...DEFAULT_PRODUCT_SIZES],
      sizeMarks: item.sizeMarks ? { ...item.sizeMarks } : {},
    });
    if (item.designSnapshot) {
      const restored = cloneDesignSnapshot(item.designSnapshot);
      setDesign(restored);
      const matchedSaved = savedDesigns.find((d) => d.id === restored.presetId);
      setActiveSavedDesignId(matchedSaved ? matchedSaved.id : null);
      setPresetNameInput(item.designName || resolveDesignDisplayName(restored));
      setSelectedPart(null);
    }
    setActiveCatalogId(item.id);
    if (targetTab) setMobileTab(targetTab);
    if (toastMsg) showToast(toastMsg);
  };

  const syncProductToSheetBatches = (updatedEntry) => {
    if (!updatedEntry?.id) return;
    setSheetBatches((prev) => {
      let changed = false;
      const next = prev.map((b) => {
        if (b.catalogId === updatedEntry.id || b.productData?.id === updatedEntry.id) {
          changed = true;
          return {
            ...b,
            catalogId: updatedEntry.id,
            ...(updatedEntry.designSnapshot
              ? {
                  designName:
                    updatedEntry.designName || resolveDesignDisplayName(updatedEntry.designSnapshot),
                  designSnapshot: cloneDesignSnapshot(updatedEntry.designSnapshot),
                }
              : {}),
            productData: {
              ...b.productData,
              ...updatedEntry,
              sizes: Array.isArray(updatedEntry.sizes) ? [...updatedEntry.sizes] : b.productData?.sizes,
              sizeMarks: updatedEntry.sizeMarks ? { ...updatedEntry.sizeMarks } : b.productData?.sizeMarks,
            },
          };
        }
        return b;
      });
      return changed ? next : prev;
    });
  };

  const handleSaveToCatalog = (asNew = false) => {
    if (!product.article.trim()) {
      showToast('Enter an Article name or code first');
      return;
    }
    const existingMatchedId =
      activeCatalogId ||
      (product.id && catalog.some((c) => c.id === product.id) ? product.id : null);
    const id = !asNew && existingMatchedId ? existingMatchedId : `prod-${Date.now()}`;
    const entry = {
      ...product,
      sizes: Array.isArray(product.sizes) ? [...product.sizes] : [],
      sizeMarks: product.sizeMarks ? { ...product.sizeMarks } : {},
      designName: resolveDesignDisplayName(design),
      designSnapshot: cloneDesignSnapshot(design),
      id,
      updatedAt: Date.now(),
    };

    setCatalog((prev) => {
      const idx = prev.findIndex((item) => item.id === id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = entry;
        return copy;
      }
      return [entry, ...prev];
    });
    if (!asNew && existingMatchedId) {
      syncProductToSheetBatches(entry);
    }
    registerSavedBrand(entry.brandTitle);
    setProduct(entry);
    setActiveCatalogId(id);
    showToast(asNew || !existingMatchedId ? 'Added label to catalog (size & layout locked)' : 'Updated label in catalog (size & layout saved)');
  };

  const openBatchModal = (targetMode = 'edit') => {
    setBatchModalMode(targetMode);
    setBatchEditOpen(true);
  };

  const handleSaveBatchCatalog = (updatedRows) => {
    const prevById = new Map(catalog.map((item) => [item.id, item]));
    const normalizedRows = updatedRows.map((row) => {
      const prevMatch = prevById.get(row.id);
      const snap = row.designSnapshot || prevMatch?.designSnapshot || cloneDesignSnapshot(design);
      const dName = row.designName || prevMatch?.designName || resolveDesignDisplayName(snap);
      return {
        ...row,
        designName: dName,
        designSnapshot: cloneDesignSnapshot(snap),
      };
    });
    setCatalog(normalizedRows);
    normalizedRows.forEach((r) => registerSavedBrand(r.brandTitle));
    const byId = new Map(normalizedRows.map((item) => [item.id, item]));
    setSheetBatches((prev) => {
      let changed = false;
      const next = prev.map((b) => {
        const match = byId.get(b.catalogId || b.productData?.id);
        if (!match) return b;
        changed = true;
        return {
          ...b,
          catalogId: match.id,
          productData: {
            ...b.productData,
            ...match,
            sizes: Array.isArray(match.sizes) ? [...match.sizes] : b.productData?.sizes,
            sizeMarks: match.sizeMarks ? { ...match.sizeMarks } : b.productData?.sizeMarks,
          },
        };
      });
      return changed ? next : prev;
    });
    const currentId = activeCatalogId || product.id;
    if (currentId && byId.has(currentId)) {
      const match = byId.get(currentId);
      setProduct({
        ...createDefaultProduct(),
        ...match,
        sizes: Array.isArray(match.sizes) ? [...match.sizes] : [],
        sizeMarks: match.sizeMarks ? { ...match.sizeMarks } : {},
      });
      setActiveCatalogId(match.id);
    } else if (activeCatalogId) {
      setActiveCatalogId(null);
    }
    showToast(
      `Saved ${normalizedRows.length} product ${normalizedRows.length === 1 ? 'label' : 'labels'} to catalog`
    );
  };

  const handleAddNewBatchToCatalog = (newRows) => {
    if (!newRows || newRows.length === 0) return;
    const stampedRows = newRows.map((row) => ({
      ...row,
      designName: row.designName || resolveDesignDisplayName(design),
      designSnapshot: cloneDesignSnapshot(row.designSnapshot || design),
    }));
    setCatalog((prev) => [...stampedRows, ...prev]);
    stampedRows.forEach((r) => registerSavedBrand(r.brandTitle));
    showToast(
      `Added ${stampedRows.length} new product ${stampedRows.length === 1 ? 'label' : 'labels'} to catalog`
    );
  };

  const handleSaveAndNextNew = () => {
    if (!product.article.trim()) {
      showToast('Enter an Article name or code before saving');
      return;
    }
    const matchedId =
      activeCatalogId ||
      (product.id && catalog.some((c) => c.id === product.id) ? product.id : null);
    const id = matchedId || `prod-${Date.now()}`;
    const entry = {
      ...product,
      sizes: Array.isArray(product.sizes) ? [...product.sizes] : [],
      sizeMarks: product.sizeMarks ? { ...product.sizeMarks } : {},
      designName: resolveDesignDisplayName(design),
      designSnapshot: cloneDesignSnapshot(design),
      id,
      updatedAt: Date.now(),
    };
    setCatalog((prev) => {
      const idx = prev.findIndex((item) => item.id === id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = entry;
        return copy;
      }
      return [entry, ...prev];
    });
    if (matchedId) {
      syncProductToSheetBatches(entry);
    }
    registerSavedBrand(entry.brandTitle);
    setActiveCatalogId(null);
    setOriginalPhotoBackup('');
    setProduct({
      ...createDefaultProduct(),
      id: `draft-${Date.now() + 1}`,
    });
    showToast('Saved label (with size & layout)! Ready for next new product');
  };

  const handleNewProduct = () => {
    setActiveCatalogId(null);
    setOriginalPhotoBackup('');
    setProduct({
      ...createDefaultProduct(),
      id: `draft-${Date.now()}`,
    });
    showToast('Started a fresh product entry');
  };

  const handleDownloadPng = async (targetProduct = product, targetDesign = design) => {
    setExporting(true);
    try {
      const d = targetDesign || design;
      const { blob } = await exportProductCardPng(targetProduct, d);
      if (!blob) throw new Error('Could not generate image');
      const fileName = `${safeFileName(targetProduct.article)}-${d.width}x${d.height}${d.unit}.png`;
      await saveBlobFile(blob, fileName, 'image/png');
      showToast('Downloaded high-res PNG');
    } catch (err) {
      console.error(err);
      showToast('Export failed — check photo format');
    } finally {
      setExporting(false);
    }
  };

  const handlePrint = (all = false) => {
    setPrintAllMode(all);
    setTimeout(() => {
      triggerPrint();
    }, 80);
  };

  const handleSaveSinglePdf = async (targetProduct = product, targetDesign = design) => {
    setExportingPdf(true);
    try {
      await exportSingleCardPdf(targetProduct, targetDesign || design);
      showToast('Saved label as PDF');
    } catch (err) {
      console.error(err);
      showToast('PDF export failed — check photo format');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleSaveAllCatalogPdf = async () => {
    if (catalog.length === 0) return;
    setExportingPdf(true);
    try {
      await exportCatalogAllPdf(catalog, design);
      showToast(`Saved ${catalog.length} catalog labels as PDF`);
    } catch (err) {
      console.error(err);
      showToast('Catalog PDF export failed');
    } finally {
      setExportingPdf(false);
    }
  };

  const exportPxW = toExportPixels(design.width, design.unit);
  const exportPxH = toExportPixels(design.height, design.unit);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_SAVED_PAPER_SIZES, JSON.stringify(savedPaperSizes));
    } catch {
      // ignore storage quota errors
    }
  }, [savedPaperSizes]);

  const totalSheetCopies = sheetBatches.reduce((sum, b) => sum + (Number(b.copies) || 0), 0);
  const resolvedPaperInfo = resolvePaperSizeInches(sheetSettings, savedPaperSizes);
  const printPageSizeCss = `${resolvedSheetMetrics.pageWIn}in ${resolvedSheetMetrics.pageHIn}in`;

  return (
    <div className="app-shell">
      {mode === 'sheet' && (
        <style>{`@media print { @page { size: ${printPageSizeCss}; margin: 0; } }`}</style>
      )}
      {/* Top Bar */}
      <header className="topbar no-print">
        <div className="brand">
          <div className="brand-icon">
            <Package size={20} />
          </div>
          <div>
            <h1>JERIL&amp;JERIL STUDIO</h1>
            <p>Product cards, custom sizes &amp; multi-size print sheets</p>
          </div>
        </div>

        <div className="mode-switcher" role="tablist" aria-label="Studio Mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'single'}
            className={`mode-tab ${mode === 'single' ? 'active' : ''}`}
            onClick={() => setMode('single')}
          >
            <ImagePlus size={14} /> Single Card / Label
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'sheet'}
            className={`mode-tab ${mode === 'sheet' ? 'active' : ''}`}
            onClick={() => setMode('sheet')}
          >
            <Grid size={14} /> Print Sheet ({resolvedPaperInfo.presetId === 'custom' ? `${resolvedPaperInfo.rawWidth}×${resolvedPaperInfo.rawHeight} ${resolvedPaperInfo.unit}` : resolvedPaperInfo.presetId.toUpperCase()})
            {totalSheetCopies > 0 && <span className="mode-count">{totalSheetCopies}</span>}
          </button>
        </div>

        <div className="topbar-actions">
          {mode === 'single' ? (
            <>
              <button type="button" className="btn mobile-keep-topbar" onClick={handleNewProduct}>
                <Plus size={15} /> <span>New Product</span>
              </button>
              <button type="button" className="btn btn-soft" onClick={() => openBatchModal('new')}>
                <Layers size={15} /> Multi-New
              </button>
              <button type="button" className="btn btn-soft" onClick={() => handleSaveToCatalog(false)}>
                <Save size={15} /> {activeCatalogId ? 'Update Saved' : 'Save to Catalog'}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => handlePrint(false)}
                title="Open browser print dialog"
              >
                <Printer size={15} /> Print
              </button>
              <button
                type="button"
                className="btn btn-soft"
                disabled={exportingPdf}
                onClick={() => handleSaveSinglePdf(product)}
                title="Download exact-size PDF file"
              >
                <FileDown size={15} /> {exportingPdf ? 'Saving PDF…' : 'Save as PDF'}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={exporting}
                onClick={() => handleDownloadPng(product)}
              >
                <Download size={15} /> {exporting ? 'Exporting…' : 'Download PNG'}
              </button>
            </>
          ) : mode === 'designs' ? (
            <>
              <button
                type="button"
                className="btn mobile-keep-topbar"
                onClick={() => setMode('single')}
              >
                <ArrowLeft size={15} /> Back to Studio
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => openDesignBuilder('create', null)}
              >
                <Plus size={15} /> Create Design
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              disabled={totalSheetCopies === 0}
              onClick={() => triggerPrint()}
            >
              <Printer size={15} /> Print Sheet ({resolvedSheetMetrics.pageWIn}×{resolvedSheetMetrics.pageHIn}&quot;)
            </button>
          )}
        </div>
      </header>

      {mode === 'sheet' ? (
        <SheetGridStudio
          batches={sheetBatches}
          setBatches={setSheetBatches}
          settings={sheetSettings}
          setSettings={setSheetSettings}
          savedPaperSizes={savedPaperSizes}
          setSavedPaperSizes={setSavedPaperSizes}
          savedDesigns={savedDesigns}
          activeSavedDesignId={activeSavedDesignId}
          currentDesign={design}
          currentProduct={product}
          catalog={catalog}
          autoRemoveBg={autoRemoveBg}
          setAutoRemoveBg={setAutoRemoveBg}
          autoFitPhoto={autoFitPhoto}
          setAutoFitPhoto={setAutoFitPhoto}
          onPrintSheet={() => triggerPrint()}
          onPageMetricsResolved={setResolvedSheetMetrics}
          showToast={showToast}
        />
      ) : mode === 'designs' ? (
        <main className="designs-page no-print">
          <div className="panel designs-page-header">
            <div className="designs-page-title-row">
              <button type="button" className="btn" onClick={() => setMode('single')}>
                <ArrowLeft size={15} /> Back
              </button>
              <div>
                <h2 className="panel-title" style={{ fontSize: 18 }}>
                  <LayoutTemplate size={18} color="#2563EB" /> Label / Card Designs
                </h2>
                <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
                  Choose a saved design, create a custom layout, or save your current arrangement.
                </p>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {activeSavedDesignId && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    const entry = savedDesigns.find((d) => d.id === activeSavedDesignId) || null;
                    openDesignBuilder('edit', entry);
                  }}
                >
                  <PenLine size={14} /> Edit Active Design
                </button>
              )}
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => openDesignBuilder('create', null)}
              >
                <Plus size={14} /> Create New Design
              </button>
            </div>
          </div>

          <div className="panel" style={{ padding: '14px 16px' }}>
            <div className="field-label" style={{ marginBottom: 8 }}>
              <span>Save Current Studio Arrangement</span>
              {activeSavedDesignId && (
                <button
                  type="button"
                  className="chip-btn active"
                  onClick={() => handleSaveCustomDesign(false)}
                >
                  Update Active Preset
                </button>
              )}
            </div>
            <div className="inline-add">
              <input
                className="input"
                placeholder="Design name (e.g. Aquaria Layout)"
                value={saveDesignName}
                onChange={(e) => setSaveDesignName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSaveCustomDesign(true);
                  }
                }}
              />
              <button
                type="button"
                className="btn btn-soft"
                onClick={() => handleSaveCustomDesign(true)}
              >
                <BookmarkPlus size={14} /> Save Design
              </button>
            </div>
          </div>

          <section className="panel">
            <div className="panel-header">
              <h3 className="panel-title">
                <BookmarkPlus size={16} color="#2563EB" /> Saved Designs ({savedDesigns.length})
              </h3>
            </div>

            {savedDesigns.length === 0 ? (
              <div className="designs-empty-state">
                <LayoutTemplate size={32} color="#94A3B8" />
                <div style={{ fontWeight: 700, color: 'var(--text)', marginTop: 8 }}>
                  No saved designs yet
                </div>
                <div className="field-hint" style={{ maxWidth: 360 }}>
                  Save your current layout above or click <strong>Create New Design</strong> to build a custom label design.
                </div>
              </div>
            ) : (
              <div className="designs-page-grid">
                {savedDesigns.map((entry) => {
                  const isActive = activeSavedDesignId === entry.id;
                  const entryDesign = { ...DEFAULT_DESIGN, ...entry.design };
                  const customPartsCount = Array.isArray(entryDesign.customElements)
                    ? entryDesign.customElements.length
                    : 0;
                  return (
                    <div key={entry.id} className={`design-page-card ${isActive ? 'active' : ''}`}>
                      <div
                        className="design-card-preview-box"
                        onClick={() => {
                          handleLoadSavedDesign(entry);
                          setMode('single');
                        }}
                        title="Click to use this design"
                      >
                        <ProductCardPreview
                          product={product}
                          design={entryDesign}
                          maxPreviewWidth={220}
                          maxPreviewHeight={145}
                        />
                      </div>

                      <div className="design-page-card-info">
                        <div className="design-page-card-title-row">
                          <span className="design-page-card-name">{entry.name}</span>
                          {isActive && <span className="template-option-badge">Active</span>}
                        </div>
                        <div className="design-page-card-meta">
                          {entryDesign.width}×{entryDesign.height} {entryDesign.unit}
                          {customPartsCount > 0 ? ` • ${customPartsCount} custom parts` : ''}
                        </div>
                      </div>

                      <div className="design-page-card-actions">
                        <button
                          type="button"
                          className={`btn btn-sm ${isActive ? 'btn-soft' : 'btn-primary'}`}
                          style={{ flex: 1 }}
                          onClick={() => {
                            handleLoadSavedDesign(entry);
                            setMode('single');
                          }}
                        >
                          <Check size={13} /> {isActive ? 'Selected' : 'Use Design'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          title="Edit label design"
                          onClick={() => openDesignBuilder('edit', entry)}
                        >
                          <PenLine size={13} /> Edit
                        </button>
                        <button
                          type="button"
                          className="icon-btn danger"
                          title="Delete saved design"
                          onClick={() => handleDeleteSavedDesign(entry.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="panel">
            <div className="panel-header">
              <h3 className="panel-title">
                <Layers size={16} color="#2563EB" /> Base Templates
              </h3>
            </div>
            <div className="designs-page-grid">
              {templates.map((tpl) => {
                const isSelected = activeTemplate.id === tpl.id && !activeSavedDesignId;
                return (
                  <div
                    key={tpl.id}
                    className={`design-page-card ${isSelected ? 'active' : ''}`}
                    style={{ padding: 14 }}
                  >
                    <div className="template-option-top" style={{ marginBottom: 6 }}>
                      <span className="template-option-name">{tpl.name}</span>
                      <span className="template-option-badge">{tpl.badge}</span>
                    </div>
                    <div className="template-option-desc" style={{ marginBottom: 12 }}>
                      {tpl.description}
                    </div>
                    <button
                      type="button"
                      className={`btn btn-sm ${isSelected ? 'btn-soft' : 'btn-primary'}`}
                      onClick={() => {
                        handleSelectTemplate(tpl.id);
                        setMode('single');
                      }}
                    >
                      <Check size={13} /> {isSelected ? 'Active Template' : 'Use Template'}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </main>
      ) : (
      <>
      {/* Main Studio Workspace */}
      <main className="workspace no-print">
        {/* Left Column: Template Switcher + Product Inputs + Custom Size Controls */}
        <section className="controls-column">
          {/* 0. Label / Card Design Button opening Saved Designs Page */}
          <div className={`panel mobile-panel ${mobileTab === 'design' ? 'mobile-active' : ''}`}>
            <div className="design-menu-header">
              <button
                type="button"
                className="design-menu-trigger"
                onClick={() => setMode('designs')}
              >
                <span className="design-menu-trigger-left">
                  <LayoutTemplate size={16} color="#2563EB" />
                  <span className="design-menu-trigger-text">
                    <span className="design-menu-title">Label / Card Design</span>
                    <span className="design-menu-subtitle">
                      {(savedDesigns.find((d) => d.id === activeSavedDesignId)?.name) ||
                        activeTemplate.name}
                    </span>
                  </span>
                </span>
                <span className="design-menu-trigger-right">
                  <span className="panel-badge">{savedDesigns.length} saved</span>
                  <ChevronRight size={15} />
                </span>
              </button>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {activeSavedDesignId && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      const entry = savedDesigns.find((d) => d.id === activeSavedDesignId) || null;
                      openDesignBuilder('edit', entry);
                    }}
                  >
                    <PenLine size={13} /> Edit
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => openDesignBuilder('create', null)}
                  title="Create a brand-new custom label design"
                >
                  <Plus size={13} /> Create Design
                </button>
              </div>
            </div>
          </div>

          {/* 1. Product Photo & Details */}
          <div className={`panel mobile-panel ${mobileTab === 'details' ? 'mobile-active' : ''}`}>
            <div className="panel-header">
              <h2 className="panel-title">
                <ImagePlus size={16} color="#2563EB" /> Product Details
              </h2>
              <button
                type="button"
                className="btn btn-sm btn-soft"
                onClick={() => openBatchModal('new')}
                title="Add and save multiple new labels at once"
              >
                <Plus size={13} /> Multi-New
              </button>
            </div>

            {activeTemplate.features.brandTitle && (
              <div className="field">
                <label className="field-label" htmlFor="brand-title-input">
                  <span>Brand Name</span>
                  <span className="field-hint">
                    Top-left title{savedBrands.length > 0 ? ` • ${savedBrands.length} saved` : ''}
                  </span>
                </label>
                <BrandInputWithDropdown
                  id="brand-title-input"
                  placeholder="Enter or select brand"
                  value={product.brandTitle || ''}
                  savedBrands={savedBrands}
                  onChange={(val) => setProduct((p) => ({ ...p, brandTitle: val }))}
                  onCommitBrand={registerSavedBrand}
                  onDeleteBrand={deleteSavedBrand}
                />
              </div>
            )}

            {/* Photo Dropzone */}
            <div className="field">
              <div className="field-label">
                <span>Product Photo</span>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      fontSize: 11.5,
                      fontWeight: 600,
                      color: '#1E40AF',
                      cursor: 'pointer',
                    }}
                    title="Automatically trim margins and fit product cleanly inside the photo box when uploading"
                  >
                    <input
                      type="checkbox"
                      checked={autoFitPhoto}
                      onChange={(e) => setAutoFitPhoto(e.target.checked)}
                    />
                    Auto Fit
                  </label>
                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      fontSize: 11.5,
                      fontWeight: 600,
                      color: '#1E40AF',
                      cursor: 'pointer',
                    }}
                    title="Automatically remove solid studio background when uploading product photos"
                  >
                    <input
                      type="checkbox"
                      checked={autoRemoveBg}
                      onChange={(e) => setAutoRemoveBg(e.target.checked)}
                    />
                    Auto Remove BG
                  </label>
                </div>
              </div>
              <div
                className={`dropzone ${dragging ? 'dragging' : ''}`}
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) handlePhotoFile(file);
                }}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handlePhotoFile(file);
                    e.target.value = '';
                  }}
                />
                {product.photo ? (
                  <div className="dropzone-preview-row">
                    <img src={product.photo} alt="Preview" className="dropzone-thumb" />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="dropzone-title">Photo ready</div>
                      <div className="dropzone-sub">Click or drop a new image to replace</div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        fileInputRef.current?.click();
                      }}
                    >
                      <Upload size={13} /> Change
                    </button>
                  </div>
                ) : (
                  <div className="dropzone-empty">
                    <Upload size={22} color="#2563EB" />
                    <div className="dropzone-title">Upload Product Photo</div>
                    <div className="dropzone-sub">PNG, JPG, WebP supported</div>
                  </div>
                )}
              </div>

              {/* Photo Fit / Zoom / Rotate */}
              {product.photo && (
                <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-soft"
                      title="Trim extra margins and center photo inside frame"
                      onClick={handleAutoFitCurrentPhoto}
                    >
                      <Maximize2 size={12} /> Auto Fit
                    </button>
                    <button
                      type="button"
                      className={`chip-btn ${product.photoFit === 'contain' ? 'active' : ''}`}
                      onClick={() => setProduct((p) => ({ ...p, photoFit: 'contain' }))}
                    >
                      Fit Full Photo
                    </button>
                    <button
                      type="button"
                      className={`chip-btn ${product.photoFit === 'cover' ? 'active' : ''}`}
                      onClick={() => setProduct((p) => ({ ...p, photoFit: 'cover' }))}
                    >
                      Fill Frame
                    </button>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-soft"
                      title="Remove solid background from current photo"
                      onClick={handleManualRemoveBg}
                    >
                      <Sparkles size={13} /> Remove BG
                    </button>
                    {originalPhotoBackup && product.photo !== originalPhotoBackup && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="Restore original photo with background"
                        onClick={handleRestoreOriginalPhoto}
                      >
                        <RotateCcw size={13} /> Original
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        setProduct((p) => ({ ...p, photoRotate: ((p.photoRotate || 0) + 90) % 360 }))
                      }
                    >
                      <RotateCw size={13} /> Rotate
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger-ghost"
                      onClick={() => {
                        setOriginalPhotoBackup('');
                        setProduct((p) => ({ ...p, photo: '' }));
                      }}
                    >
                      Clear
                    </button>
                  </div>

                  <div className="slider-row">
                    <span className="field-hint" style={{ minWidth: 38 }}>
                      Zoom
                    </span>
                    <input
                      type="range"
                      min="0.6"
                      max="2.2"
                      step="0.05"
                      value={product.photoZoom || 1}
                      onChange={(e) =>
                        setProduct((p) => ({ ...p, photoZoom: Number(e.target.value) }))
                      }
                    />
                    <span className="slider-val">{Math.round((product.photoZoom || 1) * 100)}%</span>
                  </div>
                </div>
              )}

              {activeTemplate.features.secondaryPhoto && (
                <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    ref={secondaryFileRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        const origUrl = await optimizeImageFileToDataUrl(file);
                        const finalUrl = autoRemoveBg
                          ? await removeBackgroundFromDataUrl(origUrl)
                          : origUrl;
                        setProduct((p) => ({ ...p, secondaryPhoto: finalUrl }));
                        showToast(
                          autoRemoveBg && finalUrl !== origUrl
                            ? 'Added side-view photo (background removed)'
                            : 'Added side-view inset photo'
                        );
                      }
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => secondaryFileRef.current?.click()}
                  >
                    <ImagePlus size={13} />{' '}
                    {product.secondaryPhoto ? 'Change Side Photo' : 'Add Side Photo (Optional)'}
                  </button>
                  {product.secondaryPhoto && (
                    <button
                      type="button"
                      className="btn btn-sm btn-danger-ghost"
                      onClick={() => setProduct((p) => ({ ...p, secondaryPhoto: '' }))}
                    >
                      Remove
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Article & Subtitle */}
            <div className="grid-2 field">
              <div>
                <label className="field-label" htmlFor="article-input">
                  Article No. / Name
                </label>
                <input
                  id="article-input"
                  className="input"
                  placeholder="e.g. ART-2048 PRO"
                  value={product.article}
                  onChange={(e) => setProduct((p) => ({ ...p, article: e.target.value }))}
                />
              </div>
              <div>
                <label className="field-label" htmlFor="subtitle-input">
                  Category / Note <span className="field-hint">(Optional)</span>
                </label>
                <input
                  id="subtitle-input"
                  className="input"
                  placeholder="e.g. Men's Sneaker"
                  value={product.subtitle}
                  onChange={(e) => setProduct((p) => ({ ...p, subtitle: e.target.value }))}
                />
              </div>
            </div>

            {/* Colour */}
            <div className="field">
              <label className="field-label" htmlFor="colour-input">
                <span>Colour</span>
                <span className="field-hint">Name + Swatch</span>
              </label>
              <div className="colour-row">
                <input
                  type="color"
                  aria-label="Colour swatch"
                  className="swatch-input"
                  value={product.colourHex || '#1E3A8A'}
                  onChange={(e) => setProduct((p) => ({ ...p, colourHex: e.target.value }))}
                />
                <input
                  id="colour-input"
                  className="input"
                  placeholder="e.g. Navy Blue, Olive, Tan..."
                  value={product.colourName}
                  onChange={(e) => setProduct((p) => ({ ...p, colourName: e.target.value }))}
                />
              </div>
              <div className="swatch-presets">
                {COLOUR_PRESETS.map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    title={c.name}
                    className={`swatch-dot ${
                      product.colourHex?.toLowerCase() === c.hex.toLowerCase() ? 'active' : ''
                    }`}
                    style={{ backgroundColor: c.hex }}
                    onClick={() =>
                      setProduct((p) => ({ ...p, colourName: c.name, colourHex: c.hex }))
                    }
                  />
                ))}
              </div>
            </div>

            {/* MRP */}
            <div className="field">
              <label className="field-label" htmlFor="mrp-input">
                <span>MRP (Price)</span>
                <div style={{ display: 'flex', gap: 10 }}>
                  {activeTemplate.features.slashDashMrp && (
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={Boolean(product.mrpSlashDash)}
                        onChange={(e) =>
                          setProduct((p) => ({ ...p, mrpSlashDash: e.target.checked }))
                        }
                      />
                      <span className="field-hint">/- suffix</span>
                    </label>
                  )}
                  {!activeTemplate.features.sizeMatrix && (
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={Boolean(product.showTaxNote)}
                        onChange={(e) =>
                          setProduct((p) => ({ ...p, showTaxNote: e.target.checked }))
                        }
                      />
                      <span className="field-hint">Incl. of all taxes</span>
                    </label>
                  )}
                </div>
              </label>
              <div className="mrp-group">
                <select
                  aria-label="Currency"
                  className="select mrp-currency"
                  value={product.currency}
                  onChange={(e) => setProduct((p) => ({ ...p, currency: e.target.value }))}
                >
                  <option value="₹">₹</option>
                  <option value="$">$</option>
                  <option value="€">€</option>
                  <option value="£">£</option>
                  <option value="AED">AED</option>
                </select>
                <input
                  id="mrp-input"
                  className="input"
                  placeholder="e.g. 599"
                  value={product.mrp}
                  onChange={(e) => setProduct((p) => ({ ...p, mrp: e.target.value }))}
                />
              </div>
            </div>

            {/* Box Label / Tag Metadata & QR */}
            {(activeTemplate.features.manufacturer ||
              activeTemplate.features.originText) && (
              <div className="grid-2 field">
                {activeTemplate.features.manufacturer && (
                  <div>
                    <label className="field-label" htmlFor="mfg-by-input">
                      Mfg By
                    </label>
                    <input
                      id="mfg-by-input"
                      className="input"
                      placeholder="SB"
                      value={product.manufacturer || ''}
                      onChange={(e) =>
                        setProduct((p) => ({ ...p, manufacturer: e.target.value }))
                      }
                    />
                  </div>
                )}
                {activeTemplate.features.originText && (
                  <div>
                    <label className="field-label" htmlFor="origin-input">
                      Origin
                    </label>
                    <input
                      id="origin-input"
                      className="input"
                      placeholder="MADE IN INDIA"
                      value={product.originText || ''}
                      onChange={(e) =>
                        setProduct((p) => ({ ...p, originText: e.target.value }))
                      }
                    />
                  </div>
                )}
              </div>
            )}

            {activeTemplate.features.mfgDate && (
              <div className="field">
                <MfgDateField
                  id="mfg-date-input"
                  value={product.mfgDate || ''}
                  onChange={(val) => setProduct((p) => ({ ...p, mfgDate: val }))}
                />
              </div>
            )}

            {activeTemplate.features.qrCode && (
              <div className="field">
                <div className="field-label">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <QrCode size={13} color="#2563EB" /> QR Code
                  </span>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(product.showQr)}
                      onChange={(e) =>
                        setProduct((p) => ({ ...p, showQr: e.target.checked }))
                      }
                    />
                    <span className="field-hint">Show QR</span>
                  </label>
                </div>
                {product.showQr && (
                  <input
                    className="input"
                    placeholder="Auto from Article/Colour/MRP (or type custom QR text/URL)"
                    value={product.qrCustomText || ''}
                    onChange={(e) =>
                      setProduct((p) => ({ ...p, qrCustomText: e.target.value }))
                    }
                  />
                )}
              </div>
            )}
          </div>

          {/* 2. Custom Product Sizes */}
          <div className={`panel mobile-panel ${mobileTab === 'details' ? 'mobile-active' : ''}`}>
            <div className="panel-header">
              <h2 className="panel-title">
                <Sparkles size={16} color="#2563EB" /> Product Sizes (Custom)
              </h2>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={design.showSizeLabel}
                  onChange={(e) =>
                    setDesign((d) => ({ ...d, showSizeLabel: e.target.checked }))
                  }
                />
                Show
              </label>
            </div>

            <div className="preset-tabs">
              {PRODUCT_SIZE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="chip-btn"
                  onClick={() => handleApplySizePreset(preset.sizes)}
                >
                  {preset.label}
                </button>
              ))}
              <button
                type="button"
                className="chip-btn"
                onClick={() => setProduct((p) => ({ ...p, sizes: [] }))}
              >
                Clear
              </button>
            </div>

            <div className="inline-add">
              <input
                className="input"
                placeholder="Type custom size(s), e.g. 7, 8.5, 42, 12x18 cm"
                value={customSizeInput}
                onChange={(e) => setCustomSizeInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustomSizes();
                  }
                }}
              />
              <button type="button" className="btn btn-soft" onClick={handleAddCustomSizes}>
                <Plus size={14} /> Add
              </button>
            </div>

            {product.sizes.length > 0 && (
              <>
                <div className="size-pills">
                  {product.sizes.map((sz, idx) => (
                    <span key={`${sz}-${idx}`} className="size-pill">
                      {sz}
                      <button
                        type="button"
                        aria-label={`Remove size ${sz}`}
                        onClick={() => handleRemoveSize(sz)}
                      >
                        <X size={13} />
                      </button>
                    </span>
                  ))}
                </div>
                {activeTemplate.features.sizeMatrix && (
                  <div
                    style={{
                      marginTop: 8,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <span className="field-hint">
                      Click any size box on the label preview to mark | or ✕, or leave blank for pen
                    </span>
                    {Object.values(product.sizeMarks || {}).some(Boolean) && (
                      <button
                        type="button"
                        className="chip-btn"
                        onClick={() => setProduct((p) => ({ ...p, sizeMarks: {} }))}
                      >
                        Clear Marks
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          {/* 3. Custom Output / Card / Label Size & Layout */}
          <div className={`panel mobile-panel ${mobileTab === 'design' ? 'mobile-active' : ''}`}>
            <div className="panel-header">
              <h2 className="panel-title">
                <Ruler size={16} color="#2563EB" /> Custom Card / Label Size
              </h2>
              <span className="panel-badge">
                {exportPxW} × {exportPxH} px
              </span>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="size-preset">
                <span>Size Preset</span>
                <span className="field-hint">
                  {activeSavedDesignId ? 'Saved Custom Preset' : 'Standard / Custom'}
                </span>
              </label>
              <select
                id="size-preset"
                className="select"
                value={activeSavedDesignId || design.presetId}
                onChange={(e) => handleSelectCardPreset(e.target.value)}
              >
                {savedDesigns.length > 0 && (
                  <optgroup label="Saved Custom Design Presets">
                    {savedDesigns.map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.name} ({entry.design.width}×{entry.design.height} {entry.design.unit})
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label="Standard Sizes">
                  {CARD_SIZE_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </optgroup>
              </select>

              <div style={{ marginTop: 8 }}>
                <label className="field-label" htmlFor="preset-name-input">
                  <span>Preset Name (Editable)</span>
                  <span className="field-hint">Saves size + full custom design</span>
                </label>
                <div className="inline-add">
                  <input
                    id="preset-name-input"
                    className="input"
                    placeholder="Enter preset name, e.g. Aquaria Box"
                    value={presetNameInput}
                    onChange={(e) => setPresetNameInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSaveCustomDesign(!activeSavedDesignId, presetNameInput);
                      }
                    }}
                  />
                  {activeSavedDesignId ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        title="Save renamed/updated preset"
                        onClick={() => handleSaveCustomDesign(false, presetNameInput)}
                      >
                        <Save size={13} /> Save
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="Save as a new preset"
                        onClick={() => handleSaveCustomDesign(true, presetNameInput)}
                      >
                        <Plus size={13} /> New
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger-ghost"
                        title="Delete preset"
                        onClick={() => handleDeleteSavedDesign(activeSavedDesignId)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-soft btn-sm"
                      onClick={() => handleSaveCustomDesign(true, presetNameInput)}
                    >
                      <Save size={13} /> Save Preset
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="field">
              <div className="field-label">
                <span>Custom Width × Height</span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    title="Swap Width and Height"
                    onClick={handleSwapOrientation}
                  >
                    <ArrowLeftRight size={12} /> Swap
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${design.lockAspect ? 'btn-soft' : ''}`}
                    title="Lock Aspect Ratio"
                    onClick={() => setDesign((d) => ({ ...d, lockAspect: !d.lockAspect }))}
                  >
                    {design.lockAspect ? <Lock size={12} /> : <Unlock size={12} />}
                  </button>
                </div>
              </div>
              <div className="grid-3">
                <div>
                  <NumericDraftInput
                    ariaLabel="Custom Width"
                    className="input"
                    allowDecimal
                    min={design.unit === 'px' ? 20 : 0.2}
                    max={5000}
                    value={design.width}
                    onChange={(val) => handleDimensionChange('width', val)}
                  />
                </div>
                <div>
                  <NumericDraftInput
                    ariaLabel="Custom Height"
                    className="input"
                    allowDecimal
                    min={design.unit === 'px' ? 20 : 0.2}
                    max={5000}
                    value={design.height}
                    onChange={(val) => handleDimensionChange('height', val)}
                  />
                </div>
                <div>
                  <select
                    aria-label="Dimension Unit"
                    className="select"
                    value={design.unit}
                    onChange={(e) => handleUnitChange(e.target.value)}
                  >
                    <option value="px">px</option>
                    <option value="mm">mm</option>
                    <option value="cm">cm</option>
                    <option value="in">in</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Layout Mode (Modern Card) */}
            {activeTemplate.features.layoutVariant && (
              <div className="field">
                <label className="field-label">Card Layout</label>
                <div className="segmented">
                  {[
                    { id: 'vertical', label: 'Vertical' },
                    { id: 'horizontal', label: 'Horizontal' },
                    { id: 'sticker', label: 'Sticker' },
                    { id: 'overlay', label: 'Overlay' },
                  ].map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      className={`seg-btn ${design.layout === l.id ? 'active' : ''}`}
                      onClick={() => setDesign((d) => ({ ...d, layout: l.id }))}
                    >
                      {l.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Theme + Accent (Modern Card) */}
            {activeTemplate.features.themeVariant && (
              <div className="grid-2 field">
                <div>
                  <label className="field-label" htmlFor="theme-select">
                    Theme
                  </label>
                  <select
                    id="theme-select"
                    className="select"
                    value={design.theme}
                    onChange={(e) => setDesign((d) => ({ ...d, theme: e.target.value }))}
                  >
                    {Object.values(CARD_THEMES).map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="field-label">Accent Colour</label>
                  <div className="colour-row">
                    <input
                      type="color"
                      className="swatch-input"
                      value={design.accentColor}
                      onChange={(e) => setDesign((d) => ({ ...d, accentColor: e.target.value }))}
                    />
                    <input
                      className="input"
                      value={design.accentColor}
                      onChange={(e) => setDesign((d) => ({ ...d, accentColor: e.target.value }))}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Usable Size Tuning Sliders */}
            {activeTemplate.features.layoutVariant && design.layout !== 'overlay' && (
              <div className="field">
                <div className="field-label">
                  <span>Photo Area Size</span>
                  <span className="field-hint">{design.photoRatio}%</span>
                </div>
                <div className="slider-row">
                  <input
                    type="range"
                    min="28"
                    max="78"
                    value={design.photoRatio}
                    onChange={(e) =>
                      setDesign((d) => ({ ...d, photoRatio: Number(e.target.value) }))
                    }
                  />
                </div>
              </div>
            )}

            {activeTemplate.id !== 'box-label' ? (
              <div className="grid-2 field">
                <div>
                  <div className="field-label">
                    <span>Text Size</span>
                    <span className="field-hint">{design.fontScale}%</span>
                  </div>
                  <div className="slider-row">
                    <input
                      type="range"
                      min="70"
                      max="145"
                      value={design.fontScale}
                      onChange={(e) =>
                        setDesign((d) => ({ ...d, fontScale: Number(e.target.value) }))
                      }
                    />
                  </div>
                </div>
                <div>
                  <div className="field-label">
                    <span>Padding</span>
                    <span className="field-hint">{design.padding}%</span>
                  </div>
                  <div className="slider-row">
                    <input
                      type="range"
                      min="8"
                      max="36"
                      value={design.padding}
                      onChange={(e) =>
                        setDesign((d) => ({ ...d, padding: Number(e.target.value) }))
                      }
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="field">
                <div className="field-label">
                  <span>Individual Text Sizes (px)</span>
                  <span className="field-hint">Independent of page width/height</span>
                </div>
                <div className="text-size-grid">
                  {TEXT_PARTS_ORDER.map((key) => {
                    const partBox = mergeBoxLayout(design.boxLayout)[key];
                    const fs = partBox?.fontSize ?? 14;
                    return (
                      <div
                        key={key}
                        className={`text-size-row ${selectedPart === key ? 'active' : ''}`}
                        onClick={() => setSelectedPart(key)}
                      >
                        <span className="text-size-label">{BOX_PART_LABELS[key]}</span>
                        <div className="text-size-stepper">
                          <button
                            type="button"
                            className="step-btn"
                            aria-label={`Decrease ${BOX_PART_LABELS[key]} size`}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleChangePartFontSize(key, fs - 1);
                            }}
                          >
                            −
                          </button>
                          <input
                            type="number"
                            min="6"
                            max="72"
                            step="0.5"
                            aria-label={`${BOX_PART_LABELS[key]} font size`}
                            className="text-size-input"
                            value={fs}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => handleChangePartFontSize(key, e.target.value)}
                          />
                          <button
                            type="button"
                            className="step-btn"
                            aria-label={`Increase ${BOX_PART_LABELS[key]} size`}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleChangePartFontSize(key, fs + 1);
                            }}
                          >
                            +
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTemplate.id === 'box-label' && (
              <div className="field">
                <label className="toggle-row" style={{ cursor: 'pointer' }}>
                  <span>Outer Border Frame</span>
                  <input
                    type="checkbox"
                    checked={Boolean(design.showBorderFrame)}
                    onChange={(e) =>
                      setDesign((d) => ({ ...d, showBorderFrame: e.target.checked }))
                    }
                  />
                </label>
              </div>
            )}

            {activeTemplate.features.layoutVariant && (
              <div className="field">
                <div className="toggle-row">
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={design.showBrandBadge}
                      onChange={(e) =>
                        setDesign((d) => ({ ...d, showBrandBadge: e.target.checked }))
                      }
                    />
                    Show Brand / Tag Badge
                  </label>
                </div>
                {design.showBrandBadge && (
                  <input
                    className="input"
                    placeholder="e.g. NEW ARRIVAL or Brand Name"
                    value={design.brandName}
                    onChange={(e) => setDesign((d) => ({ ...d, brandName: e.target.value }))}
                  />
                )}
              </div>
            )}
          </div>
        </section>

        {/* Right Column: Live Preview & Saved Catalog */}
        <section className="stage-column">
          <div className={`stage-panel mobile-panel ${mobileTab === 'preview' ? 'mobile-active' : ''}`}>
            <div className="stage-toolbar">
              <div className="dim-badge">
                <Ruler size={14} color="#2563EB" />
                <span>
                  Output: {design.width} × {design.height} {design.unit}
                </span>
                <span style={{ color: '#94A3B8' }}>•</span>
                <span style={{ color: '#64748B' }}>
                  {exportPxW} × {exportPxH} px
                </span>
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {activeCatalogId && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => handleSaveToCatalog(true)}
                  >
                    <Copy size={13} /> Save as Copy
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm btn-soft"
                  onClick={() => handleSaveToCatalog(false)}
                >
                  <Check size={13} /> {activeCatalogId ? 'Update Item' : 'Save to Catalog'}
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={handleSaveAndNextNew}
                  title="Save current label and immediately start the next new product"
                >
                  <Plus size={13} /> Save &amp; Next New
                </button>
              </div>
            </div>

            {activeTemplate.id === 'box-label' && (() => {
              const isCe = String(selectedPart || '').startsWith('ce:');
              const ceId = isCe ? String(selectedPart).slice(3) : null;
              const ceObj = isCe ? (design.customElements || []).find((c) => c.id === ceId) : null;
              const stdBox = !isCe && selectedPart ? mergeBoxLayout(design.boxLayout)[selectedPart] : null;
              const activeFontSize = isCe ? ceObj?.fontSize : stdBox?.fontSize;
              const selectedLabel = isCe
                ? ceObj?.label || ceObj?.text || 'Custom Text'
                : BOX_PART_LABELS[selectedPart] || selectedPart;
              return (
              <div className="arrange-toolbar">
                <div className="arrange-hint">
                  <Move size={13} color="#2563EB" />
                  <span>
                    {selectedPart
                      ? `Selected: ${selectedLabel}`
                      : 'Drag any part anywhere (inside or outside white box, within gray dotted box) or drag corner to resize'}
                  </span>
                </div>

                <div className="arrange-actions">
                  {selectedPart && (
                    <>
                      {typeof activeFontSize === 'number' && (
                        <div className="text-size-stepper" style={{ marginRight: 4 }}>
                          <button
                            type="button"
                            className="step-btn"
                            title="Decrease selected text size"
                            onClick={() =>
                              handleChangePartFontSize(selectedPart, activeFontSize - 1)
                            }
                          >
                            −
                          </button>
                          <input
                            type="number"
                            min="6"
                            max="96"
                            step="0.5"
                            aria-label="Selected part font size"
                            className="text-size-input"
                            value={activeFontSize}
                            onChange={(e) =>
                              handleChangePartFontSize(selectedPart, e.target.value)
                            }
                          />
                          <button
                            type="button"
                            className="step-btn"
                            title="Increase selected text size"
                            onClick={() =>
                              handleChangePartFontSize(selectedPart, activeFontSize + 1)
                            }
                          >
                            +
                          </button>
                        </div>
                      )}
                      {!isCe && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => handleResetSinglePart(selectedPart)}
                        >
                          Reset Part
                        </button>
                      )}
                    </>
                  )}
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(design.snapToGrid)}
                      onChange={(e) =>
                        setDesign((d) => ({ ...d, snapToGrid: e.target.checked }))
                      }
                    />
                    Snap
                  </label>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={handleResetAllPositions}
                  >
                    <RotateCcw size={12} /> Reset Layout
                  </button>
                </div>
              </div>
              );
            })()}

            <div className="canvas-viewport">
              <ProductCardPreview
                product={product}
                design={design}
                interactive
                onToggleSizeMark={handleToggleSizeMark}
                selectedPart={selectedPart}
                onSelectPart={setSelectedPart}
                onChangeBoxLayout={(nextLayout) =>
                  setDesign((d) => ({ ...d, boxLayout: nextLayout }))
                }
                onChangeCustomElements={(nextCustom) =>
                  setDesign((d) => ({ ...d, customElements: nextCustom }))
                }
              />
            </div>

            <div className="mobile-quick-actions">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setMobileTab('details')}
              >
                <PenLine size={13} /> Edit Details
              </button>
              <button
                type="button"
                className="btn btn-sm btn-soft"
                onClick={() => handleSaveToCatalog(false)}
              >
                <Save size={13} /> {activeCatalogId ? 'Update' : 'Save'}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={handleSaveAndNextNew}
              >
                <Plus size={13} /> Save &amp; Next
              </button>
              <button
                type="button"
                className="btn btn-sm btn-soft"
                onClick={() => openBatchModal('new')}
              >
                <Layers size={13} /> Multi-New
              </button>
              <button
                type="button"
                className="btn btn-sm btn-soft"
                disabled={exportingPdf}
                onClick={() => handleSaveSinglePdf(product)}
              >
                <FileDown size={13} /> PDF
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={exporting}
                onClick={() => handleDownloadPng(product)}
              >
                <Download size={13} /> PNG
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => handlePrint(false)}
              >
                <Printer size={13} /> Print
              </button>
            </div>
          </div>

          {/* Saved Product Catalog */}
          <div className={`stage-panel mobile-panel ${mobileTab === 'catalog' ? 'mobile-active' : ''}`}>
            <div className="panel-header">
              <h2 className="panel-title">
                <Layers size={16} color="#2563EB" /> Saved Catalog ({catalog.length})
              </h2>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-sm btn-soft"
                  onClick={() => openBatchModal('new')}
                >
                  <Plus size={13} /> Add Multiple
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-soft"
                  onClick={() => openBatchModal('edit')}
                >
                  <PenLine size={13} /> Edit Multiple
                </button>
                {catalog.length > 0 && (
                  <>
                    <button
                      type="button"
                      className="btn btn-sm btn-soft"
                      disabled={exportingPdf}
                      onClick={handleSaveAllCatalogPdf}
                    >
                      <FileDown size={13} /> Save All PDF ({catalog.length})
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => handlePrint(true)}
                    >
                      <Printer size={13} /> Print All ({catalog.length})
                    </button>
                  </>
                )}
              </div>
            </div>

            {catalog.length === 0 ? (
              <div
                style={{
                  padding: '28px 16px',
                  textAlign: 'center',
                  color: '#64748B',
                  fontSize: 13,
                  border: '1px dashed #cbd5e1',
                  borderRadius: 12,
                  background: '#f8fafc',
                }}
              >
                <div>
                  No saved products yet. Fill in your product photo, article, colour, MRP &amp; sizes,
                  then click <strong>Save to Catalog</strong> — or add &amp; edit multiple labels at once.
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  style={{ marginTop: 12 }}
                  onClick={() => openBatchModal('new')}
                >
                  <Plus size={14} /> Add / Save Multiple Labels
                </button>
              </div>
            ) : (
              <>
                <div className="field" style={{ marginBottom: 12 }}>
                  <div className="search-input-wrap">
                    <span className="search-input-icon">
                      <Search size={14} />
                    </span>
                    <input
                      id="saved-catalog-search"
                      aria-label="Search saved catalog"
                      className="input search-input"
                      placeholder="Search saved catalog by article, colour, or MRP..."
                      value={catalogSearch}
                      onChange={(e) => setCatalogSearch(e.target.value)}
                    />
                    {catalogSearch && (
                      <button
                        type="button"
                        className="search-clear-btn"
                        aria-label="Clear saved catalog search"
                        onClick={() => setCatalogSearch('')}
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                </div>

                {filteredCatalog.length === 0 ? (
                  <div
                    style={{
                      padding: '20px 16px',
                      textAlign: 'center',
                      color: '#64748B',
                      fontSize: 13,
                      border: '1px dashed #cbd5e1',
                      borderRadius: 12,
                      background: '#f8fafc',
                    }}
                  >
                    No catalog products match &quot;{catalogSearch}&quot;.
                  </div>
                ) : (
                  <div className="catalog-grid">
                    {filteredCatalog.map((item) => (
                  <div
                    key={item.id}
                    className={`catalog-item ${activeCatalogId === item.id ? 'active' : ''}`}
                  >
                    <div
                      className="catalog-thumb"
                      style={{ cursor: 'pointer' }}
                      onClick={() =>
                        loadCatalogEntryIntoStudio(item, 'preview', `Loaded ${item.article}`)
                      }
                    >
                      {item.photo ? (
                        <img src={item.photo} alt={item.article} />
                      ) : (
                        <span style={{ fontSize: 12, color: '#94A3B8' }}>No Photo</span>
                      )}
                    </div>
                    <div className="catalog-meta">
                      <div className="catalog-article">{item.article}</div>
                      <div className="catalog-sub">
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <span
                            style={{
                              width: 9,
                              height: 9,
                              borderRadius: 99,
                              background: item.colourHex || '#111827',
                              border: '1px solid rgba(0,0,0,0.2)',
                            }}
                          />
                          {item.colourName || 'Standard'}
                        </span>
                        <strong style={{ color: '#0F172A' }}>
                          {formatMrp(item.mrp, item.currency || '₹')}
                        </strong>
                      </div>
                      <div className="catalog-sub" style={{ marginTop: 2 }}>
                        <span>Sizes: {(item.sizes || []).join(', ') || '—'}</span>
                        {item.designSnapshot && (
                          <span style={{ fontWeight: 700, color: '#1D4ED8' }}>
                            {item.designSnapshot.width}×{item.designSnapshot.height}{' '}
                            {item.designSnapshot.unit}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="catalog-actions">
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ flex: 1 }}
                        onClick={() =>
                          loadCatalogEntryIntoStudio(item, 'details', `Editing ${item.article}`)
                        }
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-soft"
                        title="Download PNG"
                        onClick={() => handleDownloadPng(item, item.designSnapshot || design)}
                      >
                        <Download size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger-ghost"
                        title="Delete"
                        onClick={() => {
                          setCatalog((prev) => prev.filter((c) => c.id !== item.id));
                          if (activeCatalogId === item.id) setActiveCatalogId(null);
                          showToast('Removed from catalog');
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
                )}
              </>
            )}
          </div>
        </section>
      </main>

      {/* Mobile / APK Bottom Navigation Bar */}
      <nav className="mobile-bottom-nav no-print" aria-label="Mobile Navigation">
        <button
          type="button"
          className={`mobile-nav-btn ${mobileTab === 'preview' ? 'active' : ''}`}
          onClick={() => setMobileTab('preview')}
        >
          <Eye size={18} />
          <span>Preview</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${mobileTab === 'details' ? 'active' : ''}`}
          onClick={() => setMobileTab('details')}
        >
          <PenLine size={18} />
          <span>Details</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${mobileTab === 'design' ? 'active' : ''}`}
          onClick={() => setMobileTab('design')}
        >
          <SlidersHorizontal size={18} />
          <span>Design</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${mobileTab === 'catalog' ? 'active' : ''}`}
          onClick={() => setMobileTab('catalog')}
        >
          <Layers size={18} />
          <span>Catalog{catalog.length > 0 ? ` (${catalog.length})` : ''}</span>
        </button>
      </nav>

      {/* Print-only output sheet */}
      <div className="print-only-sheet">
        {printAllMode && catalog.length > 0 ? (
          catalog.map((item) => (
            <ProductCardPreview
              key={item.id}
              product={item}
              design={item.designSnapshot || design}
              printMode
            />
          ))
        ) : (
          <ProductCardPreview product={product} design={design} printMode />
        )}
      </div>
      </>
      )}

      <BatchEditCatalogModal
        isOpen={batchEditOpen}
        onClose={() => setBatchEditOpen(false)}
        catalog={catalog}
        initialMode={batchModalMode}
        autoRemoveBg={autoRemoveBg}
        setAutoRemoveBg={setAutoRemoveBg}
        autoFitPhoto={autoFitPhoto}
        setAutoFitPhoto={setAutoFitPhoto}
        savedBrands={savedBrands}
        onCommitBrand={registerSavedBrand}
        onDeleteBrand={deleteSavedBrand}
        onSaveAll={handleSaveBatchCatalog}
        onAddMultipleNew={handleAddNewBatchToCatalog}
        showToast={showToast}
      />

      <DesignBuilderModal
        isOpen={designBuilderOpen}
        onClose={() => setDesignBuilderOpen(false)}
        mode={designBuilderMode}
        editingEntry={designBuilderEntry}
        currentDesign={design}
        previewProduct={product}
        onSaveDesign={handleSaveFromBuilder}
        showToast={showToast}
      />

      {toast && <div className="toast no-print">{toast}</div>}
    </div>
  );
}
