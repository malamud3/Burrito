import { useRef, useState } from 'react';
import { generateId } from '../../core/utils/idGenerator';
import CasioBoxEditor, {
  createFractionSegment,
  createTextSegment,
  ensureSegments,
  serializeSegmentsToText,
} from './CasioBoxEditor';
import FunctionNotebookToolbar from './FunctionNotebookToolbar';

const QUICK_STEP_TEMPLATES = [
  'תחום הגדרה',
  'נגזרת',
  'נקודות קיצון',
  'אסימפטוטות',
  'חיתוכים עם הצירים',
];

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

export default function FunctionNotebook({
  workspace,
  defaultFraction = null,
  onWorkspaceChange,
  onBlur,
}) {
  const boxes = Array.isArray(workspace.boxes) ? workspace.boxes : [];
  const activeFieldRef = useRef(null);
  const inputRefs = useRef(new Map());
  const resizeStartSizes = useRef(new Map());
  const historyRef = useRef(new Map());
  const [, setHistoryTick] = useState(0);
  const [focusTarget, setFocusTarget] = useState(null);
  const [activeFractionId, setActiveFractionId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [activeBoxId, setActiveBoxId] = useState(
    workspace.selectedBoxId || boxes[0]?.id || null,
  );
  const activeBoxIdRef = useRef(activeBoxId);
  const activeBox = boxes.find(({ id }) => id === activeBoxId)
    || boxes.find(({ id }) => id === workspace.selectedBoxId)
    || boxes[0]
    || null;

  const getBoxHistory = (boxId) => {
    if (!historyRef.current.has(boxId)) {
      historyRef.current.set(boxId, { past: [], future: [] });
    }
    return historyRef.current.get(boxId);
  };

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

  const handleBoxSegmentsChange = (
    boxId,
    nextSegments,
    nextFocus,
    { recordHistory = true } = {},
  ) => {
    const box = boxes.find((item) => item.id === boxId);
    if (recordHistory && box) {
      const history = getBoxHistory(boxId);
      history.past.push(ensureSegments(box));
      if (history.past.length > 40) history.past.shift();
      history.future = [];
      setHistoryTick((tick) => tick + 1);
    }
    updateBox(boxId, {
      segments: nextSegments,
      text: serializeSegmentsToText(nextSegments),
    });
    if (nextFocus) setFocusTarget(nextFocus);
  };

  const getRestoredFocusTarget = (boxId, segments) => {
    const activeField = activeFieldRef.current;
    if (activeField?.boxId === boxId) {
      const segment = segments.find((item) => item.id === activeField.segmentId);
      if (segment && (segment.type === 'text' || segment.type === 'fraction')) {
        const fieldValue = activeField.part === 'value'
          ? segment.value || ''
          : segment[activeField.part] || '';
        const caret = Math.min(activeField.start, fieldValue.length);
        return {
          boxId,
          segmentId: segment.id,
          part: activeField.part,
          caret,
        };
      }
    }

    const textSegment = segments.find((segment) => segment.type === 'text');
    return textSegment
      ? {
        boxId,
        segmentId: textSegment.id,
        part: 'value',
        caret: textSegment.value.length,
      }
      : null;
  };

  const handleUndo = (boxId) => {
    const box = boxes.find((item) => item.id === boxId);
    if (!box) return;
    const history = getBoxHistory(boxId);
    if (!history.past.length) return;
    const previous = history.past.pop();
    history.future.push(ensureSegments(box));
    setHistoryTick((tick) => tick + 1);
    handleBoxSegmentsChange(
      boxId,
      previous,
      getRestoredFocusTarget(boxId, previous),
      { recordHistory: false },
    );
  };

  const handleRedo = (boxId) => {
    const box = boxes.find((item) => item.id === boxId);
    if (!box) return;
    const history = getBoxHistory(boxId);
    if (!history.future.length) return;
    const next = history.future.pop();
    history.past.push(ensureSegments(box));
    setHistoryTick((tick) => tick + 1);
    handleBoxSegmentsChange(
      boxId,
      next,
      getRestoredFocusTarget(boxId, next),
      { recordHistory: false },
    );
  };

  const selectBox = (boxId) => {
    activeBoxIdRef.current = boxId;
    setActiveBoxId(boxId);
    if (workspace.selectedBoxId === boxId) return;
    setConfirmDeleteId(null);
    onWorkspaceChange({ selectedBoxId: boxId });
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

  const insertFraction = (
    boxId,
    { useSourceOnly = false, quotientRule = false } = {},
  ) => {
    const box = boxes.find((item) => item.id === boxId);
    if (!box) return;
    const segments = ensureSegments(box);
    const activeField = activeFieldRef.current?.boxId === boxId
      ? activeFieldRef.current
      : null;
    const activeSegment = activeField
      ? segments.find((segment) => segment.id === activeField.segmentId)
      : null;
    const textSegment = activeSegment?.type === 'text'
      ? activeSegment
      : [...segments].reverse().find((segment) => segment.type === 'text')
        || createTextSegment('');
    const textIndex = segments.findIndex((segment) => segment.id === textSegment.id);
    const textValue = textSegment.value || '';
    const textElement = inputRefs.current.get(`${boxId}:${textSegment.id}:value`);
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
      const source = getFractionValues(defaultFraction);
      const numerator = source.numerator || 'u';
      const denominator = source.denominator || 'v';
      fraction = createFractionSegment(
        `()·(${denominator}) − (${numerator})·()`,
        `(${denominator})²`,
      );
    } else {
      const initial = useSourceOnly
        ? getFractionValues(defaultFraction)
        : getLastFraction() || getFractionValues(defaultFraction);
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
    handleBoxSegmentsChange(boxId, nextSegments, {
      boxId,
      segmentId: fraction.id,
      part: selected ? 'denominator' : 'numerator',
      ...(quotientRule
        ? { caret: 1 }
        : selected
          ? {}
          : { selectAll: true }),
    });
  };

  const updateField = (boxId, segmentId, part, insertedText, options = {}) => {
    const box = boxes.find((item) => item.id === boxId);
    if (!box) return;
    const segments = ensureSegments(box);
    const segment = segments.find((item) => item.id === segmentId);
    if (!segment) return;
    const currentValue = part === 'value'
      ? segment.value || ''
      : segment[part] || '';
    const input = inputRefs.current.get(`${boxId}:${segmentId}:${part}`);
    const activeField = activeFieldRef.current;
    const isActive = activeField?.boxId === boxId
      && activeField.segmentId === segmentId
      && activeField.part === part;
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
      boxId,
      segmentId,
      part,
      start: inserted.caret,
      end: inserted.caret,
    };
    handleBoxSegmentsChange(boxId, nextSegments, {
      boxId,
      segmentId,
      part,
      caret: inserted.caret,
    });
  };

  const insertText = (boxId, insertedText, options = {}) => {
    const box = boxes.find((item) => item.id === boxId);
    if (!box) return;
    const segments = ensureSegments(box);
    const activeField = activeFieldRef.current?.boxId === boxId
      ? activeFieldRef.current
      : null;
    const activeSegment = activeField
      ? segments.find((segment) => segment.id === activeField.segmentId)
      : null;

    if (
      activeSegment?.type === 'fraction'
      && ['numerator', 'denominator'].includes(activeField.part)
    ) {
      updateField(boxId, activeSegment.id, activeField.part, insertedText, options);
      return;
    }

    const textSegment = activeSegment?.type === 'text'
      ? activeSegment
      : [...segments].reverse().find((segment) => segment.type === 'text')
        || createTextSegment('');
    if (!segments.some((segment) => segment.id === textSegment.id)) {
      const inserted = getInsertion('', insertedText, options);
      handleBoxSegmentsChange(boxId, [
        ...segments,
        { ...textSegment, value: inserted.value },
      ], {
        boxId,
        segmentId: textSegment.id,
        part: 'value',
        caret: inserted.caret,
      });
      activeFieldRef.current = {
        boxId,
        segmentId: textSegment.id,
        part: 'value',
        start: inserted.caret,
        end: inserted.caret,
      };
      return;
    }
    updateField(boxId, textSegment.id, 'value', insertedText, options);
  };

  const squareActiveDenominator = (boxId) => {
    if (!activeFractionId) return;
    const box = boxes.find((item) => item.id === boxId);
    if (!box) return;
    const segments = ensureSegments(box);
    const fraction = segments.find((segment) => (
      segment.id === activeFractionId && segment.type === 'fraction'
    ));
    if (!fraction) return;
    const denominator = (fraction.denominator || '').trim();
    if (!denominator) return;
    const squared = denominator.startsWith('(') && denominator.endsWith(')')
      ? `${denominator}²`
      : `(${denominator})²`;
    handleBoxSegmentsChange(boxId, segments.map((segment) => (
      segment.id === fraction.id
        ? { ...segment, denominator: squared }
        : segment
    )), {
      boxId,
      segmentId: fraction.id,
      part: 'denominator',
      caret: squared.length,
    });
  };

  const handleFocusField = ({ boxId, segmentId, part, element }) => {
    const start = typeof element.selectionStart === 'number'
      ? element.selectionStart
      : 0;
    const end = typeof element.selectionEnd === 'number'
      ? element.selectionEnd
      : start;
    activeFieldRef.current = { boxId, segmentId, part, start, end };
    setActiveFractionId(part === 'value' ? null : segmentId);
    if (activeBoxIdRef.current !== boxId) selectBox(boxId);
  };

  const addBox = (presetName = '') => {
    const box = {
      id: generateId('notebook-box'),
      label: getNextBoxLabel(boxes),
      name: typeof presetName === 'string' ? presetName : '',
      text: '',
      width: null,
      height: 360,
    };
    setConfirmDeleteId(null);
    activeBoxIdRef.current = box.id;
    setActiveBoxId(box.id);
    updateBoxes([...boxes, box], box.id);
    setFocusTarget({
      boxId: box.id,
      segmentId: `${box.id}-text-0`,
      part: 'value',
      caret: 0,
    });
  };

  const removeBox = (boxId) => {
    const boxToRemove = boxes.find((box) => box.id === boxId);
    if (!boxToRemove || boxToRemove.label === 'טיוטה') return;

    const index = boxes.indexOf(boxToRemove);
    const nextBoxes = boxes.filter((box) => box.id !== boxId);
    const nextSelectedBoxId = workspace.selectedBoxId === boxId || activeBoxId === boxId
      ? nextBoxes[Math.min(index, nextBoxes.length - 1)]?.id || null
      : workspace.selectedBoxId;
    setConfirmDeleteId(null);
    historyRef.current.delete(boxId);
    if (activeBoxId === boxId) {
      activeBoxIdRef.current = nextSelectedBoxId || nextBoxes[0]?.id || null;
      setActiveBoxId(nextSelectedBoxId || nextBoxes[0]?.id || null);
    }
    updateBoxes(nextBoxes, nextSelectedBoxId);
  };

  const requestRemoveBox = (boxId) => {
    const box = boxes.find((item) => item.id === boxId);
    if (!box || box.label === 'טיוטה') return;
    if ((box.text || '').trim()) setConfirmDeleteId(boxId);
    else removeBox(boxId);
  };

  const rememberBoxSize = (boxId, event) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    resizeStartSizes.current.set(boxId, {
      width: Math.round(bounds.width),
      height: Math.round(bounds.height),
    });
  };

  const saveBoxSizeAfterResize = (boxId, event) => {
    const startSize = resizeStartSizes.current.get(boxId);
    resizeStartSizes.current.delete(boxId);
    if (!startSize) return;

    const bounds = event.currentTarget.getBoundingClientRect();
    const width = Math.round(bounds.width);
    const height = Math.round(bounds.height);
    if (width === startSize.width && height === startSize.height) return;

    const box = boxes.find((item) => item.id === boxId);
    if (!box || (width === box.width && height === box.height)) return;
    updateBox(boxId, { width, height });
  };

  const activeBoxSegments = activeBox ? ensureSegments(activeBox) : [];
  const activeFraction = activeBoxSegments.find((segment) => (
    segment.id === activeFractionId && segment.type === 'fraction'
  ));
  const hasSourceFraction = Boolean(
    defaultFraction?.numerator || defaultFraction?.denominator,
  );
  const activeHistory = activeBox
    ? getBoxHistory(activeBox.id)
    : { past: [], future: [] };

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
          onClick={() => addBox('')}
          aria-label="הוספת דף כתיבה"
        >
          + דף חדש
        </button>
      </header>

      <div
        className="function-notebook-quick-steps"
        role="group"
        aria-label="הוספת דף לפי שלב חקירה"
      >
        <span className="function-notebook-quick-label">פתיחת דף מהיר:</span>
        {QUICK_STEP_TEMPLATES.map((stepName) => (
          <button
            key={stepName}
            type="button"
            className="function-notebook-step-pill"
            onClick={() => addBox(stepName)}
          >
            + {stepName}
          </button>
        ))}
      </div>

      {activeBox && (
        <div className="function-notebook-sticky-bar">
          <div className="function-notebook-active-target" aria-live="polite">
            <span>כתיבה ב:</span>
            <strong>{getDisplayName(activeBox)}</strong>
          </div>
          <FunctionNotebookToolbar
            key={activeBox.id}
            displayName={getDisplayName(activeBox)}
            hasSourceFraction={hasSourceFraction}
            canSquareDenominator={Boolean(activeFraction?.denominator?.trim())}
            canUndo={activeHistory.past.length > 0}
            canRedo={activeHistory.future.length > 0}
            onInsertText={(text, options) => insertText(activeBox.id, text, options)}
            onInsertFraction={() => insertFraction(activeBox.id)}
            onInsertSourceFraction={() => insertFraction(activeBox.id, { useSourceOnly: true })}
            onInsertQuotientRule={() => insertFraction(activeBox.id, { quotientRule: true })}
            onSquareDenominator={() => squareActiveDenominator(activeBox.id)}
            onUndo={() => handleUndo(activeBox.id)}
            onRedo={() => handleRedo(activeBox.id)}
          />
        </div>
      )}

      {boxes.length > 0 ? (
        <div className="function-notebook-boxes">
          {boxes.map((box) => {
            const isSelected = activeBox?.id === box.id;
            const isDraftBox = box.label === 'טיוטה';
            const displayName = getDisplayName(box);
            const nameFieldId = `notebook-name-${box.id}`;
            const isConfirmingDelete = confirmDeleteId === box.id;
            return (
              <section
                key={box.id}
                className={`function-notebook-box${isSelected ? ' is-selected' : ''}`}
                aria-label={displayName}
                onMouseDown={() => selectBox(box.id)}
                onPointerDown={(event) => rememberBoxSize(box.id, event)}
                onPointerUp={(event) => saveBoxSizeAfterResize(box.id, event)}
                onPointerCancel={() => resizeStartSizes.current.delete(box.id)}
                style={{
                  width: box.width ? `${box.width}px` : '100%',
                  height: `${box.height}px`,
                }}
              >
                <header className="function-notebook-box-heading">
                  {!isDraftBox && (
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
                        onFocus={() => selectBox(box.id)}
                        onChange={(event) => updateBox(box.id, { name: event.target.value })}
                        onBlur={onBlur}
                      />
                    </label>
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
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        ביטול
                      </button>
                      <button
                        type="button"
                        className="function-notebook-delete-confirm-button"
                        onClick={() => removeBox(box.id)}
                      >
                        מחיקה
                      </button>
                    </div>
                  ) : !isDraftBox && (
                    <button
                      type="button"
                      className="function-notebook-remove-box"
                      aria-label={`מחיקת ${displayName}`}
                      onClick={() => requestRemoveBox(box.id)}
                    >
                      <span aria-hidden="true">×</span>
                    </button>
                  )}
                </header>
                <CasioBoxEditor
                  box={box}
                  displayName={displayName}
                  sourceFraction={defaultFraction}
                  focusTarget={focusTarget}
                  onClearFocusTarget={() => setFocusTarget(null)}
                  onSegmentsChange={(segments, nextFocus) => (
                    handleBoxSegmentsChange(box.id, segments, nextFocus)
                  )}
                  onFocusField={handleFocusField}
                  onBlur={onBlur}
                  onUndo={() => handleUndo(box.id)}
                  onRedo={() => handleRedo(box.id)}
                  registerInputRef={(key, element) => {
                    const inputKey = `${box.id}:${key}`;
                    if (element) inputRefs.current.set(inputKey, element);
                    else inputRefs.current.delete(inputKey);
                  }}
                />
              </section>
            );
          })}
        </div>
      ) : (
        <p className="function-notebook-empty">
          עדיין אין דפי כתיבה. לחצו על „דף חדש” כדי להתחיל.
        </p>
      )}
    </section>
  );
}
