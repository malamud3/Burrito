export const GRAPH_WIDTH = 700;
export const GRAPH_HEIGHT = 420;

// A single scale keeps the grid square and the origin at the centre of the board.
const unit = 40;
const halfX = GRAPH_WIDTH / (2 * unit);
const halfY = GRAPH_HEIGHT / (2 * unit);
export const EXAM_WINDOW = Object.freeze({ xMin: -halfX, xMax: halfX, yMin: -halfY, yMax: halfY });

// Existing drawings use SVG pixels. Keep the exact scale on which each was made.
const OFFSET_WINDOW = { xMin: -4, xMax: 10, yMin: -6, yMax: 4 };
export const LEGACY_EXAM_WINDOW = Object.freeze({ xMin: -5, xMax: 15, yMin: -25, yMax: 10 });
const ORIGINAL_WINDOW = { xMin: -3.5, xMax: 6.5, yMin: -5.5, yMax: 4.5 };
export const FULL_VIEW = Object.freeze({ zoom: 1, left: 0, top: 0 });
export const ZOOM_LEVELS = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8];

// Zoom changes only the visible part of the original SVG. Saved paths never move.
export function graphView(view) {
  if (!view || !ZOOM_LEVELS.includes(view.zoom) || view.zoom === 1) return FULL_VIEW;
  const clamp = (value, size) => Number.isFinite(value)
    ? Math.max(0, Math.min(value, size - size / view.zoom)) : 0;
  return { zoom: view.zoom, left: clamp(view.left, GRAPH_WIDTH), top: clamp(view.top, GRAPH_HEIGHT) };
}

export function drawingPoint(view, point) {
  return { x: view.left + point.x / view.zoom, y: view.top + point.y / view.zoom };
}

export function zoomAt(view, step, anchor = { x: GRAPH_WIDTH / 2, y: GRAPH_HEIGHT / 2 }) {
  const zoom = ZOOM_LEVELS[ZOOM_LEVELS.indexOf(view.zoom) + step];
  if (!zoom) return view;
  const point = drawingPoint(view, anchor);
  return graphView({ zoom, left: point.x - anchor.x / zoom, top: point.y - anchor.y / zoom });
}

export function graphScale(viewport, view = FULL_VIEW) {
  const bounds = [EXAM_WINDOW, OFFSET_WINDOW, LEGACY_EXAM_WINDOW].find(window =>
    Object.keys(window).every(key => viewport?.[key] === window[key]));
  const { xMin, xMax, yMin, yMax } = bounds || ORIGINAL_WINDOW;
  const { zoom, left, top } = view;
  const dx = GRAPH_WIDTH / (xMax - xMin) * zoom;
  const dy = GRAPH_HEIGHT / (yMax - yMin) * zoom;
  const x = value => (value - xMin) * dx - left * zoom;
  const y = value => (yMax - value) * dy - top * zoom;
  const fromPoint = (px, py) => ({ x: (px + left * zoom) / dx + xMin, y: yMax - (py + top * zoom) / dy });
  const steps = [0.1, 0.2, 0.5, 1, 2, 5];
  const xStep = steps.find(step => step * dx >= (zoom === 1 ? 35 : 42));
  const yStep = dx === dy ? xStep : steps.find(step => step * dy >= 40);
  const ticks = (min, max, step) => {
    const values = [];
    for (let i = Math.ceil(min / step); i <= Math.floor(max / step); i++) {
      if (i) values.push(Number((i * step).toFixed(1)));
    }
    return values;
  };
  const minorWidth = xStep * dx / (xStep === 1 && dx >= 65 ? 4 : 2);
  const start = fromPoint(23, 18);
  const end = fromPoint(GRAPH_WIDTH - 23, GRAPH_HEIGHT - 18);
  return {
    x, y, fromPoint, legacy: !bounds, gridWidth: xStep * dx, gridHeight: yStep * dy,
    minorWidth,
    minorHeight: dx === dy ? minorWidth : yStep * dy / (yStep === 5 ? 5 : yStep === 2 ? 4 : 2),
    xTicks: ticks(start.x, end.x, xStep),
    yTicks: ticks(end.y, start.y, yStep),
  };
}
