import React, { useEffect, useMemo, useState } from 'react';
import { Check, Layers, Plus, Search, X } from 'lucide-react';
import { filterCatalogItems } from '../utils/catalogFilter';
import { formatMrp } from './ProductCardPreview';

export default function CatalogPickerModal({
  isOpen,
  onClose,
  catalog,
  maxRemainingCopies,
  singleSheetMax,
  activePageNumber = 1,
  lastPageIsFull = false,
  designName,
  onFillSingle,
  onAddMultiple,
  showToast,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  // Ordered array: [{ id, copies }]
  const [selections, setSelections] = useState([]);

  // Reset search & selections whenever modal opens
  useEffect(() => {
    if (isOpen) {
      setSearchQuery('');
      setSelections([]);
    }
  }, [isOpen]);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const filteredCatalog = useMemo(
    () => filterCatalogItems(catalog, searchQuery),
    [catalog, searchQuery]
  );

  const selectionMap = useMemo(() => {
    const map = new Map();
    for (const entry of selections) {
      map.set(entry.id, entry.copies);
    }
    return map;
  }, [selections]);

  const totalSelectedCopies = useMemo(
    () => selections.reduce((sum, entry) => sum + entry.copies, 0),
    [selections]
  );

  if (!isOpen) return null;

  const canFitOnSheet = (singleSheetMax ?? maxRemainingCopies) > 0;
  const effectiveSheetCap = Math.max(1, singleSheetMax || maxRemainingCopies || 1);

  const toggleItem = (item) => {
    if (selectionMap.has(item.id)) {
      setSelections((prev) => prev.filter((s) => s.id !== item.id));
      return;
    }
    if (!canFitOnSheet) {
      showToast('Selected design is larger than the 11.5 × 17.5 in sheet');
      return;
    }
    setSelections((prev) => [...prev, { id: item.id, copies: 1 }]);
  };

  const adjustCopies = (itemId, delta) => {
    setSelections((prev) =>
      prev.map((entry) => {
        if (entry.id !== itemId) return entry;
        const nextCopies = Math.min(200, Math.max(1, entry.copies + delta));
        return { ...entry, copies: nextCopies };
      })
    );
  };

  const handleSelectAllFiltered = () => {
    if (!canFitOnSheet) {
      showToast('Selected design is larger than the 11.5 × 17.5 in sheet');
      return;
    }
    const existingIds = new Set(selections.map((s) => s.id));
    const additions = [];
    for (const item of filteredCatalog) {
      if (!existingIds.has(item.id)) {
        additions.push({ id: item.id, copies: 1 });
      }
    }
    if (additions.length === 0) {
      showToast('All visible products are already selected');
      return;
    }
    setSelections((prev) => [...prev, ...additions]);
  };

  const selectedEntriesWithItems = selections
    .map((entry) => {
      const item = catalog.find((c) => c.id === entry.id);
      return item ? { item, copies: entry.copies } : null;
    })
    .filter(Boolean);

  const overflowAfterActive = Math.max(0, totalSelectedCopies - maxRemainingCopies);
  const extraSheetsNeeded =
    overflowAfterActive > 0 ? Math.ceil(overflowAfterActive / effectiveSheetCap) : 0;

  const handleConfirmAdd = () => {
    if (selectedEntriesWithItems.length === 0 || !canFitOnSheet) return;
    onAddMultiple(selectedEntriesWithItems);
    onClose();
  };

  const handleConfirmFillSingle = () => {
    if (selectedEntriesWithItems.length !== 1) return;
    onFillSingle(selectedEntriesWithItems[0].item);
    onClose();
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="catalog-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="catalog-modal">
        {/* Header */}
        <div className="catalog-modal-header">
          <div>
            <h3 id="catalog-modal-title" className="catalog-modal-title">
              <Layers size={18} color="#2563EB" /> Select Products from Catalog
            </h3>
            <div className="catalog-modal-subtitle">
              Design: <strong>{designName}</strong> •{' '}
              {!canFitOnSheet ? (
                <strong style={{ color: '#DC2626' }}>Design exceeds 11.5×17.5&quot; sheet</strong>
              ) : (
                <>
                  {lastPageIsFull
                    ? `Sheet ${activePageNumber - 1} full — filling Sheet ${activePageNumber} (`
                    : `Filling Sheet ${activePageNumber} (`}
                  <strong style={{ color: '#1D4ED8' }}>
                    {maxRemainingCopies} {maxRemainingCopies === 1 ? 'copy' : 'copies'} fit
                  </strong>
                  {') • Extra items auto-continue on new sheets'}
                </>
              )}
            </div>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close catalog popup"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        {/* Search & Multi-select Controls */}
        <div className="catalog-modal-toolbar">
          <div className="search-input-wrap" style={{ flex: 1, minWidth: 220 }}>
            <span className="search-input-icon">
              <Search size={14} />
            </span>
            <input
              id="catalog-modal-search"
              autoFocus
              aria-label="Search catalog popup"
              className="input search-input"
              placeholder="Search by article, colour, brand, or MRP..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                type="button"
                className="search-clear-btn"
                aria-label="Clear popup catalog search"
                onClick={() => setSearchQuery('')}
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="catalog-modal-toolbar-actions">
            <span className="panel-badge">
              {filteredCatalog.length} of {catalog.length} shown
            </span>
            <button
              type="button"
              className="btn btn-sm"
              disabled={filteredCatalog.length === 0 || !canFitOnSheet}
              onClick={handleSelectAllFiltered}
            >
              Select All
            </button>
            {selections.length > 0 && (
              <button
                type="button"
                className="btn btn-sm btn-danger-ghost"
                onClick={() => setSelections([])}
              >
                Clear ({selections.length})
              </button>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="catalog-modal-body">
          {catalog.length === 0 ? (
            <div className="catalog-modal-empty">
              No saved products in your catalog yet. Save items in Single Card / Label first.
            </div>
          ) : filteredCatalog.length === 0 ? (
            <div className="catalog-modal-empty">
              No catalog products match &quot;{searchQuery}&quot;.
            </div>
          ) : (
            <div className="catalog-modal-grid">
              {filteredCatalog.map((item) => {
                const isSelected = selectionMap.has(item.id);
                const itemCopies = selectionMap.get(item.id) || 0;
                return (
                  <div
                    key={item.id}
                    role="checkbox"
                    aria-checked={isSelected}
                    tabIndex={0}
                    className={`catalog-modal-card ${isSelected ? 'selected' : ''}`}
                    onClick={() => toggleItem(item)}
                    onKeyDown={(e) => {
                      if (e.key === ' ' || e.key === 'Enter') {
                        e.preventDefault();
                        toggleItem(item);
                      }
                    }}
                  >
                    <div className={`catalog-modal-check ${isSelected ? 'checked' : ''}`}>
                      {isSelected && <Check size={13} strokeWidth={3} />}
                    </div>

                    <div className="catalog-thumb" style={{ height: 112 }}>
                      {item.photo ? (
                        <img src={item.photo} alt={item.article} />
                      ) : (
                        <span style={{ fontSize: 12, color: '#94A3B8' }}>No Photo</span>
                      )}
                    </div>

                    <div className="catalog-meta" style={{ flex: 1 }}>
                      <div className="catalog-article">{item.article}</div>
                      <div className="catalog-sub">
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <span
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: 99,
                              background: item.colourHex || '#111827',
                              border: '1px solid rgba(0,0,0,0.2)',
                            }}
                          />
                          {item.colourName || 'STD'}
                        </span>
                        <strong style={{ color: '#0F172A' }}>
                          {formatMrp(item.mrp, item.currency || '₹')}
                        </strong>
                      </div>
                      <div className="catalog-sub" style={{ marginTop: 2 }}>
                        <span>{item.brandTitle || 'Brand'}</span>
                        <span>Sizes: {(item.sizes || []).slice(0, 4).join(', ')}</span>
                      </div>
                    </div>

                    {isSelected && (
                      <div
                        className="catalog-modal-card-copies"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span style={{ fontSize: 11, fontWeight: 700, color: '#1E40AF' }}>
                          Copies
                        </span>
                        <div className="text-size-stepper">
                          <button
                            type="button"
                            className="step-btn"
                            aria-label={`Decrease copies for ${item.article}`}
                            disabled={itemCopies <= 1}
                            onClick={() => adjustCopies(item.id, -1)}
                          >
                            −
                          </button>
                          <span
                            style={{
                              minWidth: 24,
                              textAlign: 'center',
                              fontSize: 12,
                              fontWeight: 700,
                            }}
                          >
                            {itemCopies}
                          </span>
                          <button
                            type="button"
                            className="step-btn"
                            aria-label={`Increase copies for ${item.article}`}
                            onClick={() => adjustCopies(item.id, 1)}
                          >
                            +
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="catalog-modal-footer">
          <div className="catalog-modal-summary">
            {!canFitOnSheet ? (
              <span style={{ color: '#DC2626', fontWeight: 700 }}>
                Selected design does not fit on 11.5×17.5&quot; sheet.
              </span>
            ) : (
              <span>
                Selected: <strong>{selectedEntriesWithItems.length}</strong>{' '}
                {selectedEntriesWithItems.length === 1 ? 'product' : 'products'} •{' '}
                <strong>{totalSelectedCopies}</strong>{' '}
                {totalSelectedCopies === 1 ? 'copy' : 'copies'}
                {totalSelectedCopies > 0 &&
                  (extraSheetsNeeded > 0
                    ? ` (fills Sheet ${activePageNumber} + adds ${extraSheetsNeeded} new ${extraSheetsNeeded === 1 ? 'sheet' : 'sheets'})`
                    : ` (fits on Sheet ${activePageNumber})`)}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            {selectedEntriesWithItems.length === 1 && (
              <button type="button" className="btn btn-soft" onClick={handleConfirmFillSingle}>
                Fill Form Only
              </button>
            )}
            <button
              type="button"
              id="catalog-modal-confirm-btn"
              className="btn btn-primary"
              disabled={selectedEntriesWithItems.length === 0 || !canFitOnSheet}
              onClick={handleConfirmAdd}
            >
              <Plus size={14} /> Add to Sheet (
              {selectedEntriesWithItems.length > 0
                ? `${totalSelectedCopies} ${totalSelectedCopies === 1 ? 'copy' : 'copies'}`
                : '0'}
              )
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
