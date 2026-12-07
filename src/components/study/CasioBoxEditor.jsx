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

function getFieldWidthCh(value, placeholder = '') {
  const length = Math.max((value || '').length, (placeholder || '').length, 3);
  return `${Math.min(Math.max(length + 2, 5), 26)}ch`;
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
}) {
  const segments = ensureSegments(box);
  const localRefs = useRef(new Map());

  const setInputRef = (key, element) => {
    if (element) localRefs.current.set(key, element);
    else localRefs.current.delete(key);
    registerInputRef(key, element);
  };

  useEffect(() => {
    if (!focusTarget || focusTarget.boxId !== box.id) return;
    const key = `${focusTarget.segmentId}:${focusTarget.part}`;
    const element = localRefs.current.get(key);
    if (!element) return;
    element.focus();
    if (focusTarget.selectAll && typeof element.select === 'function') {
      element.select();
    } else if (
      typeof focusTarget.caret === 'number'
      && typeof element.setSelectionRange === 'function'
    ) {
      element.setSelectionRange(focusTarget.caret, focusTarget.caret);
    }
    onClearFocusTarget();
  }, [box.id, focusTarget, onClearFocusTarget, segments]);

  const updateSegment = (segmentId, patch) => {
    onSegmentsChange(
      segments.map((segment) => (
        segment.id === segmentId ? { ...segment, ...patch } : segment
      )),
    );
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
    onSegmentsChange(nextSegments, adjacentText?.type === 'text'
      ? {
        boxId: box.id,
        segmentId: adjacentText.id,
        part: 'value',
        caret: adjacentText.value.length,
      }
      : undefined);
  };

  const focusAfterFraction = (fractionIndex) => {
    const nextSegment = segments[fractionIndex + 1];
    if (nextSegment?.type === 'text') {
      const element = localRefs.current.get(`${nextSegment.id}:value`);
      element?.focus();
      element?.setSelectionRange(0, 0);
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

  const isSingleEmptyText = segments.length === 1
    && segments[0].type === 'text'
    && !segments[0].value;

  return (
    <div
      className="casio-notebook-surface"
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const lastText = [...segments].reverse().find((segment) => segment.type === 'text');
        if (lastText) {
          localRefs.current.get(`${lastText.id}:value`)?.focus();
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
          return (
            <textarea
              key={segment.id}
              ref={(element) => setInputRef(fieldKey, element)}
              className={`casio-text-segment${isSingleEmptyText ? ' is-full' : ''}`}
              aria-label={index === 0 ? displayName : `${displayName} המשך ${index}`}
              dir="auto"
              rows={isSingleEmptyText ? 4 : Math.max(1, segment.value.split('\n').length)}
              value={segment.value}
              placeholder={index === 0 && segments.length === 1
                ? 'כתבו כאן את דרך הפתרון, או לחצו על קוביית השבר בסרגל...'
                : ''}
              onFocus={handleFocus}
              onClick={handleFocus}
              onKeyUp={handleFocus}
              onSelect={handleFocus}
              onChange={(event) => {
                handleFocus(event);
                updateSegment(segment.id, { value: event.target.value });
              }}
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

        return (
          <span
            key={segment.id}
            className="casio-fraction-block"
            dir="ltr"
            role="group"
            aria-label={`שבר בתוך ${displayName}`}
          >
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
            <span className="casio-fraction-stack">
              <input
                ref={(element) => setInputRef(numeratorKey, element)}
                type="text"
                dir="ltr"
                className={`casio-slot casio-slot-numerator${!segment.numerator ? ' is-empty' : ''}`}
                aria-label={`מונה לתיבה ${displayName}`}
                placeholder={numeratorPlaceholder}
                value={segment.numerator}
                style={{ width: getFieldWidthCh(segment.numerator, numeratorPlaceholder) }}
                onFocus={(event) => handleFractionFieldFocus('numerator', event)}
                onClick={(event) => handleFractionFieldFocus('numerator', event)}
                onSelect={(event) => handleFractionFieldFocus('numerator', event)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === 'ArrowDown') {
                    event.preventDefault();
                    const element = localRefs.current.get(denominatorKey);
                    element?.focus();
                    element?.select();
                  } else if (
                    event.key === 'Backspace'
                    && !segment.numerator
                    && !segment.denominator
                  ) {
                    event.preventDefault();
                    removeFraction(segment.id);
                  }
                }}
                onChange={(event) => {
                  handleFractionFieldFocus('numerator', event);
                  updateSegment(segment.id, { numerator: event.target.value });
                }}
                onBlur={onBlur}
              />
              <span className="casio-fraction-bar" aria-hidden="true" />
              <input
                ref={(element) => setInputRef(denominatorKey, element)}
                type="text"
                dir="ltr"
                className={`casio-slot casio-slot-denominator${!segment.denominator ? ' is-empty' : ''}`}
                aria-label={`מכנה לתיבה ${displayName}`}
                placeholder={denominatorPlaceholder}
                value={segment.denominator}
                style={{ width: getFieldWidthCh(segment.denominator, denominatorPlaceholder) }}
                onFocus={(event) => handleFractionFieldFocus('denominator', event)}
                onClick={(event) => handleFractionFieldFocus('denominator', event)}
                onSelect={(event) => handleFractionFieldFocus('denominator', event)}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowUp') {
                    event.preventDefault();
                    const element = localRefs.current.get(numeratorKey);
                    element?.focus();
                    element?.select();
                  } else if (event.key === 'Enter') {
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
                onChange={(event) => {
                  handleFractionFieldFocus('denominator', event);
                  updateSegment(segment.id, { denominator: event.target.value });
                }}
                onBlur={onBlur}
              />
            </span>
          </span>
        );
      })}
    </div>
  );
}
