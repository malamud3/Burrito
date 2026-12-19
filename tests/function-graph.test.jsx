import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import FunctionGraph from '../src/components/math/FunctionGraph';
import { drawingPoint, EXAM_WINDOW, LEGACY_EXAM_WINDOW, FULL_VIEW, GRAPH_WIDTH, GRAPH_HEIGHT, graphScale, zoomAt, ZOOM_LEVELS } from '../src/core/constants/graphWindow';

function GraphHarness() {
  const [work, setWork] = useState({
    grid: false,
    graphStrokes: [],
    graphStrokeStyles: [],
    graphStrokeStyle: 'solid',
    drawMode: false,
  });

  return (
    <FunctionGraph
      work={work}
      onUpdate={(patch) => setWork((currentWork) => ({ ...currentWork, ...patch }))}
      showDrawingHint={false}
    />
  );
}

function drawStroke(graph, startX, endX) {
  firePointerEvent(graph, 'pointerdown', {
    pointerId: 1,
    button: 0,
    clientX: startX,
    clientY: 40,
  });
  firePointerEvent(graph, 'pointermove', {
    pointerId: 1,
    clientX: endX,
    clientY: 90,
  });
  firePointerEvent(graph, 'pointerup', {
    pointerId: 1,
    clientX: endX,
    clientY: 90,
  });
}

function firePointerEvent(graph, type, properties) {
  const event = new Event(type, { bubbles: true });
  Object.assign(event, properties);
  fireEvent(graph, event);
}

function drawPoints(graph, points) {
  const [first, ...rest] = points;
  firePointerEvent(graph, 'pointerdown', {
    pointerId: 1,
    button: 0,
    clientX: first.x,
    clientY: first.y,
  });
  rest.forEach(({ x, y }) => {
    firePointerEvent(graph, 'pointermove', { pointerId: 1, clientX: x, clientY: y });
  });
  const last = points[points.length - 1];
  firePointerEvent(graph, 'pointerup', {
    pointerId: 1,
    clientX: last.x,
    clientY: last.y,
  });
}

const offsetWindow = { xMin: -4, xMax: 10, yMin: -6, yMax: 4 };

test('the new board centres the origin and uses square units throughout centred zoom', () => {
  for (const zoom of ZOOM_LEVELS) {
    const scale = graphScale(EXAM_WINDOW, {
      zoom, left: GRAPH_WIDTH / 2 * (1 - 1 / zoom), top: GRAPH_HEIGHT / 2 * (1 - 1 / zoom),
    });
    expect(scale.x(0)).toBeCloseTo(GRAPH_WIDTH / 2);
    expect(scale.y(0)).toBeCloseTo(GRAPH_HEIGHT / 2);
    expect(scale.gridWidth).toBe(scale.gridHeight);
    expect(scale.minorWidth).toBe(scale.minorHeight);
    expect(scale.x(1) - scale.x(0)).toBeCloseTo(scale.y(0) - scale.y(1));
  }
  const scale = graphScale(EXAM_WINDOW);
  expect(scale.fromPoint(410, 330)).toEqual({ x: 1.5, y: -3 });
  expect(scale.yTicks).toEqual([-4, -3, -2, -1, 1, 2, 3, 4]);
  expect(graphScale(offsetWindow).fromPoint(200, 168)).toEqual({ x: 0, y: 0 });
});

test('wheel zoom keeps the anchor fixed on all saved scales and reset preserves original stroke coordinates', () => {
  const anchor = { x: 175, y: 120 };
  for (const viewport of [null, LEGACY_EXAM_WINDOW, offsetWindow, EXAM_WINDOW]) {
    const original = graphScale(viewport).fromPoint(anchor.x, anchor.y);
    let view = FULL_VIEW;
    for (const zoom of ZOOM_LEVELS.slice(1)) {
      view = zoomAt(view, 1, anchor);
      expect(view.zoom).toBe(zoom);
      const result = graphScale(viewport, view).fromPoint(anchor.x, anchor.y);
      expect(result.x).toBeCloseTo(original.x);
      expect(result.y).toBeCloseTo(original.y);
    }
    expect(zoomAt(view, 1)).toEqual(view);
    expect(drawingPoint(view, anchor).x).toBeCloseTo(anchor.x);
  }
  render(<GraphHarness />);
  const board = screen.getByRole('img');
  fireEvent.click(screen.getByRole('button', { name: /שרטוט ביד חופשית/ }));
  drawPoints(board, [anchor, { x: 255, y: 160 }]);
  fireEvent.wheel(board, { deltaY: -100, clientX: anchor.x, clientY: anchor.y });
  expect(screen.getByText('125%')).toBeInTheDocument();
  drawPoints(board, [anchor, { x: 275, y: 170 }]);
  fireEvent.click(screen.getByRole('button', { name: 'איפוס תצוגה' }));
  const strokes = [...board.querySelectorAll('.renato-student-stroke')];
  expect(strokes.map(s => s.getAttribute('d'))).toEqual(Array(2).fill('M 175.0 120.0 L 255.0 160.0'));
  expect(screen.getByRole('button', { name: 'הקטנת תצוגה' })).toBeDisabled();
});

test('panning is bounded, creates no stroke and cannot interrupt a drawing', () => {
  render(<GraphHarness />);
  const board = screen.getByRole('img');
  fireEvent.click(screen.getByRole('button', { name: /שרטוט ביד חופשית/ }));
  fireEvent.keyDown(board, { key: '+' });
  const point = { button: 0, pointerId: 1, clientX: 600, clientY: 400 };
  firePointerEvent(board, 'pointerdown', { ...point, shiftKey: true });
  firePointerEvent(board, 'pointermove', { ...point, clientX: 20, clientY: 20 });
  firePointerEvent(board, 'pointerup', { ...point, clientX: 20, clientY: 20 });
  expect(board.querySelector('.renato-student-stroke')).toBeNull();
  firePointerEvent(board, 'pointerdown', { ...point, clientX: 0, clientY: 0 });
  fireEvent.wheel(board, { deltaY: -100 });
  firePointerEvent(board, 'pointerup', { ...point, clientX: 10, clientY: 10 });
  expect(screen.getByText('125%')).toBeInTheDocument();
  expect(board.querySelector('.renato-student-stroke')).toHaveAttribute('d', 'M 140.0 84.0 L 148.0 92.0');
  fireEvent.keyDown(board, { key: '0' });
  expect(screen.getByText('100%')).toBeInTheDocument();
});

test('a submitted drawing shows the entire board while replay uses the saved view', () => {
  const work = { graphView: zoomAt(FULL_VIEW, 1), viewport: EXAM_WINDOW, graphStrokes: ['M 0 0 L 1 1'] };
  render(<><FunctionGraph work={work} readOnly /><FunctionGraph work={work} readOnly replayView /></>);
  const [product, replay] = screen.getAllByRole('img');
  const transform = board => board.querySelector('.renato-student-stroke').parentNode.getAttribute('transform');
  expect(transform(product)).toBe('scale(1) translate(0 0)');
  expect(transform(replay)).toBe('scale(1.25) translate(-70 -42)');
  expect(screen.queryByRole('button')).toBeNull();
});

test('draws dashed strokes and undoes strokes one at a time', () => {
  render(<GraphHarness />);

  const graph = screen.getByRole('img', { name: /לוח שרטוט הפונקציה/ });
  fireEvent.click(screen.getByRole('button', { name: '✏️ שרטוט ביד חופשית' }));
  drawStroke(graph, 30, 120);
  expect(graph.querySelectorAll('.renato-student-stroke')).toHaveLength(1);
  expect(graph.querySelector('.renato-student-stroke')).toHaveAttribute(
    'd',
    'M 30.0 40.0 L 120.0 90.0',
  );
  expect(graph.querySelector('.renato-student-stroke')).not.toHaveClass('is-dashed');

  fireEvent.click(screen.getByRole('button', { name: 'סגנון קו: מלא' }));
  drawStroke(graph, 180, 260);
  expect(graph.querySelectorAll('.renato-student-stroke.is-dashed')).toHaveLength(1);

  const undoButton = screen.getByRole('button', { name: 'ביטול השרטוט האחרון' });
  fireEvent.click(undoButton);
  expect(graph.querySelectorAll('.renato-student-stroke')).toHaveLength(1);
  expect(graph.querySelector('.renato-student-stroke')).not.toHaveClass('is-dashed');

  fireEvent.click(undoButton);
  expect(graph.querySelectorAll('.renato-student-stroke')).toHaveLength(0);
  expect(undoButton).toBeDisabled();

  drawStroke(graph, 30, 120);
  const clearButton = screen.getByRole('button', { name: 'ניקוי השרטוט' });
  fireEvent.click(clearButton);
  expect(screen.getByText('למחוק את כל השרטוט?')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'ביטול' }));
  expect(graph.querySelectorAll('.renato-student-stroke')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'ניקוי השרטוט' }));
  fireEvent.click(screen.getByRole('button', { name: 'ניקוי', exact: true }));
  expect(graph.querySelectorAll('.renato-student-stroke')).toHaveLength(0);
});

test('keeps the selected color on each stroke when the color changes', () => {
  render(<GraphHarness />);

  const graph = screen.getByRole('img', { name: /לוח שרטוט הפונקציה/ });
  fireEvent.click(screen.getByRole('button', { name: '✏️ שרטוט ביד חופשית' }));
  expect(screen.getByRole('group', { name: 'בחירת צבע קו' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'בחירת צבע חום' })).toBeInTheDocument();
  expect(screen.queryByRole('button', {
    name: 'האם מותר לחצות אסימפטוטה אופקית?',
  })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'בחירת צבע שחור' }));
  drawStroke(graph, 30, 120);
  fireEvent.click(screen.getByRole('button', { name: 'בחירת צבע ירוק' }));
  drawStroke(graph, 180, 260);

  const strokes = graph.querySelectorAll('.renato-student-stroke');
  expect(strokes).toHaveLength(2);
  expect(strokes[0]).toHaveStyle({ stroke: '#000000' });
  expect(strokes[1]).toHaveStyle({ stroke: '#477653' });
});

test('renders saved graphs read-only with unique SVG pattern ids', () => {
  let updateCount = 0;
  const work = {
    grid: true,
    drawMode: true,
    graphStrokes: ['M 10 10 L 30 30'],
    graphStrokeStyles: ['solid'],
    graphStrokeColors: ['blue'],
  };
  const onUpdate = () => { updateCount += 1; };

  render(
    <>
      <FunctionGraph work={work} onUpdate={onUpdate} readOnly />
      <FunctionGraph work={work} onUpdate={onUpdate} readOnly />
    </>,
  );

  const graphs = screen.getAllByRole('img', { name: 'שרטוט הפונקציה של התלמיד' });
  expect(graphs).toHaveLength(2);
  expect(screen.queryByRole('button', { name: 'ביטול השרטוט האחרון' })).not.toBeInTheDocument();
  expect(document.querySelectorAll('.renato-panel-heading')).toHaveLength(0);
  expect(document.querySelectorAll('.renato-plot-steps')).toHaveLength(0);
  expect(document.querySelectorAll('.renato-drawing-hint')).toHaveLength(0);
  expect(new Set([...document.querySelectorAll('pattern')].map(({ id }) => id)).size).toBe(4);
  expect(graphs[0].querySelector('.renato-student-stroke'))
    .toHaveStyle({ stroke: '#000000' });

  firePointerEvent(graphs[0], 'pointerdown', {
    pointerId: 1,
    button: 0,
    clientX: 30,
    clientY: 40,
  });
  firePointerEvent(graphs[0], 'pointermove', {
    pointerId: 1,
    clientX: 120,
    clientY: 90,
  });
  firePointerEvent(graphs[0], 'pointerup', {
    pointerId: 1,
    clientX: 120,
    clientY: 90,
  });
  expect(updateCount).toBe(0);
});

test('smooths multi-point strokes, shows live coordinates, and supports Ctrl+Z', () => {
  render(<GraphHarness />);

  const graph = screen.getByRole('img', { name: /לוח שרטוט הפונקציה/ });
  fireEvent.click(screen.getByRole('button', { name: '✏️ שרטוט ביד חופשית' }));
  firePointerEvent(graph, 'pointermove', { pointerId: 1, clientX: 315, clientY: 147 });
  expect(screen.getByText('(1.0, 1.0)')).toBeInTheDocument();

  drawPoints(graph, [
    { x: 30, y: 40 },
    { x: 60, y: 70 },
    { x: 100, y: 110 },
  ]);
  expect(graph.querySelector('.renato-student-stroke')).toHaveAttribute(
    'd',
    expect.stringContaining(' Q '),
  );

  fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
  expect(graph.querySelectorAll('.renato-student-stroke')).toHaveLength(0);
  expect(screen.getByRole('button', { name: 'ביטול השרטוט האחרון' })).toBeDisabled();
});
