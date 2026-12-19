import { drawExamLine } from './examDrawing';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import App from '../src/app/App';
import { researchRecord, validResearchEvent } from '../src/core/researchEvents';
import { buildResearchReport } from '../src/services/ResearchReport';
import { researchToCSV } from '../src/services/ExportService';

const api = globalThis.__burritoTestApi;
const events = type => api.state.logs.filter(e => e.data.event_type === type).map(e => e.data);
const click = name => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState({}, '', '/pre-test');
});

async function openExam() {
  api.authenticateStudent('R01', { isActive: true, studentId: 'R01', mode: 'student' });
  render(<App />);
  return screen.findByRole('textbox', { name: 'טיוטה' });
}

test('one visit includes the toolbar, switches to graph and stops on submission', async () => {
  const draft = await openExam();
  let tick = 1200;
  vi.spyOn(performance, 'now').mockImplementation(() => tick);
  fireEvent.pointerDown(draft);
  act(() => draft.focus());
  tick += 110;
  const equals = screen.getByRole('button', { name: /הוספת סימן שווה \(=\)/ });
  fireEvent.pointerDown(equals);
  fireEvent.click(equals);
  expect(events('box_enter')).toHaveLength(1);
  expect(events('box_exit')).toHaveLength(0);
  expect(events('button_click')[0]).toMatchObject({
    button_label: '=', button_group: 'operations', box_type: 'draft', box_title: 'טיוטה',
  });

  tick += 50;
  drawExamLine();
  click('רקע משובץ');
  click(/סגנון קו/);
  click('בחירת צבע ירוק');
  expect(events('button_click').slice(1)).toMatchObject([
    { button_id: 'graph.grid', metadata: { new_value: false } },
    { button_id: 'graph.style', metadata: { new_value: 'dashed' } },
    { button_id: 'graph.color.green', button_label: 'ירוק', metadata: { new_value: 'green' } },
  ]);
  tick += 87;
  click('הגשת הבוחן');
  click('אישור והגשה');
  await screen.findByRole('heading', { name: 'הבוחן הוגש' });
  expect(events('box_enter').map(e => e.box_type)).toEqual(['draft', 'graph']);
  expect(events('box_exit')).toMatchObject([
    { box_type: 'draft', duration_ms: 160, metadata: { reason: 'switch' } },
    { box_type: 'graph', duration_ms: 87, metadata: { reason: 'submission_review' } },
  ]);
  expect(events('button_click').at(-1)).toMatchObject({ button_id: 'submit', box_id: null });
  const logs = api.state.logs.filter(entry => entry.data.event_type);
  for (const entry of logs) {
    expect(validResearchEvent(entry)).toBe(true);
    expect(entry.data).toMatchObject({
      timestamp: new Date(entry.timestamp).toISOString(), user_id: 'R01', session_id: 'session-R01',
    });
    expect(entry.isoTime).toBe(entry.data.timestamp);
  }
  expect(buildResearchReport(api.state.logs).sessions[0]).toMatchObject({
    pre_assessment_submitted: true, clicks: 6, duration_ms: 247, issues: [],
  });
});

test('focus on the graph during planning is counted once and marked with the visible workspace', async () => {
  await openExam();
  let tick = 100;
  vi.spyOn(performance, 'now').mockImplementation(() => tick);
  click('חלוקה לחלקים');
  act(() => screen.getByLabelText('שם או שאלה לדף 1').focus());
  tick += 40;
  click('הגדלת תצוגה');
  tick += 60;
  click('חזרה למחברת');
  tick += 30;
  fireEvent.pointerDown(document.body);
  const report = buildResearchReport(api.state.logs);
  const [session] = report.sessions;
  expect(session.focus_ms).toEqual({ plan: 40, graph: 60, notebook: 30, unknown: 0 });
  expect(session.duration_ms).toBe(130);
  expect(session.events.find(e => e.button_id === 'graph.zoom_in').metadata.workspace_view).toBe('plan');
  expect(researchToCSV(report, 'coded')).toContain('plan_focus_ms');
});

test('compact keyboard keeps the selection, direction signs and page history', async () => {
  const draft = await openExam();
  act(() => draft.focus());
  fireEvent.change(draft, { target: { value: 'x+3' } });
  draft.setSelectionRange(1, 1);
  fireEvent.select(draft);
  expect(screen.getByRole('button', { name: 'הרחבת המקלדת' })).toBeVisible();
  click('הרחבת המקלדת');
  click('צמצום המקלדת');
  click(/הוספת סימן חזקה שנייה/);
  expect(draft).toHaveValue('x²+3');
  click('הוספת דף כתיבה');
  expect(screen.getByRole('button', { name: 'הרחבת המקלדת' })).toBeInTheDocument();
  click('1 טיוטה');
  click('הרחבת המקלדת');
  click(/ביטול פעולה אחרונה/);
  expect(draft).toHaveValue('x+3');
  expect(events('button_click').filter(e => e.button_id === 'keyboard.compact')
    .map(e => e.metadata.new_value)).toEqual([false, true, false]);
});

test('custom box keeps its ID through a committed rename, collapse, reopen and confirmed deletion', async () => {
  await openExam();
  click('הוספת דף כתיבה');
  const [{ box_id }] = events('box_create');
  const name = screen.getByLabelText(/שם התיבה תיבה 1/);
  act(() => name.focus());
  fireEvent.change(name, { target: { value: 'נג' } });
  fireEvent.change(name, { target: { value: 'נגזרת' } });
  act(() => name.blur());
  expect(events('box_rename')).toMatchObject([{
    box_id, box_title: 'נגזרת', metadata: { previous_title: 'ללא שם', new_title: 'נגזרת' },
  }]);
  const field = screen.getByRole('textbox', { name: 'נגזרת' });
  fireEvent.change(field, { target: { value: 'x' } });
  click('כיווץ נגזרת');
  click('פתיחת נגזרת');
  expect(events('box_toggle').map(e => e.metadata.collapsed)).toEqual([true, false]);
  click('מחיקת נגזרת');
  expect(events('box_delete')).toHaveLength(0);
  click('מחיקה');
  expect(events('box_delete')).toMatchObject([{ box_id, box_title: 'נגזרת' }]);
  expect(events('box_exit').map(e => e.metadata.reason)).toEqual(['blur', 'collapse', 'delete']);
  click('הוספת דף כתיבה');
  expect(events('box_create')[1].box_id).not.toBe(box_id);
});

test('hidden, blur and pagehide close a visit once and exclude background time', async () => {
  const draft = await openExam();
  let tick = 10;
  vi.spyOn(performance, 'now').mockImplementation(() => tick);
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  fireEvent.pointerDown(draft);
  tick += 34;
  hidden.mockReturnValue(true);
  fireEvent(document, new Event('visibilitychange'));
  fireEvent(window, new Event('blur'));
  tick += 90000;
  hidden.mockReturnValue(false);
  fireEvent(document, new Event('visibilitychange'));
  fireEvent.pointerDown(draft);
  tick += 26;
  fireEvent(window, new Event('pagehide'));
  fireEvent(window, new Event('pagehide'));
  expect(events('box_exit').map(e => e.duration_ms)).toEqual([34, 26]);
  expect(events('box_exit').map(e => e.metadata.reason)).toEqual(['hidden', 'pagehide']);
});

test('temporary network failure retains a keepalive event and retries with the same id', async () => {
  const draft = await openExam();
  const realFetch = globalThis.fetch;
  let offline = true;
  const attempts = [];
  vi.stubGlobal('fetch', (url, options) => {
    const body = JSON.parse(options.body || '{}');
    if (body.actionType === 'box_exit') {
      expect(options.keepalive).toBe(true);
      attempts.push(body.id);
      if (offline) return Promise.reject(new Error('offline'));
    }
    return realFetch(url, options);
  });
  fireEvent.pointerDown(draft);
  fireEvent(window, new Event('pagehide'));
  await screen.findByText(/ניסיון חוזר יתבצע/);
  const key = 'burrito.pendingLogs.' + attempts[0];
  expect(localStorage.getItem(key)).toBeTruthy();
  offline = false;
  fireEvent(window, new Event('online'));
  await waitFor(() => expect(localStorage.getItem(key)).toBeNull());
  expect(attempts).toEqual([attempts[0], attempts[0]]);
  expect(events('box_exit')).toHaveLength(1);
});

function boundary(stream, sequence, time, duration) {
  const actionType = duration == null ? 'box_enter' : 'box_exit';
  const actor = { sessionId: 'S', userId: 'R01', role: 'student' };
  const data = researchRecord(actionType, time, {
    box_id: stream, box_type: 'custom', box_title: '=1+1', duration_ms: duration,
    metadata: { stream_id: stream, screen: '/pre-test', visit_id: stream, sequence, reason: 'pointer' },
  }, actor);
  return { id: stream + sequence, timestamp: time, actionType, data };
}

test('report deduplicates reordered logs, subtracts cross-tab overlap and flags missing visits', () => {
  const end = boundary('a', 2, 1000, 1000);
  const report = buildResearchReport([
    end, boundary('b', 2, 1500, 750), boundary('a', 1, 0), end,
    boundary('c', 1, 5000), boundary('b', 1, 750), boundary('d', 2, 5500, 500),
  ]);
  expect(report.sessions[0]).toMatchObject({
    duration_ms: 1500, overlap_removed_ms: 250,
    boxes: [{ duration_ms: 1000 }, { duration_ms: 500 }, { duration_ms: 0 }, { duration_ms: 0 }],
  });
  expect(report.sessions[0].issues.map(i => i.reason)).toEqual(['sequence_gap', 'missing_exit', 'missing_enter', 'overlap']);
  expect(researchToCSV(report, 'boxes')).toContain("'=1+1");
  expect(researchToCSV(report, 'events').split('\r\n')).toHaveLength(7);
});

test('dashboard shows the server snapshot and excludes researcher interactions', async () => {
  api.state.auth = { role: 'researcher', username: 'researcher', auditId: 'audit1' };
  api.state.logs = [boundary('a', 1, 10), boundary('a', 2, 1234, 1224)];
  window.history.replaceState({}, '', '/researcher');
  render(<App />);
  fireEvent.click(await screen.findByRole('tab', { name: 'דוח מחקר' }));
  expect(await screen.findByText('=1+1')).toBeInTheDocument();
  expect(screen.getAllByText('1.224')).toHaveLength(2);
  expect(screen.getByRole('button', { name: 'דוח מלא JSON' })).toBeEnabled();
  expect(events('button_click')).toMatchObject([{ role: 'researcher', button_id: 'tab.report' }]);
  expect(buildResearchReport(api.state.logs).sessions).toHaveLength(1);
});

test('failed login is excluded and a successful login and logout keep the authenticated identity', async () => {
  window.history.replaceState({}, '', '/login');
  render(<App />);
  const field = await screen.findByLabelText('קוד תלמיד/ה');
  fireEvent.change(field, { target: { value: 'bad-code' } });
  click(/התחל\/י בוחן/);
  await screen.findByText(/פרטי ההתחברות אינם תקינים/);
  expect(events('button_click')).toHaveLength(0);
  fireEvent.change(field, { target: { value: 'R02' } });
  click(/התחל\/י בוחן/);
  await screen.findByRole('textbox', { name: 'טיוטה' });
  click('התנתקות');
  await screen.findByLabelText('קוד תלמיד/ה');
  expect(events('button_click')).toMatchObject([
    { button_id: 'login', user_id: 'R02', metadata: { screen: '/login' } },
    { button_id: 'logout', user_id: 'R02', metadata: { screen: '/pre-test' } },
  ]);
});

test('moving focus between the toolbar and input or a non-focusable part of the box keeps the visit', async () => {
  const draft = await openExam();
  const toolbar = screen.getByRole('button', { name: /הוספת סימן שווה \(=\)/ });
  act(() => draft.focus());
  act(() => toolbar.focus());
  act(() => draft.focus());
  const area = draft.closest('[data-box-id]');
  fireEvent.pointerDown(area);
  act(() => draft.blur());
  fireEvent.pointerUp(area);
  expect(events('box_enter')).toHaveLength(1);
  expect(events('box_exit')).toHaveLength(0);
  fireEvent.pointerDown(document.body);
  expect(events('box_exit')).toHaveLength(1);
});

test('same-millisecond events retain their sequence and button totals use separate groups', async () => {
  const draft = await openExam();
  vi.spyOn(Date, 'now').mockReturnValue(1700000000100);
  act(() => draft.focus());
  click('הרחבת המקלדת');
  click(/הוספת סימן עלייה/);
  click(/ביטול פעולה אחרונה/);
  click(/שחזור פעולה/);
  fireEvent.pointerDown(document.body);
  const session = buildResearchReport([...api.state.logs].reverse()).sessions[0];
  expect(session.issues).toEqual([]);
  expect(session.buttons).toMatchObject([
    { button_id: 'keyboard.compact', button_group: 'keyboard' },
    { button_label: '↗', button_group: 'notation' },
    { button_id: 'fraction.undo', button_label: '↶', button_group: 'fraction' },
    { button_id: 'fraction.redo', button_label: '↷', button_group: 'fraction' },
  ]);
  expect(session.events.map(e => e.event_type)).toEqual([
    'box_enter', 'button_click', 'button_click', 'button_click', 'button_click', 'box_exit',
  ]);
  expect(researchToCSV({ sessions: [session] }, 'buttons').split('\r\n')).toHaveLength(5);
});

test('selected-session JSON and the print view include only the chosen participant', async () => {
  api.state.auth = { role: 'researcher', username: 'researcher', auditId: 'audit1' };
  const second = [boundary('b', 1, 10), boundary('b', 2, 4010, 4000)].map(entry => ({
    ...entry, data: { ...entry.data, session_id: 'second-session', user_id: 'R02' },
  }));
  api.state.logs = [boundary('a', 1, 20), boundary('a', 2, 1020, 1000), ...second];
  window.history.replaceState({}, '', '/researcher');
  render(<App />);
  fireEvent.click(await screen.findByRole('tab', { name: 'דוח מחקר' }));
  const selector = await screen.findByRole('combobox', { name: /בחירת מפגש/ });
  fireEvent.change(selector, { target: { value: 'second-session' } });
  expect(screen.getByText('4.000', { selector: 'td' })).toBeInTheDocument();
  expect(screen.queryByText('1.000', { selector: 'td' })).not.toBeInTheDocument();
  const print = vi.spyOn(window, 'print').mockImplementation(() => {});
  click(/הדפסה/);
  expect(print).toHaveBeenCalledOnce();
  fireEvent(window, new Event('afterprint'));

  let file;
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL(blob) { file = blob; return 'blob:test'; }
    static revokeObjectURL() {}
  });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  fireEvent.click(screen.getByText('ייצוא מפורט לניתוח נוסף'));
  click('דוח מלא JSON');
  const contents = await new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsText(file);
  });
  expect(JSON.parse(contents).sessions).toMatchObject([{ session_id: 'second-session', duration_ms: 4000 }]);
  expect(contents).not.toContain('R01');
});

test('converting a selection and editing it with the keyboard keeps a single draft visit', async () => {
  const draft = await openExam();
  act(() => draft.focus());
  fireEvent.change(draft, { target: { value: 'z=x+1' } });
  draft.setSelectionRange(2, 5);
  fireEvent.keyDown(draft, { key: '/', ctrlKey: true });
  const denominator = screen.getByLabelText('מכנה לתיבה טיוטה');
  expect(screen.getByLabelText('מונה לתיבה טיוטה')).toHaveValue('x+1');
  expect(denominator).toHaveFocus();
  expect(denominator).toHaveValue('');
  fireEvent.change(denominator, { target: { value: 'x^2' } });
  expect(denominator).toHaveValue('x²');
  fireEvent.keyDown(denominator, { key: 'Enter' });
  const after = document.activeElement;
  fireEvent.change(after, { target: { value: '\n' } });
  fireEvent.keyDown(document.activeElement, { key: 'Backspace' });
  click('מחיקת שבר');
  expect(screen.getByRole('textbox', { name: 'טיוטה' })).toHaveValue('z=');
  expect(events('box_enter')).toHaveLength(1);
  expect(events('box_exit')).toHaveLength(0);
  click('הוספת דף כתיבה');
  const [{ box_id }] = events('box_create');
  click('1 טיוטה');
  expect(events('box_enter').map(e => e.box_type)).toEqual(['draft', 'custom', 'draft']);
  expect(events('box_exit').map(e => e.box_id)).toEqual([events('box_enter')[0].box_id, box_id]);
  expect(events('button_click').at(-1)).toMatchObject({
    button_id: 'page.open', button_label: 'טיוטה', metadata: { new_value: events('box_enter')[0].box_id },
  });
  click('1 טיוטה');
  expect(events('box_exit')).toHaveLength(2);
  expect(events('button_click').at(-1).box_type).toBe('draft');
});

test('exam keys are unique and can write intervals, coordinates and limits in a single visit', async () => {
  const draft = await openExam();
  const visible = () => [...document.querySelectorAll('.exam-keyboard [data-button-label]')];
  expect(visible()).toHaveLength(7);
  click('הרחבת המקלדת');
  const common = visible();
  expect(common).toHaveLength(23);
  expect(common.map(button => button.dataset.buttonLabel)).not.toContain('lim');
  click('מספרים ועריכה');
  const withNumbers = visible();
  click('עוד סימנים');
  const keys = [...new Set([...withNumbers, ...visible()])];
  const expected = [
    'x', 'y', 'f(x)', 'f′(x)', 'פונקציית המקור', 'שבר', '□²', '□³', '□⁴', '√', '±',
    '<', '>', '≤', '≥', '≠', 'lim', '→', '∞', '↘', '↗', '□⁻', '□⁺', '∪', '[ ]',
    ...'0123456789.,×÷+−()=', '␣', '↶', '↷', '⌫', '‹', '›', '↵',
  ];
  expect(keys.map(button => button.dataset.buttonLabel).sort()).toEqual(expected.sort());
  expect(new Set(keys.map(button => button.dataset.buttonId)).size).toBe(keys.length);
  for (const button of keys) {
    expect(button.dataset.buttonGroup).toBeTruthy();
    expect(button).toHaveAccessibleName();
  }
  expect(events('button_click')).toMatchObject([
    { button_id: 'keyboard.compact', metadata: { new_value: false } },
    { button_id: 'keyboard.numbers', metadata: { new_value: true } },
    { button_id: 'keyboard.more', metadata: { new_value: 'more' } },
  ]);
  const sequence = [
    'נפוצים', 'f′(x)', '>', '0', '↵', '(', '−', 'עוד סימנים', '∞', ',', '2', ')', '∪',
    '(', '2', ',', '∞', ')', '↵', 'lim', 'נפוצים', 'x', 'עוד סימנים', '→', '2',
    '□⁻', '␣', 'נפוצים', 'f(x)', '↵', '(', '0', '.', '5', ',', '−', '3', ')', '↘', '↗',
  ];
  pressExamKeys(...sequence);
  expect(draft).toHaveValue("f'(x)>0\n(−∞,2)∪(2,∞)\nlim x→2⁻ f(x)\n(0.5,−3)↘↗");
  expect(events('box_enter')).toHaveLength(1);
  expect(events('box_exit')).toHaveLength(0);
  expect(events('button_click').slice(3).map(e => e.button_label)).toEqual(sequence);
  expect(events('button_click').every(e => e.box_type === 'draft')).toBe(true);
});

function pressExamKeys(...labels) {
  for (const label of labels) {
    const buttons = document.querySelectorAll('.exam-keyboard button');
    const button = [...buttons].find(b => (b.dataset.buttonLabel || b.textContent) === label);
    fireEvent.click(button);
  }
}

test('mouse keys edit both parts of a fraction and return to the expression without losing the caret', async () => {
  const draft = await openExam();
  click('הרחבת המקלדת');
  pressExamKeys('מספרים ועריכה', '2', 'x', 'עוד סימנים', '□³', 'נפוצים', '+', '1');
  draft.setSelectionRange(0, 5);
  pressExamKeys('שבר');
  expect(screen.getByLabelText('מונה לתיבה טיוטה')).toHaveValue('2x³+1');
  const denominator = screen.getByLabelText('מכנה לתיבה טיוטה');
  expect(denominator).toHaveFocus();
  pressExamKeys('√', '2', '5', '›', '±', '3', '⌫', '1');
  expect(denominator).toHaveValue('√(25)±1');
  pressExamKeys('↵', '+', 'x', 'עוד סימנים', '□⁴', '‹', '‹', '2');
  expect(document.activeElement).toHaveValue('+2x⁴');
  pressExamKeys('↶');
  expect(document.activeElement).toHaveValue('+x⁴');
  pressExamKeys('↷');
  expect(document.activeElement).toHaveValue('+2x⁴');
  expect(events('box_exit')).toHaveLength(0);
});

test('a power targets a selected expression, an empty base or the complete preceding fraction', async () => {
  const draft = await openExam();
  click('הרחבת המקלדת');
  const power = screen.getByRole('button', { name: /הוספת סימן חזקה שנייה/ });
  fireEvent.click(power);
  expect(draft).toHaveValue('()²');
  expect(draft.selectionStart).toBe(1);
  fireEvent.change(draft, { target: { value: 'x+1' } });
  draft.setSelectionRange(0, 3);
  fireEvent.click(power);
  expect(draft).toHaveValue('(x+1)²');
  fireEvent.change(draft, { target: { value: '' } });
  click('הוספת פונקציית המקור לתיבה טיוטה');
  fireEvent.click(power);
  expect(screen.getByRole('textbox', { name: 'טיוטה' })).toHaveValue('(');
  expect(screen.getByLabelText('מכנה לתיבה טיוטה')).toHaveValue('x² − 4x + 3');
  expect(document.activeElement).toHaveValue(')²');
  expect(document.activeElement.selectionStart).toBe(2);
});
