import React, { useEffect, useMemo, useState } from 'react';
import { Check, Layers, Plus, Search, X } from 'lucide-react';
import { filterCatalogItems } from '../utils/catalogFilter';
import { formatMrp } from './ProductCardPreview';

export default function CatalogPickerModal({
  isOpen,
  onClose,
  catalog,
  maxRemainingCopies,
  designName,
  onFillSingle,
  onAddMultiple,
  showToast,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  // Ordered map-like array: [{ id, copies }]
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

  const remainingSlots = Math.max(0, maxRemainingCopies - totalSelectedCopies);

  const toggleItem = (item) => {
    if (selectionMap.has(item.id)) {
      setSelections((prev) => prev.filter((s) => s.id !== item.id));
      return;
    }
    if (remainingSlots <= 0) {
      showToast(
        maxRemainingCopies === 0
          ? 'Sheet has no remaining space for this design'
          : `Max ${maxRemainingCopies} total copies fit in the rest of the sheet`
      );
      return;
    }
    setSelections((prev) => [...prev, { id: item.id, copies: 1 }]);
  };

  const adjustCopies = (itemId, delta) => {
    setSelections((prev) =>
      prev.map((entry) => {
        if (entry.id !== itemId) return entry;
        if (delta > 0 && remainingSlots <= 0) {
          showToast(`Max ${maxRemainingCopies} total copies fit in the rest of the sheet`);
          return entry;
        }
        const nextCopies = Math.max(1, entry.copies + delta);
        return { ...entry, copies: nextCopies };
      })
    );
  };

  const handleSelectAllFiltered = () => {
    if (maxRemainingCopies <= 0) {
      showToast('No remaining slots on the 11.5×17.5" sheet for this design');
      return;
    }
    let slotsLeft = maxRemainingCopies - totalSelectedCopies;
    if (slotsLeft <= 0) {
      showToast(`All ${maxRemainingCopies} available slots are already selected`);
      return;
    }
    const existingIds = new Set(selections.map((s) => s.id));
    const additions = [];
    for (const item of filteredCatalog) {
      if (existingIds.has(item.id)) continue;
      if (slotsLeft <= 0) break;
      additions.push({ id: item.id, copies: 1 });
      slotsLeft -= 1;
    }
    if (additions.length === 0) {
      showToast('All visible products are already selected');
      return;
    }
    setSelections((prev) => [...prev, ...additions]);
    if (additions.length < filteredCatalog.filter((i) => !existingIds.has(i.id)).length) {
      showToast(
        `Selected ${additions.length} more products (sheet capacity limit of ${maxRemainingCopies} reached)`
      );
    }
  };

  const selectedEntriesWithItems = selections
    .map((entry) => {
      const item = catalog.find((c) => c.id === entry.id);
      return item ? { item, copies: entry.copies } : null;
    })
    .filter(Boolean);

  const handleConfirmAdd = () => {
    if (selectedEntriesWithItems.length === 0) return;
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
              Design: <strong>{designName}</strong> • Remaining capacity on 11.5×17.5&quot; sheet:{' '}
              <strong style={{ color: maxRemainingCopies > 0 ? '#1D4ED8' : '#DC2626' }}>
                {maxRemainingCopies} {maxRemainingCopies === 1 ? 'copy' : 'copies'}
              </strong>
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
              disabled={filteredCatalog.length === 0 || maxRemainingCopies === 0}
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
                            disabled={remainingSlots <= 0}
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
            {maxRemainingCopies === 0 ? (
              <span style={{ color: '#DC2626', fontWeight: 700 }}>
                Sheet full for this design (0 slots left). Remove items to add more.
              </span>
            ) : (
              <span>
                Selected: <strong>{selectedEntriesWithItems.length}</strong>{' '}
                {selectedEntriesWithItems.length === 1 ? 'product' : 'products'} •{' '}
                <strong>{totalSelectedCopies}</strong> of {maxRemainingCopies} available copies used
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
              disabled={selectedEntriesWithItems.length === 0 || maxRemainingCopies === 0}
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
