import { useEffect, useRef, useState } from 'react';
import { generateId } from '../../core/utils/idGenerator';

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

const SMART_MATH_REPLACEMENTS = [
  ['^2', '²'],
  ['^3', '³'],
  ['!=', '≠'],
  ['->', '→'],
  ['<=', '≤'],
  ['>=', '≥'],
  ['+-', '±'],
];

export function ensureSegments(box) {
  if (Array.isArray(box.segments) && box.segments.length > 0) {
    return box.segments;
  }
  return [{ id: `${box.id}-text-0`, type: 'text', value: box.text || '' }];
}

export function serializeSegmentsToText(segments) {
  return segments
    .map((segment) => {
      if (segment.type === 'fraction') {
        const numerator = (segment.numerator || '').trim();
        const denominator = (segment.denominator || '').trim();
        if (!numerator && !denominator) return '';
        return `(${numerator})/(${denominator})`;
      }
      return segment.value || '';
    })
    .join('');
}

function createFractionSegment(numerator = '', denominator = '') {
  return {
    id: generateId('frac'),
    type: 'fraction',
    numerator,
    denominator,
  };
}

function createTextSegment(value = '') {
  return {
    id: generateId('txt'),
    type: 'text',
    value,
  };
}

function getNextBoxLabel(boxes) {
  const existingLabels = new Set(boxes.map(({ label }) => label));
  let number = 1;
  while (existingLabels.has(`תיבה ${number}`)) number += 1;
  return `תיבה ${number}`;
}

function getDisplayName(box) {
  return typeof box.name === 'string' && box.name.trim()
    ? box.name.trim()
    : box.label;
}

function getFractionValues(fraction) {
  return {
    numerator: fraction?.numerator || '',
    denominator: fraction?.denominator || '',
  };
}

function getPreviewText(text) {
  const normalized = (text || '').trim().replace(/\s+/g, ' ');
  if (!normalized) return 'ריקה';
  return normalized.length > 64 ? `${normalized.slice(0, 64)}…` : normalized;
}

function getInsertion(value, insertedText, options = {}, selectionStart, selectionEnd) {
  const start = selectionStart ?? value.length;
  const end = selectionEnd ?? start;
  const selected = value.slice(start, end);
  let textToInsert = insertedText;
  let caret = start + insertedText.length;

  if (Array.isArray(options.wrap)) {
    const [prefix, suffix] = options.wrap;
    textToInsert = `${prefix}${selected}${suffix}`;
    caret = selected ? start + textToInsert.length : start + prefix.length;
  } else if (typeof options.caretOffset === 'number') {
    caret = start + options.caretOffset;
  }

  const nextValue = `${value.slice(0, start)}${textToInsert}${value.slice(end)}`;
  return {
    value: nextValue,
    caret: Math.max(0, Math.min(caret, nextValue.length)),
  };
}

function applySmartMathTyping(prevValue, nextValue, caretPos) {
  if (nextValue.length <= prevValue.length || typeof caretPos !== 'number') {
    return { value: nextValue, caret: caretPos, changed: false };
  }
  const before = nextValue.slice(0, caretPos);
  const after = nextValue.slice(caretPos);

  for (const [trigger, symbol] of SMART_MATH_REPLACEMENTS) {
    if (before.endsWith(trigger)) {
      const updatedBefore = `${before.slice(0, -trigger.length)}${symbol}`;
      return {
        value: `${updatedBefore}${after}`,
        caret: updatedBefore.length,
        changed: true,
      };
    }
  }
  return { value: nextValue, caret: caretPos, changed: false };
}

function extractLeadingTerm(text) {
  const trimmedRight = text.replace(/[ \t]+$/, '');
  if (!trimmedRight) return { prefix: text, term: '' };

  if (trimmedRight.endsWith(')')) {
    let depth = 0;
    for (let i = trimmedRight.length - 1; i >= 0; i -= 1) {
      if (trimmedRight[i] === ')') depth += 1;
      else if (trimmedRight[i] === '(') {
        depth -= 1;
        if (depth === 0) {
          return {
            prefix: trimmedRight.slice(0, i),
            term: trimmedRight.slice(i + 1, -1),
          };
        }
      }
    }
  }

  const match = trimmedRight.match(/([0-9a-zA-Z²³xXyY.']+)$/);
  if (!match) return { prefix: text, term: '' };
  return {
    prefix: trimmedRight.slice(0, trimmedRight.length - match[1].length),
    term: match[1],
  };
}

function AutoGrowSlot({
  inputRef,
  value,
  placeholder,
  className = '',
  ...props
}) {
  const mirrorText = value || placeholder || ' ';
  return (
    <span className={`casio-autogrow-wrap ${className}`} dir="ltr">
      <span className="casio-autogrow-mirror" aria-hidden="true">
        {mirrorText}
      </span>
      <input
        ref={inputRef}
        type="text"
        dir="ltr"
        value={value}
        placeholder={placeholder}
        className="casio-autogrow-input"
        autoComplete="off"
        spellCheck={false}
        {...props}
      />
    </span>
  );
}

function AutoGrowInlineTextarea({
  inputRef,
  value,
  placeholder,
  className = '',
  ...props
}) {
  const isMultiline = value.includes('\n');
  const mirrorText = value
    ? (value.endsWith('\n') ? `${value}\u200b` : value)
    : (placeholder || ' ');

  return (
    <span
      className={`casio-inline-wrap${isMultiline ? ' is-multiline' : ''} ${className}`}
      dir="auto"
    >
      <span className="casio-inline-mirror" aria-hidden="true">
        {mirrorText}
      </span>
      <textarea
        ref={inputRef}
        rows={1}
        dir="auto"
        value={value}
        placeholder={placeholder}
        className="casio-inline-textarea"
        {...props}
      />
    </span>
  );
}

function AccordionMathBox({
  box,
  isSelected,
  autoFocusOnMount,
  defaultFraction,
  lastFraction,
  onSelect,
  onUpdateBox,
  onRemoveBox,
  onBlur,
}) {
  const segments = ensureSegments(box);
  const isDraftBox = box.label === 'טיוטה';
  const displayName = getDisplayName(box);
  const nameFieldId = `notebook-name-${box.id}`;
  const panelId = `notebook-panel-${box.id}`;

  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [activeFractionId, setActiveFractionId] = useState(null);
  const [focusTarget, setFocusTarget] = useState(() => (
    autoFocusOnMount
      ? { segmentId: segments[0].id, part: 'value', caret: 0 }
      : null
  ));
  const [, setHistoryTick] = useState(0);

  const inputRefs = useRef(new Map());
  const activeFieldRef = useRef(null);
  const resizeStartSizeRef = useRef(null);
  const historyRef = useRef({ past: [], future: [] });

  const setInputRef = (key, element) => {
    if (element) inputRefs.current.set(key, element);
    else inputRefs.current.delete(key);
  };

  const focusFieldByKey = (key, caretPosition = 'end', selectAll = false) => {
    const element = inputRefs.current.get(key);
    if (!element) return false;
    element.focus();
    if (selectAll && typeof element.select === 'function') {
      element.select();
    } else if (typeof element.setSelectionRange === 'function') {
      const len = (element.value || '').length;
      const pos = caretPosition === 'start'
        ? 0
        : caretPosition === 'end'
          ? len
          : Math.max(0, Math.min(caretPosition, len));
      element.setSelectionRange(pos, pos);
    }
    return true;
  };

  useEffect(() => {
    if (!focusTarget || isCollapsed) return;
    const key = `${focusTarget.segmentId}:${focusTarget.part}`;
    const focused = focusFieldByKey(
      key,
      typeof focusTarget.caret === 'number' ? focusTarget.caret : 'end',
      Boolean(focusTarget.selectAll),
    );
    if (focused) {
      setFocusTarget(null);
    }
  }, [focusTarget, isCollapsed, segments]);

  const commitSegments = (nextSegments, nextFocus = null, { recordHistory = true } = {}) => {
    if (recordHistory) {
      historyRef.current.past.push(segments);
      if (historyRef.current.past.length > 40) historyRef.current.past.shift();
      historyRef.current.future = [];
      setHistoryTick((t) => t + 1);
    }
    onUpdateBox({
      segments: nextSegments,
      text: serializeSegmentsToText(nextSegments),
    });
    if (nextFocus) {
      setIsCollapsed(false);
      setFocusTarget(nextFocus);
    }
  };

  const handleUndo = () => {
    if (!historyRef.current.past.length) return;
    const previous = historyRef.current.past.pop();
    historyRef.current.future.push(segments);
    setHistoryTick((t) => t + 1);
    commitSegments(previous, null, { recordHistory: false });
  };

  const handleRedo = () => {
    if (!historyRef.current.future.length) return;
    const next = historyRef.current.future.pop();
    historyRef.current.past.push(segments);
    setHistoryTick((t) => t + 1);
    commitSegments(next, null, { recordHistory: false });
  };

  const updateSegment = (segmentId, patch, nextFocus = null) => {
    commitSegments(
      segments.map((segment) => (
        segment.id === segmentId ? { ...segment, ...patch } : segment
      )),
      nextFocus,
    );
  };

  const handleFocusField = (segmentId, part, element) => {
    const start = typeof element.selectionStart === 'number' ? element.selectionStart : 0;
    const end = typeof element.selectionEnd === 'number' ? element.selectionEnd : start;
    activeFieldRef.current = { segmentId, part, start, end };
    setActiveFractionId(part === 'value' ? null : segmentId);
    onSelect();
  };

  const updateFieldText = (segmentId, part, insertedText, options = {}) => {
    const segment = segments.find((item) => item.id === segmentId);
    if (!segment) return;
    const currentValue = part === 'value' ? segment.value || '' : segment[part] || '';
    const input = inputRefs.current.get(`${segmentId}:${part}`);
    const activeField = activeFieldRef.current;
    const isActive = activeField?.segmentId === segmentId && activeField?.part === part;
    const selectionStart = isActive && input === document.activeElement
      ? input.selectionStart
      : (isActive ? activeField.start : currentValue.length);
    const selectionEnd = isActive && input === document.activeElement
      ? input.selectionEnd
      : (isActive ? activeField.end : selectionStart);

    const inserted = getInsertion(
      currentValue,
      insertedText,
      options,
      selectionStart,
      selectionEnd,
    );
    const nextSegments = segments.map((item) => (
      item.id === segmentId ? { ...item, [part]: inserted.value } : item
    ));

    if (part !== 'value') setActiveFractionId(segmentId);
    activeFieldRef.current = {
      segmentId,
      part,
      start: inserted.caret,
      end: inserted.caret,
    };
    commitSegments(nextSegments, { segmentId, part, caret: inserted.caret });
  };

  const handleInsertText = (insertedText, options = {}) => {
    const activeField = activeFieldRef.current;
    const activeSegment = activeField
      ? segments.find((segment) => segment.id === activeField.segmentId)
      : null;

    if (
      activeSegment?.type === 'fraction'
      && ['numerator', 'denominator'].includes(activeField.part)
    ) {
      updateFieldText(activeSegment.id, activeField.part, insertedText, options);
      return;
    }

    const textSegment = activeSegment?.type === 'text'
      ? activeSegment
      : [...segments].reverse().find((segment) => segment.type === 'text')
        || createTextSegment('');

    if (!segments.some((segment) => segment.id === textSegment.id)) {
      const inserted = getInsertion('', insertedText, options);
      activeFieldRef.current = {
        segmentId: textSegment.id,
        part: 'value',
        start: inserted.caret,
        end: inserted.caret,
      };
      commitSegments(
        [...segments, { ...textSegment, value: inserted.value }],
        { segmentId: textSegment.id, part: 'value', caret: inserted.caret },
      );
      return;
    }

    updateFieldText(textSegment.id, 'value', insertedText, options);
  };

  const handleInsertFraction = ({ useSourceOnly = false, quotientRule = false } = {}) => {
    const activeField = activeFieldRef.current;
    const activeSegment = activeField
      ? segments.find((segment) => segment.id === activeField.segmentId)
      : null;
    const textSegment = activeSegment?.type === 'text'
      ? activeSegment
      : [...segments].reverse().find((segment) => segment.type === 'text')
        || createTextSegment('');
    const textIndex = segments.findIndex((segment) => segment.id === textSegment.id);
    const textValue = textSegment.value || '';
    const textElement = inputRefs.current.get(`${textSegment.id}:value`);
    const hasActiveTextField = activeField?.part === 'value'
      && activeField.segmentId === textSegment.id;

    const start = hasActiveTextField && textElement === document.activeElement
      ? textElement.selectionStart
      : (hasActiveTextField ? activeField.start : textValue.length);
    const end = hasActiveTextField && textElement === document.activeElement
      ? textElement.selectionEnd
      : (hasActiveTextField ? activeField.end : start);

    const selected = !useSourceOnly && !quotientRule && end > start
      ? textValue.slice(start, end)
      : '';

    let fraction;
    if (quotientRule) {
      const src = getFractionValues(defaultFraction);
      const u = src.numerator || 'u';
      const v = src.denominator || 'v';
      fraction = createFractionSegment(`()·(${v}) − (${u})·()`, `(${v})²`);
    } else {
      const initial = useSourceOnly
        ? getFractionValues(defaultFraction)
        : lastFraction || getFractionValues(defaultFraction);
      fraction = createFractionSegment(
        selected || initial.numerator,
        selected ? '' : initial.denominator,
      );
    }

    const before = createTextSegment(textValue.slice(0, start));
    const after = createTextSegment(textValue.slice(end));
    const nextSegments = [
      ...segments.slice(0, textIndex < 0 ? segments.length : textIndex),
      before,
      fraction,
      after,
      ...segments.slice(textIndex < 0 ? segments.length : textIndex + 1),
    ];

    setActiveFractionId(fraction.id);
    commitSegments(nextSegments, {
      segmentId: fraction.id,
      part: selected ? 'denominator' : 'numerator',
      ...(quotientRule ? { caret: 1 } : selected ? {} : { selectAll: true }),
    });
  };

  const insertQuickFractionFromText = (segmentIndex, rawValue, caretPos) => {
    const current = segments[segmentIndex];
    if (!current || current.type !== 'text') return;

    const beforeCursor = rawValue.slice(0, caretPos);
    const afterCursor = rawValue.slice(caretPos);
    const { prefix, term } = extractLeadingTerm(beforeCursor);

    const newFraction = createFractionSegment(term, '');
    const afterSegment = createTextSegment(afterCursor);

    const nextSegments = [
      ...segments.slice(0, segmentIndex),
      { ...current, value: prefix },
      newFraction,
      afterSegment,
      ...segments.slice(segmentIndex + 1),
    ];

    setActiveFractionId(newFraction.id);
    commitSegments(nextSegments, {
      segmentId: newFraction.id,
      part: term ? 'denominator' : 'numerator',
      caret: 0,
    });
  };

  const removeFraction = (segmentId) => {
    const index = segments.findIndex((segment) => segment.id === segmentId);
    if (index < 0) return;
    const before = segments[index - 1];
    const after = segments[index + 1];

    if (before?.type === 'text' && after?.type === 'text') {
      commitSegments([
        ...segments.slice(0, index - 1),
        { ...before, value: `${before.value}${after.value}` },
        ...segments.slice(index + 2),
      ], {
        segmentId: before.id,
        part: 'value',
        caret: before.value.length,
      });
      return;
    }

    const nextSegments = segments.filter((segment) => segment.id !== segmentId);
    if (nextSegments.length === 0) {
      const fresh = createTextSegment('');
      commitSegments([fresh], { segmentId: fresh.id, part: 'value', caret: 0 });
      return;
    }

    const adjacentText = before?.type === 'text' ? before : after;
    commitSegments(
      nextSegments,
      adjacentText?.type === 'text'
        ? {
          segmentId: adjacentText.id,
          part: 'value',
          caret: before?.type === 'text' ? adjacentText.value.length : 0,
        }
        : null,
    );
  };

  const squareFractionDenominator = (segment) => {
    const denominator = (segment?.denominator || '').trim();
    if (!denominator) return;
    const squared = denominator.startsWith('(') && denominator.endsWith(')')
      ? `${denominator}²`
      : `(${denominator})²`;
    updateSegment(
      segment.id,
      { denominator: squared },
      { segmentId: segment.id, part: 'denominator', caret: squared.length },
    );
  };

  const swapFractionParts = (segment) => {
    updateSegment(
      segment.id,
      { numerator: segment.denominator, denominator: segment.numerator },
      { segmentId: segment.id, part: 'numerator', selectAll: true },
    );
  };

  const focusBeforeFraction = (fractionIndex) => {
    const prevSegment = segments[fractionIndex - 1];
    if (prevSegment?.type === 'text') {
      focusFieldByKey(`${prevSegment.id}:value`, 'end');
      return;
    }
    if (prevSegment?.type === 'fraction') {
      focusFieldByKey(`${prevSegment.id}:denominator`, 'end');
      return;
    }
    const textSegment = createTextSegment('');
    commitSegments([
      ...segments.slice(0, fractionIndex),
      textSegment,
      ...segments.slice(fractionIndex),
    ], { segmentId: textSegment.id, part: 'value', caret: 0 });
  };

  const focusAfterFraction = (fractionIndex) => {
    const nextSegment = segments[fractionIndex + 1];
    if (nextSegment?.type === 'text') {
      focusFieldByKey(`${nextSegment.id}:value`, 'start');
      return;
    }
    if (nextSegment?.type === 'fraction') {
      focusFieldByKey(`${nextSegment.id}:numerator`, 'start');
      return;
    }
    const textSegment = createTextSegment('');
    commitSegments([
      ...segments.slice(0, fractionIndex + 1),
      textSegment,
      ...segments.slice(fractionIndex + 1),
    ], { segmentId: textSegment.id, part: 'value', caret: 0 });
  };

  const handleGlobalShortcuts = (event) => {
    if (!(event.ctrlKey || event.metaKey)) return false;
    const key = event.key.toLowerCase();
    if (key === 'z' && !event.shiftKey) {
      event.preventDefault();
      handleUndo();
      return true;
    }
    if ((key === 'z' && event.shiftKey) || key === 'y') {
      event.preventDefault();
      handleRedo();
      return true;
    }
    return false;
  };

  const rememberBoxSize = (event) => {
    if (isCollapsed) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    resizeStartSizeRef.current = {
      width: Math.round(bounds.width),
      height: Math.round(bounds.height),
    };
  };

  const saveBoxSizeAfterResize = (event) => {
    const startSize = resizeStartSizeRef.current;
    resizeStartSizeRef.current = null;
    if (!startSize || isCollapsed) return;

    const bounds = event.currentTarget.getBoundingClientRect();
    const width = Math.round(bounds.width);
    const height = Math.round(bounds.height);
    if (width === startSize.width && height === startSize.height) return;
    if (width === box.width && height === box.height) return;
    onUpdateBox({ width, height });
  };

  const activeFraction = segments.find((segment) => (
    segment.id === activeFractionId && segment.type === 'fraction'
  ));
  const hasSourceFraction = Boolean(
    defaultFraction?.numerator || defaultFraction?.denominator,
  );
  const hasFractions = segments.some((segment) => segment.type === 'fraction');
  const isSingleEmptyText = segments.length === 1
    && segments[0].type === 'text'
    && !segments[0].value;
  const canUndo = historyRef.current.past.length > 0;
  const canRedo = historyRef.current.future.length > 0;

  return (
    <section
      className={`function-notebook-box${isSelected ? ' is-selected' : ''}${isCollapsed ? ' is-collapsed' : ''}`}
      aria-label={displayName}
      onMouseDown={onSelect}
      onPointerDown={rememberBoxSize}
      onPointerUp={saveBoxSizeAfterResize}
      onPointerCancel={() => { resizeStartSizeRef.current = null; }}
      style={{
        width: box.width ? `${box.width}px` : '100%',
        height: isCollapsed ? 'auto' : `${box.height}px`,
      }}
    >
      <header className="function-notebook-box-heading function-notebook-accordion-header">
        <button
          type="button"
          className="function-notebook-accordion-toggle"
          aria-expanded={!isCollapsed}
          aria-controls={panelId}
          aria-label={isCollapsed ? `פתיחת ${displayName}` : `כיווץ ${displayName}`}
          onClick={() => {
            onSelect();
            setIsCollapsed((prev) => !prev);
          }}
        >
          <span className="function-notebook-accordion-chevron" aria-hidden="true">
            ▾
          </span>
        </button>

        {isDraftBox ? (
          <button
            type="button"
            className="function-notebook-draft-title"
            onClick={() => {
              onSelect();
              setIsCollapsed((prev) => !prev);
            }}
          >
            <strong className="function-notebook-collapsed-title">{displayName}</strong>
            {isCollapsed && (
              <span className="function-notebook-collapsed-preview">
                {getPreviewText(box.text)}
              </span>
            )}
          </button>
        ) : (
          isCollapsed ? (
            <div className="function-notebook-title-cluster is-collapsed">
              <strong className="function-notebook-collapsed-title">{displayName}</strong>
              <span className="function-notebook-collapsed-preview">
                {getPreviewText(box.text)}
              </span>
            </div>
          ) : (
            <label className="function-notebook-name-field" htmlFor={nameFieldId}>
              <span>
                שם התיבה <span className="function-notebook-optional">(לא חובה)</span>
              </span>
              <input
                id={nameFieldId}
                type="text"
                dir="auto"
                value={box.name ?? ''}
                aria-label={`שם התיבה ${box.label} (לא חובה)`}
                placeholder="למשל: תחום הגדרה"
                onFocus={onSelect}
                onChange={(event) => onUpdateBox({ name: event.target.value })}
                onBlur={onBlur}
              />
            </label>
          )
        )}

        {isConfirmingDelete ? (
          <div
            className="function-notebook-delete-confirm"
            role="alertdialog"
            aria-labelledby={`notebook-delete-message-${box.id}`}
          >
            <p id={`notebook-delete-message-${box.id}`}>
              למחוק את „{displayName}”? לא ניתן לשחזר את התוכן.
            </p>
            <button
              type="button"
              className="function-notebook-delete-cancel"
              onClick={() => setIsConfirmingDelete(false)}
            >
              ביטול
            </button>
            <button
              type="button"
              className="function-notebook-delete-confirm-button"
              onClick={onRemoveBox}
            >
              מחיקה
            </button>
          </div>
        ) : !isDraftBox && (
          <button
            type="button"
            className="function-notebook-remove-box"
            aria-label={`מחיקת ${displayName}`}
            onClick={() => {
              if ((box.text || '').trim()) setIsConfirmingDelete(true);
              else onRemoveBox();
            }}
          >
            <span aria-hidden="true">×</span>
          </button>
        )}
      </header>

      <div
        id={panelId}
        className="function-notebook-accordion-body"
        hidden={isCollapsed}
      >
        <div
          className="function-notebook-box-toolbar function-notebook-symbol-tools"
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
              onClick={() => handleInsertFraction()}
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
                onClick={() => handleInsertFraction({ useSourceOnly: true })}
              >
                פונקציית המקור
              </button>
            )}

            {hasSourceFraction && (
              <button
                type="button"
                className="function-notebook-symbol-button is-template is-expression"
                title="הכנסת תבנית כלל המנה לגזירה"
                aria-label={`הוספת תבנית כלל המנה לתיבה ${displayName}`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => handleInsertFraction({ quotientRule: true })}
              >
                כלל מנה
              </button>
            )}

            <button
              type="button"
              className="function-notebook-symbol-button is-math is-expression"
              title="העלאת המכנה בשבר הפעיל בריבוע"
              aria-label={`העלאת המכנה בריבוע לתיבה ${displayName}`}
              disabled={!activeFraction?.denominator?.trim()}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => squareFractionDenominator(activeFraction)}
            >
              מכנה²
            </button>

            <span className="function-notebook-history-tools">
              <button
                type="button"
                className="function-notebook-symbol-button is-history"
                title="ביטול (Ctrl+Z)"
                aria-label={`ביטול פעולה אחרונה בתיבה ${displayName}`}
                disabled={!canUndo}
                onMouseDown={(event) => event.preventDefault()}
                onClick={handleUndo}
              >
                ↶
              </button>
              <button
                type="button"
                className="function-notebook-symbol-button is-history"
                title="שחזור (Ctrl+Y)"
                aria-label={`שחזור פעולה בתיבה ${displayName}`}
                disabled={!canRedo}
                onMouseDown={(event) => event.preventDefault()}
                onClick={handleRedo}
              >
                ↷
              </button>
            </span>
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
                  onClick={() => handleInsertText(value, wrap ? { wrap } : undefined)}
                >
                  {display}
                </button>
              ))}
            </div>
          ))}
        </div>

        <div className="casio-editor-shell">
          <div
            className={`casio-notebook-surface${hasFractions ? ' has-fractions' : ''}`}
            onClick={(event) => {
              if (event.target !== event.currentTarget) return;
              const lastSegment = segments[segments.length - 1];
              if (lastSegment?.type === 'text') {
                focusFieldByKey(`${lastSegment.id}:value`, 'end');
                return;
              }
              const textSegment = createTextSegment('');
              commitSegments([...segments, textSegment], {
                segmentId: textSegment.id,
                part: 'value',
                caret: 0,
              });
            }}
          >
            {segments.map((segment, index) => {
              if (segment.type === 'text') {
                const fieldKey = `${segment.id}:value`;
                const onFieldFocus = (event) => (
                  handleFocusField(segment.id, 'value', event.currentTarget)
                );

                const handleTextChange = (event) => {
                  const el = event.currentTarget;
                  const rawValue = el.value;
                  const caretPos = el.selectionStart ?? rawValue.length;

                  if (
                    rawValue.length > segment.value.length
                    && rawValue.slice(0, caretPos).endsWith('//')
                  ) {
                    const cleaned = `${rawValue.slice(0, caretPos - 2)}${rawValue.slice(caretPos)}`;
                    insertQuickFractionFromText(index, cleaned, caretPos - 2);
                    return;
                  }

                  const smart = applySmartMathTyping(segment.value, rawValue, caretPos);
                  onFieldFocus(event);
                  if (smart.changed) {
                    updateSegment(
                      segment.id,
                      { value: smart.value },
                      { segmentId: segment.id, part: 'value', caret: smart.caret },
                    );
                  } else {
                    updateSegment(segment.id, { value: rawValue });
                  }
                };

                const handleTextKeyDown = (event) => {
                  if (handleGlobalShortcuts(event)) return;
                  const el = event.currentTarget;
                  const start = el.selectionStart ?? 0;
                  const end = el.selectionEnd ?? 0;
                  const isCollapsed = start === end;

                  if (
                    (event.ctrlKey || event.metaKey || event.altKey)
                    && event.key === '/'
                  ) {
                    event.preventDefault();
                    insertQuickFractionFromText(index, segment.value, start);
                    return;
                  }

                  if (event.key === 'ArrowRight' && isCollapsed && end === segment.value.length) {
                    const next = segments[index + 1];
                    if (next?.type === 'fraction') {
                      event.preventDefault();
                      focusFieldByKey(`${next.id}:numerator`, 'start');
                    }
                    return;
                  }

                  if (event.key === 'ArrowLeft' && isCollapsed && start === 0) {
                    const prev = segments[index - 1];
                    if (prev?.type === 'fraction') {
                      event.preventDefault();
                      focusFieldByKey(`${prev.id}:denominator`, 'end');
                    }
                    return;
                  }

                  if (event.key === 'Backspace' && isCollapsed && start === 0) {
                    const prev = segments[index - 1];
                    if (prev?.type === 'fraction') {
                      event.preventDefault();
                      if (!prev.numerator && !prev.denominator) {
                        removeFraction(prev.id);
                      } else {
                        focusFieldByKey(`${prev.id}:denominator`, 'end');
                      }
                    }
                  }
                };

                if (!hasFractions) {
                  return (
                    <textarea
                      key={segment.id}
                      ref={(element) => setInputRef(fieldKey, element)}
                      className={`casio-text-segment is-full${isSingleEmptyText ? ' is-empty' : ''}`}
                      aria-label={displayName}
                      dir="auto"
                      rows={Math.max(4, segment.value.split('\n').length + 1)}
                      value={segment.value}
                      placeholder="כתבו כאן את דרך הפתרון… (טיפ: Ctrl+/ או // לשבר מהיר, ^2 לחזקה)"
                      onFocus={onFieldFocus}
                      onClick={onFieldFocus}
                      onKeyUp={onFieldFocus}
                      onSelect={onFieldFocus}
                      onKeyDown={handleTextKeyDown}
                      onChange={handleTextChange}
                      onBlur={onBlur}
                    />
                  );
                }

                return (
                  <AutoGrowInlineTextarea
                    key={segment.id}
                    inputRef={(element) => setInputRef(fieldKey, element)}
                    aria-label={index === 0 ? displayName : `${displayName} המשך ${index}`}
                    value={segment.value}
                    placeholder={index === 0 && !segment.value ? ' ' : ''}
                    onFocus={onFieldFocus}
                    onClick={onFieldFocus}
                    onKeyUp={onFieldFocus}
                    onSelect={onFieldFocus}
                    onKeyDown={handleTextKeyDown}
                    onChange={handleTextChange}
                    onBlur={onBlur}
                  />
                );
              }

              const numeratorKey = `${segment.id}:numerator`;
              const denominatorKey = `${segment.id}:denominator`;
              const numeratorPlaceholder = defaultFraction?.numerator || '□';
              const denominatorPlaceholder = defaultFraction?.denominator || '□';

              const handleFractionChange = (part, event) => {
                const el = event.currentTarget;
                const rawValue = el.value;
                const caretPos = el.selectionStart ?? rawValue.length;
                const prevValue = segment[part] || '';
                const smart = applySmartMathTyping(prevValue, rawValue, caretPos);

                handleFocusField(segment.id, part, el);
                if (smart.changed) {
                  updateSegment(
                    segment.id,
                    { [part]: smart.value },
                    { segmentId: segment.id, part, caret: smart.caret },
                  );
                } else {
                  updateSegment(segment.id, { [part]: rawValue });
                }
              };

              return (
                <span
                  key={segment.id}
                  className="casio-fraction-block"
                  dir="ltr"
                  role="group"
                  aria-label={`שבר בתוך ${displayName}`}
                >
                  <span className="casio-fraction-actions">
                    <button
                      type="button"
                      className="casio-fraction-mini-btn"
                      title="העלאת מכנה בריבוע"
                      aria-label="העלאת מכנה השבר בריבוע"
                      tabIndex={-1}
                      disabled={!segment.denominator?.trim()}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => squareFractionDenominator(segment)}
                    >
                      ²
                    </button>
                    <button
                      type="button"
                      className="casio-fraction-mini-btn"
                      title="החלפת מונה ומכנה"
                      aria-label="החלפת מונה ומכנה"
                      tabIndex={-1}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => swapFractionParts(segment)}
                    >
                      ⇅
                    </button>
                    <button
                      type="button"
                      className="casio-fraction-remove"
                      title="מחיקת שבר"
                      aria-label="מחיקת שבר"
                      tabIndex={-1}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => removeFraction(segment.id)}
                    >
                      ×
                    </button>
                  </span>

                  <span className="casio-fraction-stack">
                    <AutoGrowSlot
                      inputRef={(element) => setInputRef(numeratorKey, element)}
                      className={`casio-slot casio-slot-numerator${!segment.numerator ? ' is-empty' : ''}`}
                      aria-label={`מונה לתיבה ${displayName}`}
                      placeholder={numeratorPlaceholder}
                      value={segment.numerator}
                      onFocus={(e) => handleFocusField(segment.id, 'numerator', e.currentTarget)}
                      onClick={(e) => handleFocusField(segment.id, 'numerator', e.currentTarget)}
                      onSelect={(e) => handleFocusField(segment.id, 'numerator', e.currentTarget)}
                      onKeyDown={(event) => {
                        if (handleGlobalShortcuts(event)) return;
                        const el = event.currentTarget;
                        const start = el.selectionStart ?? 0;
                        const end = el.selectionEnd ?? 0;
                        const isCollapsed = start === end;

                        if (event.key === 'Enter' || event.key === 'ArrowDown') {
                          event.preventDefault();
                          focusFieldByKey(denominatorKey, 'end', true);
                        } else if (event.key === 'ArrowLeft' && isCollapsed && start === 0) {
                          event.preventDefault();
                          focusBeforeFraction(index);
                        } else if (
                          event.key === 'ArrowRight'
                          && isCollapsed
                          && end === segment.numerator.length
                        ) {
                          event.preventDefault();
                          focusAfterFraction(index);
                        } else if (
                          event.key === 'Backspace'
                          && !segment.numerator
                          && !segment.denominator
                        ) {
                          event.preventDefault();
                          removeFraction(segment.id);
                        }
                      }}
                      onChange={(event) => handleFractionChange('numerator', event)}
                      onBlur={onBlur}
                    />
                    <span className="casio-fraction-bar" aria-hidden="true" />
                    <AutoGrowSlot
                      inputRef={(element) => setInputRef(denominatorKey, element)}
                      className={`casio-slot casio-slot-denominator${!segment.denominator ? ' is-empty' : ''}`}
                      aria-label={`מכנה לתיבה ${displayName}`}
                      placeholder={denominatorPlaceholder}
                      value={segment.denominator}
                      onFocus={(e) => handleFocusField(segment.id, 'denominator', e.currentTarget)}
                      onClick={(e) => handleFocusField(segment.id, 'denominator', e.currentTarget)}
                      onSelect={(e) => handleFocusField(segment.id, 'denominator', e.currentTarget)}
                      onKeyDown={(event) => {
                        if (handleGlobalShortcuts(event)) return;
                        const el = event.currentTarget;
                        const start = el.selectionStart ?? 0;
                        const end = el.selectionEnd ?? 0;
                        const isCollapsed = start === end;

                        if (event.key === 'ArrowUp') {
                          event.preventDefault();
                          focusFieldByKey(numeratorKey, 'end', true);
                        } else if (
                          event.key === 'Enter'
                          || (event.key === 'ArrowRight' && isCollapsed && end === segment.denominator.length)
                        ) {
                          event.preventDefault();
                          focusAfterFraction(index);
                        } else if (event.key === 'ArrowLeft' && isCollapsed && start === 0) {
                          event.preventDefault();
                          focusBeforeFraction(index);
                        } else if (
                          event.key === 'Backspace'
                          && !segment.numerator
                          && !segment.denominator
                        ) {
                          event.preventDefault();
                          removeFraction(segment.id);
                        }
                      }}
                      onChange={(event) => handleFractionChange('denominator', event)}
                      onBlur={onBlur}
                    />
                  </span>
                </span>
              );
            })}
          </div>

          <div className="casio-editor-hints" aria-hidden="true">
            <span><kbd>Ctrl</kbd>+<kbd>/</kbd> או <kbd>//</kbd> שבר מהיר</span>
            <span><kbd>^2</kbd> חזקה</span>
            <span><kbd>!=</kbd> שונה</span>
            <span><kbd>↑</kbd><kbd>↓</kbd> ניווט בשבר</span>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function FunctionNotebook({
  workspace,
  defaultFraction = null,
  onWorkspaceChange,
  onBlur,
}) {
  const boxes = Array.isArray(workspace.boxes) ? workspace.boxes : [];
  const [newlyAddedBoxId, setNewlyAddedBoxId] = useState(null);
  const [activeBoxId, setActiveBoxId] = useState(
    workspace.selectedBoxId || boxes[0]?.id || null,
  );
  const activeBox = boxes.find(({ id }) => id === activeBoxId)
    || boxes.find(({ id }) => id === workspace.selectedBoxId)
    || boxes[0]
    || null;

  const updateBoxes = (nextBoxes, selectedBoxId = workspace.selectedBoxId) => {
    const text = nextBoxes
      .map((box, index) => {
        const answer = (box.text || '').trim();
        if (!answer) return '';
        const name = typeof box.name === 'string' ? box.name.trim() : '';
        const heading = name || (index === 0 ? '' : box.label);
        return heading ? `${heading}:\n${answer}` : answer;
      })
      .filter(Boolean)
      .join('\n\n');
    onWorkspaceChange({
      boxes: nextBoxes,
      selectedBoxId,
      text,
      pageHeight: nextBoxes[0]?.height || workspace.pageHeight,
    });
  };

  const updateBox = (boxId, patch) => {
    updateBoxes(boxes.map((box) => (
      box.id === boxId ? { ...box, ...patch } : box
    )));
  };

  const selectBox = (boxId) => {
    setActiveBoxId(boxId);
    if (workspace.selectedBoxId !== boxId) {
      onWorkspaceChange({ selectedBoxId: boxId });
    }
  };

  const getLastFraction = () => {
    for (let boxIndex = boxes.length - 1; boxIndex >= 0; boxIndex -= 1) {
      const segments = ensureSegments(boxes[boxIndex]);
      for (let segmentIndex = segments.length - 1; segmentIndex >= 0; segmentIndex -= 1) {
        const segment = segments[segmentIndex];
        if (segment.type === 'fraction') return getFractionValues(segment);
      }
    }
    return null;
  };

  const addBox = () => {
    const box = {
      id: generateId('notebook-box'),
      label: getNextBoxLabel(boxes),
      name: '',
      text: '',
      width: null,
      height: 420,
    };
    setNewlyAddedBoxId(box.id);
    setActiveBoxId(box.id);
    updateBoxes([...boxes, box], box.id);
  };

  const removeBox = (boxId) => {
    const boxToRemove = boxes.find((box) => box.id === boxId);
    if (!boxToRemove || boxToRemove.label === 'טיוטה') return;

    const index = boxes.indexOf(boxToRemove);
    const nextBoxes = boxes.filter((box) => box.id !== boxId);
    const nextSelectedBoxId = workspace.selectedBoxId === boxId || activeBoxId === boxId
      ? nextBoxes[Math.min(index, nextBoxes.length - 1)]?.id || null
      : workspace.selectedBoxId;
    if (activeBoxId === boxId) {
      setActiveBoxId(nextSelectedBoxId || nextBoxes[0]?.id || null);
    }
    updateBoxes(nextBoxes, nextSelectedBoxId);
  };

  const lastFraction = getLastFraction();

  return (
    <section
      id="function-notebook"
      className="function-notebook"
      aria-label="סביבת הכתיבה"
    >
      <header className="function-notebook-heading">
        <div>
          <h4>מחברת הפתרון</h4>
          <p>כתבו את דרך הפתרון בדפים נפרדים, והוסיפו דף נוסף לפי הצורך.</p>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={addBox}
          aria-label="הוספת דף כתיבה"
        >
          + דף חדש
        </button>
      </header>

      {boxes.length > 0 ? (
        <div className="function-notebook-boxes">
          {boxes.map((box) => (
            <AccordionMathBox
              key={box.id}
              box={box}
              isSelected={activeBox?.id === box.id}
              autoFocusOnMount={box.id === newlyAddedBoxId}
              defaultFraction={defaultFraction}
              lastFraction={lastFraction}
              onSelect={() => selectBox(box.id)}
              onUpdateBox={(patch) => updateBox(box.id, patch)}
              onRemoveBox={() => removeBox(box.id)}
              onBlur={onBlur}
            />
          ))}
        </div>
      ) : (
        <p className="function-notebook-empty">
          עדיין אין דפי כתיבה. לחצו על „דף חדש” כדי להתחיל.
        </p>
      )}
    </section>
  );
}
