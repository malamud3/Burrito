import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { graphAnchors, isSegment, snapPoint, strokeStyle } from '../../core/graphGeometry';
import { drawingPoint, graphScale, graphView, zoomAt, FULL_VIEW, GRAPH_WIDTH, GRAPH_HEIGHT } from '../../core/constants/graphWindow';
import GraphAxes from './GraphAxes';
const DEFAULT_STROKE_COLOR = 'rust';
const GRAPH_STROKE_COLORS = [
  { id: 'rust', label: 'חום', value: '#b35d3d' },
  { id: 'black', label: 'שחור', value: '#000000' },
  { id: 'green', label: 'ירוק', value: '#477653' },
];

const LEGACY_STROKE_COLORS = { blue: '#000000' };

function buildSmoothSvgPath(points) {
  if (points.length < 2) return '';
  if (points.length === 2) {
    return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)} L ${points[1].x.toFixed(1)} ${points[1].y.toFixed(1)}`;
  }

  let path = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let index = 1; index < points.length - 1; index += 1) {
    const midpointX = (points[index].x + points[index + 1].x) / 2;
    const midpointY = (points[index].y + points[index + 1].y) / 2;
    path += ` Q ${points[index].x.toFixed(1)} ${points[index].y.toFixed(1)} ${midpointX.toFixed(1)} ${midpointY.toFixed(1)}`;
  }
  const lastPoint = points[points.length - 1];
  return `${path} L ${lastPoint.x.toFixed(1)} ${lastPoint.y.toFixed(1)}`;
}

function getStrokeColor(colorId) {
  if (colorId === 'blue') return LEGACY_STROKE_COLORS.blue;
  return GRAPH_STROKE_COLORS.find(({ id }) => id === colorId)?.value
    || GRAPH_STROKE_COLORS[0].value;
}

function FunctionGraph({
  work,
  onUpdate = () => {},
  showDrawingHint = true,
  readOnly = false,
  replayView = false,
}) {
  const [preview, setPreview] = useState(null);
  const view = preview || (readOnly && !replayView ? FULL_VIEW : graphView(work.graphView));
  const scale = graphScale(work.viewport, view);
  const { legacy, fromPoint } = scale;
  const pan = useRef(null);
  const wheel = useRef({ delta: 0, time: 0 });
  const [draftStroke, setDraftStroke] = useState('');
  const [cursorCoords, setCursorCoords] = useState(null);
  const [isConfirmingClear, setIsConfirmingClear] = useState(false);
  const boardRef = useRef(null);
  const pointsRef = useRef([]);
  const isDrawing = useRef(false);
  const graphStrokes = work.graphStrokes || [];
  const graphStrokeStyles = work.graphStrokeStyles || [];
  const graphStrokeColors = work.graphStrokeColors || [];
  const tool = ['point', 'segment'].includes(work.graphTool) ? work.graphTool : 'free';
  const [first, setFirst] = useState(null);
  const [hover, setHover] = useState(null);
  const anchors = useMemo(() => graphAnchors(graphStrokes, graphStrokeStyles), [graphStrokes, graphStrokeStyles]);
  const activeStrokeStyle = work.graphStrokeStyle === 'dashed' ? 'dashed' : 'solid';
  const nextStyle = activeStrokeStyle === 'dashed' ? 'solid' : 'dashed';
  const activeStrokeColor = work.graphStrokeColor === 'blue'
    ? 'black'
    : work.graphStrokeColor || DEFAULT_STROKE_COLOR;
  const getGraphPoint = (event) => {
    const matrix = event.currentTarget.getScreenCTM?.();
    if (matrix) {
      const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
      return { x: Math.max(0, Math.min(GRAPH_WIDTH, point.x)), y: Math.max(0, Math.min(GRAPH_HEIGHT, point.y)) };
    }
    const bounds = event.currentTarget.getBoundingClientRect();
    const width = bounds.width || GRAPH_WIDTH;
    const height = bounds.height || GRAPH_HEIGHT;
    const x = ((event.clientX - bounds.left) / width) * GRAPH_WIDTH;
    const y = ((event.clientY - bounds.top) / height) * GRAPH_HEIGHT;
    return {
      x: Math.max(0, Math.min(GRAPH_WIDTH, x)),
      y: Math.max(0, Math.min(GRAPH_HEIGHT, y)),
    };
  };

  const setView = next => {
    if (isDrawing.current || pan.current || readOnly || next === view) return;
    setCursorCoords(null);
    setHover(null);
    onUpdate({ graphView: next });
  };

  useLayoutEffect(() => {
    if (readOnly) return;
    const board = boardRef.current;
    const onWheel = event => {
      if (!event.deltaY || event.ctrlKey || event.metaKey) return;
      if (view.zoom === 1 && event.deltaY > 0 && !isDrawing.current) return;
      event.preventDefault();
      if (isDrawing.current || pan.current) return;
      const movement = wheel.current;
      if (event.timeStamp - movement.time > 180 || event.deltaY * movement.delta < 0) movement.delta = 0;
      movement.time = event.timeStamp;
      movement.delta += event.deltaY;
      if (event.deltaMode === 0 && Math.abs(movement.delta) < 32) return;
      const anchor = getGraphPoint(event);
      const next = zoomAt(view, -Math.sign(movement.delta), anchor);
      movement.delta = 0;
      if (next === view) return;
      board.focus({ preventScroll: true });
      setView(next);
      if (work.drawMode) setCursorCoords(graphScale(work.viewport, next).fromPoint(anchor.x, anchor.y));
    };
    board.addEventListener('wheel', onWheel, { passive: false });
    return () => board.removeEventListener('wheel', onWheel);
  }, [readOnly, work.graphView, work.drawMode, work.viewport, onUpdate]);

  function appendMark(path, style) {
    onUpdate({
      graphStrokes: [...graphStrokes, path],
      graphStrokeStyles: [...graphStrokes.map((_, i) => strokeStyle(graphStrokeStyles[i])), style],
      graphStrokeColors: [...graphStrokes.map((_, i) => graphStrokeColors[i] || DEFAULT_STROKE_COLOR), activeStrokeColor],
    });
  }

  function chooseTool(next) {
    setFirst(null);
    setHover(null);
    setIsConfirmingClear(false);
    onUpdate({ graphTool: next, drawMode: true });
  }

  function targetPoint(screen) {
    const point = snapPoint(screen, view, anchors, scale, work.grid);
    setHover(point);
    setCursorCoords(fromPoint((point.x - view.left) * view.zoom, (point.y - view.top) * view.zoom));
    return point;
  }

  const startDrawing = (event) => {
    if (pan.current || isDrawing.current) return;
    if (view.zoom > 1 && (event.button === 1 || (event.button === 0 && (event.shiftKey || !work.drawMode)))) {
      event.preventDefault();
      event.currentTarget.focus({ preventScroll: true });
      event.currentTarget.setPointerCapture?.(event.pointerId);
      pan.current = { point: getGraphPoint(event), view, pointerId: event.pointerId };
      setCursorCoords(null);
      setHover(null);
      return;
    }
    if (readOnly || !work.drawMode || (event.button !== undefined && event.button !== 0)) return;
    const screen = getGraphPoint(event);
    if (tool !== 'free') {
      event.currentTarget.focus({ preventScroll: true });
      const point = targetPoint(screen);
      if (tool === 'point') {
        if (!point.marker) appendMark(`M ${point.x} ${point.y}`, 'point');
      } else if (!first) {
        setFirst(point);
      } else if (point.x !== first.x || point.y !== first.y) {
        appendMark(`M ${first.x} ${first.y} L ${point.x} ${point.y}`,
          activeStrokeStyle === 'dashed' ? 'segment-dashed' : 'segment');
        setFirst(null);
      }
      return;
    }
    const point = drawingPoint(view, screen);
    isDrawing.current = true;
    pointsRef.current = [point];
    setDraftStroke(`M ${point.x.toFixed(1)} ${point.y.toFixed(1)}`);
    setCursorCoords(fromPoint(screen.x, screen.y));
    if (event.currentTarget.setPointerCapture && Number.isInteger(event.pointerId)) {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
  };

  const pannedView = (event) => {
    const { point, view: original } = pan.current;
    const current = getGraphPoint(event);
    return graphView({
      zoom: original.zoom,
      left: original.left + (point.x - current.x) / original.zoom,
      top: original.top + (point.y - current.y) / original.zoom,
    });
  };

  const continueDrawing = (event) => {
    if (pan.current) {
      if (event.pointerId === pan.current.pointerId) setPreview(pannedView(event));
      return;
    }
    const screen = getGraphPoint(event);
    if (work.drawMode && !readOnly) {
      if (tool !== 'free') {
        targetPoint(screen);
        return;
      }
      setCursorCoords(fromPoint(screen.x, screen.y));
    }
    if (!isDrawing.current) return;

    const point = drawingPoint(view, screen);
    const previousPoint = pointsRef.current[pointsRef.current.length - 1];
    if (Math.hypot(point.x - previousPoint.x, point.y - previousPoint.y) < 2.5 / view.zoom) return;
    pointsRef.current.push(point);
    setDraftStroke(buildSmoothSvgPath(pointsRef.current));
  };

  const finishDrawing = (event) => {
    if (pan.current) {
      if (event.pointerId !== pan.current.pointerId) return;
      const { view: original } = pan.current;
      const next = event.type === 'pointercancel' ? original : pannedView(event);
      pan.current = null;
      setPreview(null);
      if (next.left !== original.left || next.top !== original.top) setView(next);
      return;
    }
    if (!isDrawing.current) return;
    isDrawing.current = false;
    if (event.type === 'pointerup' && Number.isFinite(event.clientX) && Number.isFinite(event.clientY)) {
      const end = drawingPoint(view, getGraphPoint(event));
      const last = pointsRef.current.at(-1);
      if (Math.hypot(end.x - last.x, end.y - last.y) * view.zoom >= 1) pointsRef.current.push(end);
    }
    const completedStroke = buildSmoothSvgPath(pointsRef.current);
    pointsRef.current = [];
    setDraftStroke('');
    if (completedStroke && event.type !== 'pointercancel') appendMark(completedStroke, activeStrokeStyle);
  };

  const undoLastStroke = useCallback(() => {
    setHover(null);
    if (first) { setFirst(null); return; }
    const nextStrokes = graphStrokes.slice(0, -1);
    onUpdate({
      graphStrokes: nextStrokes,
      graphStrokeStyles: graphStrokeStyles.slice(0, nextStrokes.length),
      graphStrokeColors: graphStrokeColors.slice(0, nextStrokes.length),
    });
  }, [first, graphStrokes, graphStrokeColors, graphStrokeStyles, onUpdate]);

  const clearStrokes = () => {
    setFirst(null);
    setHover(null);
    onUpdate({
      graphStrokes: [],
      graphStrokeStyles: [],
      graphStrokeColors: [],
    });
    setIsConfirmingClear(false);
  };

  useEffect(() => {
    if (readOnly || !work.drawMode || (!graphStrokes.length && !first)) return undefined;
    const handleKeyDown = (event) => {
      if (event.defaultPrevented || event.shiftKey || event.target?.closest?.('.function-notebook, dialog')) return;
      if (boardRef.current?.checkVisibility?.() === false) return;
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z') return;
      const target = event.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target?.isContentEditable
      ) {
        return;
      }
      event.preventDefault();
      undoLastStroke();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [first, graphStrokes.length, readOnly, undoLastStroke, work.drawMode]);

  const zoomIn = zoomAt(view, 1);
  const zoomOut = zoomAt(view, -1);
  const moveMode = view.zoom > 1 && !work.drawMode;
  const hint = moveMode ? 'גררו כדי להזיז את התצוגה.'
    : !work.drawMode ? 'בחרו כלי כדי להמשיך לשרטט.'
    : tool === 'point' ? 'לחצו על הלוח לסימון נקודה.'
    : tool === 'segment' ? (first ? 'בחרו קצה שני. Esc לביטול.' : 'בחרו שתי נקודות קיימות או חדשות.')
    : 'גררו על הלוח כדי לצייר.';
  return (
    <section
      className="renato-panel renato-graph-panel"
      data-box-id={readOnly ? undefined : 'graph'}
      data-box-type="graph"
      data-box-title="שרטוט הפונקציה"
      data-button-group="graph"
    >
      {!readOnly && (
        <div className="renato-panel-heading">
          <div>
            <h2>שרטוט הפונקציה</h2>
            <p aria-live="polite">{hint}</p>
          </div>
          <div className="renato-graph-controls">
            <button
              className="renato-secondary-button"
              data-button-id="graph.grid"
              data-next-value={JSON.stringify(!work.grid)}
              onClick={() => onUpdate({ grid: !work.grid })}
              aria-pressed={work.grid}
            >
              {work.grid ? 'רקע משובץ' : 'רקע חלק'}
            </button>
            <button
              className="renato-secondary-button"
              data-button-id="graph.style"
              data-next-value={JSON.stringify(nextStyle)}
              onClick={() => onUpdate({ graphStrokeStyle: nextStyle })}
              aria-pressed={activeStrokeStyle === 'dashed'}
            >
              סגנון קו: {activeStrokeStyle === 'dashed' ? 'מקווקו' : 'מלא'}
            </button>
          </div>
        </div>
      )}

      {!readOnly && <div className="renato-plot-steps graph-tools">
        {isConfirmingClear ? (
          <div className="renato-clear-confirmation" role="group" aria-label="אישור ניקוי השרטוט">
            <span>למחוק את כל השרטוט?</span>
            <button type="button" className="renato-secondary-button" data-button-id="graph.cancel_clear"
              onClick={() => setIsConfirmingClear(false)}>ביטול</button>
            <button type="button" className="renato-secondary-button" data-button-id="graph.confirm_clear"
              onClick={clearStrokes}>ניקוי</button>
          </div>
        ) : (
          <div className="renato-graph-drawing-actions" role="group" aria-label="פעולות שרטוט">
            {['free', 'point', 'segment'].map((id, i) => (
              <button key={id} type="button" className="renato-secondary-button graph-tool"
                aria-pressed={work.drawMode && tool === id}
                data-button-id={'graph.tool.' + id} data-next-value={JSON.stringify(id)}
                onClick={() => chooseTool(id)}>
                <svg aria-hidden="true" width="17" height="17" viewBox="0 0 20 20"
                  stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none">
                  {id === 'free' ? <path d="M2 16C7 1 10 1 9 10S14 18 18 5" /> :
                    id === 'point' ? <circle cx="10" cy="10" r="3.5" fill="currentColor" /> :
                    <><path d="M4 16L16 4"/><circle cx="4" cy="16" r="2"/><circle cx="16" cy="4" r="2"/></>}
                </svg>
                {['יד חופשית', 'נקודה', 'קטע'][i]}
              </button>
            ))}
            <button type="button" className="renato-secondary-button graph-icon" data-button-id="graph.undo"
              onClick={undoLastStroke} disabled={!first && !graphStrokes.length}
              title="ביטול השרטוט האחרון" aria-label="ביטול השרטוט האחרון">
              <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 5 3 11l6 6M3 11h11a6 6 0 0 1 6 6v2" />
              </svg>
            </button>
            <button type="button" className="renato-secondary-button graph-icon" data-button-id="graph.clear"
              onClick={() => setIsConfirmingClear(true)} disabled={!graphStrokes.length}
              title="ניקוי השרטוט" aria-label="ניקוי השרטוט">
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" />
              </svg>
            </button>
          </div>
        )}
        <div className="renato-graph-color-picker" role="group" aria-label="בחירת צבע קו">
          {GRAPH_STROKE_COLORS.map(({ id, label, value }) => (
            <button key={id} type="button"
              className={`renato-graph-color-button${activeStrokeColor === id ? ' is-selected' : ''}`}
              data-button-id={`graph.color.${id}`} data-next-value={JSON.stringify(id)}
              data-button-label={label} aria-label={`בחירת צבע ${label}`} title={label}
              aria-pressed={activeStrokeColor === id} onClick={() => onUpdate({ graphStrokeColor: id })}>
              <span className="renato-graph-color-swatch" style={{ backgroundColor: value }} aria-hidden="true">
                {activeStrokeColor === id ? '✓' : ''}
              </span>
            </button>
          ))}
          <button type="button" className="renato-secondary-button graph-finish"
            data-button-id="graph.draw" data-next-value={JSON.stringify(!work.drawMode)}
            aria-label={work.drawMode ? 'סיום שרטוט' : '✏️ שרטוט ביד חופשית'}
            onClick={() => {
              setFirst(null);
              setHover(null);
              onUpdate(work.drawMode ? { drawMode: false } : { drawMode: true, graphTool: 'free' });
            }} aria-pressed={Boolean(work.drawMode)}>
            {work.drawMode ? 'סיום שרטוט' : 'המשך שרטוט'}
          </button>
        </div>
      </div>}

      <div className="renato-board-stage">
        <svg
          ref={boardRef}
          className={`renato-drawing-board${work.grid ? ' is-gridded' : ''}${work.drawMode && !readOnly ? ' is-drawing' : ''}${moveMode && !readOnly ? ' can-pan' : ''}${preview ? ' is-panning' : ''}`}
          style={{ '--graph-zoom': view.zoom }}
          tabIndex={readOnly ? undefined : 0}
          onKeyDown={readOnly ? undefined : event => {
            if (event.ctrlKey || event.metaKey || event.altKey) return;
            if (event.key === 'Escape') { setFirst(null); setHover(null); }
            if (['+', '=', '-', '0'].includes(event.key)) {
              event.preventDefault();
              setView(event.key === '0' ? FULL_VIEW : event.key === '-' ? zoomOut : zoomIn);
            }
          }}
          direction="ltr"
          viewBox={`0 0 ${GRAPH_WIDTH} ${GRAPH_HEIGHT}`}
          role="img"
          aria-label={readOnly
            ? 'שרטוט הפונקציה של התלמיד'
            : 'לוח שרטוט הפונקציה. ' + hint}
          onPointerDown={readOnly ? undefined : startDrawing}
          onPointerMove={readOnly ? undefined : continueDrawing}
          onPointerUp={readOnly ? undefined : finishDrawing}
          onPointerCancel={readOnly ? undefined : finishDrawing}
          onPointerLeave={readOnly ? undefined : () => { setCursorCoords(null); setHover(null); }}
        >
          <GraphAxes scale={scale} grid={work.grid} />
          <g transform={`scale(${view.zoom}) translate(${-view.left} ${-view.top})`}>
            {graphStrokes.map((stroke, index) => graphStrokeStyles[index] !== 'point' && (
              <path
                key={`student-stroke-${index}`}
                d={stroke}
                data-kind={isSegment(graphStrokeStyles[index]) ? 'segment' : 'free'}
                className={`renato-student-stroke${['dashed','segment-dashed'].includes(graphStrokeStyles[index]) ? ' is-dashed' : ''}`}
                style={{ stroke: getStrokeColor(graphStrokeColors[index]) }}
              />
            ))}
            {anchors.map(({ x, y, index, marker }, i) => (marker || (!readOnly && work.drawMode && tool === 'segment')) &&
              <circle key={i} data-kind={marker ? 'point' : 'endpoint'} cx={x} cy={y} r={(marker ? 6 : 4) / view.zoom}
                fill={getStrokeColor(graphStrokeColors[index])} stroke="white" strokeWidth={1.4 / view.zoom} />)}
            {first && hover && <line x1={first.x} y1={first.y} x2={hover.x} y2={hover.y}
              stroke={getStrokeColor(activeStrokeColor)} strokeDasharray={6 / view.zoom} strokeWidth={2 / view.zoom} />}
            {[first, hover].map((p, index) => p && <circle key={'target' + index} cx={p.x} cy={p.y}
              r={8 / view.zoom} strokeWidth={2 / view.zoom} stroke="#135d84" fill="#40a7d033" />)}
            {draftStroke && (
              <path
                d={draftStroke}
                className={`renato-student-stroke is-draft${activeStrokeStyle === 'dashed' ? ' is-dashed' : ''}`}
                style={{ stroke: getStrokeColor(activeStrokeColor) }}
              />
            )}
          </g>
        </svg>
      </div>
      {!readOnly && <div className="graph-navigation">
      {work.drawMode && cursorCoords
          ? <span dir="ltr" className="renato-cursor-coords" aria-hidden="true">
              ({cursorCoords.x.toFixed(view.zoom >= 4 ? 3 : !legacy || view.zoom > 1 ? 2 : 1)}, {cursorCoords.y.toFixed(view.zoom > 1 ? 2 : 1)})
            </span>
          : <span>גלילה לזום{view.zoom > 1 && work.drawMode && <> · <bdi>Shift</bdi> וגרירה להזזה</>}</span>}
        <div role="group" dir="ltr" aria-label="תצוגת השרטוט">
          <button type="button" aria-label="הקטנת תצוגה" title="הקטנת תצוגה (−)"
            data-button-id="graph.zoom_out" data-button-label="הקטנת תצוגה" data-next-value={zoomOut.zoom}
            disabled={zoomOut === view} onClick={() => setView(zoomOut)}>−</button>
          <output aria-label="גודל התצוגה">{Math.round(view.zoom * 100)}%</output>
          <button type="button" aria-label="הגדלת תצוגה" title="הגדלת תצוגה (+)"
            data-button-id="graph.zoom_in" data-button-label="הגדלת תצוגה" data-next-value={zoomIn.zoom}
            disabled={zoomIn === view} onClick={() => setView(zoomIn)}>+</button>
          <button type="button" aria-label="איפוס תצוגה" title="איפוס תצוגה (0)"
            data-button-id="graph.zoom_reset" data-next-value="1"
            disabled={view.zoom === 1} onClick={() => setView(FULL_VIEW)}>איפוס תצוגה</button>
        </div>
      </div>}
      {readOnly && replayView && view.zoom > 1 && <small>תצוגת התלמיד · {Math.round(view.zoom * 100)}%</small>}
      {!readOnly && showDrawingHint && (
        <p className="renato-drawing-hint">
          {work.drawMode
            ? 'מצב שרטוט פעיל — ציירו על מערכת הצירים; השרטוט נשמר אוטומטית.'
            : 'לחצו על „שרטוט ביד חופשית” כדי לצייר על מערכת הצירים.'}
        </p>
      )}
    </section>
  );
}

export default memo(FunctionGraph);
