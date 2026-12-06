import React, { useEffect, useRef, useState } from 'react';

const MATH_SYMBOL_GROUPS = [
  {
    id: 'operations',
    label: 'פעולות',
    ariaLabel: 'פעולות חשבון',
    symbols: [
      { value: '+', name: 'פלוס' },
      { value: '-', name: 'מינוס' },
      { value: '/', name: 'חילוק' },
      { value: '*', name: 'כפל' },
    ],
  },
  {
    id: 'expressions',
    label: 'תבניות',
    ariaLabel: 'תבניות פונקציה',
    symbols: [
      { value: 'x=', name: 'x שווה' },
      { value: 'h(x)=', name: 'h של x שווה' },
      { value: "h'(x)=", name: "נגזרת h של x שווה" },
    ],
  },
];

export default function FunctionNotebookToolbar({
  boxId,
  displayName,
  fractionEditorOpen,
  onCloseFractionEditor,
  onInsertText,
  onSelectBox,
  onToggleFractionEditor,
}) {
  const [fraction, setFraction] = useState({ numerator: '', denominator: '' });
  const numeratorInput = useRef(null);
  const denominatorInput = useRef(null);
  const fractionEditorId = `notebook-fraction-${boxId}`;

  useEffect(() => {
    if (fractionEditorOpen) numeratorInput.current?.focus();
  }, [fractionEditorOpen]);

  const updateFractionPart = (part, value) => {
    setFraction((currentFraction) => ({
      ...currentFraction,
      [part]: value,
    }));
  };

  const insertFraction = () => {
    const numerator = fraction.numerator.trim();
    const denominator = fraction.denominator.trim();
    if (!numerator || !denominator) return;

    onInsertText(`(${numerator})/(${denominator})`);
    setFraction({ numerator: '', denominator: '' });
    onCloseFractionEditor();
  };

  return (
    <>
      <div
        className="function-notebook-symbol-tools"
        role="group"
        aria-label={`סימנים מתמטיים לתיבה ${displayName}`}
      >
        {MATH_SYMBOL_GROUPS.map(({ id, label, ariaLabel, symbols }) => (
          <div
            key={id}
            className="function-notebook-math-group"
            role="group"
            aria-label={`${ariaLabel} לתיבה ${displayName}`}
          >
            <span className="function-notebook-symbol-label">{label}</span>
            {symbols.map(({ value, name }) => (
              <button
                key={value}
                type="button"
                className={`function-notebook-symbol-button${value.length > 1 ? ' is-expression' : ''}`}
                dir="ltr"
                aria-label={`הוספת סימן ${name} (${value}) לתיבה ${displayName}`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onInsertText(value)}
              >
                {value}
              </button>
            ))}
          </div>
        ))}
        <div
          className="function-notebook-fraction-tools"
          role="group"
          aria-label={`כלי שברים לתיבה ${displayName}`}
        >
          <span className="function-notebook-symbol-label">שבר</span>
          <button
            type="button"
            className="function-notebook-symbol-button function-notebook-fraction-trigger"
            dir="ltr"
            aria-label={`${fractionEditorOpen ? 'סגירת' : 'פתיחת'} עורך שבר לתיבה ${displayName}`}
            aria-expanded={fractionEditorOpen}
            aria-controls={fractionEditorId}
            onMouseDown={(event) => event.preventDefault()}
            onClick={onToggleFractionEditor}
          >
            <span className="function-notebook-fraction-glyph" aria-hidden="true">
              <span>a</span>
              <span className="function-notebook-fraction-glyph-bar" />
              <span>b</span>
            </span>
          </button>
        </div>
      </div>
      <div
        id={fractionEditorId}
        className="function-notebook-fraction-builder"
        role="group"
        aria-label={`בניית שבר לתיבה ${displayName}`}
        hidden={!fractionEditorOpen}
      >
        <div className="function-notebook-fraction-fields">
          <label>
            <span>מונה (למעלה)</span>
            <input
              ref={numeratorInput}
              type="text"
              dir="auto"
              value={fraction.numerator}
              aria-label={`מונה לתיבה ${displayName}`}
              placeholder="למשל: x + 1"
              onFocus={onSelectBox}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === 'ArrowDown') {
                  event.preventDefault();
                  denominatorInput.current?.focus();
                }
              }}
              onChange={(event) => updateFractionPart('numerator', event.target.value)}
            />
          </label>
          <span className="function-notebook-fraction-bar" aria-hidden="true" />
          <label>
            <span>מכנה (למטה)</span>
            <input
              ref={denominatorInput}
              type="text"
              dir="auto"
              value={fraction.denominator}
              aria-label={`מכנה לתיבה ${displayName}`}
              placeholder="למשל: x - 2"
              onFocus={onSelectBox}
              onKeyDown={(event) => {
                if (event.key === 'ArrowUp') {
                  event.preventDefault();
                  numeratorInput.current?.focus();
                } else if (event.key === 'Enter') {
                  event.preventDefault();
                  insertFraction();
                }
              }}
              onChange={(event) => updateFractionPart('denominator', event.target.value)}
            />
          </label>
        </div>
        <p className="function-notebook-fraction-help">
          Enter עובר מהמונה למכנה; Enter נוסף מוסיף את השבר.
        </p>
        <button
          type="button"
          className="function-notebook-fraction-insert"
          disabled={!fraction.numerator.trim() || !fraction.denominator.trim()}
          onClick={insertFraction}
        >
          הוספת השבר לתשובה
        </button>
      </div>
    </>
  );
}
