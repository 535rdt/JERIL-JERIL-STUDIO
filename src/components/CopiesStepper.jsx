import React, { useEffect, useState } from 'react';

export default function CopiesStepper({
  value,
  onChange,
  onDecrementBelowMin,
  min = 1,
  max = 500,
  decreaseLabel = 'Decrease copies',
  increaseLabel = 'Increase copies',
  inputLabel = 'Number of copies',
  disableDecrease = false,
}) {
  const [draft, setDraft] = useState(() => String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  const commitValue = (raw) => {
    const parsed = parseInt(String(raw).replace(/\D+/g, ''), 10);
    if (Number.isNaN(parsed) || parsed < min) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.min(max, Math.max(min, parsed));
    setDraft(String(clamped));
    if (clamped !== value) {
      onChange(clamped);
    }
  };

  const handleStep = (delta) => {
    const next = (Number(value) || min) + delta;
    if (next < min && onDecrementBelowMin) {
      onDecrementBelowMin();
      return;
    }
    const clamped = Math.min(max, Math.max(min, next));
    setDraft(String(clamped));
    onChange(clamped);
  };

  return (
    <div className="text-size-stepper">
      <button
        type="button"
        className="step-btn"
        aria-label={decreaseLabel}
        disabled={disableDecrease}
        onClick={() => handleStep(-1)}
      >
        −
      </button>
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        aria-label={inputLabel}
        className="text-size-input copies-step-input"
        value={focused ? draft : String(value)}
        onFocus={(e) => {
          setFocused(true);
          setDraft(String(value));
          e.target.select();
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
      <button
        type="button"
        className="step-btn"
        aria-label={increaseLabel}
        onClick={() => handleStep(1)}
      >
        +
      </button>
    </div>
  );
}
