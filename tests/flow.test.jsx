import { drawExamLine } from './examDrawing';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import App from '../src/app/App';

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState({}, '', '/');
});

test('student login starts the shared pre-assessment without path selection', async () => {
  render(<App />);
  await screen.findByRole('heading', { name: 'מתחילים כאן' });
  expect(screen.getByText('הזינו קוד כדי להתחיל את הבוחן המקדים.')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('כניסה בתור'), {
    target: { value: 'researcher' },
  });
  expect(screen.getByText('הזינו שם משתמש וסיסמה לפתיחת לוח הבקרה.')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('כניסה בתור'), {
    target: { value: 'student' },
  });
  fireEvent.change(screen.getByPlaceholderText('הכנס קוד משתתף/ת'), {
    target: { value: 'r01' },
  });
  fireEvent.click(screen.getByRole('button', { name: /התחל\/י בוחן מקדים/ }));

  expect(await screen.findByRole('heading', { name: 'בוחן מקדים' })).toBeInTheDocument();
  expect(screen.getByLabelText('f(x) = x² / (x² − 4x + 3)')).toBeVisible();
  expect(screen.getByRole('textbox', { name: 'טיוטה' })).toHaveAttribute('placeholder', 'כתבו כאן את דרך הפתרון…');
  expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  expect(globalThis.__burritoTestApi.state.session.activityPath).toBe('renato');
  expect(globalThis.__burritoTestApi.state.session.studentId).toBe('R01');
  fireEvent.click(screen.getByRole('button', { name: 'התנתקות' }));
  expect(await screen.findByRole('heading', { name: 'מתחילים כאן' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/login');
});

test('pre-assessment collects one draft and the graph, then ends without starting learning', async () => {
  render(<App />);
  await screen.findByRole('heading', { name: 'מתחילים כאן' });
  fireEvent.change(screen.getByPlaceholderText('הכנס קוד משתתף/ת'), {
    target: { value: 'R04' },
  });
  fireEvent.click(screen.getByRole('button', { name: /התחל\/י בוחן מקדים/ }));

  expect(await screen.findByRole('heading', { name: 'בוחן מקדים' })).toBeInTheDocument();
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
  drawExamLine();
  fireEvent.click(screen.getByRole('button', { name: 'הגשת הבוחן' }));
  fireEvent.click(screen.getByRole('button', { name: 'אישור והגשה' }));

  expect(await screen.findByRole('heading', { name: 'הבוחן הוגש' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/pre-test/complete');
  await waitFor(() => {
    expect(globalThis.__burritoTestApi.state.session.preAssessmentSubmittedAt).toBeGreaterThan(0);
  });
  const session = globalThis.__burritoTestApi.state.session;
  expect(session.learningStartedAt).toBeNull();
  const logs = globalThis.__burritoTestApi.state.logs;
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

test('failed pre-assessment submission stays on the form and can be retried idempotently', async () => {
  render(<App />);
  await screen.findByRole('heading', { name: 'מתחילים כאן' });
  fireEvent.change(screen.getByPlaceholderText('הכנס קוד משתתף/ת'), {
    target: { value: 'R05' },
  });
  fireEvent.click(screen.getByRole('button', { name: /התחל\/י בוחן מקדים/ }));
  await screen.findByRole('heading', { name: 'בוחן מקדים' });
  fireEvent.change(screen.getByRole('textbox', { name: 'טיוטה' }), {
    target: { value: 'טיוטה לשמירה' },
  });

  globalThis.__burritoTestApi.state.failedSubmissionRequests = 1;
  drawExamLine();
  fireEvent.click(screen.getByRole('button', { name: 'הגשת הבוחן' }));
  fireEvent.click(screen.getByRole('button', { name: 'אישור והגשה' }));

  expect(await screen.findByText(/לא ניתן לשמור את ההגשה בשרת/)).toBeInTheDocument();
  expect(window.location.pathname).toBe('/pre-test');
  expect(globalThis.__burritoTestApi.state.logs.some(
    (entry) => entry.actionType === 'pre_assessment_submit',
  )).toBe(false);
  expect(globalThis.__burritoTestApi.state.session.preAssessmentSubmittedAt).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'הגשת הבוחן' }));
  fireEvent.click(screen.getByRole('button', { name: 'אישור והגשה' }));
  expect(await screen.findByRole('heading', { name: 'הבוחן הוגש' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/pre-test/complete');
  expect(globalThis.__burritoTestApi.state.submissionAttempts).toHaveLength(2);
  expect(globalThis.__burritoTestApi.state.submissionAttempts[1])
    .toBe(globalThis.__burritoTestApi.state.submissionAttempts[0]);
});

test('opening the root path shows login without an authenticated server session', async () => {
  localStorage.setItem('ctAdapt.session', JSON.stringify({
    isActive: true,
    studentId: 'R01',
  }));
  localStorage.setItem('ctAdapt.phase', 'pre-assessment');

  render(<App />);

  expect(await screen.findByRole('heading', { name: 'מתחילים כאן' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/login');
});

test('opening the pre-assessment path without a session redirects to login', async () => {
  window.history.replaceState({}, '', '/pre-test');
  render(<App />);

  expect(await screen.findByRole('heading', { name: 'מתחילים כאן' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/login');
});

test('researcher login opens the dashboard directly', async () => {
  render(<App />);
  await screen.findByRole('heading', { name: 'מתחילים כאן' });
  fireEvent.change(screen.getByLabelText('כניסה בתור'), {
    target: { value: 'researcher' },
  });
  fireEvent.change(screen.getByLabelText('שם משתמש'), {
    target: { value: 'researcher' },
  });
  fireEvent.change(screen.getByLabelText('סיסמה'), {
    target: { value: 'correct horse battery staple' },
  });
  fireEvent.click(screen.getByRole('button', { name: /פתח\/י לוח בקרה/ }));

  expect(await screen.findByRole('heading', { name: /לוח בקרה/ })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/researcher');
});

test('researcher can import browser data once without deleting its local backup', async () => {
  const legacySession = {
    sessionId: 'legacy-session',
    studentId: 'R01',
    mode: 'student',
    isActive: true,
    activityPath: 'renato',
  };
  const legacyLogs = [{
    id: 'legacy-event',
    timestamp: 100,
    actionType: 'pre_assessment_submit',
    data: { sessionId: 'legacy-session', studentId: 'R01' },
  }];
  const serializedSession = JSON.stringify(legacySession);
  localStorage.setItem('ctAdapt.session', serializedSession);
  localStorage.setItem('ctAdapt.logs', JSON.stringify(legacyLogs));
  localStorage.setItem(
    'ctAdapt.serverMigration.id',
    '7290e6b9-370f-4e31-b79c-1ab11febd90f',
  );
  const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);

  render(<App />);
  await screen.findByRole('heading', { name: 'מתחילים כאן' });
  fireEvent.change(screen.getByLabelText('כניסה בתור'), {
    target: { value: 'researcher' },
  });
  fireEvent.change(screen.getByLabelText('שם משתמש'), {
    target: { value: 'researcher' },
  });
  fireEvent.change(screen.getByLabelText('סיסמה'), {
    target: { value: 'correct horse battery staple' },
  });
  fireEvent.click(screen.getByRole('button', { name: /פתח\/י לוח בקרה/ }));

  await screen.findByRole('heading', { name: /לוח בקרה/ });
  fireEvent.click(screen.getByRole('button', { name: 'ייבוא נתונים מקומיים' }));
  expect(await screen.findByText(/הייבוא הסתיים/)).toBeInTheDocument();
  expect(localStorage.getItem('ctAdapt.session')).toBe(serializedSession);
  expect(JSON.parse(localStorage.getItem('ctAdapt.logs'))).toEqual(legacyLogs);
  expect(screen.queryByRole('button', { name: 'ייבוא נתונים מקומיים' })).not.toBeInTheDocument();
  confirmSpy.mockRestore();
});

test('first-exam-only route submits the first assessment and ends without learning', async () => {
  window.history.replaceState({}, '', '/first-exam');
  render(<App />);

  await screen.findByRole('heading', { name: 'מתחילים כאן' });
  fireEvent.change(screen.getByLabelText('קוד תלמיד/ה'), {
    target: { value: 'R02' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'התחל/י את הבחינה' }));

  expect(await screen.findByRole('heading', { name: 'בוחן מקדים' })).toBeInTheDocument();
  const graphBoard = screen.getByRole('img', { name: /לוח שרטוט הפונקציה/ });
  fireEvent.click(screen.getByRole('button', { name: 'רקע משובץ' }));
  expect(graphBoard).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'סיום שרטוט' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  fireEvent.change(screen.getByRole('textbox', { name: 'טיוטה' }), {
    target: { value: 'טיוטת בחינה' },
  });
  drawExamLine();
  fireEvent.click(screen.getByRole('button', { name: 'הגשת הבחינה' }));
  fireEvent.click(screen.getByRole('button', { name: 'אישור והגשה' }));

  expect(await screen.findByRole('heading', { name: 'הבחינה הוגשה' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/first-exam/complete');
  await waitFor(() => {
    expect(globalThis.__burritoTestApi.state.session.preAssessmentSubmittedAt).toBeGreaterThan(0);
  });
  const session = globalThis.__burritoTestApi.state.session;
  expect(session.assessmentOnly).toBe(true);
  expect(session.learningStartedAt).toBeNull();
  const submission = globalThis.__burritoTestApi.state.logs.find(
    (entry) => entry.actionType === 'pre_assessment_submit',
  );
  expect(submission.data.graph).toMatchObject({
    grid: false,
    drawMode: true,
    graphStrokes: ['M 35.0 50.0 L 175.0 120.0'],
  });
  expect(submission.data.assessment.draft).toBe('טיוטת בחינה');
  expect(globalThis.__burritoTestApi.state.logs.some(
    (entry) => entry.actionType === 'learning_start',
  )).toBe(false);

  window.history.replaceState({}, '', '/renato/domain');
  fireEvent.popState(window);
  expect(window.location.pathname).toBe('/first-exam/complete');

  window.history.replaceState({}, '', '/first-exam');
  fireEvent.popState(window);
  expect(screen.getByRole('heading', { name: 'מתחילים כאן' })).toBeInTheDocument();
});

test('opening the first-exam URL without a session does not create orphan assessment logs', async () => {
  window.history.replaceState({}, '', '/first-exam/test');
  render(<App />);

  expect(await screen.findByRole('heading', { name: 'מתחילים כאן' })).toBeInTheDocument();
  const logs = globalThis.__burritoTestApi.state.logs;
  expect(logs.some(
    (entry) => entry.actionType === 'pre_assessment_start',
  )).toBe(false);
});

test('Renato writing notebook keeps fixed width and adjusts by text rows', async () => {
  globalThis.__burritoTestApi.authenticateStudent('R03', {
    isActive: true,
    studentId: 'R03',
    sessionId: 'session-notebook',
    mode: 'student',
    activityPath: 'renato',
    learningStartedAt: Date.now(),
  });
  window.history.replaceState({}, '', '/renato/domain');
  render(<App />);

  await screen.findByRole('heading', { name: 'חקירת פונקציה — הכול בדף אחד' });
  const page = screen.getByRole('textbox', { name: 'טיוטה' });
  fireEvent.change(page, { target: { value: 'בדיקת נגזרת ותחום' } });
  expect(screen.queryByRole('button', { name: 'מחיקת טיוטה' })).not.toBeInTheDocument();
  expect(screen.queryByLabelText('משימת עיבוד קצרה')).not.toBeInTheDocument();
  expect(screen.queryByRole('navigation', { name: 'שלבי חקירת הפונקציה' })).not.toBeInTheDocument();
  expect(screen.getByRole('img', { name: /לוח שרטוט הפונקציה/ })).toBeInTheDocument();
  expect(screen.getAllByRole('textbox')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'הוספת דף כתיבה' }));
  let firstNumberedBox = screen.getByRole('textbox', { name: 'תיבה 1' });
  expect(screen.getByLabelText('שם התיבה תיבה 1 (לא חובה)')).toHaveValue('');
  expect(screen.getAllByRole('textbox')).toHaveLength(3);
  expect(screen.getByRole('group', { name: 'סימנים מתמטיים לתיבה טיוטה' })).toBeInTheDocument();
  expect(screen.getByRole('group', { name: 'סימנים מתמטיים לתיבה תיבה 1' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'הוספת סימן מינוס (-) לתיבה תיבה 1' }))
    .toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'הוספת סימן מינוס (-) לתיבה תיבה 1' }))
    .toHaveTextContent('−');
  expect(screen.getByRole('button', { name: 'הוספת סימן חילוק (/) לתיבה תיבה 1' }))
    .toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'הוספת סימן חילוק (/) לתיבה תיבה 1' }))
    .toHaveTextContent('÷');
  expect(screen.getByRole('button', { name: 'הוספת סימן כפל (*) לתיבה תיבה 1' }))
    .toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'הוספת סימן כפל (*) לתיבה תיבה 1' }))
    .toHaveTextContent('×');
  expect(screen.getByRole('button', {
    name: 'הוספת סימן חזקה שנייה (²) לתיבה תיבה 1',
  })).toHaveTextContent('x²');
  expect(screen.getByRole('button', {
    name: 'הוספת סימן שונה מ (≠) לתיבה תיבה 1',
  })).toBeInTheDocument();
  expect(screen.getByRole('button', {
    name: 'הוספת סימן אינסוף (∞) לתיבה תיבה 1',
  })).toBeInTheDocument();
  expect(screen.getByRole('button', {
    name: 'הוספת סימן שואף ל (→) לתיבה תיבה 1',
  })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'הוספת סימן x שווה (x=) לתיבה תיבה 1' }))
    .toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'הוספת סימן שווה (=) לתיבה תיבה 1' }))
    .toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'הוספת סימן משתנה x (x) לתיבה תיבה 1' }))
    .toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'הוספת סימן משתנה y (y) לתיבה תיבה 1' }))
    .toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'הוספת סימן x שונה מ (x≠) לתיבה תיבה 1' }))
    .toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'הוספת סימן y שווה (y=) לתיבה תיבה 1' }))
    .toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'הוספת סימן f של x שווה (f(x)=) לתיבה תיבה 1' }))
    .toBeInTheDocument();
  expect(screen.getByRole('button', {
    name: "הוספת סימן נגזרת f של x שווה (f'(x)=) לתיבה תיבה 1",
  })).toBeInTheDocument();
  const firstBoxCard = firstNumberedBox.closest('.function-notebook-box');
  expect(firstBoxCard).toHaveStyle({
    width: '100%',
    height: 'auto',
    minHeight: '420px',
  });
  fireEvent.change(firstNumberedBox, {
    target: { value: 'שורה 1\nשורה 2\nשורה 3\nשורה 4\nשורה 5' },
  });
  expect(firstNumberedBox).toHaveAttribute('rows', '6');
  fireEvent.change(firstNumberedBox, { target: { value: 'x2' } });
  expect(firstNumberedBox).toHaveAttribute('rows', '4');
  fireEvent.pointerDown(firstBoxCard);
  fireEvent.pointerUp(firstBoxCard);
  expect(firstBoxCard).toHaveStyle({ width: '100%', height: 'auto' });

  fireEvent.change(firstNumberedBox, { target: { value: 'x2' } });
  act(() => firstNumberedBox.focus());
  firstNumberedBox.setSelectionRange(1, 1);
  fireEvent.click(screen.getByRole('button', {
    name: 'הוספת סימן פלוס (+) לתיבה תיבה 1',
  }));
  expect(firstNumberedBox).toHaveValue('x+2');
  firstNumberedBox.setSelectionRange(2, 2);
  fireEvent.click(screen.getByRole('button', {
    name: "הוספת סימן נגזרת f של x שווה (f'(x)=) לתיבה תיבה 1",
  }));
  expect(firstNumberedBox).toHaveValue("x+f'(x)=2");

  act(() => firstNumberedBox.focus());
  firstNumberedBox.setSelectionRange(0, 1);
  fireEvent.click(screen.getByRole('button', {
    name: 'הוספת סימן סוגריים (()) לתיבה תיבה 1',
  }));
  expect(firstNumberedBox).toHaveValue("(x)+f'(x)=2");

  act(() => firstNumberedBox.focus());
  firstNumberedBox.setSelectionRange(0, 0);
  fireEvent.click(screen.getByRole('button', {
    name: 'הוספת סימן סוגריים (()) לתיבה תיבה 1',
  }));
  expect(firstNumberedBox).toHaveValue("()(x)+f'(x)=2");
  await waitFor(() => expect(firstNumberedBox.selectionStart).toBe(1));
  fireEvent.change(firstNumberedBox, { target: { value: "x+f'(x)=2" } });
  act(() => firstNumberedBox.focus());
  firstNumberedBox.setSelectionRange(firstNumberedBox.value.length, firstNumberedBox.value.length);
  fireEvent.select(firstNumberedBox);
  fireEvent.click(screen.getByRole('button', { name: 'הוספת שבר לתיבה תיבה 1' }));
  const numeratorField = screen.getByLabelText('מונה לתיבה תיבה 1');
  const denominatorField = screen.getByLabelText('מכנה לתיבה תיבה 1');
  expect(document.activeElement).toBe(numeratorField);
  expect(numeratorField).toHaveValue('x²');
  expect(denominatorField).toHaveValue('x² − 4x + 3');
  fireEvent.keyDown(numeratorField, { key: 'Enter' });
  expect(document.activeElement).toBe(denominatorField);
  denominatorField.setSelectionRange(0, 0);
  fireEvent.select(denominatorField);
  fireEvent.click(screen.getByRole('button', {
    name: 'הוספת סימן מינוס (-) לתיבה תיבה 1',
  }));
  expect(denominatorField).toHaveValue('-x² − 4x + 3');
  fireEvent.keyDown(denominatorField, { key: 'ArrowUp' });
  expect(document.activeElement).toBe(numeratorField);
  fireEvent.keyDown(numeratorField, { key: 'ArrowDown' });
  expect(document.activeElement).toBe(denominatorField);
  fireEvent.keyDown(denominatorField, { key: 'ArrowUp' });
  expect(document.activeElement).toBe(numeratorField);
  numeratorField.setSelectionRange(1, 1);
  fireEvent.select(numeratorField);
  fireEvent.click(screen.getByRole('button', { name: 'הוספת סימן פלוס (+) לתיבה תיבה 1' }));
  expect(numeratorField).toHaveValue('x+²');
  fireEvent.change(numeratorField, { target: { value: 'x+1' } });
  fireEvent.change(denominatorField, { target: { value: 'x-2' } });
  await waitFor(() => {
    expect(globalThis.__burritoTestApi.state.session.renatoWork.workspace.boxes[1].text)
      .toContain('(x+1)/(x-2)');
  });
  firstNumberedBox = screen.getByRole('textbox', { name: 'תיבה 1' });
  fireEvent.click(screen.getByRole('button', { name: 'העלאת המכנה בריבוע לתיבה תיבה 1' }));
  expect(denominatorField).toHaveValue('(x-2)²');
  fireEvent.change(screen.getByLabelText('שם התיבה תיבה 1 (לא חובה)'), {
    target: { value: 'הסבר משלים' },
  });
  expect(firstNumberedBox).toHaveAccessibleName('הסבר משלים');
  fireEvent.change(firstNumberedBox, { target: { value: 'אסימפטוטות' } });
  expect(screen.queryByText('שינוי גודל')).not.toBeInTheDocument();
  expect(screen.queryAllByRole('slider')).toHaveLength(0);
  expect(screen.getByRole('region', { name: 'הסבר משלים' })).toBeInTheDocument();
  expect(screen.getByRole('group', { name: 'סימנים מתמטיים לתיבה הסבר משלים' }))
    .toBeInTheDocument();

  act(() => firstNumberedBox.focus());
  firstNumberedBox.setSelectionRange(firstNumberedBox.value.length, firstNumberedBox.value.length);
  fireEvent.select(firstNumberedBox);
  fireEvent.click(screen.getByRole('button', { name: 'הוספת שבר לתיבה הסבר משלים' }));
  expect(screen.getAllByLabelText('מונה לתיבה הסבר משלים').at(-1)).toHaveValue('x+1');
  expect(screen.getAllByLabelText('מכנה לתיבה הסבר משלים').at(-1)).toHaveValue('(x-2)²');
  fireEvent.click(screen.getByRole('button', { name: 'מחיקת הסבר משלים' }));
  expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'ביטול' }));

  const originalRequestAnimationFrame = globalThis.requestAnimationFrame;
  vi.stubGlobal('requestAnimationFrame', undefined);
  fireEvent.click(screen.getByRole('button', { name: 'הוספת דף כתיבה' }));
  const secondNumberedBox = screen.getByRole('textbox', { name: 'תיבה 2' });
  await waitFor(() => expect(document.activeElement).toBe(secondNumberedBox));
  vi.stubGlobal('requestAnimationFrame', originalRequestAnimationFrame);

  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  expect(screen.getByRole('group', { name: 'סימנים מתמטיים לתיבה הסבר משלים' }))
    .toBeInTheDocument();
  expect(screen.getByRole('group', { name: 'סימנים מתמטיים לתיבה תיבה 2' }))
    .toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'הוספת שבר לתיבה תיבה 2' }));
  const secondBoxNumerator = screen.getByLabelText('מונה לתיבה תיבה 2');
  const secondBoxDenominator = screen.getByLabelText('מכנה לתיבה תיבה 2');
  expect(secondBoxNumerator).toHaveValue('x+1');
  expect(secondBoxDenominator).toHaveValue('(x-2)²');

  window.history.replaceState({}, '', '/renato/graph');
  fireEvent.popState(window);
  expect(screen.getByRole('heading', { name: 'חקירת פונקציה — הכול בדף אחד' })).toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'טיוטה' })).toHaveValue('בדיקת נגזרת ותחום');
  expect(screen.getByRole('textbox', { name: 'הסבר משלים' })).toHaveValue('אסימפטוטות');
  expect(screen.getByLabelText('שם התיבה תיבה 1 (לא חובה)')).toHaveValue('הסבר משלים');
  expect(screen.getByRole('img', { name: /לוח שרטוט הפונקציה/ })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'מחיקת הסבר משלים' }));
  expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'מחיקה' }));
  fireEvent.click(screen.getByRole('button', { name: 'מחיקת תיבה 2' }));
  expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'מחיקה' }));
  expect(screen.getAllByRole('textbox')).toHaveLength(1);
  expect(screen.getByRole('textbox', { name: 'טיוטה' })).toBeInTheDocument();
  expect(screen.queryByRole('textbox', { name: 'הסבר משלים' })).not.toBeInTheDocument();

  await waitFor(() => {
    expect(globalThis.__burritoTestApi.state.session.renatoWork.workspace.boxes).toHaveLength(1);
  });
  const savedWorkspace = globalThis.__burritoTestApi.state.session.renatoWork.workspace;
  expect(savedWorkspace.boxes).toHaveLength(1);
  expect(savedWorkspace.boxes[0].text).toBe('בדיקת נגזרת ותחום');
  expect(savedWorkspace.text).toBe('בדיקת נגזרת ותחום');
});

test('selected text becomes the numerator of an inline fraction', async () => {
  globalThis.__burritoTestApi.authenticateStudent('R06', {
    isActive: true,
    studentId: 'R06',
    sessionId: 'session-fraction-selection',
    mode: 'student',
    activityPath: 'renato',
    learningStartedAt: Date.now(),
  });
  window.history.replaceState({}, '', '/renato/domain');
  render(<App />);

  await screen.findByRole('heading', { name: 'חקירת פונקציה — הכול בדף אחד' });
  fireEvent.click(screen.getByRole('button', { name: 'הוספת דף כתיבה' }));
  const box = screen.getByRole('textbox', { name: 'תיבה 1' });
  fireEvent.change(box, { target: { value: 'x + 1 + x' } });
  act(() => box.focus());
  box.setSelectionRange(0, 5);
  fireEvent.select(box);
  fireEvent.click(screen.getByRole('button', { name: 'הוספת שבר לתיבה תיבה 1' }));

  const numerator = screen.getByLabelText('מונה לתיבה תיבה 1');
  const denominator = screen.getByLabelText('מכנה לתיבה תיבה 1');
  expect(numerator).toHaveValue('x + 1');
  expect(denominator).toHaveValue('');
  expect(document.activeElement).toBe(denominator);
  await waitFor(() => {
    expect(globalThis.__burritoTestApi.state.session.renatoWork.workspace.boxes[1].text)
      .toContain('(x + 1)/()');
  });

  fireEvent.click(screen.getByRole('button', {
    name: 'הוספת פונקציית המקור לתיבה תיבה 1',
  }));
  expect(screen.getAllByLabelText('מונה לתיבה תיבה 1').at(-1)).toHaveValue('x²');
  expect(screen.getAllByLabelText('מכנה לתיבה תיבה 1').at(-1))
    .toHaveValue('x² − 4x + 3');
  fireEvent.click(screen.getAllByRole('button', { name: 'מחיקת שבר' }).at(-1));
  await waitFor(() => {
    expect(globalThis.__burritoTestApi.state.session.renatoWork.workspace.boxes[1].text)
      .not.toContain('x² − 4x + 3');
  });
});

test('Casio notebook supports smart typing, quick fractions, named pages, and history', async () => {
  globalThis.__burritoTestApi.authenticateStudent('R07', {
    isActive: true,
    studentId: 'R07',
    sessionId: 'session-casio-workflow',
    mode: 'student',
    activityPath: 'renato',
    learningStartedAt: Date.now(),
  });
  window.history.replaceState({}, '', '/renato/domain');
  render(<App />);

  await screen.findByRole('heading', { name: 'חקירת פונקציה — הכול בדף אחד' });
  const draft = screen.getByRole('textbox', { name: 'טיוטה' });
  fireEvent.change(draft, { target: { value: 'x^' } });
  fireEvent.change(draft, { target: { value: 'x^2' } });
  expect(draft).toHaveValue('x²');

  fireEvent.change(draft, { target: { value: 'x²//' } });
  const numerator = screen.getByLabelText('מונה לתיבה טיוטה');
  const denominator = screen.getByLabelText('מכנה לתיבה טיוטה');
  expect(numerator).toHaveValue('x²');
  expect(denominator).toHaveValue('');

  fireEvent.click(screen.getByRole('button', { name: 'החלפת מונה ומכנה' }));
  expect(numerator).toHaveValue('');
  expect(denominator).toHaveValue('x²');
  fireEvent.click(screen.getByRole('button', { name: 'החלפת מונה ומכנה' }));

  fireEvent.click(screen.getByRole('button', { name: 'הוספת דף כתיבה' }));
  fireEvent.change(screen.getByLabelText('שם התיבה תיבה 1 (לא חובה)'), {
    target: { value: 'נגזרת' },
  });
  await screen.findByRole('textbox', { name: 'נגזרת' });
  expect(screen.queryByRole('button', {
    name: 'הוספת תבנית כלל המנה לתיבה נגזרת',
  })).not.toBeInTheDocument();
  expect(screen.getByRole('button', {
    name: 'ביטול פעולה אחרונה בתיבה נגזרת',
  }).querySelector('svg')).toBeInTheDocument();
  expect(screen.getByRole('button', {
    name: 'שחזור פעולה בתיבה נגזרת',
  }).querySelector('svg')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'הוספת פונקציית המקור לתיבה נגזרת' }));
  expect(screen.getByLabelText('מונה לתיבה נגזרת'))
    .toHaveValue('x²');
  expect(screen.getByLabelText('מכנה לתיבה נגזרת')).toHaveValue('x² − 4x + 3');

  fireEvent.keyDown(screen.getByRole('textbox', { name: 'נגזרת' }), {
    key: 'z',
    ctrlKey: true,
  });
  expect(screen.queryByLabelText('מונה לתיבה נגזרת')).not.toBeInTheDocument();
  fireEvent.keyDown(screen.getByRole('textbox', { name: 'נגזרת' }), {
    key: 'y',
    ctrlKey: true,
  });
  expect(screen.getByLabelText('מונה לתיבה נגזרת')).toHaveValue('x²');
  expect(screen.getByLabelText('מכנה לתיבה נגזרת')).toHaveValue('x² − 4x + 3');
});

test('notebook pages collapse to a content preview and reopen independently', async () => {
  globalThis.__burritoTestApi.authenticateStudent('R08', {
    isActive: true,
    studentId: 'R08',
    sessionId: 'session-notebook-accordion',
    mode: 'student',
    activityPath: 'renato',
    learningStartedAt: Date.now(),
  });
  window.history.replaceState({}, '', '/renato/domain');
  render(<App />);

  await screen.findByRole('heading', { name: 'חקירת פונקציה — הכול בדף אחד' });
  const draft = screen.getByRole('textbox', { name: 'טיוטה' });
  fireEvent.change(draft, { target: { value: 'פתרון לדוגמה' } });
  fireEvent.click(screen.getByRole('button', { name: 'הוספת דף כתיבה' }));
  const secondBox = screen.getByRole('textbox', { name: 'תיבה 1' });
  const secondCard = secondBox.closest('.function-notebook-box');
  expect(secondCard).toHaveStyle({
    width: '100%',
    height: 'auto',
    minHeight: '420px',
  });

  const collapseButton = screen.getByRole('button', { name: 'כיווץ טיוטה' });
  expect(collapseButton).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(collapseButton);

  expect(screen.queryByRole('textbox', { name: 'טיוטה' })).not.toBeInTheDocument();
  expect(secondBox).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'כיווץ תיבה 1' }))
    .toHaveAttribute('aria-expanded', 'true');
  expect(document.querySelector('.function-notebook-collapsed-preview'))
    .toHaveTextContent('פתרון לדוגמה');
  expect(screen.getByRole('button', { name: 'פתיחת טיוטה' }))
    .toHaveAttribute('aria-expanded', 'false');

  fireEvent.click(screen.getByRole('button', { name: 'פתיחת טיוטה' }));
  expect(screen.getByRole('textbox', { name: 'טיוטה' })).toHaveValue('פתרון לדוגמה');
  expect(screen.getByRole('button', { name: 'כיווץ טיוטה' }))
    .toHaveAttribute('aria-expanded', 'true');

  fireEvent.click(screen.getByRole('button', { name: 'כיווץ תיבה 1' }));
  expect(secondCard).toHaveClass('is-collapsed');
  expect(secondCard).toHaveStyle({ height: 'auto' });
  expect(secondCard.querySelector('.function-notebook-collapsed-preview'))
    .toHaveTextContent('ריקה');
});

test('student workspace keeps writing across graph changes and reports what was actually submitted', async () => {
  globalThis.__burritoTestApi.authenticateStudent('R01');
  window.history.replaceState({}, '', '/pre-test');
  render(<App />);
  const draft = await screen.findByRole('textbox', { name: 'טיוטה' });
  const submit = screen.getByRole('button', { name: 'הגשת הבוחן' });
  expect(submit).toBeDisabled();
  fireEvent.change(draft, { target: { value: 'דרך הפתרון שלי' } });
  expect(submit).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'רקע משובץ' }));
  expect(screen.getByRole('button', { name: 'רקע חלק' })).toHaveAttribute('aria-pressed', 'false');
  expect(draft).toHaveValue('דרך הפתרון שלי');
  expect(screen.getByText(/כדי להגיש, שרטטו קו/)).toBeInTheDocument();
  drawExamLine();
  expect(submit).toBeEnabled();
  fireEvent.click(submit);
  fireEvent.click(screen.getByRole('button', { name: 'אישור והגשה' }));
  expect(await screen.findByText('המחברת והשרטוט התקבלו.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'סיום והתנתקות' }));
  expect(await screen.findByRole('heading', { name: 'מתחילים כאן' })).toBeInTheDocument();
});

test('autosave shows an error, protects unsaved work and confirms a successful retry', async () => {
  const api = globalThis.__burritoTestApi;
  api.authenticateStudent('R02');
  const fetch = globalThis.fetch;
  let rejectSave = true;
  vi.stubGlobal('fetch', (url, options) => {
    if (options.method === 'PUT' && rejectSave) return Promise.reject(new Error('offline'));
    return fetch(url, options);
  });
  window.history.replaceState({}, '', '/pre-test');
  render(<App />);
  const draft = await screen.findByRole('textbox', { name: 'טיוטה' });
  fireEvent.change(draft, { target: { value: 'לשמור את הפתרון' } });
  expect(screen.getByText('שומר שינויים…')).toBeInTheDocument();
  const retry = await screen.findByRole('button', { name: 'ניסיון נוסף' });
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
  rejectSave = false;
  fireEvent.click(retry);
  await waitFor(() => expect(document.querySelector('.exam-save')).toHaveTextContent('השינויים נשמרו'));
  expect(api.state.session.renatoWork.workspace.text).toBe('לשמור את הפתרון');
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
});

test('exam notebook keeps the given expression inline and continues on the correct Hebrew line', async () => {
  const api = globalThis.__burritoTestApi;
  api.authenticateStudent('R01');
  window.history.replaceState({}, '', '/pre-test');
  render(<App />);
  const draft = await screen.findByRole('textbox', { name: 'טיוטה' });
  act(() => draft.focus());
  fireEvent.change(draft, { target: { value: 'הפונקציה הנתונה\nf(x)=' } });
  draft.setSelectionRange(draft.value.length, draft.value.length);
  fireEvent.click(screen.getByRole('button', { name: 'הרחבת המקלדת' }));
  fireEvent.click(screen.getByRole('button', { name: 'הוספת פונקציית המקור לתיבה טיוטה' }));

  const numerator = screen.getByLabelText('מונה לתיבה טיוטה');
  const denominator = screen.getByLabelText('מכנה לתיבה טיוטה');
  expect(numerator).toHaveValue('x²');
  expect(denominator).toHaveValue('x² − 4x + 3');
  const row = numerator.closest('.notebook-line');
  expect(row.querySelector('textarea')).toHaveValue('f(x)=');
  expect(row.previousElementSibling.querySelector('textarea')).toHaveValue('הפונקציה הנתונה');
  const after = row.querySelectorAll('textarea')[1];
  expect(after).toHaveFocus();
  fireEvent.change(after, { target: { value: ' + 1\nהסבר נוסף' } });
  const last = screen.getByDisplayValue('הסבר נוסף');
  expect(last).toHaveFocus();
  last.setSelectionRange(0, 0);
  fireEvent.keyDown(last, { key: 'Backspace' });
  expect(after).toHaveValue(' + 1הסבר נוסף');
  expect(after.selectionStart).toBe(4);
  fireEvent.keyDown(after, { key: 'z', ctrlKey: true });
  expect(screen.getByDisplayValue('הסבר נוסף')).toBeInTheDocument();
  await waitFor(() => expect(api.state.session.renatoWork.workspace.text)
    .toBe('הפונקציה הנתונה\nf(x)=(x²)/(x² − 4x + 3) + 1\nהסבר נוסף'));
});

test('exam pages have independent selection, blank fractions and undo history and submit together', async () => {
  const api = globalThis.__burritoTestApi;
  api.authenticateStudent('R01');
  window.history.replaceState({}, '', '/pre-test');
  render(<App />);
  const draft = await screen.findByRole('textbox', { name: 'טיוטה' });
  act(() => draft.focus());
  fireEvent.change(draft, { target: { value: 'x+1' } });
  draft.setSelectionRange(1, 1);
  fireEvent.select(draft);
  fireEvent.click(screen.getByRole('button', { name: 'הוספת דף כתיבה' }));
  expect(screen.queryByRole('textbox', { name: 'טיוטה' })).toBeNull();
  const name = screen.getByLabelText(/שם התיבה תיבה 1/);
  expect(name).toHaveAttribute('placeholder', 'ללא שם');
  fireEvent.change(name, { target: { value: 'המשך' } });
  fireEvent.click(screen.getByRole('button', { name: 'הוספת שבר לתיבה המשך' }));
  const numerator = screen.getByLabelText('מונה לתיבה המשך');
  const denominator = screen.getByLabelText('מכנה לתיבה המשך');
  expect(numerator).toHaveFocus();
  expect(numerator).toHaveValue('');
  expect(denominator).toHaveValue('');
  fireEvent.change(numerator, { target: { value: 'a+1' } });
  fireEvent.keyDown(numerator, { key: 'Enter' });
  fireEvent.change(denominator, { target: { value: '(x+1)(x+2)' } });
  fireEvent.click(screen.getByRole('button', { name: 'העלאת המכנה בריבוע לתיבה המשך' }));
  expect(denominator).toHaveValue('((x+1)(x+2))²');
  fireEvent.click(screen.getByRole('button', { name: '1 טיוטה' }));
  expect(draft).toHaveFocus();
  expect(draft.selectionStart).toBe(1);
  fireEvent.click(screen.getByRole('button', { name: /הוספת סימן חזקה שנייה/ }));
  expect(draft).toHaveValue('x²+1');
  fireEvent.click(screen.getByRole('button', { name: '2 המשך' }));
  expect(denominator).toHaveFocus();
  fireEvent.keyDown(denominator, { key: 'z', ctrlKey: true });
  expect(denominator).toHaveValue('(x+1)(x+2)');
  fireEvent.keyDown(denominator, { key: 'y', ctrlKey: true });
  expect(denominator).toHaveValue('((x+1)(x+2))²');
  drawExamLine();
  fireEvent.click(screen.getByRole('button', { name: 'הגשת הבוחן' }));
  fireEvent.click(screen.getByRole('button', { name: 'אישור והגשה' }));
  await screen.findByRole('heading', { name: 'הבוחן הוגש' });
  const submission = api.state.logs.find(entry => entry.actionType === 'pre_assessment_submit');
  expect(submission.data.workspace.boxes).toMatchObject([
    { label: 'טיוטה', text: 'x²+1' },
    { name: 'המשך', text: '(a+1)/(((x+1)(x+2))²)' },
  ]);
});
