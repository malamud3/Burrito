import React, { useEffect, useRef, useState } from 'react';
import { generateId } from '../../core/utils/idGenerator';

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

export default function FunctionNotebook({
  workspace,
  onWorkspaceChange,
  onBlur,
}) {
  const boxes = Array.isArray(workspace.boxes) ? workspace.boxes : [];
  const textareas = useRef(new Map());
  const savedSelections = useRef(new Map());
  const numeratorInputs = useRef(new Map());
  const denominatorInputs = useRef(new Map());
  const [fractionBoxId, setFractionBoxId] = useState(null);
  const [fractionValuesByBox, setFractionValuesByBox] = useState({});

  useEffect(() => {
    if (fractionBoxId) numeratorInputs.current.get(fractionBoxId)?.focus();
  }, [fractionBoxId]);

  const updateBoxes = (nextBoxes, selectedBoxId = workspace.selectedBoxId) => {
    const text = nextBoxes
      .map((box, index) => {
        const answer = box.text.trim();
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

  const selectBox = (boxId) => {
    if (workspace.selectedBoxId !== boxId) {
      onWorkspaceChange({ selectedBoxId: boxId });
    }
  };

  const addBox = () => {
    const box = {
      id: generateId('notebook-box'),
      label: getNextBoxLabel(boxes),
      name: '',
      text: '',
      width: null,
      height: 360,
    };
    updateBoxes([...boxes, box], box.id);
  };

  const removeBox = (boxId) => {
    const boxToRemove = boxes.find((box) => box.id === boxId);
    if (!boxToRemove || boxToRemove.label === 'טיוטה') return;

    const index = boxes.indexOf(boxToRemove);
    const nextBoxes = boxes.filter((box) => box.id !== boxId);
    const nextSelectedBoxId = workspace.selectedBoxId === boxId
      ? nextBoxes[Math.min(index, nextBoxes.length - 1)]?.id || null
      : workspace.selectedBoxId;
    updateBoxes(nextBoxes, nextSelectedBoxId);
  };

  const updateBox = (boxId, patch) => {
    updateBoxes(boxes.map((box) => (
      box.id === boxId ? { ...box, ...patch } : box
    )));
  };

  const rememberSelection = (boxId, textarea) => {
    savedSelections.current.set(boxId, {
      start: textarea.selectionStart,
      end: textarea.selectionEnd,
    });
  };

  const insertText = (boxId, insertedText) => {
    const box = boxes.find((item) => item.id === boxId);
    if (!box) return;

    const textarea = textareas.current.get(boxId);
    const selection = textarea === document.activeElement
      ? { start: textarea.selectionStart, end: textarea.selectionEnd }
      : savedSelections.current.get(boxId);
    const start = selection?.start ?? box.text.length;
    const end = selection?.end ?? start;
    const nextText = `${box.text.slice(0, start)}${insertedText}${box.text.slice(end)}`;
    const nextCaret = start + insertedText.length;
    updateBox(boxId, { text: nextText });
    savedSelections.current.set(boxId, { start: nextCaret, end: nextCaret });

    if (textarea) {
      const restoreCaret = () => {
        textarea.focus();
        textarea.setSelectionRange(nextCaret, nextCaret);
      };
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(restoreCaret);
      else setTimeout(restoreCaret, 0);
    }
  };

  const updateFractionPart = (boxId, part, value) => {
    setFractionValuesByBox((currentValues) => ({
      ...currentValues,
      [boxId]: {
        numerator: currentValues[boxId]?.numerator || '',
        denominator: currentValues[boxId]?.denominator || '',
        [part]: value,
      },
    }));
  };

  const insertFraction = (boxId) => {
    const { numerator = '', denominator = '' } = fractionValuesByBox[boxId] || {};
    if (!numerator.trim() || !denominator.trim()) return;
    insertText(boxId, `(${numerator.trim()})/(${denominator.trim()})`);
    setFractionValuesByBox((currentValues) => ({
      ...currentValues,
      [boxId]: { numerator: '', denominator: '' },
    }));
    setFractionBoxId(null);
  };

  const saveBoxSize = (boxId, event) => {
    const box = boxes.find((item) => item.id === boxId);
    if (!box) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const width = Math.round(bounds.width);
    const height = Math.round(bounds.height);
    const currentWidth = box.width ?? width;
    if (width !== currentWidth || height !== box.height) {
      updateBox(boxId, { width, height });
    }
  };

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
          {boxes.map((box) => {
            const isSelected = workspace.selectedBoxId === box.id;
            const isDraftBox = box.label === 'טיוטה';
            const displayName = getDisplayName(box);
            const nameFieldId = `notebook-name-${box.id}`;
            const fractionEditorId = `notebook-fraction-${box.id}`;
            const fractionValues = fractionValuesByBox[box.id] || {};
            const isFractionEditorOpen = fractionBoxId === box.id;
            return (
              <section
                key={box.id}
                className={`function-notebook-box${isSelected ? ' is-selected' : ''}`}
                aria-label={displayName}
                onPointerUp={(event) => saveBoxSize(box.id, event)}
                style={{
                  width: box.width ? `${box.width}px` : '100%',
                  height: `${box.height}px`,
                }}
              >
                <header className="function-notebook-box-heading">
                  <button
                    type="button"
                    className="function-notebook-select-box"
                    aria-pressed={isSelected}
                    onClick={() => selectBox(box.id)}
                  >
                    {displayName}
                  </button>
                  {!isDraftBox && (
                    <label className="function-notebook-name-field" htmlFor={nameFieldId}>
                      <span>שם התיבה <span className="function-notebook-optional">(לא חובה)</span></span>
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
                  {!isDraftBox && (
                    <button
                      type="button"
                      className="function-notebook-remove-box"
                      aria-label={`מחיקת ${displayName}`}
                      onClick={() => removeBox(box.id)}
                    >
                      <span aria-hidden="true">×</span>
                    </button>
                  )}
                </header>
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
                          onClick={() => insertText(box.id, value)}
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
                      aria-label={`${isFractionEditorOpen ? 'סגירת' : 'פתיחת'} עורך שבר לתיבה ${displayName}`}
                      aria-expanded={isFractionEditorOpen}
                      aria-controls={fractionEditorId}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => setFractionBoxId(
                        isFractionEditorOpen ? null : box.id,
                      )}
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
                  hidden={!isFractionEditorOpen}
                >
                  <div className="function-notebook-fraction-fields">
                    <label>
                      <span>מונה (למעלה)</span>
                      <input
                        ref={(element) => {
                          if (element) numeratorInputs.current.set(box.id, element);
                          else numeratorInputs.current.delete(box.id);
                        }}
                        type="text"
                        dir="auto"
                        value={fractionValues.numerator || ''}
                        aria-label={`מונה לתיבה ${displayName}`}
                        placeholder="למשל: x + 1"
                        onFocus={() => selectBox(box.id)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === 'ArrowDown') {
                            event.preventDefault();
                            denominatorInputs.current.get(box.id)?.focus();
                          }
                        }}
                        onChange={(event) => updateFractionPart(
                          box.id,
                          'numerator',
                          event.target.value,
                        )}
                      />
                    </label>
                    <span className="function-notebook-fraction-bar" aria-hidden="true" />
                    <label>
                      <span>מכנה (למטה)</span>
                      <input
                        ref={(element) => {
                          if (element) denominatorInputs.current.set(box.id, element);
                          else denominatorInputs.current.delete(box.id);
                        }}
                        type="text"
                        dir="auto"
                        value={fractionValues.denominator || ''}
                        aria-label={`מכנה לתיבה ${displayName}`}
                        placeholder="למשל: x - 2"
                        onFocus={() => selectBox(box.id)}
                        onKeyDown={(event) => {
                          if (event.key === 'ArrowUp') {
                            event.preventDefault();
                            numeratorInputs.current.get(box.id)?.focus();
                          } else if (event.key === 'Enter') {
                            event.preventDefault();
                            insertFraction(box.id);
                          }
                        }}
                        onChange={(event) => updateFractionPart(
                          box.id,
                          'denominator',
                          event.target.value,
                        )}
                      />
                    </label>
                  </div>
                  <p className="function-notebook-fraction-help">
                    Enter עובר מהמונה למכנה; Enter נוסף מוסיף את השבר.
                  </p>
                  <button
                    type="button"
                    className="function-notebook-fraction-insert"
                    disabled={!fractionValues.numerator?.trim() || !fractionValues.denominator?.trim()}
                    onClick={() => insertFraction(box.id)}
                  >
                    הוספת השבר לתשובה
                  </button>
                </div>
                <textarea
                  ref={(element) => {
                    if (element) textareas.current.set(box.id, element);
                    else textareas.current.delete(box.id);
                  }}
                  aria-label={displayName}
                  dir="auto"
                  value={box.text}
                  onFocus={() => selectBox(box.id)}
                  onChange={(event) => {
                    rememberSelection(box.id, event.currentTarget);
                    updateBox(box.id, { text: event.target.value });
                  }}
                  onClick={(event) => rememberSelection(box.id, event.currentTarget)}
                  onKeyUp={(event) => rememberSelection(box.id, event.currentTarget)}
                  onSelect={(event) => rememberSelection(box.id, event.currentTarget)}
                  onBlur={(event) => {
                    rememberSelection(box.id, event.currentTarget);
                    onBlur();
                  }}
                  placeholder="כתבו כאן את דרך הפתרון והשלבים החשובים..."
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
