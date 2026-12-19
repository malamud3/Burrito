import { useState } from 'react';

const editIcons = {
  undo: 'M9 5 4 10l5 5M4 10h10a6 6 0 0 1 6 6v2',
  redo: 'm15 5 5 5-5 5m5-5H10a6 6 0 0 0-6 6v2',
  left: 'm15 6-6 6 6 6',
  right: 'm9 6 6 6-6 6',
  enter: 'M20 5v10H4m5-5-5 5 5 5',
  backspace: 'M9 5h12v14H9l-7-7zM12 9l6 6m0-6-6 6',
  space: 'M3 11v5h18v-5',
};

// Math is entered left to right, including on the Hebrew notebook page.
export default function ExamKeyboard({
  compact, onToggleCompact,
  displayName, source, onInsert, onFraction, onEdit, onUndo, onRedo, canUndo, canRedo,
}) {
  const [more, setMore] = useState(false);
  const [numbers, setNumbers] = useState(false);
  const fn = source.name;
  const derivative = fn.replace('(', "'(");

  function key(group, id, label, title, action, { span = 1, disabled = false, icon } = {}) {
    return (
      <button
        type="button"
        key={`${group}.${id}`}
        data-button-group={group}
        data-button-id={`${group}.${id}`}
        data-button-label={label}
        style={span > 1 ? { gridColumn: `span ${span}` } : undefined}
        title={title}
        aria-label={`${title} לתיבה ${displayName}`}
        disabled={disabled}
        onMouseDown={event => event.preventDefault()}
        onClick={action}
      >
        {editIcons[id] ? (
          <svg viewBox="0 0 24 24" aria-hidden="true" className="function-notebook-history-icon">
            <path d={editIcons[id]} />
          </svg>
        ) : icon || label}
      </button>
    );
  }

  function symbol(value, name, group = 'notation', label = value, options) {
    return key(group, value, label, `הוספת סימן ${name} (${value})`, () => onInsert(value, options));
  }

  function superscript(value, name, sign) {
    return key('notation', value, '□' + value, `הוספת סימן ${name} (${value})`, () => onInsert(value), {
      icon: <span className="exam-exponent" aria-hidden="true">{sign}</span>,
    });
  }

  function edit(id, label, title, span = 1) {
    return key('editing', id, label, title, () => onEdit(id), { span });
  }

  function toggle(id, label, selected, onClick) {
    return (
      <button type="button" data-button-id={`keyboard.${id}`} data-button-group="keyboard"
        data-next-value={JSON.stringify(id === 'numbers' ? !selected : id)} aria-pressed={selected}
        onMouseDown={event => event.preventDefault()} onClick={onClick}>
        {label}
      </button>
    );
  }

  const historyKeys = <>
    {key('fraction', 'undo', '↶', 'ביטול פעולה אחרונה', onUndo, { disabled: !canUndo })}
    {key('fraction', 'redo', '↷', 'שחזור פעולה', onRedo, { disabled: !canRedo })}
  </>;
  const sizeLabel = compact ? 'הרחבת המקלדת' : 'צמצום המקלדת';
  const sizeButton = <button type="button" className="keyboard-size" aria-label={sizeLabel} title={sizeLabel}
    data-button-group="keyboard" data-button-id="keyboard.compact"
    data-next-value={JSON.stringify(!compact)} aria-expanded={!compact}
    onMouseDown={event => event.preventDefault()} onClick={onToggleCompact}>
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor"
      strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8">
      <path d={compact ? 'M4 5h12M5 10l5 5 5-5' : 'M4 5h12M5 15l5-5 5 5'} />
    </svg>
    {compact && 'מקלדת מלאה'}
  </button>;

  if (compact) return <div className="exam-keyboard compact" role="group" aria-label={`סימנים מתמטיים לתיבה ${displayName}`}>
    {sizeButton}
    {key('fraction', 'insert', 'שבר', 'הוספת שבר', () => onFraction())}
    {symbol('x', 'משתנה x')}
    {symbol('y', 'משתנה y')}
    {superscript('²', 'חזקה שנייה', '2')}
    {symbol('=', 'שווה', 'operations')}
    {historyKeys}
  </div>;

  return (
    <div className="exam-keyboard" role="group" aria-label={`סימנים מתמטיים לתיבה ${displayName}`}>
      <div className="exam-keyboard-menu">
        <div className="exam-keyboard-choice">
          {toggle('common', 'נפוצים', !more, () => setMore(false))}
          {toggle('more', 'עוד סימנים', more, () => setMore(true))}
        </div>
        {toggle('numbers', 'מספרים ועריכה', numbers, () => setNumbers(!numbers))}
        <div className="exam-fraction-keys">
          {key('fraction', 'insert', 'שבר', 'הוספת שבר', () => onFraction(), {
            icon: <>
              <span className="casio-fraction-glyph" aria-hidden="true">
                <span className="casio-glyph-box" />
                <span className="casio-glyph-bar" />
                <span className="casio-glyph-box" />
              </span>
              שבר
            </>,
          })}
          {key('fraction', 'source', 'פונקציית המקור', 'הוספת פונקציית המקור',
            () => onFraction({ useSourceOnly: true }))}
        </div>
        {sizeButton}
      </div>
      <div className="exam-key-layout" dir="ltr">
        <div className="exam-math-keys">
          {more ? <>
            {superscript('³', 'חזקה שלישית', '3')}
            {superscript('⁴', 'חזקה רביעית', '4')}
            {symbol('∪', 'איחוד')}
            {symbol('[]', 'סוגריים מרובעים', 'operations', '[ ]', { wrap: ['[', ']'] })}
            {symbol('≤', 'קטן או שווה')}
            {symbol('≥', 'גדול או שווה')}
            {symbol('∞', 'אינסוף')}
            {symbol('→', 'שואף ל')}
            {key('notation', 'lim', 'lim', 'הוספת סימן גבול', () => onInsert('lim '), { span: 2 })}
            {superscript('⁻', 'מינוס עילי', '−')}
            {superscript('⁺', 'פלוס עילי', '+')}
          </> : <>
            {symbol('x', 'משתנה x')}
            {symbol('y', 'משתנה y')}
            {symbol(fn, 'פונקציה', 'expressions', fn, { functionCall: true })}
            {symbol(derivative, 'נגזרת', 'expressions', derivative.replace("'", '′'), { functionCall: true })}
            {superscript('²', 'חזקה שנייה', '2')}
            {symbol('√', 'שורש ריבועי', 'operations', '√', { wrap: ['√(', ')'] })}
            {symbol('↘', 'ירידה')}
            {symbol('↗', 'עלייה')}
            {symbol('<', 'קטן מ')}
            {symbol('>', 'גדול מ')}
            {symbol('≠', 'שונה מ')}
            {symbol('±', 'פלוס או מינוס', 'operations')}
          </>}
        </div>
        <div className="exam-operation-keys">
          {symbol('+', 'פלוס', 'operations')}
          {symbol('−', 'מינוס', 'operations')}
          {symbol('×', 'כפל', 'operations')}
          {symbol('(', 'פתיחת סוגריים', 'operations')}
          {symbol(')', 'סיום סוגריים', 'operations')}
          {symbol('÷', 'חילוק', 'operations')}
          {symbol('=', 'שווה', 'operations')}
          {historyKeys}
        </div>
        {numbers && (
          <div className="exam-number-keys">
            <div className="exam-digits">
              {['7', '8', '9', '4', '5', '6', '1', '2', '3', '0'].map(digit => symbol(digit, digit, 'numbers'))}
              {symbol('.', 'נקודה עשרונית', 'numbers')}
              {symbol(',', 'פסיק', 'numbers')}
            </div>
            <div className="exam-edit-keys">
              {edit('backspace', '⌫', 'מחיקה לאחור', 2)}
              {edit('left', '‹', 'הזזת הסמן שמאלה')}
              {edit('right', '›', 'הזזת הסמן ימינה')}
              {key('editing', 'space', '␣', 'הוספת רווח', () => onInsert(' '), { span: 2 })}
              {edit('enter', '↵', 'מעבר לשורה הבאה או לשדה הבא בשבר', 2)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
