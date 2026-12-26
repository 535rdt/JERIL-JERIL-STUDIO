import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, ImagePlus, Layers, Plus, Search, Trash2, X } from 'lucide-react';
import { createDefaultProduct } from '../constants';
import { filterCatalogItems } from '../utils/catalogFilter';
import { optimizeImageFileToDataUrl } from '../utils/appStorage';
import { prepareProductPhotoUrl } from '../utils/photoFit';
import MfgDateField from './MfgDateField';
import BrandInputWithDropdown from './BrandInputWithDropdown';

function makeDraftFromItem(item) {
  const defaults = createDefaultProduct();
  const sizes = Array.isArray(item.sizes) ? [...item.sizes] : [...defaults.sizes];
  return {
    ...defaults,
    ...item,
    manufacturer: item.manufacturer ?? defaults.manufacturer,
    mfgDate: item.mfgDate ?? defaults.mfgDate,
    originText: item.originText ?? defaults.originText,
    sizes,
    _sizesText: sizes.join(', '),
    sizeMarks: item.sizeMarks ? { ...item.sizeMarks } : {},
  };
}

function makeBlankRow(indexOffset = 0) {
  const base = createDefaultProduct();
  return {
    ...base,
    id: `prod-${Date.now()}-${indexOffset}-${Math.random().toString(36).slice(2, 6)}`,
    _sizesText: base.sizes.join(', '),
    updatedAt: Date.now(),
  };
}

export default function BatchEditCatalogModal({
  isOpen,
  onClose,
  catalog,
  initialMode = 'edit',
  autoRemoveBg = true,
  setAutoRemoveBg,
  autoFitPhoto = true,
  setAutoFitPhoto,
  savedBrands = [],
  onCommitBrand,
  onDeleteBrand,
  onSaveAll,
  onAddMultipleNew,
  showToast,
}) {
  const [modalMode, setModalMode] = useState(initialMode);
  const [rows, setRows] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const multiPhotoInputRef = useRef(null);
  const rowPhotoInputsRef = useRef({});

  const loadRowsForMode = (targetMode) => {
    setSearchQuery('');
    if (targetMode === 'new') {
      setRows([makeBlankRow(0)]);
    } else if (catalog.length > 0) {
      setRows(catalog.map((item) => makeDraftFromItem(item)));
    } else {
      setRows([makeBlankRow(0)]);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setModalMode(initialMode);
    loadRowsForMode(initialMode);
  }, [isOpen, initialMode, catalog]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const filteredRows = useMemo(
    () => filterCatalogItems(rows, searchQuery),
    [rows, searchQuery]
  );

  if (!isOpen) return null;

  const updateRow = (rowId, patch) => {
    setRows((prev) =>
      prev.map((row) =>
        row.id === rowId ? { ...row, ...patch, updatedAt: Date.now() } : row
      )
    );
  };

  const handleAddBlankRow = () => {
    setSearchQuery('');
    setRows((prev) => [makeBlankRow(prev.length), ...prev]);
  };

  const handleDuplicateRow = (row) => {
    const copy = {
      ...row,
      id: `prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      article: row.article ? `${row.article}-COPY` : '',
      updatedAt: Date.now(),
    };
    setRows((prev) => {
      const idx = prev.findIndex((r) => r.id === row.id);
      if (idx < 0) return [copy, ...prev];
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      return next;
    });
  };

  const handleRemoveRow = (rowId) => {
    setRows((prev) => prev.filter((r) => r.id !== rowId));
  };

  const handleRowPhotoUpload = async (rowId, file) => {
    if (!file || !file.type.startsWith('image/')) {
      showToast('Please select a valid image file (PNG, JPG, WebP)');
      return;
    }
    try {
      const origUrl = await optimizeImageFileToDataUrl(file);
      const { url } = await prepareProductPhotoUrl(origUrl, {
        removeBg: autoRemoveBg,
        autoFit: autoFitPhoto,
      });
      const nameBase = file.name.replace(/\.[^/.]+$/, '').replace(/[_]+/g, ' ').trim().toUpperCase();
      setRows((prev) =>
        prev.map((row) =>
          row.id === rowId
            ? {
                ...row,
                photo: url,
                article: row.article?.trim() ? row.article : nameBase,
                ...(autoFitPhoto ? { photoFit: 'contain' } : {}),
                photoZoom: 1,
                photoRotate: 0,
                updatedAt: Date.now(),
              }
            : row
        )
      );
    } catch {
      showToast('Failed to read image file');
    }
  };

  const handleMultiplePhotosUpload = async (fileList) => {
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) {
      showToast('No valid image files selected');
      return;
    }
    try {
      const created = await Promise.all(
        files.map(async (file, idx) => {
          const origUrl = await optimizeImageFileToDataUrl(file);
          const { url } = await prepareProductPhotoUrl(origUrl, {
            removeBg: autoRemoveBg,
            autoFit: autoFitPhoto,
          });
          const nameBase = file.name
            .replace(/\.[^/.]+$/, '')
            .replace(/[_]+/g, ' ')
            .trim()
            .toUpperCase();
          return {
            ...makeBlankRow(idx),
            photo: url,
            ...(autoFitPhoto ? { photoFit: 'contain' } : {}),
            article: nameBase,
          };
        })
      );
      setSearchQuery('');
      setRows((prev) => {
        const hasSingleEmpty =
          prev.length === 1 &&
          !prev[0].article?.trim() &&
          !prev[0].photo &&
          !prev[0].mrp?.trim();
        return hasSingleEmpty ? created : [...created, ...prev];
      });
      showToast(`Added ${created.length} product ${created.length === 1 ? 'label' : 'labels'}`);
    } catch {
      showToast('Failed to read one or more image files');
    }
  };

  const hasRowContent = (row) =>
    Boolean(
      row.article?.trim() ||
        row.photo ||
        row.mrp?.trim() ||
        row.colourName?.trim() ||
        row.brandTitle?.trim() ||
        row._sizesText?.trim()
    );

  const missingArticleCount = rows.filter(
    (row) => hasRowContent(row) && !row.article?.trim()
  ).length;
  const saveableRows = rows.filter((row) => row.article?.trim());

  const handleSwitchMode = (nextMode) => {
    if (nextMode === modalMode) return;
    setModalMode(nextMode);
    loadRowsForMode(nextMode);
  };

  const handleSave = () => {
    if (missingArticleCount > 0) {
      showToast('Enter Article No. for every label that has product details');
      return;
    }
    const cleaned = saveableRows.map(({ _sizesText, ...row }) => ({
      ...row,
      article: row.article.trim(),
      brandTitle: (row.brandTitle || '').trim(),
      colourName: (row.colourName || '').trim(),
      mrp: (row.mrp || '').trim(),
      manufacturer: (row.manufacturer || '').trim(),
      originText: (row.originText || '').trim(),
      sizes: (_sizesText || '')
        .split(/[,;/]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    }));

    if (modalMode === 'new') {
      if (cleaned.length === 0) {
        showToast('Enter Article No. on at least one new label before saving');
        return;
      }
      onAddMultipleNew(cleaned);
    } else {
      onSaveAll(cleaned);
    }
    onClose();
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="batch-edit-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="catalog-modal batch-edit-modal">
        <div className="catalog-modal-header">
          <div style={{ flex: 1, minWidth: 0 }}>
            <h3 id="batch-edit-modal-title" className="catalog-modal-title">
              <Layers size={18} color="#2563EB" />{' '}
              {modalMode === 'new'
                ? 'Add & Save Multiple New Labels'
                : 'Edit & Save Multiple Card Labels'}
            </h3>
            <div className="catalog-modal-subtitle">
              {modalMode === 'new'
                ? 'Upload multiple photos or add rows to create & save several new product labels into your catalog'
                : 'Edit multiple saved cards at once, duplicate rows, or upload photos'}
            </div>
            <div className="segmented-2" style={{ maxWidth: 340, marginTop: 10 }}>
              <button
                type="button"
                className={`seg-btn ${modalMode === 'new' ? 'active' : ''}`}
                onClick={() => handleSwitchMode('new')}
              >
                + Add New Batch
              </button>
              <button
                type="button"
                className={`seg-btn ${modalMode === 'edit' ? 'active' : ''}`}
                onClick={() => handleSwitchMode('edit')}
              >
                Edit Saved ({catalog.length})
              </button>
            </div>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close batch editor"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="catalog-modal-toolbar">
          <div className="search-input-wrap" style={{ flex: 1, minWidth: 200 }}>
            <span className="search-input-icon">
              <Search size={14} />
            </span>
            <input
              type="text"
              className="input search-input"
              aria-label="Filter labels in batch editor"
              placeholder="Search labels by article, brand, colour, MRP..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                type="button"
                className="search-clear-btn"
                aria-label="Clear filter"
                onClick={() => setSearchQuery('')}
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="catalog-modal-toolbar-actions">
            {setAutoFitPhoto && (
              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  fontSize: 12,
                  fontWeight: 600,
                  color: '#1E40AF',
                  cursor: 'pointer',
                  marginRight: 4,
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
                  gap: 5,
                  fontSize: 12,
                  fontWeight: 600,
                  color: '#1E40AF',
                  cursor: 'pointer',
                  marginRight: 4,
                }}
              >
                <input
                  type="checkbox"
                  checked={autoRemoveBg}
                  onChange={(e) => setAutoRemoveBg(e.target.checked)}
                />
                Auto Remove BG
              </label>
            )}
            <input
              ref={multiPhotoInputRef}
              type="file"
              accept="image/*"
              multiple
              style={{ display: 'none' }}
              onChange={(e) => {
                handleMultiplePhotosUpload(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              className="btn btn-sm btn-soft"
              onClick={() => multiPhotoInputRef.current?.click()}
            >
              <ImagePlus size={14} /> Upload Photos
            </button>
            <button type="button" className="btn btn-sm btn-primary" onClick={handleAddBlankRow}>
              <Plus size={14} /> Add Label Row
            </button>
          </div>
        </div>

        <div className="catalog-modal-body">
          {rows.length === 0 ? (
            <div className="catalog-modal-empty">
              All label rows were removed. Click <strong>Save All Changes (0)</strong> to clear your
              catalog, or click <strong>Add Label Row</strong> / <strong>Upload Photos</strong>.
            </div>
          ) : filteredRows.length === 0 ? (
            <div className="catalog-modal-empty">
              No labels match &quot;{searchQuery}&quot;.
            </div>
          ) : (
            <div className="batch-edit-list">
              {filteredRows.map((row) => (
                <div key={row.id} className="batch-edit-card">
                  <div className="batch-edit-photo-col">
                    <input
                      ref={(el) => {
                        rowPhotoInputsRef.current[row.id] = el;
                      }}
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        if (e.target.files?.[0]) {
                          handleRowPhotoUpload(row.id, e.target.files[0]);
                        }
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      className="batch-edit-photo-btn"
                      title="Upload or change photo"
                      onClick={() => rowPhotoInputsRef.current[row.id]?.click()}
                    >
                      {row.photo ? (
                        <img src={row.photo} alt={row.article || 'Product'} />
                      ) : (
                        <span>
                          <ImagePlus size={18} />
                          <small>Photo</small>
                        </span>
                      )}
                    </button>
                  </div>

                  <div className="batch-edit-fields">
                    <div className="batch-edit-grid">
                      <div>
                        <label className="field-label" htmlFor={`batch-art-${row.id}`}>
                          Article No. *
                        </label>
                        <input
                          id={`batch-art-${row.id}`}
                          className="input"
                          placeholder="e.g. BBF-10"
                          value={row.article || ''}
                          onChange={(e) => updateRow(row.id, { article: e.target.value })}
                        />
                      </div>

                      <div>
                        <label className="field-label" htmlFor={`batch-brand-${row.id}`}>
                          Brand
                        </label>
                        <BrandInputWithDropdown
                          id={`batch-brand-${row.id}`}
                          placeholder="e.g. KIARA"
                          value={row.brandTitle || ''}
                          savedBrands={savedBrands}
                          onChange={(val) => updateRow(row.id, { brandTitle: val })}
                          onCommitBrand={onCommitBrand}
                          onDeleteBrand={onDeleteBrand}
                        />
                      </div>

                      <div>
                        <label className="field-label" htmlFor={`batch-col-${row.id}`}>
                          Colour
                        </label>
                        <input
                          id={`batch-col-${row.id}`}
                          className="input"
                          placeholder="e.g. Jet Black"
                          value={row.colourName || ''}
                          onChange={(e) => updateRow(row.id, { colourName: e.target.value })}
                        />
                      </div>

                      <div>
                        <label className="field-label" htmlFor={`batch-mrp-${row.id}`}>
                          MRP ({row.currency || '₹'})
                        </label>
                        <input
                          id={`batch-mrp-${row.id}`}
                          className="input"
                          placeholder="e.g. 599"
                          value={row.mrp || ''}
                          onChange={(e) => updateRow(row.id, { mrp: e.target.value })}
                        />
                      </div>

                      <div>
                        <label className="field-label" htmlFor={`batch-mfg-${row.id}`}>
                          Mfg By
                        </label>
                        <input
                          id={`batch-mfg-${row.id}`}
                          className="input"
                          placeholder="SB"
                          value={row.manufacturer || ''}
                          onChange={(e) => updateRow(row.id, { manufacturer: e.target.value })}
                        />
                      </div>

                      <div>
                        <label className="field-label" htmlFor={`batch-origin-${row.id}`}>
                          Origin
                        </label>
                        <input
                          id={`batch-origin-${row.id}`}
                          className="input"
                          placeholder="MADE IN INDIA"
                          value={row.originText || ''}
                          onChange={(e) => updateRow(row.id, { originText: e.target.value })}
                        />
                      </div>
                    </div>

                    <div className="batch-edit-bottom-row">
                      <div className="batch-edit-date-wrap">
                        <MfgDateField
                          id={`batch-date-${row.id}`}
                          value={row.mfgDate || ''}
                          onChange={(val) => updateRow(row.id, { mfgDate: val })}
                        />
                      </div>

                      <div className="batch-edit-date-wrap">
                        <label className="field-label" htmlFor={`batch-sizes-${row.id}`}>
                          Sizes (comma-separated)
                        </label>
                        <input
                          id={`batch-sizes-${row.id}`}
                          className="input"
                          placeholder="e.g. 6, 7, 8, 9, 10"
                          value={row._sizesText || ''}
                          onChange={(e) => updateRow(row.id, { _sizesText: e.target.value })}
                        />
                      </div>

                      <div className="batch-edit-row-actions">
                        <button
                          type="button"
                          className="btn btn-sm"
                          title="Duplicate row"
                          onClick={() => handleDuplicateRow(row)}
                        >
                          <Copy size={13} /> Duplicate
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger-ghost"
                          title="Remove row"
                          onClick={() => handleRemoveRow(row.id)}
                        >
                          <Trash2 size={13} /> Remove
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="catalog-modal-footer">
          <div className="catalog-modal-summary">
            <strong>{saveableRows.length}</strong>{' '}
            {saveableRows.length === 1 ? 'label' : 'labels'} ready to save
            {missingArticleCount > 0 && (
              <span style={{ color: '#DC2626', fontWeight: 600 }}>
                {' '}
                · {missingArticleCount} missing Article No.
              </span>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={handleSave}>
              <Check size={15} />{' '}
              {modalMode === 'new'
                ? `Save ${saveableRows.length} New ${saveableRows.length === 1 ? 'Label' : 'Labels'}`
                : `Save All Changes (${saveableRows.length})`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
