import { fireEvent, screen } from '@testing-library/react';

export function pressPoint(x, y, type = 'pointerdown') {
  const board = screen.getByRole('img', { name: /לוח שרטוט הפונקציה/ });
  const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y });
  fireEvent(board, event);
}

export function drawExamLine() {
  pressPoint(35, 50);
  pressPoint(175, 120, 'pointerup');
}
