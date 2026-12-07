import { useEffect, useRef } from 'react';
import { generateId } from '../../core/utils/idGenerator';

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

export function createFractionSegment(numerator = '', denominator = '') {
  return {
    id: generateId('frac'),
    type: 'fraction',
    numerator,
    denominator,
  };
}

export function createTextSegment(value = '') {
  return {
    id: generateId('txt'),
    type: 'text',
    value,
  };
}

const SMART_MATH_REPLACEMENTS = [
  ['^2', '²'],
  ['^3', '³'],
  ['!=', '≠'],
  ['->', '→'],
  ['<=', '≤'],
  ['>=', '≥'],
  ['+-', '±'],
];

function applySmartMathTyping(previousValue, nextValue, caretPosition) {
  if (nextValue.length <= previousValue.length || typeof caretPosition !== 'number') {
    return { value: nextValue, caret: caretPosition, changed: false };
  }
  const before = nextValue.slice(0, caretPosition);
  const after = nextValue.slice(caretPosition);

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
  return { value: nextValue, caret: caretPosition, changed: false };
}

function extractLeadingTerm(text) {
  const trimmedRight = text.replace(/[ \t]+$/, '');
  if (!trimmedRight) return { prefix: text, term: '' };

  if (trimmedRight.endsWith(')')) {
    let depth = 0;
    for (let index = trimmedRight.length - 1; index >= 0; index -= 1) {
      if (trimmedRight[index] === ')') depth += 1;
      else if (trimmedRight[index] === '(') {
        depth -= 1;
        if (depth === 0) {
          return {
            prefix: trimmedRight.slice(0, index),
            term: trimmedRight.slice(index + 1, -1),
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

export default function CasioBoxEditor({
  box,
  displayName,
  sourceFraction,
  focusTarget,
  onClearFocusTarget,
  onSegmentsChange,
  onFocusField,
  onBlur,
  registerInputRef,
  onUndo,
  onRedo,
}) {
  const segments = ensureSegments(box);
  const localRefs = useRef(new Map());

  const setInputRef = (key, element) => {
    if (element) localRefs.current.set(key, element);
    else localRefs.current.delete(key);
    registerInputRef(key, element);
  };

  const focusFieldByKey = (key, caretPosition = 'end', selectAll = false) => {
    const element = localRefs.current.get(key);
    if (!element) return false;
    element.focus();
    if (selectAll && typeof element.select === 'function') {
      element.select();
    } else if (typeof element.setSelectionRange === 'function') {
      const length = (element.value || '').length;
      const position = caretPosition === 'start'
        ? 0
        : caretPosition === 'end'
          ? length
          : Math.max(0, Math.min(caretPosition, length));
      element.setSelectionRange(position, position);
    }
    return true;
  };

  useEffect(() => {
    if (!focusTarget || focusTarget.boxId !== box.id) return;
    const key = `${focusTarget.segmentId}:${focusTarget.part}`;
    const focused = focusFieldByKey(
      key,
      typeof focusTarget.caret === 'number' ? focusTarget.caret : 'end',
      Boolean(focusTarget.selectAll),
    );
    if (focused) onClearFocusTarget();
  }, [box.id, focusTarget, onClearFocusTarget, segments]);

  const updateSegment = (segmentId, patch, nextFocus) => {
    onSegmentsChange(
      segments.map((segment) => (
        segment.id === segmentId ? { ...segment, ...patch } : segment
      )),
      nextFocus,
    );
  };

  const insertQuickFractionFromText = (segmentIndex, rawValue, caretPosition) => {
    const current = segments[segmentIndex];
    if (!current || current.type !== 'text') return;

    const beforeCursor = rawValue.slice(0, caretPosition);
    const afterCursor = rawValue.slice(caretPosition);
    const { prefix, term } = extractLeadingTerm(beforeCursor);
    const fraction = createFractionSegment(term, '');
    const afterSegment = createTextSegment(afterCursor);
    const nextSegments = [
      ...segments.slice(0, segmentIndex),
      { ...current, value: prefix },
      fraction,
      afterSegment,
      ...segments.slice(segmentIndex + 1),
    ];

    onSegmentsChange(nextSegments, {
      boxId: box.id,
      segmentId: fraction.id,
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
      onSegmentsChange([
        ...segments.slice(0, index - 1),
        { ...before, value: `${before.value}${after.value}` },
        ...segments.slice(index + 2),
      ], {
        boxId: box.id,
        segmentId: before.id,
        part: 'value',
        caret: before.value.length,
      });
      return;
    }

    const nextSegments = segments.filter((segment) => segment.id !== segmentId);
    if (nextSegments.length === 0) {
      const fresh = createTextSegment('');
      onSegmentsChange([fresh], {
        boxId: box.id,
        segmentId: fresh.id,
        part: 'value',
        caret: 0,
      });
      return;
    }

    const adjacentText = before?.type === 'text' ? before : after;
    onSegmentsChange(
      nextSegments,
      adjacentText?.type === 'text'
        ? {
          boxId: box.id,
          segmentId: adjacentText.id,
          part: 'value',
          caret: before?.type === 'text' ? adjacentText.value.length : 0,
        }
        : undefined,
    );
  };

  const swapFractionParts = (segment) => {
    updateSegment(
      segment.id,
      { numerator: segment.denominator, denominator: segment.numerator },
      { boxId: box.id, segmentId: segment.id, part: 'numerator', selectAll: true },
    );
  };

  const squareFractionDenominator = (segment) => {
    const denominator = (segment.denominator || '').trim();
    if (!denominator) return;
    const squared = denominator.startsWith('(') && denominator.endsWith(')')
      ? `${denominator}²`
      : `(${denominator})²`;
    updateSegment(
      segment.id,
      { denominator: squared },
      { boxId: box.id, segmentId: segment.id, part: 'denominator', caret: squared.length },
    );
  };

  const focusBeforeFraction = (fractionIndex) => {
    const previous = segments[fractionIndex - 1];
    if (previous?.type === 'text') {
      focusFieldByKey(`${previous.id}:value`, 'end');
      return;
    }
    if (previous?.type === 'fraction') {
      focusFieldByKey(`${previous.id}:denominator`, 'end');
      return;
    }
    const textSegment = createTextSegment('');
    onSegmentsChange([
      ...segments.slice(0, fractionIndex),
      textSegment,
      ...segments.slice(fractionIndex),
    ], {
      boxId: box.id,
      segmentId: textSegment.id,
      part: 'value',
      caret: 0,
    });
  };

  const focusAfterFraction = (fractionIndex) => {
    const next = segments[fractionIndex + 1];
    if (next?.type === 'text') {
      focusFieldByKey(`${next.id}:value`, 'start');
      return;
    }
    if (next?.type === 'fraction') {
      focusFieldByKey(`${next.id}:numerator`, 'start');
      return;
    }
    const textSegment = createTextSegment('');
    onSegmentsChange([
      ...segments.slice(0, fractionIndex + 1),
      textSegment,
      ...segments.slice(fractionIndex + 1),
    ], {
      boxId: box.id,
      segmentId: textSegment.id,
      part: 'value',
      caret: 0,
    });
  };

  const handleGlobalShortcuts = (event) => {
    if (!(event.ctrlKey || event.metaKey)) return false;
    const key = event.key.toLowerCase();
    if (key === 'z' && !event.shiftKey && onUndo) {
      event.preventDefault();
      onUndo();
      return true;
    }
    if (((key === 'z' && event.shiftKey) || key === 'y') && onRedo) {
      event.preventDefault();
      onRedo();
      return true;
    }
    return false;
  };

  const hasFractions = segments.some((segment) => segment.type === 'fraction');
  const isSingleEmptyText = segments.length === 1
    && segments[0].type === 'text'
    && !segments[0].value;

  return (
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
          onSegmentsChange([...segments, textSegment], {
            boxId: box.id,
            segmentId: textSegment.id,
            part: 'value',
            caret: 0,
          });
        }}
      >
        {segments.map((segment, index) => {
          if (segment.type === 'text') {
            const fieldKey = `${segment.id}:value`;
            const handleFocus = (event) => onFocusField({
              boxId: box.id,
              segmentId: segment.id,
              part: 'value',
              element: event.currentTarget,
            });

            const handleTextChange = (event) => {
              const element = event.currentTarget;
              const rawValue = element.value;
              const caretPosition = element.selectionStart ?? rawValue.length;

              if (
                rawValue.length > segment.value.length
                && rawValue.slice(0, caretPosition).endsWith('//')
              ) {
                const cleaned = `${rawValue.slice(0, caretPosition - 2)}${rawValue.slice(caretPosition)}`;
                insertQuickFractionFromText(index, cleaned, caretPosition - 2);
                return;
              }

              const smart = applySmartMathTyping(segment.value, rawValue, caretPosition);
              handleFocus(event);
              if (smart.changed) {
                updateSegment(
                  segment.id,
                  { value: smart.value },
                  {
                    boxId: box.id,
                    segmentId: segment.id,
                    part: 'value',
                    caret: smart.caret,
                  },
                );
              } else {
                updateSegment(segment.id, { value: rawValue });
              }
            };

            const handleTextKeyDown = (event) => {
              if (handleGlobalShortcuts(event)) return;
              const element = event.currentTarget;
              const start = element.selectionStart ?? 0;
              const end = element.selectionEnd ?? 0;
              const isCollapsed = start === end;

              if ((event.ctrlKey || event.metaKey || event.altKey) && event.key === '/') {
                event.preventDefault();
                insertQuickFractionFromText(index, segment.value, start);
                return;
              }

              if (
                event.key === 'ArrowRight'
                && isCollapsed
                && end === segment.value.length
              ) {
                const next = segments[index + 1];
                if (next?.type === 'fraction') {
                  event.preventDefault();
                  focusFieldByKey(`${next.id}:numerator`, 'start');
                }
                return;
              }

              if (event.key === 'ArrowLeft' && isCollapsed && start === 0) {
                const previous = segments[index - 1];
                if (previous?.type === 'fraction') {
                  event.preventDefault();
                  focusFieldByKey(`${previous.id}:denominator`, 'end');
                }
                return;
              }

              if (event.key === 'Backspace' && isCollapsed && start === 0) {
                const previous = segments[index - 1];
                if (previous?.type === 'fraction') {
                  event.preventDefault();
                  if (!previous.numerator && !previous.denominator) {
                    removeFraction(previous.id);
                  } else {
                    focusFieldByKey(`${previous.id}:denominator`, 'end');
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
                  onFocus={handleFocus}
                  onClick={handleFocus}
                  onKeyUp={handleFocus}
                  onSelect={handleFocus}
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
                onFocus={handleFocus}
                onClick={handleFocus}
                onKeyUp={handleFocus}
                onSelect={handleFocus}
                onKeyDown={handleTextKeyDown}
                onChange={handleTextChange}
                onBlur={onBlur}
              />
            );
          }

          const numeratorKey = `${segment.id}:numerator`;
          const denominatorKey = `${segment.id}:denominator`;
          const numeratorPlaceholder = sourceFraction?.numerator || '□';
          const denominatorPlaceholder = sourceFraction?.denominator || '□';

          const handleFractionFieldFocus = (part, event) => onFocusField({
            boxId: box.id,
            segmentId: segment.id,
            part,
            element: event.currentTarget,
          });

          const handleFractionChange = (part, event) => {
            const element = event.currentTarget;
            const rawValue = element.value;
            const caretPosition = element.selectionStart ?? rawValue.length;
            const previousValue = segment[part] || '';
            const smart = applySmartMathTyping(previousValue, rawValue, caretPosition);

            handleFractionFieldFocus(part, event);
            if (smart.changed) {
              updateSegment(
                segment.id,
                { [part]: smart.value },
                {
                  boxId: box.id,
                  segmentId: segment.id,
                  part,
                  caret: smart.caret,
                },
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
              <span className="casio-fraction-stack">
                <AutoGrowSlot
                  inputRef={(element) => setInputRef(numeratorKey, element)}
                  className={`casio-slot casio-slot-numerator${!segment.numerator ? ' is-empty' : ''}`}
                  aria-label={`מונה לתיבה ${displayName}`}
                  placeholder={numeratorPlaceholder}
                  value={segment.numerator}
                  onFocus={(event) => handleFractionFieldFocus('numerator', event)}
                  onClick={(event) => handleFractionFieldFocus('numerator', event)}
                  onSelect={(event) => handleFractionFieldFocus('numerator', event)}
                  onKeyDown={(event) => {
                    if (handleGlobalShortcuts(event)) return;
                    const element = event.currentTarget;
                    const start = element.selectionStart ?? 0;
                    const end = element.selectionEnd ?? 0;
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
                  onFocus={(event) => handleFractionFieldFocus('denominator', event)}
                  onClick={(event) => handleFractionFieldFocus('denominator', event)}
                  onSelect={(event) => handleFractionFieldFocus('denominator', event)}
                  onKeyDown={(event) => {
                    if (handleGlobalShortcuts(event)) return;
                    const element = event.currentTarget;
                    const start = element.selectionStart ?? 0;
                    const end = element.selectionEnd ?? 0;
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
              <span className="casio-fraction-actions">
                <button
                  type="button"
                  className="casio-fraction-mini-btn"
                  title="העלאת מכנה בריבוע"
                  aria-label="העלאת מכנה השבר בריבוע"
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
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => removeFraction(segment.id)}
                >
                  ×
                </button>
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
  );
}
