import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useResearch } from '../../context/ResearchContext';
import { notebookBox } from '../../services/researchTracker';
import { generateId } from '../../core/utils/idGenerator';
import { notebookRows, raiseExpression, tableRows, tableText } from './notebookMath';
import ExamKeyboard from './ExamKeyboard';
import SolutionPlan, { PinnedFinding } from './SolutionPlan';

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
  ['^4', '⁴'],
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
  let caret = start + textToInsert.length;

  if (options.functionCall && selected) {
    textToInsert = insertedText.replace('(x)', () => `(${selected})`);
    caret = start + textToInsert.length;
  } else if (Array.isArray(options.wrap)) {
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

  const match = trimmedRight.match(/([0-9a-zA-Z²³⁴.']+)$/);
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
        size={1}
        className="casio-autogrow-input"
        autoComplete="off"
        spellCheck={false}
        {...props}
      />
    </span>
  );
}

function AutoGrowInlineTextarea({ inputRef, value, ...props }) {
  return (
    <span className="casio-inline-wrap" dir="auto">
      <span className="casio-inline-mirror" aria-hidden="true">
        {value || ' '}
      </span>
      <textarea
        ref={inputRef}
        rows={1}
        dir="auto"
        value={value}
        cols={1}
        className="casio-inline-textarea"
        {...props}
      />
    </span>
  );
}

function AccordionMathBox({
  box,
  compactKeyboard,
  onToggleKeyboard,
  isSelected,
  autoFocusOnMount,
  paged,
  defaultFraction,
  lastFraction,
  onSelect,
  onUpdateBox,
  onRemoveBox,
  onBlur,
}) {
  const segments = ensureSegments(box);
  const research = useResearch();
  const isDraftBox = box.label === 'טיוטה';
  const displayName = getDisplayName(box);
  const nameFieldId = `notebook-name-${box.id}`;
  const panelId = `notebook-panel-${box.id}`;

  const [collapsed, setIsCollapsed] = useState(Boolean(box.collapsed));
  const isCollapsed = paged ? Boolean(box.collapsed) : collapsed;
  const columns = box.tableColumns;
  const snapshot = { segments, columns };
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [activeFractionId, setActiveFractionId] = useState(null);
  const [focusTarget, setFocusTarget] = useState(() => (
    autoFocusOnMount
      ? { segmentId: segments[0].id, part: 'value', caret: 0 }
      : null
  ));
  const [, setHistoryTick] = useState(0);

  const surfaceRef = useRef(null);
  const inputRefs = useRef(new Map());
  const activeFieldRef = useRef(null);
  const historyRef = useRef({ past: [], future: [] });
  const wasSelected = useRef(isSelected);

  useEffect(() => {
    if (!paged || !isSelected) return;
    const keepFieldVisible = () => {
      const field = document.activeElement;
      if (surfaceRef.current?.contains(field)) {
        field.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      }
    };
    window.addEventListener('resize', keepFieldVisible);
    return () => window.removeEventListener('resize', keepFieldVisible);
  }, [paged, isSelected]);

  useLayoutEffect(() => {
    const switched = paged && isSelected && !wasSelected.current;
    wasSelected.current = isSelected;
    if (!isSelected) setIsConfirmingDelete(false);
    if (!switched || isCollapsed) return;
    const active = activeFieldRef.current;
    const last = segments.at(-1);
    setFocusTarget(active && segments.some(item => item.id === active.segmentId)
      ? { segmentId: active.segmentId, part: active.part, caret: active.end }
      : { segmentId: last.id, part: last.type === 'fraction' ? 'denominator' : 'value' });
  }, [paged, isSelected, isCollapsed, segments]);

  const setInputRef = (key, element) => {
    if (element) inputRefs.current.set(key, element);
    else inputRefs.current.delete(key);
  };

  // An inline text segment can span several visual rows. Store selections in
  // segment coordinates so a toolbar action still inserts at the exact caret.
  const focusFieldByKey = (key, caretPosition = 'end', selectAll = false) => {
    let element = inputRefs.current.get(key);
    if (!element) return false;
    const position = caretPosition === 'end' ? Infinity : caretPosition === 'start' ? 0 : caretPosition;
    for (let line = 1; ; line++) {
      const next = inputRefs.current.get(`${key}:${line}`);
      if (!next || Number(next.dataset.offset) > position) break;
      element = next;
    }
    element.focus();
    if (selectAll) element.select();
    else {
      const pos = Math.min(element.value.length, Math.max(0, position - Number(element.dataset.offset || 0)));
      element.setSelectionRange(pos, pos);
    }
    // In a scrolled notebook the caret alone can be visible while the denominator is hidden.
    const row = element.closest('.notebook-line');
    if (paged && row?.querySelector('.casio-fraction-block') && row.offsetHeight <= surfaceRef.current.clientHeight) {
      row.scrollIntoView?.({ block: 'nearest' });
    }
    return true;
  };

  const selectionFor = (segmentId, part, fallback) => {
    const active = activeFieldRef.current;
    if (active?.segmentId !== segmentId || active.part !== part) return { start: fallback, end: fallback };
    const element = active.element;
    if (element !== document.activeElement) return active;
    const offset = Number(element.dataset.offset || 0);
    return { start: offset + element.selectionStart, end: offset + element.selectionEnd };
  };

  useLayoutEffect(() => {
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

  const commitSegments = (nextSegments, nextFocus = null, { recordHistory = true, width = columns, command } = {}) => {
    if (recordHistory) {
      historyRef.current.past.push(snapshot);
      if (historyRef.current.past.length > 40) historyRef.current.past.shift();
      historyRef.current.future = [];
      setHistoryTick((t) => t + 1);
    }
    // Keep focus inside the page if React is about to unmount the active field.
    if (nextFocus && surfaceRef.current?.contains(document.activeElement)) {
      const field = activeFieldRef.current;
      const next = nextSegments.find(item => item.id === field?.segmentId);
      const offset = Number(field?.element?.dataset.offset || 0);
      if (!next || nextSegments.length !== segments.length ||
          (offset && next.value?.[offset - 1] !== '\n')) {
        surfaceRef.current.focus({ preventScroll: true });
      }
    }
    onUpdateBox({
      segments: nextSegments,
      ...(width ? { tableColumns: width } : {}),
      text: width ? tableText(nextSegments, width) : serializeSegmentsToText(nextSegments),
    }, command);
    if (nextFocus) {
      if (!paged) setIsCollapsed(false);
      setFocusTarget(nextFocus);
    }
  };

  const restoreHistory = ({ segments: items, columns: width }, command) => {
    const field = activeFieldRef.current;
    const retained = field && items.some(item => item.id === field.segmentId);
    const last = items.at(-1);
    commitSegments(items, retained
      ? { segmentId: field.segmentId, part: field.part, caret: field.start }
      : { segmentId: last.id, part: last.type === 'text' ? 'value' : 'denominator' },
    { recordHistory: false, width, command });
  };

  const handleUndo = () => {
    if (!historyRef.current.past.length) return;
    const previous = historyRef.current.past.pop();
    historyRef.current.future.push(snapshot);
    setHistoryTick((t) => t + 1);
    restoreHistory(previous, 'undo');
  };

  const handleRedo = () => {
    if (!historyRef.current.future.length) return;
    const next = historyRef.current.future.pop();
    historyRef.current.past.push(snapshot);
    setHistoryTick((t) => t + 1);
    restoreHistory(next, 'redo');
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
    const offset = Number(element.dataset.offset || 0);
    const start = offset + element.selectionStart;
    const end = offset + element.selectionEnd;
    activeFieldRef.current = { segmentId, part, start, end, element };
    setActiveFractionId(part === 'value' ? null : segmentId);
    onSelect();
  };

  const updateFieldText = (segmentId, part, insertedText, options = {}) => {
    const segment = segments.find((item) => item.id === segmentId);
    if (!segment) return;
    const currentValue = part === 'value' ? segment.value || '' : segment[part] || '';
    const { start: selectionStart, end: selectionEnd } = selectionFor(segmentId, part, currentValue.length);
    if (paged && ['²', '³', '⁴'].includes(insertedText)) {
      const selected = currentValue.slice(selectionStart, selectionEnd);
      const index = segments.indexOf(segment);
      // A stacked fraction is one base, even though its fields are separate from the surrounding text.
      if (part === 'value' && selectionEnd === 0 && segments[index - 1]?.type === 'fraction'
          && segments[index - 2]?.type === 'text') {
        const before = segments[index - 2];
        const next = [...segments];
        next[index - 2] = { ...before, value: before.value + '(' };
        next[index] = { ...segment, value: ')' + insertedText + currentValue };
        commitSegments(next, { segmentId, part, caret: 2 });
        return;
      }
      if (selected) {
        insertedText = raiseExpression(selected, insertedText);
      } else if (!/[a-zA-Z0-9)]$/.test(currentValue.slice(0, selectionStart))) {
        insertedText = `()${insertedText}`;
        options = { caretOffset: 1 };
      }
    }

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
      element: activeFieldRef.current?.element,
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

  const handleInsertFraction = ({ useSourceOnly = false } = {}) => {
    const activeField = activeFieldRef.current;
    const activeSegment = activeField
      ? segments.find((segment) => segment.id === activeField.segmentId)
      : null;
    // Fraction slots are single-line fields. Keep a nested quotient in the active slot.
    if (paged && (columns || activeSegment?.type === 'fraction')) {
      if (useSourceOnly) {
        handleInsertText(`(${defaultFraction.numerator})/(${defaultFraction.denominator})`);
      } else {
        const field = activeSegment || segments.at(-1);
        const part = activeField?.part || 'value';
        const { start, end } = selectionFor(field.id, part, 0);
        const term = field[part].slice(start, end);
        handleInsertText(`(${term})/()`, { caretOffset: term ? term.length + 4 : 1 });
      }
      return;
    }
    const textSegment = activeSegment?.type === 'text'
      ? activeSegment
      : [...segments].reverse().find((segment) => segment.type === 'text')
        || createTextSegment('');
    const textIndex = segments.findIndex((segment) => segment.id === textSegment.id);
    const textValue = textSegment.value || '';
    const { start, end } = selectionFor(textSegment.id, 'value', textValue.length);

    const selected = !useSourceOnly && end > start
      ? textValue.slice(start, end)
      : '';

    const initial = useSourceOnly
      ? getFractionValues(defaultFraction)
      : paged ? getFractionValues() : lastFraction || getFractionValues(defaultFraction);
    const fraction = createFractionSegment(
      selected || initial.numerator,
      selected ? '' : initial.denominator,
    );

    const before = createTextSegment(textValue.slice(0, start));
    const after = createTextSegment(textValue.slice(end));
    const nextSegments = [
      ...segments.slice(0, textIndex < 0 ? segments.length : textIndex),
      before,
      fraction,
      after,
      ...segments.slice(textIndex < 0 ? segments.length : textIndex + 1),
    ];

    // A copied expression is complete. Continue typing beside it without replacing its numerator.
    commitSegments(nextSegments, paged && useSourceOnly ? {
      segmentId: after.id, part: 'value', caret: 0,
    } : {
      segmentId: fraction.id,
      part: selected ? 'denominator' : 'numerator',
      selectAll: !selected,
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
    const squared = raiseExpression(denominator);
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

  const handleKeyboardEdit = (action) => {
    const active = activeFieldRef.current;
    const segment = segments.find(item => item.id === active?.segmentId) || segments.at(-1);
    const index = segments.indexOf(segment);
    const part = segment.type === 'text' ? 'value' : active?.part || 'denominator';
    const value = segment[part];
    const { start, end } = selectionFor(segment.id, part, value.length);
    const key = `${segment.id}:${part}`;

    if (columns && action === 'enter') {
      const below = segments[index + columns];
      if (below) focusFieldByKey(`${below.id}:value`);
      else resizeTable('row', 1, index + columns);
      return;
    }
    if (action === 'enter') {
      if (part === 'numerator') focusFieldByKey(`${segment.id}:denominator`, 'end');
      else if (part === 'denominator') focusAfterFraction(index);
      else handleInsertText('\n');
      return;
    }

    if (action === 'backspace' && end > 0) {
      const caret = start === end ? start - 1 : start;
      updateSegment(segment.id, { [part]: value.slice(0, caret) + value.slice(end) },
        { segmentId: segment.id, part, caret });
      return;
    }

    if (action === 'right') {
      if (start !== end || end < value.length) focusFieldByKey(key, start !== end ? end : end + 1);
      else if (part === 'numerator') focusFieldByKey(`${segment.id}:denominator`, 'start');
      else if (part === 'denominator') focusAfterFraction(index);
      else if (segments[index + 1]) focusFieldByKey(`${segments[index + 1].id}:${columns ? 'value' : 'numerator'}`, 'start');
      return;
    }

    if (start !== end || start > 0) focusFieldByKey(key, start !== end ? start : start - 1);
    else if (action === 'backspace' && segment.type === 'fraction' && !segment.numerator && !segment.denominator) {
      removeFraction(segment.id);
    } else if (part === 'denominator') focusFieldByKey(`${segment.id}:numerator`, 'end');
    else if (part === 'numerator') focusBeforeFraction(index);
    else if (segments[index - 1]) focusFieldByKey(`${segments[index - 1].id}:${columns ? 'value' : 'denominator'}`, 'end');
    else focusFieldByKey(key, 0);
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

  const activeFraction = segments.find((segment) => (
    segment.id === activeFractionId && segment.type === 'fraction'
  ));
  const hasSourceFraction = Boolean(
    defaultFraction?.numerator || defaultFraction?.denominator,
  );
  const rows = columns ? [] : notebookRows(segments);
  const hasFractions = segments.some((segment) => segment.type === 'fraction');
  const canUndo = historyRef.current.past.length > 0;
  const canRedo = historyRef.current.future.length > 0;

  const toggle = () => {
    onSelect();
    research?.lifecycle('box_toggle', box, { collapsed: !isCollapsed });
    if (paged) onUpdateBox({ collapsed: !isCollapsed });
    else setIsCollapsed(!isCollapsed);
  };

  function resizeTable(axis, step, target) {
    const grid = tableRows(segments, columns);
    if (axis === 'row') {
      if (step > 0) grid.push(Array.from({ length: columns }, () => createTextSegment('')));
      else grid.pop();
    } else {
      grid.forEach(row => step > 0 ? row.push(createTextSegment('')) : row.pop());
    }
    const cells = grid.flat();
    const focus = cells[target] || cells.find(c => c.id === activeFieldRef.current?.segmentId) || cells.at(-1);
    commitSegments(cells, { segmentId: focus.id, part: 'value' }, { width: grid[0].length });
  }

  const grid = columns ? tableRows(segments, columns) : [];
  function renderTableTools() {
    const controls = [
      ['row', 1, 'הוספת שורה', '+ שורה'],
      ['column', 1, 'הוספת עמודה', '+ עמודה'],
      ['row', -1, 'הסרת השורה האחרונה', '− שורה', grid.length === 1 || grid.at(-1).some(c => c.value)],
      ['column', -1, 'הסרת העמודה האחרונה', '− עמודה', columns === 1 || grid.some(row => row.at(-1).value)],
    ];
    return (
      <div className="table-tools" data-button-group="table">
        {controls.map(([axis, step, name, label, disabled]) => (
          <button key={name} type="button" disabled={disabled} aria-label={name}
            title={step < 0 ? name + ' אם היא ריקה' : name}
            data-button-id={`table.${axis}.${step > 0 ? 'add' : 'remove'}`}
            onMouseDown={e => e.preventDefault()} onClick={() => resizeTable(axis, step)}>
            {label}
          </button>
        ))}
      </div>
    );
  }

  function renderTable() {
    return (
      <table className="notebook-grid" dir="ltr" aria-label="טבלה חופשית">
        <tbody>{grid.map((row, r) => <tr key={row[0].id}>{row.map((cell, c) => {
          const focus = e => handleFocusField(cell.id, 'value', e.currentTarget);
          return <td key={cell.id}>
            <input dir="auto" ref={el => setInputRef(`${cell.id}:value`, el)}
              aria-label={`שורה ${r + 1} עמודה ${c + 1}`} value={cell.value}
              onFocus={focus} onSelect={focus} onClick={focus} onBlur={onBlur}
              onKeyDown={e => {
                if (handleGlobalShortcuts(e) || e.nativeEvent.isComposing) return;
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleKeyboardEdit('enter');
                } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                  e.preventDefault();
                  const next = grid[r + (e.key === 'ArrowUp' ? -1 : 1)]?.[c];
                  if (next) focusFieldByKey(`${next.id}:value`);
                }
              }}
              onChange={e => {
                const { value, selectionStart } = e.currentTarget;
                const smart = applySmartMathTyping(cell.value, value, selectionStart);
                updateSegment(cell.id, { value: smart.changed ? smart.value : value },
                  smart.changed ? { segmentId: cell.id, part: 'value', caret: smart.caret } : null);
              }} />
          </td>;
        })}</tr>)}</tbody>
      </table>
    );
  }

  function renderText({ segment, index, text, line, offset }, rowIndex) {
    const fieldKey = `${segment.id}:value${line ? `:${line}` : ''}`;
    const lineEnd = offset + text.length;
    const onFieldFocus = (event) => (
      handleFocusField(segment.id, 'value', event.currentTarget)
    );

    const handleTextChange = (event) => {
      const el = event.currentTarget;
      const rawValue = segment.value.slice(0, offset) + el.value + segment.value.slice(lineEnd);
      const caretPos = offset + el.selectionStart;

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
      if (smart.changed || (hasFractions && el.value.includes('\n'))) {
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
      const start = offset + el.selectionStart;
      const end = offset + el.selectionEnd;
      const isCollapsed = start === end;

      if (
        (event.ctrlKey || event.metaKey || event.altKey)
        && (event.key === '/' || event.code === 'Slash')
      ) {
        event.preventDefault();
        if (start !== end) handleInsertFraction();
        else insertQuickFractionFromText(index, segment.value, start);
        return;
      }

      if (hasFractions && isCollapsed) {
        const atStart = start === offset && offset > 0;
        const atEnd = end === lineEnd && lineEnd < segment.value.length;
        if ((event.key === 'Backspace' && atStart) || (event.key === 'Delete' && atEnd)) {
          event.preventDefault();
          const caret = atStart ? offset - 1 : lineEnd;
          updateSegment(segment.id, { value: segment.value.slice(0, caret) + segment.value.slice(caret + 1) },
            { segmentId: segment.id, part: 'value', caret });
          return;
        }
        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          const nextRow = rows[rowIndex + (event.key === 'ArrowUp' ? -1 : 1)];
          const target = nextRow?.find(item => item.segment.type === 'text');
          if (target) {
            event.preventDefault();
            focusFieldByKey(`${target.segment.id}:value`,
              target.offset + Math.min(el.selectionStart, target.text.length));
            return;
          }
        }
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

    const field = {
      value: text,
      onFocus: onFieldFocus,
      onClick: onFieldFocus,
      onKeyUp: onFieldFocus,
      onSelect: onFieldFocus,
      onKeyDown: handleTextKeyDown,
      onChange: handleTextChange,
      onBlur,
    };
    const setRef = element => setInputRef(fieldKey, element);
    if (!hasFractions) {
      return (
        <textarea
          key={segment.id}
          ref={setRef}
          className="casio-text-segment is-full"
          aria-label={displayName}
          dir={text ? 'auto' : 'rtl'}
          rows={Math.max(4, text.split('\n').length + 1)}
          placeholder={paged && isDraftBox ? 'כתבו כאן, או התחילו בחלוקה לשאלות קטנות…' : 'כתבו כאן את דרך הפתרון…'}
          {...field}
        />
      );
    }

    return (
      <AutoGrowInlineTextarea
        key={fieldKey}
        inputRef={setRef}
        data-offset={offset}
        aria-label={index === 0 && !line ? displayName : `${displayName} המשך ${index} שורה ${rowIndex + 1}`}
        {...field}
      />
    );
  }

  function renderFraction({ segment, index }) {
    const handleFractionKey = (part, event) => {
      if (handleGlobalShortcuts(event)) return;
      const { key, currentTarget: input } = event;
      const collapsed = input.selectionStart === input.selectionEnd;
      if (part === 'numerator' && (key === 'Enter' || key === 'ArrowDown')) {
        event.preventDefault();
        focusFieldByKey(`${segment.id}:denominator`, 'end', true);
      } else if (part === 'denominator' && key === 'ArrowUp') {
        event.preventDefault();
        focusFieldByKey(`${segment.id}:numerator`, 'end', true);
      } else if (key === 'ArrowLeft' && collapsed && input.selectionStart === 0) {
        event.preventDefault();
        focusBeforeFraction(index);
      } else if (key === 'Enter' || (key === 'ArrowRight' && collapsed && input.selectionEnd === input.value.length)) {
        event.preventDefault();
        focusAfterFraction(index);
      } else if (key === 'Backspace' && !segment.numerator && !segment.denominator) {
        event.preventDefault();
        removeFraction(segment.id);
      }
    };

    const renderSlot = (part, label) => {
      const focus = event => handleFocusField(segment.id, part, event.currentTarget);
      return (
        <AutoGrowSlot
          inputRef={element => setInputRef(`${segment.id}:${part}`, element)}
          className={`casio-slot casio-slot-${part}${segment[part] ? '' : ' is-empty'}`}
          aria-label={`${label} לתיבה ${displayName}`}
          placeholder={label}
          value={segment[part]}
          onFocus={focus}
          onClick={focus}
          onSelect={focus}
          onKeyDown={event => handleFractionKey(part, event)}
          onChange={event => handleFractionChange(part, event)}
          onBlur={onBlur}
        />
      );
    };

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
            aria-label={paged ? `העלאת המכנה בריבוע לתיבה ${displayName}` : 'העלאת מכנה השבר בריבוע'}
            tabIndex={paged ? 0 : -1}
            disabled={!segment.denominator?.trim()}
            onMouseDown={(event) => event.preventDefault()}
            data-button-id={paged ? 'fraction.square' : 'fraction.inline_square'}
            data-button-group="fraction"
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
            data-button-id="fraction.swap"
            data-button-group="fraction"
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
            data-button-id="fraction.remove"
            data-button-group="fraction"
            onClick={() => removeFraction(segment.id)}
          >
            ×
          </button>
        </span>

        <span className="casio-fraction-stack">
          {renderSlot('numerator', 'מונה')}
          <span className="casio-fraction-bar" aria-hidden="true" />
          {renderSlot('denominator', 'מכנה')}
        </span>
      </span>
    );
  }

  return (
    <section
      id={`notebook-page-${box.id}`}
      hidden={paged && !isSelected}
      data-box-id={box.id}
      data-box-type={isDraftBox ? 'draft' : 'custom'}
      data-box-title={notebookBox(box).box_title}
      data-button-group="box"
      className={`function-notebook-box${isSelected ? ' is-selected' : ''}${isCollapsed ? ' is-collapsed' : ''}`}
      aria-label={displayName}
      onMouseDown={onSelect}
      style={{
        width: '100%',
        height: 'auto',
        minHeight: isCollapsed ? 0 : `${isDraftBox ? 520 : 420}px`,
      }}
    >
      <header className="function-notebook-box-heading function-notebook-accordion-header">
        <button
          type="button"
          className="function-notebook-accordion-toggle"
          aria-expanded={!isCollapsed}
          aria-controls={panelId}
          aria-label={isCollapsed ? `פתיחת ${displayName}` : `כיווץ ${displayName}`}
          data-button-id="box.toggle"
          data-button-label="▾"
          data-next-value={JSON.stringify(!isCollapsed)}
          onClick={toggle}
        >
          <span className="function-notebook-accordion-chevron" aria-hidden="true">
            ▾
          </span>
        </button>

        {isDraftBox ? (
          <button
            type="button"
            className="function-notebook-draft-title"
            aria-expanded={!isCollapsed}
            aria-controls={panelId}
            data-button-id="draft.toggle"
            data-button-label={displayName}
            data-next-value={JSON.stringify(!isCollapsed)}
            onClick={toggle}
          >
            <strong className="function-notebook-collapsed-title" title={displayName}>
              טיוטה{box.name?.trim() && <> · <bdi>{displayName}</bdi></>}
            </strong>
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
                placeholder="ללא שם"
                onFocus={onSelect}
                onChange={(event) => {
                  research?.rename(box, event.target.value);
                  onUpdateBox({ name: event.target.value });
                }}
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
              data-button-id="box.cancel_delete"
              className="function-notebook-delete-cancel"
              onClick={() => setIsConfirmingDelete(false)}
            >
              ביטול
            </button>
            <button
              type="button"
              data-button-id="box.confirm_delete"
              className="function-notebook-delete-confirm-button"
              onClick={onRemoveBox}
            >
              מחיקה
            </button>
          </div>
        ) : !isDraftBox && (
          <button
            type="button"
            data-button-id="box.delete"
            className="function-notebook-remove-box"
            aria-label={`מחיקת ${displayName}`}
            onClick={() => {
              if (box.text?.trim() || box.finding?.trim() || (paged && box.name?.trim())) setIsConfirmingDelete(true);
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
        {paged ? (
          <ExamKeyboard
            compact={compactKeyboard}
            onToggleCompact={onToggleKeyboard}
            displayName={displayName}
            source={defaultFraction}
            onInsert={handleInsertText}
            onFraction={handleInsertFraction}
            onEdit={handleKeyboardEdit}
            onUndo={handleUndo}
            onRedo={handleRedo}
            canUndo={canUndo}
            canRedo={canRedo}
          />
        ) : (
          <div
            className="function-notebook-box-toolbar function-notebook-symbol-tools"
            role="group"
            aria-label={`סימנים מתמטיים לתיבה ${displayName}`}
          >
            <div
              data-button-group="fraction"
              className="function-notebook-fraction-tools"
              role="group"
              aria-label={`כלי שברים לתיבה ${displayName}`}
            >
              <span className="function-notebook-symbol-label">שברים</span>
              <button
                type="button"
                className="function-notebook-symbol-button function-notebook-fraction-trigger is-hero"
                dir="rtl"
                data-button-id="fraction.insert"
                data-button-label="שבר"
                title="הוספת שבר"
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
                  data-button-id="fraction.source"
                  title={`הוספת השבר הנתון (${defaultFraction.numerator}) / (${defaultFraction.denominator})`}
                  aria-label={`הוספת פונקציית המקור לתיבה ${displayName}`}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => handleInsertFraction({ useSourceOnly: true })}
                >
                  פונקציית המקור
                </button>
              )}

              <button
                type="button"
                className="function-notebook-symbol-button is-math is-expression"
                data-button-id="fraction.square"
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
                  data-button-id="fraction.undo"
                  data-button-label="←"
                  title="ביטול (Ctrl+Z)"
                  aria-label={`ביטול פעולה אחרונה בתיבה ${displayName}`}
                  disabled={!canUndo}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={handleUndo}
                >
                  <svg className="function-notebook-history-icon" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M19 12H5M12 5l-7 7 7 7" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="function-notebook-symbol-button is-history"
                  data-button-id="fraction.redo"
                  data-button-label="→"
                  title="שחזור (Ctrl+Y)"
                  aria-label={`שחזור פעולה בתיבה ${displayName}`}
                  disabled={!canRedo}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={handleRedo}
                >
                  <svg className="function-notebook-history-icon" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M5 12h14m-7-7 7 7-7 7" />
                  </svg>
                </button>
              </span>
            </div>

            {MATH_SYMBOL_GROUPS.map(({ id, label, ariaLabel, tone, symbols }) => (
              <div
                key={id}
                data-button-group={id}
                className={`function-notebook-math-group is-${tone}`}
                role="group"
                aria-label={`${ariaLabel} לתיבה ${displayName}`}
              >
                <span className="function-notebook-symbol-label">{label}</span>
                {symbols.map(({ value, display, name, wrap }) => (
                  <button
                    key={value}
                    data-button-id={`${id}.${value}`}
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
        )}

        <div className="casio-editor-shell">
          <div
            ref={surfaceRef}
            tabIndex={-1}
            className={`casio-notebook-surface${columns ? ' has-table' : ''}${hasFractions ? ' has-fractions' : ''}`}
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
            {columns ? renderTable() : rows.map((row, rowIndex) => (
              <div
                className="notebook-line"
                key={rowIndex}
                dir="ltr"
                onClick={event => {
                  if (event.target !== event.currentTarget) return;
                  const last = row.at(-1);
                  if (last.segment.type === 'text') {
                    focusFieldByKey(`${last.segment.id}:value`, last.offset + last.text.length);
                  }
                }}
              >
                {row.map(item => item.segment.type === 'text'
                  ? renderText(item, rowIndex)
                  : renderFraction(item))}
              </div>
            ))}
          </div>

          {columns ? renderTableTools() : <div className="casio-editor-hints" aria-hidden="true">
            {activeFraction ? (
              <span><kbd>Enter</kbd> מעבר למכנה או להמשך השורה</span>
            ) : (
              <span><bdi dir="ltr"><kbd>Ctrl</kbd>+<kbd>/</kbd></bdi> או <bdi dir="ltr"><kbd>//</kbd></bdi> שבר מהיר</span>
            )}
            <span><bdi dir="ltr"><kbd>^2</kbd></bdi> חזקה</span>
            <span><bdi dir="ltr"><kbd>!=</kbd></bdi> שונה</span>
            <span><bdi dir="ltr"><kbd>↑</kbd><kbd>↓</kbd></bdi> ניווט בשבר</span>
          </div>}
        </div>
      </div>
    </section>
  );
}

function FunctionNotebook({
  workspace,
  defaultFraction = null,
  paged = false,
  onWorkspaceChange,
  onBlur,
}) {
  const research = useResearch();
  const boxes = Array.isArray(workspace.boxes) ? workspace.boxes : [];
  const hasTable = boxes.some(box => box.tableColumns);
  const [planning, setPlanning] = useState(false);
  const [compactKeyboard, setCompactKeyboard] = useState(false);
  const pinned = paged && boxes.find(box => box.pinned);
  const [newlyAddedBoxId, setNewlyAddedBoxId] = useState(null);
  const [activeBoxId, setActiveBoxId] = useState(
    workspace.selectedBoxId || boxes[0]?.id || null,
  );
  const activeBox = boxes.find(({ id }) => id === activeBoxId)
    || boxes.find(({ id }) => id === workspace.selectedBoxId)
    || boxes[0]
    || null;

  const updateBoxes = (nextBoxes, selectedBoxId = workspace.selectedBoxId, command) => {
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
    }, command);
  };

  const updateBox = (boxId, patch, command) => {
    updateBoxes(boxes.map((box) => (
      box.id === boxId ? { ...box, ...patch } : box
    )), boxId, command);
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

  const addBox = (table = false) => {
    if (table && hasTable) return;
    const box = {
      id: generateId('notebook-box'),
      label: getNextBoxLabel(boxes),
      ...(table ? { tableColumns: 3, segments: Array.from({ length: 9 }, () => createTextSegment('')) } : {}),
      name: '',
      text: '',
      width: null,
      height: 420,
    };
    research?.lifecycle('box_create', box, planning ? { source: 'plan' } : {});
    setNewlyAddedBoxId(box.id);
    setActiveBoxId(box.id);
    updateBoxes([...boxes, box], box.id, planning ? 'plan_part' : undefined);
  };

  const editPlan = (box, field, value) => {
    if (field === 'name') research?.rename(box, value);
    const patch = { [field]: value };
    if (field === 'finding' && box.pinned && !value.trim()) patch.pinned = false;
    updateBoxes(boxes.map(page => page === box ? { ...page, ...patch } : page),
      workspace.selectedBoxId, field === 'name' ? 'plan_title' : 'finding');
  };

  const togglePin = box => {
    const next = boxes.map(page => page === box || page.pinned
      ? { ...page, pinned: page === box && !box.pinned } : page);
    updateBoxes(next, workspace.selectedBoxId, box.pinned ? 'unpin' : 'pin');
  };

  const openPlanPage = box => {
    setPlanning(false);
    if (box.collapsed) {
      research?.lifecycle('box_toggle', box, { collapsed: false });
      setActiveBoxId(box.id);
      updateBox(box.id, { collapsed: false });
    } else selectBox(box.id);
  };

  const removeBox = (boxId) => {
    const boxToRemove = boxes.find((box) => box.id === boxId);
    if (!boxToRemove || boxToRemove.label === 'טיוטה') return;

    research?.lifecycle('box_delete', boxToRemove);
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

  const lastFraction = paged ? null : getLastFraction();
  const currentTab = useRef(null);
  useLayoutEffect(() => {
    const tab = currentTab.current;
    if (!tab) return;
    const reveal = () => tab.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    reveal();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(reveal);
    observer.observe(tab.parentElement);
    return () => observer.disconnect();
  }, [activeBox?.id, activeBox?.name, planning]);

  return (
    <section
      id="function-notebook"
      data-workspace-view={paged ? (planning ? 'plan' : 'notebook') : undefined}
      className="function-notebook"
      aria-label="סביבת הכתיבה"
    >
      <header className="function-notebook-heading">
        {(!paged || planning || boxes.length === 1) && <h2>{planning ? 'חלקי הפתרון' : 'מחברת הפתרון'}</h2>}
        {paged && <button type="button" className="btn plan-toggle" data-button-group="plan"
          data-button-id={planning ? 'plan.close' : 'plan.open'} aria-expanded={planning}
          onClick={() => { setNewlyAddedBoxId(null); setPlanning(!planning); }}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
            <rect x="9" y="2" width="6" height="5" rx="1" />
            <path d="M12 7v5m-7 5v-5h14v5" />
            <rect x="2" y="17" width="6" height="5" rx="1" /><rect x="16" y="17" width="6" height="5" rx="1" />
          </svg>
          {planning ? 'חזרה למחברת' : 'חלוקה לחלקים'}
        </button>}
        {paged && !planning && boxes.length > 1 && (
          <nav className="notebook-pages" aria-label="דפי המחברת">
            {boxes.map((page, index) => {
              const current = page.id === activeBox?.id;
              const { box_title: title, box_type: type } = notebookBox(page);
              const pageTitle = page.tableColumns && !page.name.trim() ? 'טבלה' : title;
              return (
                <button
                  type="button"
                  key={page.id}
                  ref={current ? currentTab : null}
                  aria-current={current ? 'page' : undefined}
                  aria-label={`${index + 1} ${pageTitle}`}
                  aria-controls={`notebook-page-${page.id}`}
                  data-box-id={current ? page.id : undefined}
                  data-box-type={current ? type : undefined}
                  data-box-title={current ? title : undefined}
                  data-button-id="page.open"
                  data-button-label={title}
                  data-next-value={JSON.stringify(page.id)}
                  title={pageTitle}
                  onMouseDown={event => { if (current) event.preventDefault(); }}
                  onClick={() => selectBox(page.id)}
                >
                  <span>{index + 1}</span>
                  <bdi>{pageTitle}</bdi>
                </button>
              );
            })}
          </nav>
        )}
        {!planning && <button
          type="button"
          className="btn btn-secondary"
          data-button-id="box.add"
          onClick={() => addBox()}
          aria-label="הוספת דף כתיבה"
        >
          + דף חדש
        </button>}
        {paged && !planning && !hasTable && <button type="button" className="btn btn-secondary" data-button-id="table.add"
          aria-label="הוספת דף טבלה" onClick={() => addBox(true)}>+ טבלה</button>}
      </header>

      {planning && <SolutionPlan boxes={boxes} focusId={newlyAddedBoxId}
        onAdd={() => addBox()} onOpen={openPlanPage} onEdit={editPlan} onPin={togglePin} />}
      {boxes.length > 0 ? (
        <div className="function-notebook-boxes" hidden={planning}>
          {!planning && pinned && <PinnedFinding box={pinned} onPin={togglePin} />}
          {boxes.map((box) => (
            <AccordionMathBox
              key={box.id}
              box={box}
              isSelected={!planning && activeBox?.id === box.id}
              compactKeyboard={compactKeyboard}
              onToggleKeyboard={() => setCompactKeyboard(value => !value)}
              paged={paged}
              autoFocusOnMount={!planning && box.id === newlyAddedBoxId}
              defaultFraction={defaultFraction}
              lastFraction={lastFraction}
              onSelect={() => selectBox(box.id)}
              onUpdateBox={(patch, command) => updateBox(box.id, patch, command)}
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

export default memo(FunctionNotebook);
