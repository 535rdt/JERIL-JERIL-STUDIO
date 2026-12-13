import React, { useEffect, useState } from 'react';

const MONTHS = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
];

function parseMfgDate(value) {
  const trimmed = String(value || '').trim().toUpperCase();
  if (!trimmed) {
    return { isEmpty: true, isStandard: true, month: '', year: '' };
  }
  const match = trimmed.match(/^([A-Z]{3})-(\d{4})$/);
  if (match && MONTHS.includes(match[1])) {
    return { isEmpty: false, isStandard: true, month: match[1], year: match[2] };
  }
  return { isEmpty: false, isStandard: false, month: '', year: '' };
}

export default function MfgDateField({ id, value, onChange }) {
  const parsed = parseMfgDate(value);
  const [customMode, setCustomMode] = useState(() => !parsed.isStandard);

  useEffect(() => {
    if (!parsed.isStandard) {
      setCustomMode(true);
    }
  }, [parsed.isStandard]);

  const now = new Date();
  const currentMonth = MONTHS[now.getMonth()];
  const currentYearNum = now.getFullYear();

  const yearSet = new Set();
  for (let y = currentYearNum - 2; y <= currentYearNum + 6; y++) {
    yearSet.add(String(y));
  }
  if (parsed.year) yearSet.add(parsed.year);
  const years = Array.from(yearSet).sort();

  const activeMonth = parsed.month || '';
  const activeYear = parsed.year || String(currentYearNum);

  const handleMonthChange = (nextMonth) => {
    if (!nextMonth) {
      onChange('');
      return;
    }
    onChange(`${nextMonth}-${activeYear}`);
  };

  const handleYearChange = (nextYear) => {
    const m = activeMonth || currentMonth;
    onChange(`${m}-${nextYear}`);
  };

  const handleSelectCurrent = () => {
    setCustomMode(false);
    onChange(`${currentMonth}-${currentYearNum}`);
  };

  return (
    <div>
      <div className="field-label">
        <label htmlFor={id} style={{ cursor: 'pointer' }}>
          Date of Mfg
        </label>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="chip-btn"
            style={{ padding: '2px 7px', fontSize: 10 }}
            onClick={handleSelectCurrent}
            title={`Set to ${currentMonth}-${currentYearNum}`}
          >
            This Month
          </button>
          <button
            type="button"
            className={`chip-btn ${customMode ? 'active' : ''}`}
            style={{ padding: '2px 7px', fontSize: 10 }}
            onClick={() => {
              if (customMode && !parsed.isStandard) {
                onChange(`${currentMonth}-${currentYearNum}`);
              }
              setCustomMode((m) => !m);
            }}
          >
            {customMode ? 'Picker' : 'Custom'}
          </button>
        </div>
      </div>

      {customMode ? (
        <input
          id={id}
          className="input"
          placeholder="e.g. AUG-2026"
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <div className="mfg-date-selects">
          <select
            id={id}
            aria-label="Manufacturing Month"
            className="select"
            value={activeMonth}
            onChange={(e) => handleMonthChange(e.target.value)}
          >
            <option value="">— Blank —</option>
            {MONTHS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <select
            aria-label="Manufacturing Year"
            className="select"
            value={activeYear}
            onChange={(e) => handleYearChange(e.target.value)}
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}
