import React, { useEffect, useRef, useState } from 'react';

export function NumericDraftInput({
  id,
  value,
  onChange,
  min = 1,
  max = 500,
  disabled = false,
  ariaLabel,
  className = 'input',
  placeholder,
  onFocusDraftRef,
}) {
  const [draft, setDraft] = useState(() => String(value ?? min));
  const [focused, setFocused] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!focused) {
      setDraft(String(value ?? min));
    }
  }, [value, focused, min]);

  if (onFocusDraftRef) {
    onFocusDraftRef.current = { focused, draft, setDraft };
  }

  const commitValue = (raw) => {
    const parsed = parseInt(String(raw).replace(/\D+/g, ''), 10);
    if (Number.isNaN(parsed) || parsed < min) {
      const safeFallback =
        Number(value) >= min && Number(value) <= max ? Number(value) : min;
      setDraft(String(safeFallback));
      if (safeFallback !== value) onChange(safeFallback);
      return;
    }
    const clamped = Math.min(max, Math.max(min, parsed));
    setDraft(String(clamped));
    if (clamped !== value) {
      onChange(clamped);
    }
  };

  return (
    <input
      ref={inputRef}
      id={id}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      enterKeyHint="done"
      autoComplete="off"
      disabled={disabled}
      placeholder={placeholder}
      aria-label={ariaLabel}
      className={className}
      value={focused ? draft : String(value ?? min)}
      onFocus={(e) => {
        const el = e.currentTarget;
        setFocused(true);
        setDraft(String(value ?? min));
        setTimeout(() => {
          try {
            if (document.activeElement === el) {
              el.setSelectionRange(0, el.value.length);
            }
          } catch {
            // ignore on non-selectable inputs
          }
        }, 0);
      }}
      onChange={(e) => {
        const digitsOnly = e.target.value.replace(/\D+/g, '');
        setDraft(digitsOnly);
        if (digitsOnly !== '') {
          const parsed = parseInt(digitsOnly, 10);
          if (!Number.isNaN(parsed) && parsed >= min) {
            onChange(Math.min(max, parsed));
          }
        }
      }}
      onBlur={() => {
        setFocused(false);
        commitValue(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
    />
  );
}

export default function CopiesStepper({
  inputId,
  value,
  onChange,
  onDecrementBelowMin,
  min = 1,
  max = 500,
  decreaseLabel = 'Decrease copies',
  increaseLabel = 'Increase copies',
  inputLabel = 'Number of copies',
  disableDecrease = false,
  disabled = false,
}) {
  const draftStateRef = useRef({ focused: false, draft: String(value), setDraft: null });

  const handleStep = (delta) => {
    if (disabled) return;
    const refState = draftStateRef.current;
    const parsedDraft = parseInt(String(refState.draft || '').replace(/\D+/g, ''), 10);
    const currentBase =
      refState.focused && !Number.isNaN(parsedDraft) ? parsedDraft : Number(value) || min;
    const next = currentBase + delta;
    if (next < min && onDecrementBelowMin) {
      onDecrementBelowMin();
      return;
    }
    const clamped = Math.min(max, Math.max(min, next));
    if (refState.setDraft) refState.setDraft(String(clamped));
    onChange(clamped);
  };

  return (
    <div className="text-size-stepper">
      <button
        type="button"
        className="step-btn"
        aria-label={decreaseLabel}
        disabled={disabled || disableDecrease}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => handleStep(-1)}
      >
        −
      </button>
      <NumericDraftInput
        id={inputId}
        value={value}
        min={min}
        max={max}
        disabled={disabled}
        ariaLabel={inputLabel}
        className="text-size-input copies-step-input"
        onChange={onChange}
        onFocusDraftRef={draftStateRef}
      />
      <button
        type="button"
        className="step-btn"
        aria-label={increaseLabel}
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => handleStep(1)}
      >
        +
      </button>
    </div>
  );
}
