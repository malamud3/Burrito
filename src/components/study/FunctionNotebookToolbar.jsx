import { useEffect, useRef, useState } from 'react';

const MATH_SYMBOL_GROUPS = [
  {
    id: 'operations',
    label: 'פעולות',
    ariaLabel: 'פעולות חשבון',
    symbols: [
      { value: '+', display: '+', name: 'פלוס' },
      { value: '-', display: '−', name: 'מינוס' },
      { value: '/', display: '÷', name: 'חילוק' },
      { value: '*', display: '×', name: 'כפל' },
    ],
  },
  {
    id: 'notation',
    label: 'חקירה',
    ariaLabel: 'סימני חקירת פונקציה',
    symbols: [
      { value: '²', display: 'x²', name: 'חזקה שנייה' },
      { value: '≠', display: '≠', name: 'שונה מ' },
      { value: '∞', display: '∞', name: 'אינסוף' },
      { value: '→', display: '→', name: 'שואף ל' },
    ],
  },
  {
    id: 'expressions',
    label: 'תבניות',
    ariaLabel: 'תבניות פונקציה',
    symbols: [
      { value: 'x=', display: 'x =', name: 'x שווה' },
      { value: 'h(x)=', display: 'h(x) =', name: 'h של x שווה' },
      { value: "h'(x)=", display: "h'(x) =", name: "נגזרת h של x שווה" },
    ],
  },
];

const SUPERSCRIPT_DIGITS = Object.freeze({
  0: '⁰',
  1: '¹',
  2: '²',
  3: '³',
  4: '⁴',
  5: '⁵',
  6: '⁶',
  7: '⁷',
  8: '⁸',
  9: '⁹',
});

function formatMathExpression(expression) {
  return expression.replace(/\^(\d+)/g, (_, digits) => (
    [...digits].map((digit) => SUPERSCRIPT_DIGITS[digit]).join('')
  ));
}

function buildStackedFractionText(numerator, denominator) {
  const formattedNumerator = formatMathExpression(numerator);
  const formattedDenominator = formatMathExpression(denominator);
  const width = Math.max(
    3,
    [...formattedNumerator].length,
    [...formattedDenominator].length,
  ) + 2;
  const center = (expression) => (
    `${'\u2007'.repeat(Math.floor((width - [...expression].length) / 2))}${expression}`
  );
  return [
    center(formattedNumerator),
    '─'.repeat(width),
    center(formattedDenominator),
  ].join('\n');
}

export default function FunctionNotebookToolbar({
  boxId,
  displayName,
  selectedText = '',
  fractionEditorOpen,
  onCloseFractionEditor,
  onInsertText,
  onSelectBox,
  onToggleFractionEditor,
}) {
  const [fraction, setFraction] = useState({ numerator: '', denominator: '' });
  const anchorRef = useRef(null);
  const numeratorInput = useRef(null);
  const denominatorInput = useRef(null);
  const fractionEditorId = `notebook-fraction-${boxId}`;

  useEffect(() => {
    if (!fractionEditorOpen) return;
    const prefilled = selectedText.trim();
    if (prefilled) {
      setFraction({ numerator: prefilled, denominator: '' });
      denominatorInput.current?.focus();
    } else {
      numeratorInput.current?.focus();
    }
  }, [fractionEditorOpen, selectedText]);

  useEffect(() => {
    if (!fractionEditorOpen) return undefined;
    const handlePointerDown = (event) => {
      if (anchorRef.current && !anchorRef.current.contains(event.target)) {
        onCloseFractionEditor();
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseFractionEditor();
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [fractionEditorOpen, onCloseFractionEditor]);

  const updateFractionPart = (part, value) => {
    setFraction((currentFraction) => ({
      ...currentFraction,
      [part]: value,
    }));
  };

  const trimmedNumerator = fraction.numerator.trim();
  const trimmedDenominator = fraction.denominator.trim();
  const canInsert = Boolean(trimmedNumerator && trimmedDenominator);
  const previewNumerator = formatMathExpression(trimmedNumerator);
  const previewDenominator = formatMathExpression(trimmedDenominator);

  const insertFraction = () => {
    if (!canInsert) return;
    onInsertText(`\n${buildStackedFractionText(trimmedNumerator, trimmedDenominator)}\n`);
    setFraction({ numerator: '', denominator: '' });
    onCloseFractionEditor();
  };

  return (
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
          {symbols.map(({ value, display, name }) => (
            <button
              key={value}
              type="button"
              className={`function-notebook-symbol-button${value.length > 1 ? ' is-expression' : ''}`}
              dir="ltr"
              title={name}
              aria-label={`הוספת סימן ${name} (${value}) לתיבה ${displayName}`}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onInsertText(value)}
            >
              {display}
            </button>
          ))}
        </div>
      ))}

      <div
        ref={anchorRef}
        className="function-notebook-fraction-tools"
        role="group"
        aria-label={`כלי שברים לתיבה ${displayName}`}
      >
        <span className="function-notebook-symbol-label">שבר</span>
        <button
          type="button"
          className={`function-notebook-symbol-button function-notebook-fraction-trigger${fractionEditorOpen ? ' is-active' : ''}`}
          dir="ltr"
          title="בניית שבר"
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

        <div
          id={fractionEditorId}
          className="function-notebook-fraction-builder"
          role="group"
          aria-label={`בניית שבר לתיבה ${displayName}`}
          dir="ltr"
          hidden={!fractionEditorOpen}
        >
          <div className="function-notebook-fraction-fields">
            <label>
              <span>מונה (למעלה)</span>
              <input
                ref={numeratorInput}
                type="text"
                dir="ltr"
                value={fraction.numerator}
                aria-label={`מונה לתיבה ${displayName}`}
                placeholder="x + 1"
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
                dir="ltr"
                value={fraction.denominator}
                aria-label={`מכנה לתיבה ${displayName}`}
                placeholder="x - 2"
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
          <div className="function-notebook-fraction-footer">
            <span
              className="function-notebook-fraction-preview"
              dir="ltr"
              role="math"
              aria-label={canInsert
                ? `שבר: ${trimmedNumerator} חלקי ${trimmedDenominator}`
                : 'תצוגה מקדימה של שבר'}
            >
              <span className="function-notebook-fraction-preview-numerator">
                {canInsert ? previewNumerator : 'a'}
              </span>
              <span className="function-notebook-fraction-preview-denominator">
                {canInsert ? previewDenominator : 'b'}
              </span>
            </span>
            <div className="function-notebook-fraction-actions">
              <button
                type="button"
                className="function-notebook-fraction-cancel"
                onClick={onCloseFractionEditor}
              >
                ביטול
              </button>
              <button
                type="button"
                className="function-notebook-fraction-insert"
                disabled={!canInsert}
                onClick={insertFraction}
              >
                הוספת השבר לתשובה
              </button>
            </div>
          </div>
          <p className="function-notebook-fraction-help">
            Enter מעביר למכנה · Enter נוסף מוסיף · Esc סוגר
          </p>
        </div>
      </div>
    </div>
  );
}
