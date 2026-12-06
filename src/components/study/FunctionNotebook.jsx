import { useEffect, useRef, useState } from 'react';
import { generateId } from '../../core/utils/idGenerator';
import FunctionNotebookToolbar from './FunctionNotebookToolbar';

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
  const resizeStartSizes = useRef(new Map());
  const [fractionEditorOpen, setFractionEditorOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [focusBoxId, setFocusBoxId] = useState(null);
  const [activeBoxId, setActiveBoxId] = useState(
    workspace.selectedBoxId || boxes[0]?.id || null,
  );
  const activeBoxIdRef = useRef(activeBoxId);
  const activeBox = boxes.find(({ id }) => id === activeBoxId)
    || boxes.find(({ id }) => id === workspace.selectedBoxId)
    || boxes[0]
    || null;

  useEffect(() => {
    if (!focusBoxId) return undefined;

    const focusNewBox = () => {
      const textarea = textareas.current.get(focusBoxId);
      if (!textarea) return;
      textarea.focus();
      setFocusBoxId(null);
    };

    if (typeof requestAnimationFrame === 'function') {
      const frame = requestAnimationFrame(focusNewBox);
      return () => {
        if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame);
      };
    }

    focusNewBox();
    return undefined;
  }, [boxes.length, focusBoxId]);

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
    activeBoxIdRef.current = boxId;
    setActiveBoxId(boxId);
    if (workspace.selectedBoxId === boxId) return;
    setFractionEditorOpen(false);
    setConfirmDeleteId(null);
    onWorkspaceChange({ selectedBoxId: boxId });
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
    setFractionEditorOpen(false);
    setConfirmDeleteId(null);
    activeBoxIdRef.current = box.id;
    setActiveBoxId(box.id);
    updateBoxes([...boxes, box], box.id);
    setFocusBoxId(box.id);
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
    setFractionEditorOpen(false);
    if (activeBoxId === boxId) {
      activeBoxIdRef.current = nextSelectedBoxId || nextBoxes[0]?.id || null;
      setActiveBoxId(nextSelectedBoxId || nextBoxes[0]?.id || null);
    }
    updateBoxes(nextBoxes, nextSelectedBoxId);
  };

  const requestRemoveBox = (boxId) => {
    const box = boxes.find((item) => item.id === boxId);
    if (!box || box.label === 'טיוטה') return;
    setFractionEditorOpen(false);
    if (box.text.trim()) setConfirmDeleteId(boxId);
    else removeBox(boxId);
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
        if (activeBoxIdRef.current !== boxId) return;
        textarea.focus();
        textarea.setSelectionRange(nextCaret, nextCaret);
      };
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(restoreCaret);
      else setTimeout(restoreCaret, 0);
    }
  };

  const getSelectedText = (box) => {
    if (!box) return '';
    const textarea = textareas.current.get(box.id);
    const selection = textarea === document.activeElement
      ? { start: textarea.selectionStart, end: textarea.selectionEnd }
      : savedSelections.current.get(box.id);
    if (!selection || selection.start === selection.end) return '';
    return box.text.slice(selection.start, selection.end);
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

      {activeBox && (
        <div className="function-notebook-sticky-bar">
          <div className="function-notebook-active-target" aria-live="polite">
            <span>כתיבה ב:</span>
            <strong>{getDisplayName(activeBox)}</strong>
          </div>
          <FunctionNotebookToolbar
            key={activeBox.id}
            boxId={activeBox.id}
            displayName={getDisplayName(activeBox)}
            selectedText={fractionEditorOpen ? getSelectedText(activeBox) : ''}
            fractionEditorOpen={fractionEditorOpen}
            onCloseFractionEditor={() => setFractionEditorOpen(false)}
            onInsertText={(text) => insertText(activeBox.id, text)}
            onSelectBox={() => selectBox(activeBox.id)}
            onToggleFractionEditor={() => setFractionEditorOpen((isOpen) => !isOpen)}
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
