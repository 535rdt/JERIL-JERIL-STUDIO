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
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { DEFAULT_DESIGN, DEFAULT_PRODUCT, toLogicalPixels } from '../constants';
import {
  SHEET_HEIGHT_IN,
  SHEET_WIDTH_IN,
  computeMaxRemainingCopies,
  exportPrintSheet11x17Png,
  getDesignSizeInches,
  packCommittedBatches,
} from '../sheetPacker';
import { exportPrintSheetPdf } from '../utils/pdfExport';
import { filterCatalogItems } from '../utils/catalogFilter';
import { BoxLabelInner } from './BoxLabelPreview';
import ProductCardPreview from './ProductCardPreview';
import MfgDateField from './MfgDateField';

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
    photo: currentProduct?.photo || DEFAULT_PRODUCT.photo,
    brandTitle: currentProduct?.brandTitle || 'KIARA',
    article: '',
    colourName: '',
    mrp: '',
    manufacturer: currentProduct?.manufacturer || 'SB',
    mfgDate: currentProduct?.mfgDate || 'AUG-2026',
    originText: currentProduct?.originText || 'MADE IN INDIA',
    sizes: currentProduct?.sizes || DEFAULT_PRODUCT.sizes,
    currency: currentProduct?.currency || '₹',
    mrpSlashDash: currentProduct?.mrpSlashDash ?? true,
    showQr: currentProduct?.showQr ?? true,
  }));

  const [copiesInput, setCopiesInput] = useState(1);
  const [dragging, setDragging] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [selectedCatalogId, setSelectedCatalogId] = useState('');
  const photoInputRef = useRef(null);

  const filteredCatalog = useMemo(
    () => filterCatalogItems(catalog, catalogSearch),
    [catalog, catalogSearch]
  );

  const handleSelectCatalogItem = (item) => {
    if (!item) {
      setSelectedCatalogId('');
      return;
    }
    setSelectedCatalogId(item.id);
    setDraft((d) => ({
      ...d,
      photo: item.photo || d.photo,
      secondaryPhoto: item.secondaryPhoto || '',
      brandTitle: item.brandTitle || d.brandTitle,
      article: item.article || '',
      colourName: item.colourName || '',
      mrp: item.mrp || '',
      manufacturer: item.manufacturer || d.manufacturer,
      mfgDate: item.mfgDate || d.mfgDate,
      originText: item.originText || d.originText,
      sizes: Array.isArray(item.sizes) ? [...item.sizes] : d.sizes,
      sizeMarks: item.sizeMarks ? { ...item.sizeMarks } : {},
      currency: item.currency || d.currency,
      mrpSlashDash: item.mrpSlashDash ?? d.mrpSlashDash,
      showQr: item.showQr ?? d.showQr,
      qrCustomText: item.qrCustomText || '',
      photoFit: item.photoFit || 'contain',
      photoZoom: item.photoZoom || 1,
      photoRotate: item.photoRotate || 0,
    }));
    showToast(`Filled from catalog: ${item.article}`);
  };

  const fitInfo = useMemo(
    () => computeMaxRemainingCopies(batches, candidateDesign, settings),
    [batches, candidateDesign, settings]
  );

  // Clamp copiesInput whenever max remaining copies shrinks
  useEffect(() => {
    if (fitInfo.maxCopies === 0) {
      setCopiesInput(0);
    } else if (copiesInput <= 0) {
      setCopiesInput(1);
    } else if (copiesInput > fitInfo.maxCopies) {
      setCopiesInput(fitInfo.maxCopies);
    }
  }, [fitInfo.maxCopies]);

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
    if (fitInfo.maxCopies <= 0) {
      showToast('No space left on 11.5 × 17.5 in sheet for this design');
      return;
    }
    const count = Math.min(fitInfo.maxCopies, Math.max(1, Number(copiesInput) || 1));
    const newBatch = {
      id: `batch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      designName: activeDesignChoice?.name || 'Saved Design',
      designSnapshot: JSON.parse(JSON.stringify(candidateDesign)),
      copies: count,
      productData: {
        ...draft,
        article: draft.article.trim() || 'ART-01',
        colourName: draft.colourName.trim() || 'STD',
        mrp: draft.mrp.trim() || '599',
      },
    };
    setBatches((prev) => [...prev, newBatch]);
    showToast(`Added ${count} ${count === 1 ? 'copy' : 'copies'} to 11.5×17.5" sheet`);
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
    if (delta > 0) {
      const otherBatches = batches.filter((b) => b.id !== batchId);
      const maxForBatch = computeMaxRemainingCopies(
        otherBatches,
        target.designSnapshot,
        settings
      ).maxCopies;
      if (nextCopies > maxForBatch) {
        showToast(`Maximum ${maxForBatch} copies of this design fit with other items`);
        return;
      }
    }
    setBatches((prev) =>
      prev.map((b) => (b.id === batchId ? { ...b, copies: nextCopies } : b))
    );
  };

  const handleDownloadSheetPng = async () => {
    if (packResult.placements.length === 0) {
      showToast('Add at least one item to the sheet first');
      return;
    }
    setExporting(true);
    try {
      const blob = await exportPrintSheet11x17Png(packResult, settings);
      if (!blob) throw new Error('PNG generation failed');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `print-sheet-11.5x17.5in-${packResult.orientation}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Downloaded 11.5×17.5" sheet PNG');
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
      showToast('Saved 11.5×17.5" sheet as PDF');
    } catch (err) {
      console.error(err);
      showToast('Failed to export sheet PDF');
    } finally {
      setExportingPdf(false);
    }
  };

  // Preview screen dimensions (fit inside max 680x720 px preserving exact 11.5:17.5 ratio)
  const previewWIn = resolvedOrientation === 'landscape' ? SHEET_HEIGHT_IN : SHEET_WIDTH_IN;
  const previewHIn = resolvedOrientation === 'landscape' ? SHEET_WIDTH_IN : SHEET_HEIGHT_IN;
  const pxPerIn = Math.min(680 / previewWIn, 700 / previewHIn);
  const previewPxW = Math.round(previewWIn * pxPerIn);
  const previewPxH = Math.round(previewHIn * pxPerIn);
  const totalPlaced = packResult.placements.length;

  return (
    <>
      <main className="workspace no-print">
        {/* Left Column: Add Item + Sheet Queue + Sheet Settings */}
        <section className="controls-column">
          {/* 1. Select Saved Design & Product Entry */}
          <div className="panel">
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

              {catalog && catalog.length > 0 && (
                <div className="catalog-picker-box">
                  <div className="field-label" style={{ marginBottom: 0 }}>
                    <span>Select from Catalog</span>
                    <span className="field-hint">
                      {filteredCatalog.length} of {catalog.length}
                    </span>
                  </div>

                  <div className="search-input-wrap">
                    <span className="search-input-icon">
                      <Search size={13} />
                    </span>
                    <input
                      id="sheet-catalog-search"
                      aria-label="Search catalog"
                      className="input input-compact search-input"
                      placeholder="Search by article, colour, brand, MRP..."
                      value={catalogSearch}
                      onChange={(e) => setCatalogSearch(e.target.value)}
                    />
                    {catalogSearch && (
                      <button
                        type="button"
                        className="search-clear-btn"
                        aria-label="Clear catalog search"
                        onClick={() => setCatalogSearch('')}
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>

                  <select
                    id="sheet-catalog-select"
                    aria-label="Select from Catalog"
                    className="select input-compact"
                    value={
                      filteredCatalog.some((c) => c.id === selectedCatalogId)
                        ? selectedCatalogId
                        : ''
                    }
                    onChange={(e) => {
                      const picked = catalog.find((c) => c.id === e.target.value);
                      handleSelectCatalogItem(picked);
                    }}
                  >
                    <option value="">
                      {filteredCatalog.length > 0
                        ? `— Choose product from catalog (${filteredCatalog.length}) —`
                        : '— No matching catalog items —'}
                    </option>
                    {filteredCatalog.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.article} • {c.colourName || 'STD'} • {c.currency || '₹'}
                        {c.mrp || '0'}
                      </option>
                    ))}
                  </select>

                  {filteredCatalog.length === 0 ? (
                    <div className="field-hint">No catalog items match &quot;{catalogSearch}&quot;.</div>
                  ) : (
                    <div className="catalog-chips-scroll">
                      {filteredCatalog.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          className={`chip-btn ${selectedCatalogId === c.id ? 'active' : ''}`}
                          onClick={() => handleSelectCatalogItem(c)}
                        >
                          Fill: {c.article}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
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
                  placeholder="e.g. BBF-10"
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
                  placeholder="e.g. PRINT"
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
                  placeholder="e.g. 599"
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
                  placeholder="e.g. SB"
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

            {/* No. of Copies (capped by remaining fit on 11.5x17.5 in page) */}
            <div
              className="field"
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: fitInfo.maxCopies > 0 ? '#EFF6FF' : '#FEF2F2',
                border: `1px solid ${fitInfo.maxCopies > 0 ? '#BFDBFE' : '#FECACA'}`,
              }}
            >
              <div className="field-label">
                <span style={{ color: '#0F172A' }}>No. of Copies</span>
                <span
                  className="field-hint"
                  style={{
                    color: fitInfo.maxCopies > 0 ? '#1D4ED8' : '#DC2626',
                    fontWeight: 700,
                  }}
                >
                  Max fit in rest of page: {fitInfo.maxCopies}
                </span>
              </div>

              <div className="inline-add">
                <input
                  id="sheet-copies-input"
                  type="number"
                  min={fitInfo.maxCopies > 0 ? 1 : 0}
                  max={fitInfo.maxCopies}
                  disabled={fitInfo.maxCopies === 0}
                  className="input"
                  value={copiesInput}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isNaN(val)) {
                      setCopiesInput(1);
                    } else {
                      setCopiesInput(Math.max(0, Math.min(fitInfo.maxCopies, Math.floor(val))));
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={fitInfo.maxCopies === 0}
                  onClick={() => setCopiesInput(fitInfo.maxCopies)}
                >
                  Max ({fitInfo.maxCopies})
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={fitInfo.maxCopies === 0 || copiesInput <= 0}
                  onClick={handleAddBatch}
                >
                  <Plus size={14} /> Add to Sheet
                </button>
              </div>

              {settings.orientationMode === 'auto' && (
                <div className="field-hint" style={{ marginTop: 6 }}>
                  Portrait fits {fitInfo.portraitMax} • Landscape fits {fitInfo.landscapeMax}
                  {fitInfo.maxCopies > 0 && ` (Using ${fitInfo.bestOrientation})`}
                </div>
              )}
            </div>
          </div>

          {/* 2. Items Placed on Sheet */}
          <div className="panel">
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
          <div className="panel">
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
          <div className="stage-panel">
            <div className="stage-toolbar">
              <div className="dim-badge">
                <Maximize2 size={14} color="#2563EB" />
                <span>
                  Sheet: {previewWIn} × {previewHIn} in ({resolvedOrientation})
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
                  <Download size={14} /> {exporting ? 'Exporting…' : 'Download 11.5×17.5 PNG'}
                </button>
              </div>
            </div>

            <div className="sheet-pages-viewport">
              <div
                style={{
                  width: `${previewPxW}px`,
                  height: `${previewPxH}px`,
                  background: '#FFFFFF',
                  position: 'relative',
                  border: '1px solid #cbd5e1',
                  boxShadow: '0 18px 46px rgba(15, 23, 42, 0.16)',
                  flexShrink: 0,
                  overflow: 'hidden',
                }}
              >
                {/* Printable margin guide */}
                {settings.marginIn > 0 && (
                  <div
                    style={{
                      position: 'absolute',
                      left: `${settings.marginIn * pxPerIn}px`,
                      top: `${settings.marginIn * pxPerIn}px`,
                      right: `${settings.marginIn * pxPerIn}px`,
                      bottom: `${settings.marginIn * pxPerIn}px`,
                      border: '1px dotted #E2E8F0',
                      pointerEvents: 'none',
                    }}
                  />
                )}

                {totalPlaced === 0 ? (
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
                      By &amp; Date of Mfg, choose copies (up to {fitInfo.maxCopies} fit), and
                      click <strong>Add to Sheet</strong>.
                    </p>
                  </div>
                ) : (
                  packResult.placements.map((placed) => (
                    <PlacedSheetItem
                      key={placed.uid}
                      placed={placed}
                      pxPerIn={pxPerIn}
                      showCutLines={settings.showCutLines}
                    />
                  ))
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Print-only exact 11.5 x 17.5 in page */}
      <div className="print-only-sheet-pages">
        <div
          style={{
            width: `${packResult.pageWIn}in`,
            height: `${packResult.pageHIn}in`,
            position: 'relative',
            background: '#FFFFFF',
            overflow: 'hidden',
          }}
        >
          {packResult.placements.map((placed) => (
            <PlacedSheetItem
              key={`print-${placed.uid}`}
              placed={placed}
              pxPerIn={96}
              showCutLines={settings.showCutLines}
              printMode
            />
          ))}
        </div>
      </div>
    </>
  );
}
