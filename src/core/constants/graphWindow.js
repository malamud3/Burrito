// Older paths are stored in SVG pixels. An unversioned drawing must keep its original scale.
export const EXAM_WINDOW = Object.freeze({ xMin: -5, xMax: 15, yMin: -25, yMax: 10 });
const ORIGINAL_WINDOW = { xMin: -3.5, xMax: 6.5, yMin: -5.5, yMax: 4.5 };
export const GRAPH_WIDTH = 700;
export const GRAPH_HEIGHT = 420;

export function graphScale(viewport) {
  const wide = viewport && Object.keys(EXAM_WINDOW).every(key => viewport[key] === EXAM_WINDOW[key]);
  const { xMin, xMax, yMin, yMax } = wide ? EXAM_WINDOW : ORIGINAL_WINDOW;
  const dx = GRAPH_WIDTH / (xMax - xMin);
  const dy = GRAPH_HEIGHT / (yMax - yMin);
  const x = value => (value - xMin) * dx;
  const y = value => (yMax - value) * dy;
  const fromPoint = (px, py) => ({ x: px / dx + xMin, y: yMax - py / dy });
  return {
    x, y, fromPoint, wide, dx, dy, gridHeight: wide ? 5 * dy : dy,
    xTicks: wide ? Array.from({length: 19}, (_, i) => i - 4).filter(Boolean) : [-3,-2,-1,1,2,3,4,5,6],
    yTicks: wide ? [-20,-15,-10,-5,5] : [-5,-4,-3,-2,-1,1,2,3,4],
  };
}
