const MATH_SYMBOL_GROUPS = [
  {
    id: 'operations',
    label: 'פעולות',
    ariaLabel: 'פעולות חשבון',
    tone: 'operator',
    symbols: [
      { value: '+', display: '+', name: 'פלוס' },
      { value: '-', display: '−', name: 'מינוס' },
      { value: '*', display: '×', name: 'כפל' },
      { value: '/', display: '÷', name: 'חילוק' },
      { value: '=', display: '=', name: 'שווה' },
      { value: '()', display: '( )', name: 'סוגריים', wrap: ['(', ')'] },
    ],
  },
  {
    id: 'notation',
    label: 'חקירה',
    ariaLabel: 'סימני חקירת פונקציה',
    tone: 'math',
    symbols: [
      { value: 'x', display: 'x', name: 'משתנה x' },
      { value: 'y', display: 'y', name: 'משתנה y' },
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
    tone: 'template',
    symbols: [
      { value: 'x=', display: 'x =', name: 'x שווה' },
      { value: 'x≠', display: 'x ≠', name: 'x שונה מ' },
      { value: 'y=', display: 'y =', name: 'y שווה' },
      { value: 'h(x)=', display: 'h(x) =', name: 'h של x שווה' },
      { value: "h'(x)=", display: "h'(x) =", name: "נגזרת h של x שווה" },
    ],
  },
];

export default function FunctionNotebookToolbar({
  displayName,
  hasSourceFraction = false,
  canSquareDenominator = false,
  canUndo = false,
  canRedo = false,
  onInsertText,
  onInsertFraction,
  onInsertSourceFraction,
  onInsertQuotientRule,
  onSquareDenominator,
  onUndo,
  onRedo,
}) {
  return (
    <div
      className="function-notebook-symbol-tools"
      role="group"
      aria-label={`סימנים מתמטיים לתיבה ${displayName}`}
    >
      <div
        className="function-notebook-fraction-tools"
        role="group"
        aria-label={`כלי שברים לתיבה ${displayName}`}
      >
        <span className="function-notebook-symbol-label">שבר</span>
        <button
          type="button"
          className="function-notebook-symbol-button function-notebook-fraction-trigger is-hero"
          dir="ltr"
          title="הוספת קוביית שבר (Ctrl+/)"
          aria-label={`הוספת שבר לתיבה ${displayName}`}
          onMouseDown={(event) => event.preventDefault()}
          onClick={onInsertFraction}
        >
          <span className="casio-fraction-glyph" aria-hidden="true">
            <span className="casio-glyph-box" />
            <span className="casio-glyph-bar" />
            <span className="casio-glyph-box" />
          </span>
        </button>

        {hasSourceFraction && (
          <button
            type="button"
            className="function-notebook-symbol-button is-template is-expression"
            title="הכנסת פונקציית המקור כשבר"
            aria-label={`הוספת פונקציית המקור לתיבה ${displayName}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={onInsertSourceFraction}
          >
            פונקציית המקור
          </button>
        )}

        {hasSourceFraction && onInsertQuotientRule && (
          <button
            type="button"
            className="function-notebook-symbol-button is-template is-expression"
            title="הכנסת תבנית כלל המנה לגזירה"
            aria-label={`הוספת תבנית כלל המנה לתיבה ${displayName}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={onInsertQuotientRule}
          >
            כלל מנה
          </button>
        )}

        <button
          type="button"
          className="function-notebook-symbol-button is-math is-expression"
          title="העלאת המכנה בשבר הפעיל בריבוע"
          aria-label={`העלאת המכנה בריבוע לתיבה ${displayName}`}
          disabled={!canSquareDenominator}
          onMouseDown={(event) => event.preventDefault()}
          onClick={onSquareDenominator}
        >
          מכנה²
        </button>

        {onUndo && onRedo && (
          <span className="function-notebook-history-tools">
            <button
              type="button"
              className="function-notebook-symbol-button is-history"
              title="ביטול (Ctrl+Z)"
              aria-label="ביטול פעולה אחרונה בתיבה"
              disabled={!canUndo}
              onMouseDown={(event) => event.preventDefault()}
              onClick={onUndo}
            >
              ↶
            </button>
            <button
              type="button"
              className="function-notebook-symbol-button is-history"
              title="שחזור (Ctrl+Y)"
              aria-label="שחזור פעולה בתיבה"
              disabled={!canRedo}
              onMouseDown={(event) => event.preventDefault()}
              onClick={onRedo}
            >
              ↷
            </button>
          </span>
        )}
      </div>

      {MATH_SYMBOL_GROUPS.map(({ id, label, ariaLabel, tone, symbols }) => (
        <div
          key={id}
          className={`function-notebook-math-group is-${tone}`}
          role="group"
          aria-label={`${ariaLabel} לתיבה ${displayName}`}
        >
          <span className="function-notebook-symbol-label">{label}</span>
          {symbols.map(({ value, display, name, wrap }) => (
            <button
              key={value}
              type="button"
              className={`function-notebook-symbol-button is-${tone}${value.length > 1 ? ' is-expression' : ''}`}
              dir="ltr"
              title={name}
              aria-label={`הוספת סימן ${name} (${value}) לתיבה ${displayName}`}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onInsertText(value, wrap ? { wrap } : undefined)}
            >
              {display}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
