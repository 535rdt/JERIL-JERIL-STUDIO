import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Download,
  FileDown,
  FileSpreadsheet,
  Grid,
  ImagePlus,
  Layers,
  Maximize2,
  PenLine,
  Plus,
  Printer,
  RefreshCw,
  RotateCw,
  Scissors,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { DEFAULT_DESIGN, DEFAULT_PRODUCT, DEFAULT_PRODUCT_SIZES, getCurrentMfgDate, toLogicalPixels } from '../constants';
import {
  SHEET_PAPER_PRESETS,
  computeMaxRemainingCopies,
  convertPaperUnit,
  exportAllPrintSheetPagesPng,
  getDesignSizeInches,
  packCommittedBatches,
  resolvePaperSizeInches,
} from '../sheetPacker';
import { exportPrintSheetPdf } from '../utils/pdfExport';
import { optimizeImageFileToDataUrl } from '../utils/appStorage';
import { removeBackgroundFromDataUrl } from '../utils/bgRemover';
import { prepareProductPhotoUrl } from '../utils/photoFit';
import { saveBlobFile } from '../utils/androidBridge';
import { BoxLabelInner } from './BoxLabelPreview';
import ProductCardPreview from './ProductCardPreview';
import MfgDateField from './MfgDateField';
import CatalogPickerModal from './CatalogPickerModal';
import CopiesStepper, { NumericDraftInput } from './CopiesStepper';

function mapCatalogItemToProductData(item, base) {
  return {
    ...base,
    id: item.id || base.id,
    photo: item.photo || base.photo,
    secondaryPhoto: item.secondaryPhoto || '',
    brandTitle: item.brandTitle || base.brandTitle,
    article: item.article || '',
    colourName: item.colourName || '',
    mrp: item.mrp || '',
    manufacturer: item.manufacturer || base.manufacturer,
    mfgDate: item.mfgDate || base.mfgDate,
    originText: item.originText || base.originText,
    sizes: Array.isArray(item.sizes) ? [...item.sizes] : base.sizes,
    sizeMarks: item.sizeMarks ? { ...item.sizeMarks } : {},
    currency: item.currency || base.currency,
    mrpSlashDash: item.mrpSlashDash ?? base.mrpSlashDash,
    showQr: item.showQr ?? base.showQr,
    qrCustomText: item.qrCustomText || '',
    photoFit: item.photoFit || 'contain',
    photoZoom: item.photoZoom || 1,
    photoRotate: item.photoRotate || 0,
  };
}

function PlacedSheetItem({ placed, pxPerIn, showCutLines, printMode, isSelected, onSelect }) {
  const d = placed.designSnapshot || DEFAULT_DESIGN;
  const p = { ...DEFAULT_PRODUCT, ...placed.productData };
  const logicalW = toLogicalPixels(d.width, d.unit);
  const logicalH = toLogicalPixels(d.height, d.unit);

  const boxLeft = printMode ? `${placed.xIn}in` : `${placed.xIn * pxPerIn}px`;
  const boxTop = printMode ? `${placed.yIn}in` : `${placed.yIn * pxPerIn}px`;
  const boxW = printMode ? `${placed.placedWIn}in` : `${placed.placedWIn * pxPerIn}px`;
  const boxH = printMode ? `${placed.placedHIn}in` : `${placed.placedHIn * pxPerIn}px`;

  const targetWpx = printMode ? placed.placedWIn * 96 : placed.placedWIn * pxPerIn;
  const targetHpx = printMode ? placed.placedHIn * 96 : placed.placedHIn * pxPerIn;

  const scaleX = placed.rotated ? targetHpx / logicalW : targetWpx / logicalW;
  const scaleY = placed.rotated ? targetWpx / logicalH : targetHpx / logicalH;

  const transformStr = placed.rotated
    ? `translate(${targetWpx}px, 0px) rotate(90deg) scale(${scaleX}, ${scaleY})`
    : `scale(${scaleX}, ${scaleY})`;

  return (
    <div
      onClick={
        !printMode && onSelect
          ? (e) => {
              e.stopPropagation();
              onSelect(placed.uid);
            }
          : undefined
      }
      title={
        !printMode && placed.col && placed.row
          ? `Col ${placed.col}, Row ${placed.row} — click to edit this label`
          : undefined
      }
      style={{
        position: 'absolute',
        left: boxLeft,
        top: boxTop,
        width: boxW,
        height: boxH,
        overflow: 'hidden',
        outline:
          !printMode && isSelected
            ? '2px solid #2563EB'
            : showCutLines
              ? '1px dashed #94A3B8'
              : 'none',
        boxShadow: !printMode && isSelected ? '0 0 0 3px rgba(37,99,235,0.22)' : 'none',
        zIndex: !printMode && isSelected ? 8 : 1,
        cursor: !printMode ? 'pointer' : 'default',
        boxSizing: 'border-box',
        background: '#FFFFFF',
      }}
    >
      <div
        style={{
          width: `${logicalW}px`,
          height: `${logicalH}px`,
          transform: transformStr,
          transformOrigin: 'top left',
        }}
      >
        {d.templateId === 'box-label' ? (
          <BoxLabelInner product={p} design={d} logicalW={logicalW} logicalH={logicalH} />
        ) : (
          <ProductCardPreview product={p} design={d} printMode />
        )}
      </div>
      {!printMode && isSelected && placed.col && placed.row && (
        <div
          style={{
            position: 'absolute',
            top: 2,
            left: 2,
            background: '#2563EB',
            color: '#fff',
            fontSize: 9,
            fontWeight: 700,
            padding: '1px 5px',
            borderRadius: 4,
            pointerEvents: 'none',
          }}
        >
          C{placed.col}·R{placed.row}
        </div>
      )}
    </div>
  );
}

export default function SheetGridStudio({
  batches,
  setBatches,
  settings,
  setSettings,
  savedPaperSizes = [],
  setSavedPaperSizes,
  savedDesigns,
  activeSavedDesignId = null,
  currentDesign,
  currentProduct,
  catalog,
  autoRemoveBg = true,
  setAutoRemoveBg,
  autoFitPhoto = true,
  setAutoFitPhoto,
  onPrintSheet,
  onPageMetricsResolved,
  showToast,
}) {
  const [catalogDesignEntry, setCatalogDesignEntry] = useState(null);

  const designChoices = useMemo(() => {
    const list = [
      ...(catalogDesignEntry
        ? [
            {
              id: `__cat_${catalogDesignEntry.id}`,
              name: catalogDesignEntry.name,
              isSaved: true,
              design: { ...DEFAULT_DESIGN, ...catalogDesignEntry.design },
            },
          ]
        : []),
      {
        id: '__current__',
        name: 'Current Studio Design',
        isSaved: false,
        design: { ...DEFAULT_DESIGN, ...currentDesign },
      },
      ...(savedDesigns || []).map((sd) => ({
        id: sd.id,
        name: sd.name,
        isSaved: true,
        design: { ...DEFAULT_DESIGN, ...sd.design },
      })),
    ];
    return list;
  }, [savedDesigns, currentDesign, catalogDesignEntry]);

  const [selectedDesignId, setSelectedDesignId] = useState('__current__');

  // Keep selectedDesignId valid if savedDesigns changes
  useEffect(() => {
    if (!designChoices.some((d) => d.id === selectedDesignId)) {
      setSelectedDesignId(designChoices[0]?.id || '__current__');
    }
  }, [designChoices, selectedDesignId]);

  const activeDesignChoice =
    designChoices.find((d) => d.id === selectedDesignId) || designChoices[0];
  const candidateDesign = activeDesignChoice?.design || DEFAULT_DESIGN;
  const candidateInches = getDesignSizeInches(candidateDesign);

  const candidateCompareKey = useMemo(
    () => JSON.stringify({ ...DEFAULT_DESIGN, ...candidateDesign, presetId: '__cmp__' }),
    [candidateDesign]
  );

  const hasOutdatedBatchLayouts = useMemo(
    () =>
      batches.some(
        (b) =>
          JSON.stringify({
            ...DEFAULT_DESIGN,
            ...(b.designSnapshot || {}),
            presetId: '__cmp__',
          }) !== candidateCompareKey
      ),
    [batches, candidateCompareKey]
  );

  const handleApplyDesignToAllBatches = () => {
    const snap = JSON.parse(JSON.stringify(candidateDesign));
    const nextName = activeDesignChoice?.name || 'Current Studio Design';
    const nextSourceId = activeDesignChoice?.id || '__current__';
    setBatches((prev) =>
      prev.map((b) => ({
        ...b,
        designSourceId: nextSourceId,
        designName: nextName,
        designSnapshot: JSON.parse(JSON.stringify(snap)),
      }))
    );
    showToast(`Updated all sheet labels to "${nextName}"`);
  };

  const [draft, setDraft] = useState(() => ({
    photo: currentProduct?.photo || '',
    photoFit: currentProduct?.photoFit || 'contain',
    photoZoom: currentProduct?.photoZoom || 1,
    photoRotate: currentProduct?.photoRotate || 0,
    brandTitle: currentProduct?.brandTitle || '',
    article: '',
    colourName: '',
    mrp: '',
    manufacturer: currentProduct?.manufacturer || 'SB',
    mfgDate: currentProduct?.mfgDate || getCurrentMfgDate(),
    originText: currentProduct?.originText || 'MADE IN INDIA',
    sizes: currentProduct?.sizes?.length ? [...currentProduct.sizes] : [...DEFAULT_PRODUCT_SIZES],
    currency: currentProduct?.currency || '₹',
    mrpSlashDash: currentProduct?.mrpSlashDash ?? true,
    showQr: currentProduct?.showQr ?? true,
  }));

  const [copiesInput, setCopiesInput] = useState(1);
  const [dragging, setDragging] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [catalogModalOpen, setCatalogModalOpen] = useState(false);
  const [selectedCatalogId, setSelectedCatalogId] = useState('');
  const [selectedSlotUid, setSelectedSlotUid] = useState(null);
  const [expandedBatchId, setExpandedBatchId] = useState(null);
  const [paperPresetName, setPaperPresetName] = useState('');
  const [mobileSheetTab, setMobileSheetTab] = useState('add'); // 'add' | 'queue' | 'sheets'
  const [viewportW, setViewportW] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1024
  );
  const photoInputRef = useRef(null);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onResize = () => setViewportW(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const handleSelectCatalogItem = (item) => {
    if (!item) {
      setSelectedCatalogId('');
      setCatalogDesignEntry(null);
      setSelectedDesignId('__current__');
      return;
    }
    setSelectedCatalogId(item.id);
    setDraft((d) => mapCatalogItemToProductData(item, d));
    if (item.designSnapshot) {
      const snap = JSON.parse(JSON.stringify({ ...DEFAULT_DESIGN, ...item.designSnapshot }));
      setCatalogDesignEntry({
        id: item.id,
        name: `Saved for ${item.article || 'Label'}`,
        design: snap,
      });
      setSelectedDesignId(`__cat_${item.id}`);
    } else {
      setCatalogDesignEntry(null);
    }
    showToast(`Filled from catalog: ${item.article}`);
  };

  const paperInfo = useMemo(
    () => resolvePaperSizeInches(settings, savedPaperSizes),
    [settings, savedPaperSizes]
  );

  const handleAddMultipleFromCatalog = (entries) => {
    if (!entries || entries.length === 0) return;
    const newBatches = [];
    let skippedCount = 0;

    entries.forEach(({ item, copies }, i) => {
      const itemDesign = item.designSnapshot
        ? JSON.parse(JSON.stringify({ ...DEFAULT_DESIGN, ...item.designSnapshot }))
        : JSON.parse(JSON.stringify(candidateDesign));
      const itemFit = computeMaxRemainingCopies([], itemDesign, settings, savedPaperSizes);
      if (itemFit.singleSheetMax <= 0) {
        skippedCount += 1;
        return;
      }
      const count = Math.max(1, Number(copies) || 1);
      const mapped = mapCatalogItemToProductData(item, draft);
      const dName = item.designSnapshot
        ? item.designName ||
          `${item.article || 'Label'} (${itemDesign.width}×${itemDesign.height} ${itemDesign.unit})`
        : activeDesignChoice?.name || 'Saved Design';
      newBatches.push({
        id: `batch-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
        catalogId: item.id,
        designSourceId: item.designSnapshot
          ? `catalog-${item.id}`
          : activeDesignChoice?.id || '__current__',
        designName: dName,
        designSnapshot: itemDesign,
        copies: count,
        productData: {
          ...mapped,
          article: mapped.article.trim(),
          colourName: mapped.colourName.trim(),
          mrp: mapped.mrp.trim(),
        },
      });
    });

    if (newBatches.length === 0) {
      showToast(`Selected label size exceeds the ${paperInfo.name} sheet`);
      return;
    }

    const totalAddedCopies = newBatches.reduce((sum, b) => sum + b.copies, 0);
    setBatches((prev) => [...prev, ...newBatches]);
    if (viewportW <= 768) {
      setMobileSheetTab('sheets');
    }
    showToast(
      skippedCount > 0
        ? `Added ${newBatches.length} items (${totalAddedCopies} copies); skipped ${skippedCount} larger than sheet`
        : `Added ${newBatches.length} catalog ${newBatches.length === 1 ? 'item' : 'items'} (${totalAddedCopies} ${totalAddedCopies === 1 ? 'copy' : 'copies'}) to sheets`
    );
  };

  const fitInfo = useMemo(
    () => computeMaxRemainingCopies(batches, candidateDesign, settings, savedPaperSizes),
    [batches, candidateDesign, settings, savedPaperSizes]
  );

  // Keep copiesInput valid (>= 1 whenever the label can fit on a single sheet)
  useEffect(() => {
    if (fitInfo.singleSheetMax === 0) {
      setCopiesInput(0);
    } else if (copiesInput <= 0) {
      setCopiesInput(1);
    }
  }, [fitInfo.singleSheetMax]);

  const packResult = useMemo(
    () => packCommittedBatches(batches, settings, savedPaperSizes),
    [batches, settings, savedPaperSizes]
  );

  // Notify parent of resolved orientation & paper inches for @page print CSS
  const resolvedOrientation =
    batches.length > 0 ? packResult.orientation : fitInfo.bestOrientation;
  const resolvedPageWIn =
    batches.length > 0
      ? packResult.pageWIn
      : resolvedOrientation === 'landscape'
        ? paperInfo.baseHIn
        : paperInfo.baseWIn;
  const resolvedPageHIn =
    batches.length > 0
      ? packResult.pageHIn
      : resolvedOrientation === 'landscape'
        ? paperInfo.baseWIn
        : paperInfo.baseHIn;

  useEffect(() => {
    if (onPageMetricsResolved) {
      onPageMetricsResolved({
        orientation: resolvedOrientation,
        pageWIn: resolvedPageWIn,
        pageHIn: resolvedPageHIn,
      });
    }
  }, [resolvedOrientation, resolvedPageWIn, resolvedPageHIn, onPageMetricsResolved]);

  const handlePhotoUpload = async (file) => {
    if (!file || !file.type.startsWith('image/')) {
      showToast('Please select a valid image file (PNG, JPG, WebP)');
      return;
    }
    const origUrl = await optimizeImageFileToDataUrl(file);
    const { url, bgRemoved, autoFitted } = await prepareProductPhotoUrl(origUrl, {
      removeBg: autoRemoveBg,
      autoFit: autoFitPhoto,
    });
    const nameBase = file.name.replace(/\.[^/.]+$/, '').replace(/[_]+/g, ' ').trim().toUpperCase();
    setDraft((prev) => ({
      ...prev,
      photo: url,
      ...(autoFitPhoto ? { photoFit: 'contain', photoZoom: 1, photoRotate: 0 } : {}),
      article: prev.article || nameBase,
    }));
    showToast(
      bgRemoved && autoFitted
        ? 'Photo loaded (BG removed & auto-fitted)'
        : bgRemoved
          ? 'Photo loaded (background removed)'
          : autoFitPhoto
            ? 'Photo loaded & auto-fitted'
            : 'Photo loaded for sheet item'
    );
  };

  const handleAddBatch = () => {
    if (fitInfo.singleSheetMax <= 0) {
      showToast(`Selected design is larger than the ${paperInfo.name} sheet`);
      return;
    }
    const count = Math.min(500, Math.max(1, Number(copiesInput) || 1));
    const newBatch = {
      id: `batch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      catalogId: selectedCatalogId || undefined,
      designSourceId: activeDesignChoice?.id || '__current__',
      designName: activeDesignChoice?.name || 'Saved Design',
      designSnapshot: JSON.parse(JSON.stringify(candidateDesign)),
      copies: count,
      productData: {
        ...draft,
        article: draft.article.trim(),
        colourName: draft.colourName.trim(),
        mrp: draft.mrp.trim(),
      },
    };
    setBatches((prev) => [...prev, newBatch]);
    if (viewportW <= 768) {
      setMobileSheetTab('sheets');
    }
    showToast(`Added ${count} ${count === 1 ? 'copy' : 'copies'} to ${paperInfo.name}`);
  };

  const handleSetBatchCopies = (batchId, nextCopies) => {
    if (nextCopies <= 0) {
      setBatches((prev) => prev.filter((b) => b.id !== batchId));
      return;
    }
    setBatches((prev) =>
      prev.map((b) => (b.id === batchId ? { ...b, copies: Math.min(500, Math.max(1, nextCopies)) } : b))
    );
  };

  const updateBatchField = (batchId, patch) => {
    setBatches((prev) => prev.map((b) => (b.id === batchId ? { ...b, ...patch } : b)));
  };

  const updateBatchDesignSize = (batchId, axis, val, unitOverride) => {
    setBatches((prev) =>
      prev.map((b) => {
        if (b.id !== batchId) return b;
        const nextSnap = { ...(b.designSnapshot || DEFAULT_DESIGN) };
        const minDim = nextSnap.unit === 'px' ? 20 : 0.2;
        if (axis === 'width') {
          const n = Number(val);
          nextSnap.width = Number.isFinite(n) && n >= minDim ? n : minDim;
        }
        if (axis === 'height') {
          const n = Number(val);
          nextSnap.height = Number.isFinite(n) && n >= minDim ? n : minDim;
        }
        if (unitOverride) nextSnap.unit = unitOverride;
        return { ...b, designSnapshot: nextSnap };
      })
    );
  };

  const inferCurrentSheetGrid = (pageIndex = 0) => {
    const pg = (packResult.pages || [])[pageIndex];
    if (pg?.gridCols && pg?.gridRows) {
      return { cols: pg.gridCols, rows: pg.gridRows };
    }
    if (pg && pg.placements.length > 0) {
      const maxCol = Math.max(...pg.placements.map((p) => p.col || 1));
      const maxRow = Math.max(...pg.placements.map((p) => p.row || 1));
      return { cols: Math.max(1, maxCol), rows: Math.max(1, maxRow) };
    }
    return {
      cols: Math.max(1, Number(settings.customCols) || 2),
      rows: Math.max(1, Number(settings.customRows) || 6),
    };
  };

  const updateCopyOverride = (batchId, copyIndex, patch) => {
    if ((patch.customCol !== undefined || patch.customRow !== undefined) && settings.gridLayoutMode !== 'custom') {
      const inferred = inferCurrentSheetGrid(0);
      setSettings((s) => ({
        ...s,
        gridLayoutMode: 'custom',
        customCols: inferred.cols,
        customRows: inferred.rows,
      }));
    }
    setBatches((prev) =>
      prev.map((b) => {
        if (b.id !== batchId) return b;
        const nextOv = { ...(b.copyOverrides || {}) };
        const existing = nextOv[copyIndex] || {};
        nextOv[copyIndex] = {
          ...existing,
          ...patch,
          productPatch: patch.productPatch
            ? { ...(existing.productPatch || {}), ...patch.productPatch }
            : existing.productPatch,
        };
        return { ...b, copyOverrides: nextOv };
      })
    );
  };

  const resetCopyOverride = (batchId, copyIndex) => {
    setBatches((prev) =>
      prev.map((b) => {
        if (b.id !== batchId) return b;
        const nextOv = { ...(b.copyOverrides || {}) };
        delete nextOv[copyIndex];
        return { ...b, copyOverrides: nextOv };
      })
    );
  };

  const handleSelectPaperPreset = (presetId) => {
    const savedMatch = savedPaperSizes.find((p) => p.id === presetId);
    if (savedMatch) {
      setPaperPresetName(savedMatch.name);
      setSettings((s) => ({
        ...s,
        paperPresetId: savedMatch.id,
        customPaperWidth: savedMatch.width,
        customPaperHeight: savedMatch.height,
        customPaperUnit: savedMatch.unit,
      }));
      return;
    }
    const std = SHEET_PAPER_PRESETS.find((p) => p.id === presetId);
    if (std) {
      setSettings((s) => ({
        ...s,
        paperPresetId: std.id,
        ...(std.id !== 'custom'
          ? {
              customPaperWidth: std.width,
              customPaperHeight: std.height,
              customPaperUnit: std.unit,
            }
          : {}),
      }));
    }
  };

  const handleSaveCustomPaperSize = () => {
    if (!setSavedPaperSizes) return;
    const w = Math.max(0.5, Number(settings.customPaperWidth) || 1);
    const h = Math.max(0.5, Number(settings.customPaperHeight) || 1);
    const unit = settings.customPaperUnit || 'in';
    const cleanName = paperPresetName.trim() || `Paper (${w}×${h} ${unit})`;
    const activeSaved = savedPaperSizes.find((p) => p.id === settings.paperPresetId);
    const targetId = activeSaved ? activeSaved.id : `paper-${Date.now()}`;
    const entry = {
      id: targetId,
      name: cleanName,
      width: w,
      height: h,
      unit,
    };
    setSavedPaperSizes((prev) => {
      const exists = prev.some((p) => p.id === targetId);
      if (exists) return prev.map((p) => (p.id === targetId ? entry : p));
      return [entry, ...prev];
    });
    setSettings((s) => ({ ...s, paperPresetId: targetId }));
    setPaperPresetName(cleanName);
    showToast(activeSaved ? `Updated paper "${cleanName}"` : `Saved paper "${cleanName}"`);
  };

  const handleDeleteSavedPaper = (paperId) => {
    if (!setSavedPaperSizes) return;
    setSavedPaperSizes((prev) => prev.filter((p) => p.id !== paperId));
    if (settings.paperPresetId === paperId) {
      setSettings((s) => ({ ...s, paperPresetId: 'custom' }));
      setPaperPresetName('');
    }
    showToast('Deleted saved paper size');
  };

  const handleDownloadSheetPng = async () => {
    if (packResult.placements.length === 0) {
      showToast('Add at least one item to the sheet first');
      return;
    }
    setExporting(true);
    try {
      const renderedPages = await exportAllPrintSheetPagesPng(packResult, settings);
      if (!renderedPages || renderedPages.length === 0) {
        throw new Error('PNG generation failed');
      }
      for (let i = 0; i < renderedPages.length; i++) {
        const pg = renderedPages[i];
        const fileName =
          renderedPages.length === 1
            ? `print-sheet-${pg.pageWIn}x${pg.pageHIn}in-${pg.orientation}.png`
            : `print-sheet-${pg.pageWIn}x${pg.pageHIn}in-sheet-${i + 1}-of-${renderedPages.length}.png`;
        await saveBlobFile(pg.blob, fileName, 'image/png');
      }
      showToast(
        renderedPages.length === 1
          ? `Downloaded ${paperInfo.name} sheet PNG`
          : `Downloaded ${renderedPages.length} sheet PNGs`
      );
    } catch (err) {
      console.error(err);
      showToast('Failed to export sheet PNG');
    } finally {
      setExporting(false);
    }
  };

  const handleSaveSheetPdf = async () => {
    if (packResult.placements.length === 0) {
      showToast('Add at least one item to the sheet first');
      return;
    }
    setExportingPdf(true);
    try {
      await exportPrintSheetPdf(packResult, settings);
      const count = packResult.pages?.length || 1;
      showToast(
        count > 1
          ? `Saved ${count} sheets (${paperInfo.name}) as PDF`
          : `Saved ${paperInfo.name} sheet as PDF`
      );
    } catch (err) {
      console.error(err);
      showToast('Failed to export sheet PDF');
    } finally {
      setExportingPdf(false);
    }
  };

  // Preview screen dimensions helper for any paper size & orientation
  const getPagePreviewMetrics = (pageWInOverride, pageHInOverride) => {
    const wIn =
      pageWInOverride ||
      (resolvedOrientation === 'landscape' ? paperInfo.baseHIn : paperInfo.baseWIn);
    const hIn =
      pageHInOverride ||
      (resolvedOrientation === 'landscape' ? paperInfo.baseWIn : paperInfo.baseHIn);
    const maxStageW = viewportW <= 768 ? Math.max(240, Math.min(680, viewportW - 56)) : 680;
    const maxStageH = viewportW <= 768 ? 460 : 700;
    const scalePxPerIn = Math.min(maxStageW / wIn, maxStageH / hIn);
    return {
      wIn,
      hIn,
      pxPerIn: scalePxPerIn,
      pxW: Math.round(wIn * scalePxPerIn),
      pxH: Math.round(hIn * scalePxPerIn),
    };
  };

  const pages = packResult.pages || [];
  const showNextReadySheet = pages.length > 0 && fitInfo.lastPageIsFull && fitInfo.singleSheetMax > 0;
  const visibleSheetCount = pages.length === 0 ? 1 : pages.length + (showNextReadySheet ? 1 : 0);
  const setupMetrics = getPagePreviewMetrics(resolvedPageWIn, resolvedPageHIn);
  const previewWIn = setupMetrics.wIn;
  const previewHIn = setupMetrics.hIn;
  const totalPlaced = packResult.placements.length;
  const selectedPlaced = packResult.placements.find((p) => p.uid === selectedSlotUid) || null;
  const selectedBatchObj = selectedPlaced
    ? batches.find((b) => b.id === selectedPlaced.batchId) || null
    : null;
  const isCustomPaperActive =
    settings.paperPresetId === 'custom' ||
    savedPaperSizes.some((p) => p.id === settings.paperPresetId);

  return (
    <>
      <main className="workspace no-print">
        {/* Left Column: Add Item + Sheet Queue + Sheet Settings */}
        <section className="controls-column">
          {/* 1. Select Saved Design & Product Entry */}
          <div className={`panel mobile-panel ${mobileSheetTab === 'add' ? 'mobile-active' : ''}`}>
            <div className="panel-header">
              <h2 className="panel-title">
                <Plus size={16} color="#2563EB" /> Add Design to Print Sheet
              </h2>
              <span className="panel-badge">
                {candidateInches.wIn.toFixed(2)} × {candidateInches.hIn.toFixed(2)} in
              </span>
            </div>

            {/* Select Saved Design */}
            <div className="field">
              <label className="field-label" htmlFor="sheet-saved-design">
                <span>Select Saved Design</span>
                <span className="field-hint">
                  {candidateDesign.width}×{candidateDesign.height} {candidateDesign.unit}
                </span>
              </label>
              <select
                id="sheet-saved-design"
                className="select"
                value={selectedDesignId}
                onChange={(e) => setSelectedDesignId(e.target.value)}
              >
                {designChoices.map((dc) => (
                  <option key={dc.id} value={dc.id}>
                    {dc.isSaved ? `★ ${dc.name}` : dc.name} ({dc.design.width}×{dc.design.height}{' '}
                    {dc.design.unit})
                  </option>
                ))}
              </select>
              <div
                style={{
                  marginTop: 8,
                  padding: 8,
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 10,
                  display: 'flex',
                  justifyContent: 'center',
                  alignItems: 'center',
                  overflow: 'hidden',
                }}
              >
                <ProductCardPreview
                  product={{
                    ...DEFAULT_PRODUCT,
                    ...currentProduct,
                    ...draft,
                    article: draft.article || currentProduct?.article || 'ART-01',
                    colourName: draft.colourName || currentProduct?.colourName || 'White',
                    mrp: draft.mrp || currentProduct?.mrp || '599',
                    brandTitle: draft.brandTitle || currentProduct?.brandTitle || '',
                    photo: draft.photo || currentProduct?.photo || '',
                  }}
                  design={candidateDesign}
                  maxPreviewWidth={240}
                  maxPreviewHeight={112}
                />
              </div>
              {savedDesigns.length === 0 && (
                <div className="field-hint" style={{ marginTop: 4 }}>
                  Tip: Save custom designs in Single Card / Label to pick multiple saved sizes here.
                </div>
              )}
            </div>

            {/* Upload Photo */}
            <div className="field">
              <div className="field-label">
                <span>Product Photo</span>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  {setAutoFitPhoto && (
                    <label
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        fontSize: 11,
                        fontWeight: 600,
                        color: '#1E40AF',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={autoFitPhoto}
                        onChange={(e) => setAutoFitPhoto(e.target.checked)}
                      />
                      Auto Fit
                    </label>
                  )}
                  {setAutoRemoveBg && (
                    <label
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        fontSize: 11,
                        fontWeight: 600,
                        color: '#1E40AF',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={autoRemoveBg}
                        onChange={(e) => setAutoRemoveBg(e.target.checked)}
                      />
                      Auto BG
                    </label>
                  )}
                  {draft.photo && (
                    <button
                      type="button"
                      className="chip-btn"
                      onClick={async () => {
                        const cleaned = await removeBackgroundFromDataUrl(draft.photo);
                        setDraft((d) => ({ ...d, photo: cleaned }));
                        showToast(
                          cleaned !== draft.photo ? 'Background removed' : 'Background already clean'
                        );
                      }}
                    >
                      Remove BG
                    </button>
                  )}
                  {currentProduct?.photo && (
                    <button
                      type="button"
                      className="chip-btn"
                      onClick={() =>
                        setDraft((d) => ({
                          ...d,
                          photo: currentProduct.photo,
                          photoFit: currentProduct.photoFit || 'contain',
                          photoZoom: currentProduct.photoZoom || 1,
                          photoRotate: currentProduct.photoRotate || 0,
                        }))
                      }
                    >
                      Use Studio Photo
                    </button>
                  )}
                </div>
              </div>
              <div
                className={`dropzone ${dragging ? 'dragging' : ''}`}
                style={{ padding: 10 }}
                onClick={() => photoInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) handlePhotoUpload(f);
                }}
              >
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handlePhotoUpload(f);
                    e.target.value = '';
                  }}
                />
                <div className="dropzone-preview-row">
                  {draft.photo ? (
                    <img
                      src={draft.photo}
                      alt="Item"
                      className="dropzone-thumb"
                      style={{ width: 46, height: 46 }}
                    />
                  ) : (
                    <ImagePlus size={24} color="#2563EB" />
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="dropzone-title" style={{ fontSize: 12 }}>
                      {draft.photo ? 'Photo selected' : 'Upload Product Photo'}
                    </div>
                    <div className="dropzone-sub">Click or drop image</div>
                  </div>
                  <span className="btn btn-sm">
                    <Upload size={12} /> Browse
                  </span>
                </div>
              </div>

              <div className="catalog-picker-box">
                <div className="field-label" style={{ marginBottom: 0 }}>
                  <span>Saved Catalog</span>
                  <span className="field-hint">{catalog?.length || 0} products</span>
                </div>
                <button
                  type="button"
                  id="open-catalog-picker-btn"
                  className="btn btn-soft"
                  style={{ width: '100%', justifyContent: 'center' }}
                  onClick={() => setCatalogModalOpen(true)}
                >
                  <Layers size={14} /> Select from Catalog (Multi-Select)
                </button>
                {selectedCatalogId && draft.article && (
                  <div className="field-hint">
                    Form filled from catalog: <strong>{draft.article}</strong>
                  </div>
                )}
              </div>
            </div>

            {/* Required Fields: Art Number, Col, MRP, Manufactured By, Date of Mfg */}
            <div className="grid-2 field">
              <div>
                <label className="field-label" htmlFor="sheet-art-no">
                  Art Number
                </label>
                <input
                  id="sheet-art-no"
                  className="input"
                  placeholder="Enter article number"
                  value={draft.article}
                  onChange={(e) => setDraft((d) => ({ ...d, article: e.target.value }))}
                />
              </div>
              <div>
                <label className="field-label" htmlFor="sheet-col">
                  Col (Colour)
                </label>
                <input
                  id="sheet-col"
                  className="input"
                  placeholder="Enter colour"
                  value={draft.colourName}
                  onChange={(e) => setDraft((d) => ({ ...d, colourName: e.target.value }))}
                />
              </div>
            </div>

            <div className="grid-2 field">
              <div>
                <label className="field-label" htmlFor="sheet-mrp">
                  MRP ({draft.currency})
                </label>
                <input
                  id="sheet-mrp"
                  className="input"
                  placeholder="Enter MRP"
                  value={draft.mrp}
                  onChange={(e) => setDraft((d) => ({ ...d, mrp: e.target.value }))}
                />
              </div>
              <div>
                <label className="field-label" htmlFor="sheet-mfg-by">
                  Manufactured By
                </label>
                <input
                  id="sheet-mfg-by"
                  className="input"
                  placeholder="SB"
                  value={draft.manufacturer}
                  onChange={(e) => setDraft((d) => ({ ...d, manufacturer: e.target.value }))}
                />
              </div>
            </div>

            <div className="field">
              <MfgDateField
                id="sheet-mfg-date"
                value={draft.mfgDate}
                onChange={(val) => setDraft((d) => ({ ...d, mfgDate: val }))}
              />
            </div>

            {/* No. of Copies (fills active sheet & overflows automatically onto new sheets) */}
            <div
              className="field"
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: fitInfo.singleSheetMax > 0 ? '#EFF6FF' : '#FEF2F2',
                border: `1px solid ${fitInfo.singleSheetMax > 0 ? '#BFDBFE' : '#FECACA'}`,
              }}
            >
              <div className="field-label">
                <span style={{ color: '#0F172A' }}>No. of Copies</span>
                <span
                  className="field-hint"
                  style={{
                    color: fitInfo.singleSheetMax > 0 ? '#1D4ED8' : '#DC2626',
                    fontWeight: 700,
                  }}
                >
                  {fitInfo.singleSheetMax === 0
                    ? `Design larger than ${paperInfo.name} sheet`
                    : fitInfo.lastPageIsFull
                      ? `Sheet ${fitInfo.activePageNumber - 1} full · Fits Sheet ${fitInfo.activePageNumber}: ${fitInfo.maxCopies}`
                      : `Fits rest of Sheet ${fitInfo.activePageNumber}: ${fitInfo.maxCopies}`}
                </span>
              </div>

              <div className="inline-add">
                <CopiesStepper
                  inputId="sheet-copies-input"
                  value={copiesInput}
                  min={fitInfo.singleSheetMax > 0 ? 1 : 0}
                  max={500}
                  disabled={fitInfo.singleSheetMax === 0}
                  disableDecrease={fitInfo.singleSheetMax === 0 || copiesInput <= 1}
                  inputLabel="No. of Copies"
                  onChange={(val) => setCopiesInput(val)}
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={fitInfo.maxCopies === 0}
                  onClick={() => setCopiesInput(fitInfo.maxCopies)}
                >
                  Fill Sheet {fitInfo.activePageNumber} ({fitInfo.maxCopies})
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={fitInfo.singleSheetMax === 0 || copiesInput <= 0}
                  onClick={handleAddBatch}
                >
                  <Plus size={14} /> Add to Sheet
                </button>
              </div>

              {settings.orientationMode === 'auto' && (
                <div className="field-hint" style={{ marginTop: 6 }}>
                  Sheet capacity: {fitInfo.portraitMax} portrait / {fitInfo.landscapeMax} landscape (Using{' '}
                  {fitInfo.bestOrientation})
                </div>
              )}
              {fitInfo.singleSheetMax > 0 && copiesInput > fitInfo.maxCopies && (
                <div className="field-hint" style={{ marginTop: 4, color: '#1D4ED8', fontWeight: 600 }}>
                  Fills {fitInfo.maxCopies} on Sheet {fitInfo.activePageNumber} and overflows{' '}
                  {copiesInput - fitInfo.maxCopies} onto next sheet(s)
                </div>
              )}
            </div>
          </div>

          {/* 2. Items Placed on Sheet */}
          <div className={`panel mobile-panel ${mobileSheetTab === 'queue' ? 'mobile-active' : ''}`}>
            <div className="panel-header">
              <h2 className="panel-title">
                <Layers size={16} color="#2563EB" /> Sheet Items ({totalPlaced} labels)
              </h2>
              {batches.length > 0 && (
                <button
                  type="button"
                  className="btn btn-sm btn-danger-ghost"
                  onClick={() => {
                    setBatches([]);
                    setSelectedSlotUid(null);
                    setExpandedBatchId(null);
                    showToast(`Cleared ${paperInfo.name} sheet`);
                  }}
                >
                  <Trash2 size={13} /> Clear
                </button>
              )}
            </div>

            {batches.length === 0 ? (
              <div className="field-hint">
                No items added yet. Select a saved design, fill in details, and click{' '}
                <strong>Add to Sheet</strong>.
              </div>
            ) : (
              <>
                {hasOutdatedBatchLayouts && (
                  <div className="sheet-sync-banner">
                    <span>Sheet items use an earlier design layout.</span>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={handleApplyDesignToAllBatches}
                    >
                      <RefreshCw size={12} /> Update All Labels
                    </button>
                  </div>
                )}
                <div className="sheet-items-list">
                {batches.map((b) => {
                  const isExpanded = expandedBatchId === b.id;
                  const batchOvCount = Object.keys(b.copyOverrides || {}).length;
                  const batchPlacements = packResult.placements.filter((p) => p.batchId === b.id);
                  const visibleCopyCount = Math.min(b.copies, 48);
                  return (
                    <div key={b.id} className="sheet-item-card">
                      <div className="sheet-item-row">
                        <img
                          src={b.productData.photo}
                          alt={b.productData.article}
                          className="sheet-item-thumb"
                        />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div
                            style={{
                              fontSize: 12,
                              fontWeight: 700,
                              color: '#0F172A',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {b.productData.article} • {b.productData.colourName} •{' '}
                            {b.productData.currency || '₹'}
                            {b.productData.mrp}
                          </div>
                          <div style={{ fontSize: 11, color: '#64748B' }}>
                            {b.designName} ({b.designSnapshot.width}×{b.designSnapshot.height}{' '}
                            {b.designSnapshot.unit})
                            {(b.startCol || b.startRow || batchOvCount > 0) && (
                              <span style={{ color: '#2563EB', fontWeight: 600 }}>
                                {' '}
                                • C{b.startCol || 1}·R{b.startRow || 1}
                                {batchOvCount > 0 ? ` • ${batchOvCount} custom` : ''}
                              </span>
                            )}
                          </div>
                        </div>

                        <CopiesStepper
                          value={b.copies}
                          min={1}
                          max={500}
                          onChange={(nextCopies) => handleSetBatchCopies(b.id, nextCopies)}
                          onDecrementBelowMin={() => handleSetBatchCopies(b.id, 0)}
                          inputLabel={`Copies for ${b.productData.article || 'label'}`}
                        />

                        <button
                          type="button"
                          className={`icon-btn ${isExpanded ? 'active' : ''}`}
                          title="Edit batch grid position, size, and per-label column/row"
                          onClick={() => setExpandedBatchId(isExpanded ? null : b.id)}
                        >
                          <PenLine size={13} />
                        </button>

                        <button
                          type="button"
                          className="icon-btn danger"
                          title="Remove batch"
                          onClick={() => {
                            if (expandedBatchId === b.id) setExpandedBatchId(null);
                            if (selectedPlaced?.batchId === b.id) setSelectedSlotUid(null);
                            setBatches((prev) => prev.filter((item) => item.id !== b.id));
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>

                      {isExpanded && (
                        <div className="batch-expand-panel">
                          <div className="batch-expand-grid">
                            <div>
                              <label className="mini-label">Start Col</label>
                              <NumericDraftInput
                                min={1}
                                max={20}
                                ariaLabel="Start Col"
                                className="input input-compact"
                                value={b.startCol || 1}
                                onChange={(val) => {
                                  if (settings.gridLayoutMode !== 'custom') {
                                    const inferred = inferCurrentSheetGrid(0);
                                    setSettings((s) => ({
                                      ...s,
                                      gridLayoutMode: 'custom',
                                      customCols: inferred.cols,
                                      customRows: inferred.rows,
                                    }));
                                  }
                                  updateBatchField(b.id, { startCol: val });
                                }}
                              />
                            </div>
                            <div>
                              <label className="mini-label">Start Row</label>
                              <NumericDraftInput
                                min={1}
                                max={30}
                                ariaLabel="Start Row"
                                className="input input-compact"
                                value={b.startRow || 1}
                                onChange={(val) => {
                                  if (settings.gridLayoutMode !== 'custom') {
                                    const inferred = inferCurrentSheetGrid(0);
                                    setSettings((s) => ({
                                      ...s,
                                      gridLayoutMode: 'custom',
                                      customCols: inferred.cols,
                                      customRows: inferred.rows,
                                    }));
                                  }
                                  updateBatchField(b.id, { startRow: val });
                                }}
                              />
                            </div>
                            <div>
                              <label className="mini-label">Label W</label>
                              <NumericDraftInput
                                ariaLabel={`Label width for ${b.productData.article || 'batch'}`}
                                className="input input-compact"
                                allowDecimal
                                min={b.designSnapshot?.unit === 'px' ? 20 : 0.2}
                                max={5000}
                                value={b.designSnapshot?.width ?? 14}
                                onChange={(val) => updateBatchDesignSize(b.id, 'width', val)}
                              />
                            </div>
                            <div>
                              <label className="mini-label">Label H</label>
                              <NumericDraftInput
                                ariaLabel={`Label height for ${b.productData.article || 'batch'}`}
                                className="input input-compact"
                                allowDecimal
                                min={b.designSnapshot?.unit === 'px' ? 20 : 0.2}
                                max={5000}
                                value={b.designSnapshot?.height ?? 7}
                                onChange={(val) => updateBatchDesignSize(b.id, 'height', val)}
                              />
                            </div>
                            <div>
                              <label className="mini-label">Unit</label>
                              <select
                                className="select input-compact"
                                value={b.designSnapshot?.unit || 'cm'}
                                onChange={(e) =>
                                  updateBatchDesignSize(b.id, null, null, e.target.value)
                                }
                              >
                                <option value="cm">cm</option>
                                <option value="mm">mm</option>
                                <option value="in">in</option>
                              </select>
                            </div>
                          </div>

                          <div className="batch-copy-header">
                            <span>Per-Label Column / Row &amp; Text Overrides</span>
                            <button
                              type="button"
                              className="link-btn"
                              onClick={() => {
                                updateBatchField(b.id, {
                                  designName: activeDesignChoice?.name || 'Saved Design',
                                  designSnapshot: JSON.parse(JSON.stringify(candidateDesign)),
                                });
                                showToast(
                                  `Applied "${activeDesignChoice?.name || 'Selected Design'}" layout`
                                );
                              }}
                            >
                              Apply Selected Layout
                            </button>
                          </div>

                          <div className="batch-copy-list">
                            {Array.from({ length: visibleCopyCount }, (_, copyIndex) => {
                              const placedMatch = batchPlacements.find(
                                (p) => p.copyIndex === copyIndex
                              );
                              const ov = (b.copyOverrides || {})[copyIndex] || {};
                              const effectiveCol = ov.customCol ?? placedMatch?.col ?? 1;
                              const effectiveRow = ov.customRow ?? placedMatch?.row ?? 1;
                              const effArt =
                                ov.productPatch?.article ?? b.productData.article ?? '';
                              const effMrp = ov.productPatch?.mrp ?? b.productData.mrp ?? '';
                              const isRot = ov.rotated ?? placedMatch?.rotated ?? false;
                              const hasOverride =
                                ov.customCol !== undefined ||
                                ov.customRow !== undefined ||
                                ov.customPage !== undefined ||
                                ov.rotated !== undefined ||
                                Boolean(ov.productPatch);
                              return (
                                <div key={`${b.id}-copy-${copyIndex}`} className="batch-copy-row">
                                  <button
                                    type="button"
                                    className={`copy-index-pill ${
                                      placedMatch && selectedSlotUid === placedMatch.uid
                                        ? 'active'
                                        : ''
                                    }`}
                                    title="Select this label on the sheet"
                                    onClick={() => {
                                      if (placedMatch) setSelectedSlotUid(placedMatch.uid);
                                    }}
                                  >
                                    #{copyIndex + 1}
                                  </button>
                                  <label className="col-row-field" title="Column (1-20)">
                                    <span>C</span>
                                    <NumericDraftInput
                                      min={1}
                                      max={20}
                                      ariaLabel={`Column for copy ${copyIndex + 1}`}
                                      className="input input-compact"
                                      value={effectiveCol}
                                      onChange={(val) =>
                                        updateCopyOverride(b.id, copyIndex, { customCol: val })
                                      }
                                    />
                                  </label>
                                  <label className="col-row-field" title="Row (1-30)">
                                    <span>R</span>
                                    <NumericDraftInput
                                      min={1}
                                      max={30}
                                      ariaLabel={`Row for copy ${copyIndex + 1}`}
                                      className="input input-compact"
                                      value={effectiveRow}
                                      onChange={(val) =>
                                        updateCopyOverride(b.id, copyIndex, { customRow: val })
                                      }
                                    />
                                  </label>
                                  <input
                                    type="text"
                                    className="input input-compact"
                                    style={{ flex: 1, minWidth: 62 }}
                                    placeholder="Art No"
                                    value={effArt}
                                    onChange={(e) =>
                                      updateCopyOverride(b.id, copyIndex, {
                                        productPatch: { article: e.target.value },
                                      })
                                    }
                                  />
                                  <input
                                    type="text"
                                    className="input input-compact"
                                    style={{ width: 54 }}
                                    placeholder="MRP"
                                    value={effMrp}
                                    onChange={(e) =>
                                      updateCopyOverride(b.id, copyIndex, {
                                        productPatch: { mrp: e.target.value },
                                      })
                                    }
                                  />
                                  <button
                                    type="button"
                                    className={`icon-btn ${isRot ? 'active' : ''}`}
                                    title="Rotate this label 90°"
                                    onClick={() =>
                                      updateCopyOverride(b.id, copyIndex, { rotated: !isRot })
                                    }
                                  >
                                    <RotateCw size={12} />
                                  </button>
                                  {hasOverride && (
                                    <button
                                      type="button"
                                      className="icon-btn"
                                      title="Reset this label to batch defaults"
                                      onClick={() => resetCopyOverride(b.id, copyIndex)}
                                    >
                                      <X size={12} />
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                            {b.copies > 48 && (
                              <div className="field-hint" style={{ paddingTop: 4 }}>
                                Showing copies #1–#48. Click any placed label directly on the sheet
                                preview to edit copies #49–#{b.copies}.
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
                </div>
              </>
            )}
          </div>

          {/* 3. Multi-Size Paper, Custom Col/Row Grid & Page Settings */}
          <div className={`panel mobile-panel ${mobileSheetTab === 'queue' ? 'mobile-active' : ''}`}>
            <div className="panel-header">
              <h2 className="panel-title">
                <FileSpreadsheet size={16} color="#2563EB" /> Print Sheet Setup
              </h2>
              <span className="panel-badge">
                {previewWIn} × {previewHIn} in
              </span>
            </div>

            <div className="field">
              <div className="field-label">
                <span>Paper Size</span>
                {!isCustomPaperActive && (
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => setSettings((s) => ({ ...s, paperPresetId: 'custom' }))}
                  >
                    Customize / Save
                  </button>
                )}
              </div>
              <select
                className="select"
                value={settings.paperPresetId || '11.5x17.5'}
                onChange={(e) => handleSelectPaperPreset(e.target.value)}
              >
                <optgroup label="Standard &amp; Print Sheets">
                  {SHEET_PAPER_PRESETS.filter((p) => p.id !== 'custom').map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.width} × {p.height} {p.unit})
                    </option>
                  ))}
                </optgroup>
                {savedPaperSizes.length > 0 && (
                  <optgroup label="Saved Custom Papers">
                    {savedPaperSizes.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.width} × {p.height} {p.unit})
                      </option>
                    ))}
                  </optgroup>
                )}
                <option value="custom">Custom Paper Size…</option>
              </select>
            </div>

            {isCustomPaperActive && (
              <div className="custom-paper-box field">
                <div className="custom-paper-dims">
                  <div>
                    <label className="mini-label">Width</label>
                    <input
                      type="number"
                      min="0.5"
                      step="0.1"
                      className="input input-compact"
                      value={settings.customPaperWidth}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          customPaperWidth: Math.max(0.5, Number(e.target.value) || 1),
                        }))
                      }
                    />
                  </div>
                  <div>
                    <label className="mini-label">Height</label>
                    <input
                      type="number"
                      min="0.5"
                      step="0.1"
                      className="input input-compact"
                      value={settings.customPaperHeight}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          customPaperHeight: Math.max(0.5, Number(e.target.value) || 1),
                        }))
                      }
                    />
                  </div>
                  <div>
                    <label className="mini-label">Unit</label>
                    <select
                      className="select input-compact"
                      value={settings.customPaperUnit || 'in'}
                      onChange={(e) => {
                        const nextUnit = e.target.value;
                        setSettings((s) => {
                          const prevUnit = s.customPaperUnit || 'in';
                          return {
                            ...s,
                            customPaperUnit: nextUnit,
                            customPaperWidth: convertPaperUnit(
                              s.customPaperWidth,
                              prevUnit,
                              nextUnit
                            ),
                            customPaperHeight: convertPaperUnit(
                              s.customPaperHeight,
                              prevUnit,
                              nextUnit
                            ),
                          };
                        });
                      }}
                    >
                      <option value="in">in</option>
                      <option value="mm">mm</option>
                      <option value="cm">cm</option>
                    </select>
                  </div>
                </div>

                <div className="custom-paper-save-row">
                  <input
                    type="text"
                    className="input input-compact"
                    style={{ flex: 1, minWidth: 0 }}
                    placeholder="Paper preset name (e.g. 12×18 Art Card)"
                    value={paperPresetName}
                    onChange={(e) => setPaperPresetName(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-sm btn-soft"
                    onClick={handleSaveCustomPaperSize}
                  >
                    <BookmarkPlus size={13} />{' '}
                    {savedPaperSizes.some((p) => p.id === settings.paperPresetId)
                      ? 'Update'
                      : 'Save Size'}
                  </button>
                </div>
              </div>
            )}

            {savedPaperSizes.length > 0 && (
              <div className="saved-paper-list field">
                {savedPaperSizes.map((sp) => (
                  <div
                    key={sp.id}
                    className={`saved-paper-chip ${
                      settings.paperPresetId === sp.id ? 'active' : ''
                    }`}
                  >
                    <button
                      type="button"
                      className="saved-paper-load"
                      onClick={() => handleSelectPaperPreset(sp.id)}
                    >
                      {sp.name} ({sp.width}×{sp.height} {sp.unit})
                    </button>
                    <button
                      type="button"
                      className="saved-paper-del"
                      title={`Delete ${sp.name}`}
                      onClick={() => handleDeleteSavedPaper(sp.id)}
                    >
                      <X size={11} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="field">
              <div className="field-label">
                <span>Grid Arrangement (Col × Row)</span>
                <span className="field-hint">
                  {settings.gridLayoutMode === 'custom'
                    ? `${settings.customCols || 2} × ${settings.customRows || 6}`
                    : 'Auto Fit'}
                </span>
              </div>
              <div className="segmented-2">
                <button
                  type="button"
                  className={`seg-btn ${settings.gridLayoutMode !== 'custom' ? 'active' : ''}`}
                  onClick={() => setSettings((s) => ({ ...s, gridLayoutMode: 'auto' }))}
                >
                  Auto Fit
                </button>
                <button
                  type="button"
                  className={`seg-btn ${settings.gridLayoutMode === 'custom' ? 'active' : ''}`}
                  onClick={() => {
                    const inferred = batches.length > 0 ? inferCurrentSheetGrid(0) : null;
                    setSettings((s) => ({
                      ...s,
                      gridLayoutMode: 'custom',
                      customCols: s.customCols || inferred?.cols || 2,
                      customRows: s.customRows || inferred?.rows || 6,
                    }));
                  }}
                >
                  Custom Col × Row
                </button>
              </div>
            </div>

            {settings.gridLayoutMode === 'custom' && (
              <div className="custom-grid-controls field">
                <div className="grid-2">
                  <div>
                    <label className="mini-label">Columns</label>
                    <CopiesStepper
                      value={settings.customCols || 2}
                      min={1}
                      max={20}
                      onChange={(val) =>
                        setSettings((s) => ({
                          ...s,
                          customCols: Math.max(1, Math.min(20, val)),
                        }))
                      }
                      inputLabel="Grid columns"
                    />
                  </div>
                  <div>
                    <label className="mini-label">Rows</label>
                    <CopiesStepper
                      value={settings.customRows || 6}
                      min={1}
                      max={30}
                      onChange={(val) =>
                        setSettings((s) => ({
                          ...s,
                          customRows: Math.max(1, Math.min(30, val)),
                        }))
                      }
                      inputLabel="Grid rows"
                    />
                  </div>
                </div>
                <div className="field-hint" style={{ marginTop: 6 }}>
                  {Math.max(1, Number(settings.customCols) || 2) *
                    Math.max(1, Number(settings.customRows) || 6)}{' '}
                  slots/sheet • Tap any label on preview to assign its exact Col &amp; Row.
                </div>
              </div>
            )}

            <div className="field">
              <label className="field-label">Page Orientation</label>
              <div className="segmented-3">
                {[
                  { id: 'auto', label: 'Auto (Max Fit)' },
                  { id: 'portrait', label: 'Portrait' },
                  { id: 'landscape', label: 'Landscape' },
                ].map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    className={`seg-btn ${settings.orientationMode === o.id ? 'active' : ''}`}
                    onClick={() => setSettings((s) => ({ ...s, orientationMode: o.id }))}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid-2 field">
              <div>
                <div className="field-label">
                  <span>Page Margin</span>
                  <span className="field-hint">{settings.marginIn} in</span>
                </div>
                <div className="slider-row">
                  <input
                    type="range"
                    min="0"
                    max="0.5"
                    step="0.05"
                    value={settings.marginIn}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, marginIn: Number(e.target.value) }))
                    }
                  />
                </div>
              </div>
              <div>
                <div className="field-label">
                  <span>Gap Between Labels</span>
                  <span className="field-hint">{settings.gapIn} in</span>
                </div>
                <div className="slider-row">
                  <input
                    type="range"
                    min="0"
                    max="0.3"
                    step="0.02"
                    value={settings.gapIn}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, gapIn: Number(e.target.value) }))
                    }
                  />
                </div>
              </div>
            </div>

            <div className="field">
              <label className="toggle-row" style={{ cursor: 'pointer' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <RotateCw size={13} /> Allow 90° Label Rotation for Extra Fit
                </span>
                <input
                  type="checkbox"
                  checked={Boolean(settings.allowRotateLabel)}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, allowRotateLabel: e.target.checked }))
                  }
                />
              </label>
              <label className="toggle-row" style={{ cursor: 'pointer' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Scissors size={13} /> Dashed Cut Lines
                </span>
                <input
                  type="checkbox"
                  checked={Boolean(settings.showCutLines)}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, showCutLines: e.target.checked }))
                  }
                />
              </label>
            </div>
          </div>
        </section>

        {/* Right Stage: Live 11.5 x 17.5 in Print Sheet Preview */}
        <section className="stage-column">
          <div className={`stage-panel mobile-panel ${mobileSheetTab === 'sheets' ? 'mobile-active' : ''}`}>
            <div className="stage-toolbar">
              <div className="dim-badge">
                <Maximize2 size={14} color="#2563EB" />
                <span>
                  {pages.length > 1
                    ? `${pages.length} Sheets (${previewWIn} × ${previewHIn} in)`
                    : `Sheet: ${previewWIn} × ${previewHIn} in (${resolvedOrientation})`}
                </span>
                <span style={{ color: '#94A3B8' }}>•</span>
                <span style={{ color: '#64748B' }}>{totalPlaced} copies placed</span>
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {hasOutdatedBatchLayouts && (
                  <button
                    type="button"
                    className="btn btn-sm btn-soft"
                    onClick={handleApplyDesignToAllBatches}
                    title="Apply the currently selected Studio design to all labels on the sheet"
                  >
                    <RefreshCw size={13} /> Sync Studio Layout
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={totalPlaced === 0}
                  onClick={onPrintSheet}
                >
                  <Printer size={14} /> Print
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-soft"
                  disabled={totalPlaced === 0 || exportingPdf}
                  onClick={handleSaveSheetPdf}
                >
                  <FileDown size={14} /> {exportingPdf ? 'Saving PDF…' : 'Save as PDF'}
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={totalPlaced === 0 || exporting}
                  onClick={handleDownloadSheetPng}
                >
                  <Download size={14} />{' '}
                  {exporting
                    ? 'Exporting…'
                    : pages.length > 1
                      ? `Download ${pages.length} Sheet PNGs`
                      : 'Download Sheet PNG'}
                </button>
              </div>
            </div>

            {selectedPlaced && selectedBatchObj && (
              <div className="slot-inspector-bar">
                <div className="slot-inspector-top">
                  <div className="slot-inspector-title">
                    <PenLine size={13} color="#2563EB" />
                    <span>
                      Copy #{selectedPlaced.copyIndex + 1} •{' '}
                      {selectedPlaced.productData?.article || 'Untitled'}
                    </span>
                    <span className="panel-badge">
                      Sheet {selectedPlaced.pageIndex + 1} • Col {selectedPlaced.col}, Row{' '}
                      {selectedPlaced.row}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        resetCopyOverride(selectedPlaced.batchId, selectedPlaced.copyIndex)
                      }
                    >
                      Reset Slot
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      title="Close label editor"
                      onClick={() => setSelectedSlotUid(null)}
                    >
                      <X size={13} />
                    </button>
                  </div>
                </div>

                <div className="slot-inspector-fields">
                  <label className="slot-mini-field">
                    <span>Col</span>
                    <NumericDraftInput
                      min={1}
                      max={20}
                      ariaLabel="Selected slot column"
                      className="input input-compact"
                      value={selectedPlaced.col || 1}
                      onChange={(val) =>
                        updateCopyOverride(selectedPlaced.batchId, selectedPlaced.copyIndex, {
                          customCol: val,
                        })
                      }
                    />
                  </label>
                  <label className="slot-mini-field">
                    <span>Row</span>
                    <NumericDraftInput
                      min={1}
                      max={30}
                      ariaLabel="Selected slot row"
                      className="input input-compact"
                      value={selectedPlaced.row || 1}
                      onChange={(val) =>
                        updateCopyOverride(selectedPlaced.batchId, selectedPlaced.copyIndex, {
                          customRow: val,
                        })
                      }
                    />
                  </label>
                  <label className="slot-mini-field">
                    <span>Sheet #</span>
                    <NumericDraftInput
                      min={1}
                      max={20}
                      ariaLabel="Selected slot sheet"
                      className="input input-compact"
                      value={(selectedPlaced.pageIndex ?? 0) + 1}
                      onChange={(val) =>
                        updateCopyOverride(selectedPlaced.batchId, selectedPlaced.copyIndex, {
                          customPage: Math.max(0, val - 1),
                        })
                      }
                    />
                  </label>
                  <label className="slot-mini-field slot-mini-wide">
                    <span>Art No.</span>
                    <input
                      type="text"
                      className="input input-compact"
                      value={selectedPlaced.productData?.article || ''}
                      onChange={(e) =>
                        updateCopyOverride(selectedPlaced.batchId, selectedPlaced.copyIndex, {
                          productPatch: { article: e.target.value },
                        })
                      }
                    />
                  </label>
                  <label className="slot-mini-field slot-mini-wide">
                    <span>Colour</span>
                    <input
                      type="text"
                      className="input input-compact"
                      value={selectedPlaced.productData?.colourName || ''}
                      onChange={(e) =>
                        updateCopyOverride(selectedPlaced.batchId, selectedPlaced.copyIndex, {
                          productPatch: { colourName: e.target.value },
                        })
                      }
                    />
                  </label>
                  <label className="slot-mini-field">
                    <span>MRP</span>
                    <input
                      type="text"
                      className="input input-compact"
                      value={selectedPlaced.productData?.mrp || ''}
                      onChange={(e) =>
                        updateCopyOverride(selectedPlaced.batchId, selectedPlaced.copyIndex, {
                          productPatch: { mrp: e.target.value },
                        })
                      }
                    />
                  </label>
                  <button
                    type="button"
                    className={`btn btn-sm ${selectedPlaced.rotated ? 'btn-soft' : ''}`}
                    style={{ alignSelf: 'flex-end' }}
                    onClick={() =>
                      updateCopyOverride(selectedPlaced.batchId, selectedPlaced.copyIndex, {
                        rotated: !selectedPlaced.rotated,
                      })
                    }
                  >
                    <RotateCw size={12} /> {selectedPlaced.rotated ? 'Rotated 90°' : 'Rotate 90°'}
                  </button>
                </div>
              </div>
            )}

            <div className="sheet-pages-viewport" onClick={() => setSelectedSlotUid(null)}>
              {pages.length === 0 ? (
                <div className="sheet-page-wrap">
                  <div className="sheet-page-label">
                    Sheet 1 • {paperInfo.name} ({setupMetrics.wIn} × {setupMetrics.hIn} in,{' '}
                    {resolvedOrientation})
                  </div>
                  <div
                    style={{
                      width: `${setupMetrics.pxW}px`,
                      height: `${setupMetrics.pxH}px`,
                      background: '#FFFFFF',
                      position: 'relative',
                      border: '1px solid #cbd5e1',
                      boxShadow: '0 18px 46px rgba(15, 23, 42, 0.16)',
                      flexShrink: 0,
                      overflow: 'hidden',
                    }}
                  >
                    {settings.marginIn > 0 && (
                      <div
                        style={{
                          position: 'absolute',
                          left: `${settings.marginIn * setupMetrics.pxPerIn}px`,
                          top: `${settings.marginIn * setupMetrics.pxPerIn}px`,
                          right: `${settings.marginIn * setupMetrics.pxPerIn}px`,
                          bottom: `${settings.marginIn * setupMetrics.pxPerIn}px`,
                          border: '1px dotted #E2E8F0',
                          pointerEvents: 'none',
                        }}
                      />
                    )}
                    <div
                      style={{
                        position: 'absolute',
                        inset: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        textAlign: 'center',
                        padding: 32,
                        color: '#64748B',
                      }}
                    >
                      <Grid size={36} color="#94A3B8" />
                      <h3 style={{ margin: '10px 0 6px', color: '#0F172A', fontSize: 16 }}>
                        {paperInfo.name} ({setupMetrics.wIn} × {setupMetrics.hIn} in) Sheet Ready
                      </h3>
                      <p style={{ margin: 0, fontSize: 13, maxWidth: 340, lineHeight: 1.5 }}>
                        Select a saved design and paper size (A1–A6, 11.5×17.5, or Custom), enter
                        Art Number, Col, MRP, choose copies ({fitInfo.maxCopies} fit per sheet), and
                        click <strong>Add to Sheet</strong>. Click any placed label to edit its
                        Column &amp; Row.
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  {pages.map((pg, idx) => {
                    const metrics = getPagePreviewMetrics(pg.pageWIn, pg.pageHIn);
                    const isLastPopulated = idx === pages.length - 1;
                    const sheetFullBadge =
                      !isLastPopulated || fitInfo.lastPageIsFull ? ' • Full' : '';
                    const gridBadge =
                      pg.gridCols && pg.gridRows ? ` • ${pg.gridCols}×${pg.gridRows} grid` : '';
                    return (
                      <div key={`sheet-page-${pg.pageIndex}`} className="sheet-page-wrap">
                        <div className="sheet-page-label">
                          Sheet {idx + 1} of {visibleSheetCount} • {pg.pageWIn} × {pg.pageHIn} in (
                          {pg.orientation}){gridBadge} • {pg.placements.length}{' '}
                          {pg.placements.length === 1 ? 'label' : 'labels'}
                          {sheetFullBadge}
                        </div>
                        <div
                          style={{
                            width: `${metrics.pxW}px`,
                            height: `${metrics.pxH}px`,
                            background: '#FFFFFF',
                            position: 'relative',
                            border: '1px solid #cbd5e1',
                            boxShadow: '0 18px 46px rgba(15, 23, 42, 0.16)',
                            flexShrink: 0,
                            overflow: 'hidden',
                          }}
                        >
                          {settings.marginIn > 0 && (
                            <div
                              style={{
                                position: 'absolute',
                                left: `${settings.marginIn * metrics.pxPerIn}px`,
                                top: `${settings.marginIn * metrics.pxPerIn}px`,
                                right: `${settings.marginIn * metrics.pxPerIn}px`,
                                bottom: `${settings.marginIn * metrics.pxPerIn}px`,
                                border: '1px dotted #E2E8F0',
                                pointerEvents: 'none',
                              }}
                            />
                          )}
                          {pg.placements.map((placed) => (
                            <PlacedSheetItem
                              key={placed.uid}
                              placed={placed}
                              pxPerIn={metrics.pxPerIn}
                              showCutLines={settings.showCutLines}
                              isSelected={selectedSlotUid === placed.uid}
                              onSelect={setSelectedSlotUid}
                            />
                          ))}
                        </div>
                      </div>
                    );
                  })}

                  {showNextReadySheet && (
                    <div key="sheet-next-ready" className="sheet-page-wrap">
                      <div className="sheet-page-label">
                        Sheet {pages.length + 1} of {visibleSheetCount} • Ready for next labels (up to{' '}
                        {fitInfo.singleSheetMax} fit)
                      </div>
                      <div
                        style={{
                          width: `${setupMetrics.pxW}px`,
                          height: `${setupMetrics.pxH}px`,
                          background: '#FFFFFF',
                          position: 'relative',
                          border: '2px dashed #93C5FD',
                          boxShadow: '0 12px 32px rgba(15, 23, 42, 0.08)',
                          flexShrink: 0,
                          overflow: 'hidden',
                        }}
                      >
                        {settings.marginIn > 0 && (
                          <div
                            style={{
                              position: 'absolute',
                              left: `${settings.marginIn * setupMetrics.pxPerIn}px`,
                              top: `${settings.marginIn * setupMetrics.pxPerIn}px`,
                              right: `${settings.marginIn * setupMetrics.pxPerIn}px`,
                              bottom: `${settings.marginIn * setupMetrics.pxPerIn}px`,
                              border: '1px dotted #E2E8F0',
                              pointerEvents: 'none',
                            }}
                          />
                        )}
                        <div
                          style={{
                            position: 'absolute',
                            inset: 0,
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            textAlign: 'center',
                            padding: 32,
                            color: '#475569',
                          }}
                        >
                          <Layers size={34} color="#2563EB" />
                          <h3 style={{ margin: '10px 0 6px', color: '#0F172A', fontSize: 16 }}>
                            Sheet {pages.length} Filled — Sheet {pages.length + 1} Ready
                          </h3>
                          <p style={{ margin: 0, fontSize: 13, maxWidth: 360, lineHeight: 1.5 }}>
                            Sheet {pages.length} is full for this design. Add another product or pick
                            from catalog to fill Sheet {pages.length + 1} (fits up to{' '}
                            {fitInfo.singleSheetMax} copies).
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Mobile / APK Bottom Navigation Bar for Sheet Mode */}
      <nav className="mobile-bottom-nav no-print" aria-label="Sheet Mobile Navigation">
        <button
          type="button"
          className={`mobile-nav-btn ${mobileSheetTab === 'add' ? 'active' : ''}`}
          onClick={() => setMobileSheetTab('add')}
        >
          <Plus size={18} />
          <span>Add Item</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${mobileSheetTab === 'queue' ? 'active' : ''}`}
          onClick={() => setMobileSheetTab('queue')}
        >
          <Layers size={18} />
          <span>Queue{batches.length > 0 ? ` (${batches.length})` : ''}</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${mobileSheetTab === 'sheets' ? 'active' : ''}`}
          onClick={() => setMobileSheetTab('sheets')}
        >
          <Grid size={18} />
          <span>Sheets ({visibleSheetCount})</span>
        </button>
      </nav>

      {/* Catalog Multi-Select Popup Modal */}
      <CatalogPickerModal
        isOpen={catalogModalOpen}
        onClose={() => setCatalogModalOpen(false)}
        catalog={catalog || []}
        maxRemainingCopies={fitInfo.maxCopies}
        singleSheetMax={fitInfo.singleSheetMax}
        activePageNumber={fitInfo.activePageNumber}
        lastPageIsFull={fitInfo.lastPageIsFull}
        designName={activeDesignChoice?.name || 'Current Studio Design'}
        onFillSingle={handleSelectCatalogItem}
        onAddMultiple={handleAddMultipleFromCatalog}
        showToast={showToast}
      />

      {/* Print-only exact 11.5 x 17.5 in pages */}
      <div className="print-only-sheet-pages">
        {pages.map((pg, idx) => (
          <div
            key={`print-page-${pg.pageIndex}`}
            style={{
              width: `${pg.pageWIn}in`,
              height: `${pg.pageHIn}in`,
              position: 'relative',
              background: '#FFFFFF',
              overflow: 'hidden',
              pageBreakAfter: idx < pages.length - 1 ? 'always' : 'auto',
              breakAfter: idx < pages.length - 1 ? 'page' : 'auto',
            }}
          >
            {pg.placements.map((placed) => (
              <PlacedSheetItem
                key={`print-${placed.uid}`}
                placed={placed}
                pxPerIn={96}
                showCutLines={settings.showCutLines}
                printMode
              />
            ))}
          </div>
        ))}
      </div>
    </>
  );
}
