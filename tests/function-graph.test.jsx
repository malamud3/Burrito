import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import FunctionGraph from '../src/components/math/FunctionGraph';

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
