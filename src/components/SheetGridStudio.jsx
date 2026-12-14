import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  FileDown,
  FileSpreadsheet,
  Grid,
  ImagePlus,
  Layers,
  Maximize2,
  Plus,
  Printer,
  RotateCw,
  Scissors,
  Trash2,
  Upload,
} from 'lucide-react';
import { DEFAULT_DESIGN, DEFAULT_PRODUCT, DEFAULT_PRODUCT_SIZES, getCurrentMfgDate, toLogicalPixels } from '../constants';
import {
  SHEET_HEIGHT_IN,
  SHEET_WIDTH_IN,
  computeMaxRemainingCopies,
  exportAllPrintSheetPagesPng,
  getDesignSizeInches,
  packCommittedBatches,
} from '../sheetPacker';
import { exportPrintSheetPdf } from '../utils/pdfExport';
import { saveBlobFile } from '../utils/androidBridge';
import { BoxLabelInner } from './BoxLabelPreview';
import ProductCardPreview from './ProductCardPreview';
import MfgDateField from './MfgDateField';
import CatalogPickerModal from './CatalogPickerModal';

function mapCatalogItemToProductData(item, base) {
  return {
    ...base,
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

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function PlacedSheetItem({ placed, pxPerIn, showCutLines, printMode }) {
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
      style={{
        position: 'absolute',
        left: boxLeft,
        top: boxTop,
        width: boxW,
        height: boxH,
        overflow: 'hidden',
        outline: showCutLines ? '1px dashed #94A3B8' : 'none',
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
    </div>
  );
}

export default function SheetGridStudio({
  batches,
  setBatches,
  settings,
  setSettings,
  savedDesigns,
  currentDesign,
  currentProduct,
  catalog,
  onPrintSheet,
  onOrientationResolved,
  showToast,
}) {
  const designChoices = useMemo(() => {
    const list = (savedDesigns || []).map((sd) => ({
      id: sd.id,
      name: sd.name,
      isSaved: true,
      design: { ...DEFAULT_DESIGN, ...sd.design },
    }));
    list.push({
      id: '__current__',
      name: `Current Studio Design`,
      isSaved: false,
      design: { ...DEFAULT_DESIGN, ...currentDesign },
    });
    return list;
  }, [savedDesigns, currentDesign]);

  const [selectedDesignId, setSelectedDesignId] = useState(
    () => designChoices[0]?.id || '__current__'
  );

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

  const [draft, setDraft] = useState(() => ({
    photo: currentProduct?.photo || '',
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
      return;
    }
    setSelectedCatalogId(item.id);
    setDraft((d) => mapCatalogItemToProductData(item, d));
    showToast(`Filled from catalog: ${item.article}`);
  };

  const handleAddMultipleFromCatalog = (entries) => {
    if (!entries || entries.length === 0) return;
    if (fitInfo.singleSheetMax <= 0) {
      showToast('Selected design is larger than the 11.5 × 17.5 in sheet');
      return;
    }
    const newBatches = entries.map(({ item, copies }, i) => {
      const count = Math.max(1, Number(copies) || 1);
      const mapped = mapCatalogItemToProductData(item, draft);
      return {
        id: `batch-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
        designName: activeDesignChoice?.name || 'Saved Design',
        designSnapshot: JSON.parse(JSON.stringify(candidateDesign)),
        copies: count,
        productData: {
          ...mapped,
          article: mapped.article.trim(),
          colourName: mapped.colourName.trim(),
          mrp: mapped.mrp.trim(),
        },
      };
    });
    const totalAddedCopies = newBatches.reduce((sum, b) => sum + b.copies, 0);
    setBatches((prev) => [...prev, ...newBatches]);
    if (viewportW <= 768) {
      setMobileSheetTab('sheets');
    }
    showToast(
      `Added ${newBatches.length} catalog ${newBatches.length === 1 ? 'item' : 'items'} (${totalAddedCopies} ${totalAddedCopies === 1 ? 'copy' : 'copies'}) to sheets`
    );
  };

  const fitInfo = useMemo(
    () => computeMaxRemainingCopies(batches, candidateDesign, settings),
    [batches, candidateDesign, settings]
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
    () => packCommittedBatches(batches, settings),
    [batches, settings]
  );

  // Notify parent of resolved orientation (portrait vs landscape) for @page CSS
  const resolvedOrientation =
    batches.length > 0 ? packResult.orientation : fitInfo.bestOrientation;

  useEffect(() => {
    if (onOrientationResolved) {
      onOrientationResolved(resolvedOrientation);
    }
  }, [resolvedOrientation, onOrientationResolved]);

  const handlePhotoUpload = async (file) => {
    if (!file || !file.type.startsWith('image/')) {
      showToast('Please select a valid image file (PNG, JPG, WebP)');
      return;
    }
    const url = await readFileAsDataUrl(file);
    const nameBase = file.name.replace(/\.[^/.]+$/, '').replace(/[_]+/g, ' ').trim().toUpperCase();
    setDraft((prev) => ({
      ...prev,
      photo: url,
      article: prev.article || nameBase,
    }));
    showToast('Photo loaded for sheet item');
  };

  const handleAddBatch = () => {
    if (fitInfo.singleSheetMax <= 0) {
      showToast('Selected design is larger than the 11.5 × 17.5 in sheet');
      return;
    }
    const count = Math.min(500, Math.max(1, Number(copiesInput) || 1));
    const newBatch = {
      id: `batch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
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
    showToast(`Added ${count} ${count === 1 ? 'copy' : 'copies'} to 11.5×17.5" sheets`);
  };

  const handleUpdateBatchCopies = (batchId, delta) => {
    const idx = batches.findIndex((b) => b.id === batchId);
    if (idx < 0) return;
    const target = batches[idx];
    const nextCopies = target.copies + delta;
    if (nextCopies <= 0) {
      setBatches((prev) => prev.filter((b) => b.id !== batchId));
      return;
    }
    setBatches((prev) =>
      prev.map((b) => (b.id === batchId ? { ...b, copies: Math.min(500, nextCopies) } : b))
    );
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
            ? `print-sheet-11.5x17.5in-${pg.orientation}.png`
            : `print-sheet-11.5x17.5in-sheet-${i + 1}-of-${renderedPages.length}.png`;
        await saveBlobFile(pg.blob, fileName, 'image/png');
      }
      showToast(
        renderedPages.length === 1
          ? 'Downloaded 11.5×17.5" sheet PNG'
          : `Downloaded ${renderedPages.length} sheet PNGs (11.5×17.5")`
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
          ? `Saved ${count} sheets (11.5×17.5") as PDF`
          : 'Saved 11.5×17.5" sheet as PDF'
      );
    } catch (err) {
      console.error(err);
      showToast('Failed to export sheet PDF');
    } finally {
      setExportingPdf(false);
    }
  };

  // Preview screen dimensions helper for each 11.5:17.5 sheet
  const getPagePreviewMetrics = (orientation) => {
    const wIn = orientation === 'landscape' ? SHEET_HEIGHT_IN : SHEET_WIDTH_IN;
    const hIn = orientation === 'landscape' ? SHEET_WIDTH_IN : SHEET_HEIGHT_IN;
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
  const setupMetrics = getPagePreviewMetrics(resolvedOrientation);
  const previewWIn = setupMetrics.wIn;
  const previewHIn = setupMetrics.hIn;
  const totalPlaced = packResult.placements.length;

  return (
    <>
      <main className="workspace no-print">
        {/* Left Column: Add Item + Sheet Queue + Sheet Settings */}
        <section className="controls-column">
          {/* 1. Select Saved Design & Product Entry */}
          <div className={`panel mobile-panel ${mobileSheetTab === 'add' ? 'mobile-active' : ''}`}>
            <div className="panel-header">
              <h2 className="panel-title">
                <Plus size={16} color="#2563EB" /> Add Design to 11.5×17.5&quot; Sheet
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
                <div style={{ display: 'flex', gap: 6 }}>
                  {currentProduct?.photo && (
                    <button
                      type="button"
                      className="chip-btn"
                      onClick={() =>
                        setDraft((d) => ({ ...d, photo: currentProduct.photo }))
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
                    ? 'Design larger than 11.5×17.5" sheet'
                    : fitInfo.lastPageIsFull
                      ? `Sheet ${fitInfo.activePageNumber - 1} full · Fits Sheet ${fitInfo.activePageNumber}: ${fitInfo.maxCopies}`
                      : `Fits rest of Sheet ${fitInfo.activePageNumber}: ${fitInfo.maxCopies}`}
                </span>
              </div>

              <div className="inline-add">
                <input
                  id="sheet-copies-input"
                  type="number"
                  min={fitInfo.singleSheetMax > 0 ? 1 : 0}
                  max={500}
                  disabled={fitInfo.singleSheetMax === 0}
                  className="input"
                  value={copiesInput}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isNaN(val)) {
                      setCopiesInput(1);
                    } else {
                      setCopiesInput(Math.max(0, Math.min(500, Math.floor(val))));
                    }
                  }}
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
                    showToast('Cleared 11.5×17.5" sheet');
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
              <div className="sheet-items-list">
                {batches.map((b) => (
                  <div key={b.id} className="sheet-item-row">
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
                      </div>
                    </div>

                    <div className="text-size-stepper">
                      <button
                        type="button"
                        className="step-btn"
                        aria-label="Decrease copies"
                        onClick={() => handleUpdateBatchCopies(b.id, -1)}
                      >
                        −
                      </button>
                      <span
                        style={{
                          minWidth: 26,
                          textAlign: 'center',
                          fontSize: 12,
                          fontWeight: 700,
                        }}
                      >
                        {b.copies}
                      </span>
                      <button
                        type="button"
                        className="step-btn"
                        aria-label="Increase copies"
                        onClick={() => handleUpdateBatchCopies(b.id, 1)}
                      >
                        +
                      </button>
                    </div>

                    <button
                      type="button"
                      className="icon-btn danger"
                      title="Remove batch"
                      onClick={() =>
                        setBatches((prev) => prev.filter((item) => item.id !== b.id))
                      }
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 3. 11.5 x 17.5 in Page Settings */}
          <div className={`panel mobile-panel ${mobileSheetTab === 'queue' ? 'mobile-active' : ''}`}>
            <div className="panel-header">
              <h2 className="panel-title">
                <FileSpreadsheet size={16} color="#2563EB" /> 11.5 × 17.5 in Sheet Setup
              </h2>
              <span className="panel-badge">
                {previewWIn} × {previewHIn} in
              </span>
            </div>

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
                      : 'Download 11.5×17.5 PNG'}
                </button>
              </div>
            </div>

            <div className="sheet-pages-viewport">
              {pages.length === 0 ? (
                <div className="sheet-page-wrap">
                  <div className="sheet-page-label">
                    Sheet 1 • {setupMetrics.wIn} × {setupMetrics.hIn} in ({resolvedOrientation})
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
                        11.5 × 17.5 inch Print Sheet Ready
                      </h3>
                      <p style={{ margin: 0, fontSize: 13, maxWidth: 340, lineHeight: 1.5 }}>
                        Select a saved design on the left, enter Art Number, Col, MRP, Manufactured
                        By &amp; Date of Mfg, choose copies ({fitInfo.maxCopies} fit per sheet), and
                        click <strong>Add to Sheet</strong>. Extra labels continue automatically on new
                        sheets.
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  {pages.map((pg, idx) => {
                    const metrics = getPagePreviewMetrics(pg.orientation);
                    const isLastPopulated = idx === pages.length - 1;
                    const sheetFullBadge =
                      !isLastPopulated || fitInfo.lastPageIsFull ? ' • Full' : '';
                    return (
                      <div key={`sheet-page-${pg.pageIndex}`} className="sheet-page-wrap">
                        <div className="sheet-page-label">
                          Sheet {idx + 1} of {visibleSheetCount} • {pg.pageWIn} × {pg.pageHIn} in (
                          {pg.orientation}) • {pg.placements.length}{' '}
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
