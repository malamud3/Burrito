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
  fireEvent.pointerDown(graph, {
    pointerId: 1,
    button: 0,
    clientX: startX,
    clientY: 40,
  });
  fireEvent.pointerMove(graph, {
    pointerId: 1,
    clientX: endX,
    clientY: 90,
  });
  fireEvent.pointerUp(graph, {
    pointerId: 1,
    clientX: endX,
    clientY: 90,
  });
}

test('draws dashed strokes and undoes strokes one at a time', () => {
  render(<GraphHarness />);

  const graph = screen.getByRole('img', { name: /לוח שרטוט הפונקציה/ });
  fireEvent.click(screen.getByRole('button', { name: '✏️ שרטוט ביד חופשית' }));
  drawStroke(graph, 30, 120);
  expect(graph.querySelectorAll('.renato-student-stroke')).toHaveLength(1);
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

  fireEvent.click(screen.getByRole('button', { name: 'בחירת צבע כחול' }));
  drawStroke(graph, 30, 120);
  fireEvent.click(screen.getByRole('button', { name: 'בחירת צבע ירוק' }));
  drawStroke(graph, 180, 260);

  const strokes = graph.querySelectorAll('.renato-student-stroke');
  expect(strokes).toHaveLength(2);
  expect(strokes[0]).toHaveStyle({ stroke: '#315f9b' });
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
  expect(graphs[0].querySelector('.renato-student-stroke')).toBeInTheDocument();

  fireEvent.pointerDown(graphs[0], { pointerId: 1, button: 0, clientX: 30, clientY: 40 });
  fireEvent.pointerMove(graphs[0], { pointerId: 1, clientX: 120, clientY: 90 });
  fireEvent.pointerUp(graphs[0], { pointerId: 1, clientX: 120, clientY: 90 });
  expect(updateCount).toBe(0);
});
