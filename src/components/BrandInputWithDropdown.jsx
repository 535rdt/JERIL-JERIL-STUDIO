import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';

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
 * Brand text input with an integrated dropdown menu.
 * Automatically saves typed brands on idle pause, Enter, or blur so they
 * immediately appear in the dropdown for future reuse.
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
  const wrapRef = useRef(null);
  const timerRef = useRef(null);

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
      }
    };
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, [open]);

  // Auto-save typed brand after brief typing pause (>= 2 chars)
  useEffect(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const clean = String(value || '').trim();
    if (clean.length < 2 || !onCommitBrand) return undefined;
    timerRef.current = setTimeout(() => {
      onCommitBrand(clean);
    }, 650);
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [value, onCommitBrand]);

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

  const commitNow = (rawVal) => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const clean = String(rawVal || '').trim();
    if (clean && onCommitBrand) {
      onCommitBrand(clean);
    }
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
          if (normalizedBrands.length > 0) {
            setShowAll(true);
            setOpen(true);
          }
        }}
        onClick={() => {
          if (normalizedBrands.length > 0) {
            setShowAll(true);
            setOpen(true);
          }
        }}
        onChange={(e) => {
          onChange(e.target.value);
          setShowAll(false);
          if (normalizedBrands.length > 0) {
            setOpen(true);
          }
        }}
        onBlur={() => {
          commitNow(value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commitNow(value);
            setOpen(false);
            setShowAll(false);
          } else if (e.key === 'Escape') {
            setOpen(false);
            setShowAll(false);
          } else if (e.key === 'ArrowDown' && !open && normalizedBrands.length > 0) {
            e.preventDefault();
            setShowAll(true);
            setOpen(true);
          }
        }}
      />

      <button
        type="button"
        className={`brand-combobox-toggle ${open ? 'open' : ''}`}
        aria-label="Show saved brands dropdown"
        aria-expanded={open}
        title={
          normalizedBrands.length > 0
            ? `Select from ${normalizedBrands.length} saved ${normalizedBrands.length === 1 ? 'brand' : 'brands'}`
            : 'Saved brands appear here after typing'
        }
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (open) {
            setOpen(false);
            setShowAll(false);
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
          {visibleBrands.length === 0 ? (
            <div className="brand-combobox-empty">
              {trimmedValue
                ? `"${trimmedValue}" will be auto-saved as a brand`
                : 'Type any brand name above — it saves automatically'}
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
                    commitNow(brand);
                    setOpen(false);
                    setShowAll(false);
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
        </div>
      )}
    </div>
  );
}
