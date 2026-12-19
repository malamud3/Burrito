import { GRAPH_WIDTH, GRAPH_HEIGHT, drawingPoint } from './constants/graphWindow.js';

// The notebook stores all marks in the original SVG coordinate system.
// Keep the existing parallel paths, styles and colors so undo and replay share one order.
export const isSegment = style => style === 'segment' || style === 'segment-dashed';
export const strokeStyle = style =>
  style === 'point' || isSegment(style) || style === 'dashed' ? style : 'solid';

function inBounds(x, y) {
  return x >= 0 && x <= GRAPH_WIDTH && y >= 0 && y <= GRAPH_HEIGHT;
}

// Accept the absolute M, Q and L commands produced by the graph. A lone M,
// a marker, or a repeated click at the same coordinates is not a line.
function hasLength(path) {
  if (typeof path !== 'string') return false;
  const readPair = /\s*(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s*/y;
  let at = 0;
  let start;
  let moved = false;
  while (at < path.length) {
    const command = path[at++];
    if (!start ? command !== 'M' : command !== 'L' && command !== 'Q') return false;
    for (let i = 0; i < (command === 'Q' ? 2 : 1); i++) {
      readPair.lastIndex = at;
      const pair = readPair.exec(path);
      if (!pair) return false;
      const x = Number(pair[1]), y = Number(pair[2]);
      if (!inBounds(x, y)) return false;
      if (!start) start = { x, y };
      else if (x !== start.x || y !== start.y) moved = true;
      at = readPair.lastIndex;
    }
  }
  return moved;
}

export function hasDrawnLine(graph) {
  return Array.isArray(graph?.graphStrokes) && graph.graphStrokes.some((path, index) =>
    graph.graphStrokeStyles?.[index] !== 'point' && hasLength(path));
}

export function graphAnchors(paths, styles) {
  const anchors = new Map();
  paths.forEach((path, index) => {
    const style = styles[index];
    if (typeof path !== 'string' || (style !== 'point' && !isSegment(style))) return;
    const parts = path.split(' ');
    for (const offset of style === 'point' ? [1] : [1, 4]) {
      const x = Number(parts[offset]), y = Number(parts[offset + 1]);
      const key = x + ',' + y;
      if (inBounds(x, y) && !anchors.get(key)?.marker) {
        anchors.set(key, { x, y, index, marker: style === 'point' });
      }
    }
  });
  return [...anchors.values()];
}

export function snapPoint(screen, view, anchors, scale, grid) {
  const point = drawingPoint(view, screen);
  let nearest, distance = 10 / view.zoom;
  for (const anchor of anchors) {
    const d = Math.hypot(anchor.x - point.x, anchor.y - point.y);
    if (d < distance) {
      nearest = anchor;
      distance = d;
    }
  }
  if (nearest) return nearest;
  const snap = (pixel, origin, step) => {
    const target = origin + Math.round((pixel - origin) / step) * step;
    return Math.abs(pixel - target) <= 4 ? target : pixel;
  };
  const aligned = grid ? drawingPoint(view, {
    x: snap(screen.x, scale.x(0), scale.minorWidth),
    y: snap(screen.y, scale.y(0), scale.minorHeight),
  }) : point;
  const clamp = (n, max) => Number(Math.max(0, Math.min(max, n)).toFixed(3));
  return { x: clamp(aligned.x, GRAPH_WIDTH), y: clamp(aligned.y, GRAPH_HEIGHT) };
}
