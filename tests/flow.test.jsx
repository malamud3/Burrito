import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { beforeEach, expect, test } from 'vitest';
import App from '../src/app/App';

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState({}, '', '/');
});

test('student login starts the shared pre-assessment without path selection', () => {
  render(<App />);
  fireEvent.change(screen.getByPlaceholderText('הכנס קוד משתתף/ת'), {
    target: { value: 'R01' },
  });
  fireEvent.click(screen.getByRole('button', { name: /התחל\/י בוחן מקדים/ }));

  expect(screen.getByRole('heading', { name: 'בוחן מקדים' })).toBeInTheDocument();
  expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  expect(JSON.parse(localStorage.getItem('ctAdapt.session')).activityPath).toBe('renato');
});

test('pre-assessment collects one draft and the graph, then ends without starting learning', () => {
  render(<App />);
  fireEvent.change(screen.getByPlaceholderText('הכנס קוד משתתף/ת'), {
    target: { value: 'R04' },
  });
  fireEvent.click(screen.getByRole('button', { name: /התחל\/י בוחן מקדים/ }));

  expect(screen.getByRole('heading', { name: 'בוחן מקדים' })).toBeInTheDocument();
  expect(screen.getAllByRole('textbox')).toHaveLength(1);
  expect(screen.getByRole('textbox', { name: 'טיוטה' })).toBeInTheDocument();
  expect(screen.queryByLabelText('שם התיבה טיוטה (לא חובה)')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'הוספת דף כתיבה' })).toBeInTheDocument();
  const graphBoard = screen.getByRole('img', { name: /לוח שרטוט הפונקציה/ });
  expect(graphBoard).toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'סביבת הכתיבה' })).toBeInTheDocument();
  expect(screen.queryByText(/לחצו על „שרטוט ביד חופשית”/)).not.toBeInTheDocument();
  const submitButton = screen.getByRole('button', { name: 'הגשת הבוחן' });
  expect(graphBoard.compareDocumentPosition(submitButton) & Node.DOCUMENT_POSITION_FOLLOWING)
    .toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'רקע משובץ' }));

  fireEvent.change(screen.getByRole('textbox', { name: 'טיוטה' }), {
    target: { value: 'טיוטת פתרון לבדיקה' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'הגשת הבוחן' }));

  expect(window.location.pathname).toBe('/pre-test/complete');
  expect(screen.getByRole('heading', { name: 'הבוחן הוגש' })).toBeInTheDocument();
  const session = JSON.parse(localStorage.getItem('ctAdapt.session'));
  expect(session.learningStartedAt).toBeNull();
  expect(session.preAssessmentSubmittedAt).toBeGreaterThan(0);
  const logs = JSON.parse(localStorage.getItem('ctAdapt.logs'));
  const submission = logs.find((entry) => entry.actionType === 'pre_assessment_submit');
  expect(submission.data.graph.grid).toBe(false);
  expect(submission.data.assessment.draft).toBe('טיוטת פתרון לבדיקה');
  expect(submission.data.workspace.boxes).toMatchObject([
    { label: 'טיוטה', text: 'טיוטת פתרון לבדיקה' },
  ]);
  expect(session.renatoWork.workspace.boxes).toMatchObject([
    { label: 'טיוטה', text: 'טיוטת פתרון לבדיקה' },
  ]);
  expect(logs.some((entry) => entry.actionType === 'learning_start')).toBe(false);
  expect(logs.some((entry) => entry.actionType === 'activity_start')).toBe(false);

  window.history.replaceState({}, '', '/pre-test');
  fireEvent.popState(window);
  expect(window.location.pathname).toBe('/pre-test/complete');
  expect(screen.getByRole('heading', { name: 'הבוחן הוגש' })).toBeInTheDocument();
});

test('opening the root path shows login even when a previous phase is stored', () => {
  localStorage.setItem('ctAdapt.session', JSON.stringify({
    isActive: true,
    studentId: 'R01',
  }));
  localStorage.setItem('ctAdapt.phase', 'pre-assessment');

  render(<App />);

  expect(window.location.pathname).toBe('/login');
  expect(screen.getByRole('heading', { name: 'מתחילים כאן' })).toBeInTheDocument();
});

test('researcher login opens the dashboard directly', () => {
  render(<App />);
  fireEvent.change(screen.getByPlaceholderText('הכנס קוד משתתף/ת'), {
    target: { value: 'researcher' },
  });
  fireEvent.change(screen.getByLabelText('כניסה בתור'), {
    target: { value: 'researcher' },
  });
  fireEvent.click(screen.getByRole('button', { name: /פתח\/י לוח בקרה/ }));

  expect(window.location.pathname).toBe('/researcher');
});

test('first-exam-only route submits the first assessment and ends without learning', () => {
  window.history.replaceState({}, '', '/first-exam');
  render(<App />);

  fireEvent.change(screen.getByLabelText('קוד תלמיד/ה'), {
    target: { value: 'R02' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'התחל/י את הבחינה' }));

  expect(screen.getByRole('heading', { name: 'בוחן מקדים' })).toBeInTheDocument();
  const graphBoard = screen.getByRole('img', { name: /לוח שרטוט הפונקציה/ });
  fireEvent.click(screen.getByRole('button', { name: 'רקע משובץ' }));
  fireEvent.click(screen.getByRole('button', { name: '✏️ שרטוט ביד חופשית' }));
  expect(graphBoard).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'סיום שרטוט' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  fireEvent.change(screen.getByRole('textbox', { name: 'טיוטה' }), {
    target: { value: 'טיוטת בחינה' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'הגשת הבחינה' }));

  expect(window.location.pathname).toBe('/first-exam/complete');
  expect(screen.getByRole('heading', { name: 'הבחינה הוגשה' })).toBeInTheDocument();
  const session = JSON.parse(localStorage.getItem('ctAdapt.session'));
  expect(session.assessmentOnly).toBe(true);
  expect(session.learningStartedAt).toBeNull();
  const submission = JSON.parse(localStorage.getItem('ctAdapt.logs')).find(
    (entry) => entry.actionType === 'pre_assessment_submit',
  );
  expect(submission.data.graph).toMatchObject({
    grid: false,
    drawMode: true,
    graphStrokes: [],
  });
  expect(submission.data.assessment.draft).toBe('טיוטת בחינה');
  expect(JSON.parse(localStorage.getItem('ctAdapt.logs')).some(
    (entry) => entry.actionType === 'learning_start',
  )).toBe(false);

  window.history.replaceState({}, '', '/renato/domain');
  fireEvent.popState(window);
  expect(window.location.pathname).toBe('/first-exam/complete');

  window.history.replaceState({}, '', '/first-exam');
  fireEvent.popState(window);
  expect(screen.getByRole('heading', { name: 'מתחילים כאן' })).toBeInTheDocument();
});

test('opening the first-exam URL without a session does not create orphan assessment logs', () => {
  window.history.replaceState({}, '', '/first-exam/test');
  render(<App />);

  expect(screen.getByRole('heading', { name: 'מתחילים כאן' })).toBeInTheDocument();
  const logs = JSON.parse(localStorage.getItem('ctAdapt.logs') || '[]');
  expect(logs.some(
    (entry) => entry.actionType === 'pre_assessment_start',
  )).toBe(false);
});

test('Renato starts with one writing box and allows adding, resizing, and deleting boxes', () => {
  localStorage.setItem('ctAdapt.session', JSON.stringify({
    isActive: true,
    studentId: 'R03',
    sessionId: 'session-notebook',
    mode: 'student',
    activityPath: 'renato',
    learningStartedAt: Date.now(),
  }));
  window.history.replaceState({}, '', '/renato/domain');
  render(<App />);

  const page = screen.getByRole('textbox', { name: 'טיוטה' });
  fireEvent.change(page, { target: { value: 'בדיקת נגזרת ותחום' } });
  expect(screen.queryByRole('button', { name: 'מחיקת טיוטה' })).not.toBeInTheDocument();
  expect(screen.queryByLabelText('משימת עיבוד קצרה')).not.toBeInTheDocument();
  expect(screen.queryByRole('navigation', { name: 'שלבי חקירת הפונקציה' })).not.toBeInTheDocument();
  expect(screen.getByRole('img', { name: /לוח שרטוט הפונקציה/ })).toBeInTheDocument();
  expect(screen.getAllByRole('textbox')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'הוספת דף כתיבה' }));
  const firstNumberedBox = screen.getByRole('textbox', { name: 'תיבה 1' });
  expect(screen.getByLabelText('שם התיבה תיבה 1 (לא חובה)')).toHaveValue('');
  expect(screen.getAllByRole('textbox')).toHaveLength(3);
  expect(screen.getByRole('group', { name: 'סימנים מתמטיים לתיבה טיוטה' })).toBeInTheDocument();
  expect(screen.getByRole('group', { name: 'סימנים מתמטיים לתיבה תיבה 1' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'הוספת סימן מינוס (-) לתיבה תיבה 1' }))
    .toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'הוספת סימן חילוק (/) לתיבה תיבה 1' }))
    .toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'הוספת סימן כפל (*) לתיבה תיבה 1' }))
    .toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'הוספת סימן x שווה (x=) לתיבה תיבה 1' }))
    .toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'הוספת סימן h של x שווה (h(x)=) לתיבה תיבה 1' }))
    .toBeInTheDocument();
  expect(screen.getByRole('button', {
    name: "הוספת סימן נגזרת h של x שווה (h'(x)=) לתיבה תיבה 1",
  })).toBeInTheDocument();
  fireEvent.change(firstNumberedBox, { target: { value: 'x2' } });
  firstNumberedBox.focus();
  firstNumberedBox.setSelectionRange(1, 1);
  fireEvent.click(screen.getByRole('button', {
    name: 'הוספת סימן פלוס (+) לתיבה תיבה 1',
  }));
  expect(firstNumberedBox).toHaveValue('x+2');
  firstNumberedBox.setSelectionRange(2, 2);
  fireEvent.click(screen.getByRole('button', {
    name: "הוספת סימן נגזרת h של x שווה (h'(x)=) לתיבה תיבה 1",
  }));
  expect(firstNumberedBox).toHaveValue("x+h'(x)=2");
  firstNumberedBox.focus();
  firstNumberedBox.setSelectionRange(firstNumberedBox.value.length, firstNumberedBox.value.length);
  fireEvent.click(screen.getByRole('button', { name: 'פתיחת עורך שבר לתיבה תיבה 1' }));
  expect(screen.getByRole('group', { name: 'בניית שבר לתיבה תיבה 1' })).toBeInTheDocument();
  const numeratorField = screen.getByLabelText('מונה לתיבה תיבה 1');
  const denominatorField = screen.getByLabelText('מכנה לתיבה תיבה 1');
  expect(document.activeElement).toBe(numeratorField);
  fireEvent.keyDown(numeratorField, { key: 'Enter' });
  expect(document.activeElement).toBe(denominatorField);
  fireEvent.keyDown(denominatorField, { key: 'ArrowUp' });
  expect(document.activeElement).toBe(numeratorField);
  const insertFractionButton = screen.getByRole('button', { name: 'הוספת השבר לתשובה' });
  expect(insertFractionButton).toBeDisabled();
  fireEvent.change(numeratorField, { target: { value: 'x+1' } });
  fireEvent.change(denominatorField, { target: { value: 'x-2' } });
  expect(insertFractionButton).toBeEnabled();
  fireEvent.click(insertFractionButton);
  expect(firstNumberedBox).toHaveValue("x+h'(x)=2(x+1)/(x-2)");
  fireEvent.click(screen.getByRole('button', { name: 'פתיחת עורך שבר לתיבה תיבה 1' }));
  const nextNumeratorField = screen.getByLabelText('מונה לתיבה תיבה 1');
  const nextDenominatorField = screen.getByLabelText('מכנה לתיבה תיבה 1');
  fireEvent.change(nextNumeratorField, { target: { value: '3' } });
  fireEvent.keyDown(nextNumeratorField, { key: 'Enter' });
  expect(document.activeElement).toBe(nextDenominatorField);
  fireEvent.change(nextDenominatorField, { target: { value: '4' } });
  fireEvent.keyDown(nextDenominatorField, { key: 'Enter' });
  expect(firstNumberedBox).toHaveValue("x+h'(x)=2(x+1)/(x-2)(3)/(4)");
  fireEvent.change(screen.getByLabelText('שם התיבה תיבה 1 (לא חובה)'), {
    target: { value: 'הסבר משלים' },
  });
  expect(firstNumberedBox).toHaveAccessibleName('הסבר משלים');
  fireEvent.change(firstNumberedBox, { target: { value: 'אסימפטוטות' } });
  expect(screen.queryByText('שינוי גודל')).not.toBeInTheDocument();
  expect(screen.queryAllByRole('slider')).toHaveLength(0);
  expect(screen.getByRole('button', { name: 'הסבר משלים' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  window.history.replaceState({}, '', '/renato/graph');
  fireEvent.popState(window);
  expect(screen.getByRole('heading', { name: 'חקירת פונקציה — הכול בדף אחד' })).toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'טיוטה' })).toHaveValue('בדיקת נגזרת ותחום');
  expect(screen.getByRole('textbox', { name: 'הסבר משלים' })).toHaveValue('אסימפטוטות');
  expect(screen.getByLabelText('שם התיבה תיבה 1 (לא חובה)')).toHaveValue('הסבר משלים');
  expect(screen.getByRole('img', { name: /לוח שרטוט הפונקציה/ })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'מחיקת הסבר משלים' }));
  expect(screen.getAllByRole('textbox')).toHaveLength(1);
  expect(screen.getByRole('textbox', { name: 'טיוטה' })).toBeInTheDocument();
  expect(screen.queryByRole('textbox', { name: 'הסבר משלים' })).not.toBeInTheDocument();

  const savedWorkspace = JSON.parse(localStorage.getItem('ctAdapt.session')).renatoWork.workspace;
  expect(savedWorkspace.boxes).toHaveLength(1);
  expect(savedWorkspace.boxes[0].text).toBe('בדיקת נגזרת ותחום');
  expect(savedWorkspace.text).toBe('בדיקת נגזרת ותחום');
});
