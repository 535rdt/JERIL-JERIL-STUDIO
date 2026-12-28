import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Plus, X } from 'lucide-react';

/**
 * Normalizes and case-insensitively deduplicates a list of saved brand names,
 * preserving order of first appearance.
 */
export function normalizeSavedBrandsList(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const result = [];
  for (const raw of list) {
    const clean = String(raw || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
  }
  return result;
}

/**
 * Inserts or promotes a typed/selected brand to the top of savedBrands.
 */
export function upsertSavedBrandList(prevList, rawBrand) {
  const clean = String(rawBrand || '').trim();
  if (!clean) return prevList || [];
  const prev = Array.isArray(prevList) ? prevList : [];
  if (prev[0] === clean) return prev;
  const key = clean.toLowerCase();
  return [clean, ...prev.filter((b) => String(b || '').trim().toLowerCase() !== key)];
}

/**
 * Removes a brand (case-insensitively) from savedBrands.
 */
export function removeSavedBrandList(prevList, targetBrand) {
  const key = String(targetBrand || '').trim().toLowerCase();
  if (!key || !Array.isArray(prevList)) return prevList || [];
  return prevList.filter((b) => String(b || '').trim().toLowerCase() !== key);
}

/**
 * Brand text input with an integrated dropdown menu:
 * - Press Enter or blur to automatically save the typed brand.
 * - Open the dropdown to select saved brands, save the currently typed brand,
 *   or use the "+ Add New Brand Name" option directly inside the dropdown.
 */
export default function BrandInputWithDropdown({
  id,
  value = '',
  onChange,
  savedBrands = [],
  onCommitBrand,
  onDeleteBrand,
  placeholder = 'Enter or select brand',
  ariaLabel = 'Brand Name',
  className = 'input',
}) {
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [addingNew, setAddingNew] = useState(false);
  const [newBrandDraft, setNewBrandDraft] = useState('');
  const [justSaved, setJustSaved] = useState(false);
  const wrapRef = useRef(null);
  const newBrandInputRef = useRef(null);
  const savedBadgeTimerRef = useRef(null);

  const normalizedBrands = useMemo(
    () => normalizeSavedBrandsList(savedBrands),
    [savedBrands]
  );

  // Close on outside click/tap
  useEffect(() => {
    if (!open) return undefined;
    const handleOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
        setShowAll(false);
        setAddingNew(false);
        setNewBrandDraft('');
      }
    };
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, [open]);

  useEffect(() => {
    if (addingNew) {
      setTimeout(() => newBrandInputRef.current?.focus(), 0);
    }
  }, [addingNew]);

  useEffect(() => {
    return () => {
      if (savedBadgeTimerRef.current) {
        clearTimeout(savedBadgeTimerRef.current);
      }
    };
  }, []);

  const flashSavedBadge = () => {
    setJustSaved(true);
    if (savedBadgeTimerRef.current) clearTimeout(savedBadgeTimerRef.current);
    savedBadgeTimerRef.current = setTimeout(() => setJustSaved(false), 1600);
  };

  const trimmedValue = String(value || '').trim();
  const isExactSaved = normalizedBrands.some(
    (b) => b.toLowerCase() === trimmedValue.toLowerCase()
  );

  const visibleBrands = useMemo(() => {
    if (showAll || !trimmedValue || isExactSaved) {
      return normalizedBrands;
    }
    const q = trimmedValue.toLowerCase();
    const matches = normalizedBrands.filter((b) => b.toLowerCase().includes(q));
    return matches.length > 0 ? matches : normalizedBrands;
  }, [normalizedBrands, showAll, trimmedValue, isExactSaved]);

  const commitNow = (rawVal, showFeedback = false) => {
    const clean = String(rawVal || '').trim();
    if (!clean) return false;
    if (onCommitBrand) {
      onCommitBrand(clean);
      if (showFeedback) flashSavedBadge();
    }
    return true;
  };

  const handleSaveNewFromMenu = () => {
    const clean = newBrandDraft.trim();
    if (!clean) return;
    onChange(clean);
    commitNow(clean, true);
    setAddingNew(false);
    setNewBrandDraft('');
    setOpen(false);
    setShowAll(false);
  };

  const closeMenu = () => {
    setOpen(false);
    setShowAll(false);
    setAddingNew(false);
    setNewBrandDraft('');
  };

  return (
    <div ref={wrapRef} className="brand-combobox-wrap">
      <input
        id={id}
        type="text"
        aria-label={ariaLabel}
        aria-autocomplete="list"
        aria-expanded={open}
        autoComplete="off"
        className={`${className} brand-combobox-input`}
        placeholder={placeholder}
        value={value}
        onFocus={() => {
          setShowAll(true);
          setOpen(true);
        }}
        onClick={() => {
          setShowAll(true);
          setOpen(true);
        }}
        onChange={(e) => {
          onChange(e.target.value);
          setShowAll(false);
          setOpen(true);
        }}
        onBlur={() => {
          if (trimmedValue.length >= 2) {
            commitNow(trimmedValue, false);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            if (commitNow(value, true)) {
              closeMenu();
            }
          } else if (e.key === 'Escape') {
            closeMenu();
          } else if (e.key === 'ArrowDown' && !open) {
            e.preventDefault();
            setShowAll(true);
            setOpen(true);
          }
        }}
      />

      {justSaved && (
        <span className="brand-combobox-saved-pill" aria-live="polite">
          Saved
        </span>
      )}

      <button
        type="button"
        className={`brand-combobox-toggle ${open ? 'open' : ''}`}
        aria-label="Show saved brands dropdown"
        aria-expanded={open}
        title={
          normalizedBrands.length > 0
            ? `Select from ${normalizedBrands.length} saved ${normalizedBrands.length === 1 ? 'brand' : 'brands'} or add new`
            : 'Open brand dropdown to add a new brand'
        }
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (open) {
            closeMenu();
          } else {
            setShowAll(true);
            setOpen(true);
          }
        }}
      >
        <ChevronDown size={15} />
      </button>

      {open && (
        <div className="brand-combobox-menu" role="listbox" aria-label="Saved brands">
          {trimmedValue && !isExactSaved && (
            <button
              type="button"
              className="brand-combobox-add-btn brand-combobox-add-typed"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onChange(trimmedValue);
                commitNow(trimmedValue, true);
                closeMenu();
              }}
            >
              <Plus size={14} />
              <span>Save &quot;{trimmedValue}&quot;</span>
            </button>
          )}

          {visibleBrands.length === 0 ? (
            <div className="brand-combobox-empty">
              No saved brands yet — type above and press Enter, or add below
            </div>
          ) : (
            visibleBrands.map((brand) => {
              const active = brand.toLowerCase() === trimmedValue.toLowerCase();
              return (
                <div
                  key={brand}
                  role="option"
                  aria-selected={active}
                  className={`brand-combobox-option ${active ? 'active' : ''}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onChange(brand);
                    commitNow(brand, false);
                    closeMenu();
                  }}
                >
                  <span className="brand-combobox-option-label">
                    {active && <Check size={13} color="#2563EB" />}
                    <span>{brand}</span>
                  </span>
                  {onDeleteBrand && (
                    <button
                      type="button"
                      className="brand-combobox-delete"
                      aria-label={`Remove saved brand ${brand}`}
                      title={`Remove "${brand}" from saved brands`}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteBrand(brand);
                      }}
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              );
            })
          )}

          <div className="brand-combobox-footer">
            {addingNew ? (
              <div className="brand-combobox-inline-add">
                <input
                  ref={newBrandInputRef}
                  type="text"
                  className="input input-compact"
                  placeholder="Type new brand name..."
                  aria-label="New brand name"
                  value={newBrandDraft}
                  onChange={(e) => setNewBrandDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      e.stopPropagation();
                      handleSaveNewFromMenu();
                    } else if (e.key === 'Escape') {
                      e.stopPropagation();
                      setAddingNew(false);
                      setNewBrandDraft('');
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={!newBrandDraft.trim()}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={handleSaveNewFromMenu}
                >
                  Save
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="brand-combobox-add-btn"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setNewBrandDraft(trimmedValue && !isExactSaved ? trimmedValue : '');
                  setAddingNew(true);
                }}
              >
                <Plus size={14} />
                <span>Add New Brand Name</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
