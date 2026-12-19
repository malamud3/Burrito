import { drawExamLine, pressPoint } from './examDrawing';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, test } from 'vitest';
import App from '../src/app/App';
import { WorkView } from '../src/components/researcher/ProcessReplayView';
import { FINDING_LIMIT, validPages } from '../src/core/processEvidence';
import { researchTypes, validResearchEvent } from '../src/core/researchEvents';
import { normalizeSessionState } from '../src/core/session/sessionState';
import { buildResearchReport } from '../src/services/ResearchReport';
import { researchToCSV } from '../src/services/ExportService';
import { sameScoreGroups } from '../src/services/ProcessMeasures';
import { processReport, replay } from '../src/services/ProcessReplay';

const click = name => fireEvent.click(screen.getByRole('button', { name }));
const edit = (name, value) => {
  const field = screen.getByRole('textbox', { name });
  act(() => field.focus());
  fireEvent.change(field, { target: { value } });
};
async function start() {
  const api = globalThis.__burritoTestApi;
  api.authenticateStudent('R01');
  window.history.replaceState({}, '', '/pre-test');
  const app = render(<App />);
  await screen.findByRole('textbox', { name: 'טיוטה' });
  return { api, app };
}

test('students define their own parts, work out of order and pin a live result without changing the answer', async () => {
  const { api } = await start();
  expect(screen.queryByLabelText('חלקי הפתרון')).toBeNull();
  click('חלוקה לחלקים');
  click(/הוספת חלק/);
  expect(screen.getByLabelText('שם או שאלה לדף 2')).toHaveFocus();
  edit('שם או שאלה לדף 2', 'שאלה שלי');
  click(/הוספת חלק/);
  edit('שם או שאלה לדף 3', 'בדיקה שלי');
  edit('תוצאת ביניים לדף 3', 'מסקנה ראשונה');
  click('הצמדת תוצאה · בדיקה שלי');
  click('לדף 2 · שאלה שלי');
  expect(screen.getByRole('textbox', { name: 'שאלה שלי' })).toHaveFocus();
  expect(screen.getByLabelText('תוצאה מוצמדת')).toHaveTextContent('מסקנה ראשונה');
  expect(screen.getByRole('button', { name: 'הגשת הבוחן' })).toBeDisabled();
  edit('שאלה שלי', 'x+1');
  click('חלוקה לחלקים');
  edit('שם או שאלה לדף 3', 'ניסוח חדש');
  edit('תוצאת ביניים לדף 3', 'תוצאה מתוקנת');
  click('חזרה למחברת');
  expect(screen.getByLabelText('תוצאה מוצמדת')).toHaveTextContent('ניסוח חדש');
  expect(screen.getByLabelText('תוצאה מוצמדת')).toHaveTextContent('תוצאה מתוקנת');
  expect(screen.getByRole('textbox', { name: 'שאלה שלי' })).toHaveValue('x+1');
  drawExamLine();
  click('הגשת הבוחן');
  click('אישור והגשה');
  await screen.findByRole('heading', { name: 'הבוחן הוגש' });

  const report = buildResearchReport(api.state.logs);
  const { process } = report.sessions[0];
  expect(process.matches).toBe(true);
  expect(process.issues).toEqual([]);
  expect(process.activity).toMatchObject({
    pages_created: 2, edits: 2, transitions: 1,
    planning: { availability: 'from_start', openings: 2, titled_pages: 2, finding_pages: 1, pins: 1 },
  });
  const { boxes } = process.submission;
  expect(boxes[2]).toMatchObject({ name: 'ניסוח חדש', finding: 'תוצאה מתוקנת', pinned: true, text: '' });
  const workspace = api.state.logs.find(e => e.actionType === 'pre_assessment_submit').data.workspace;
  expect(workspace.text).toBe('שאלה שלי:\nx+1');
  expect(normalizeSessionState({ renatoWork: { workspace } }).renatoWork.workspace.boxes).toEqual(boxes);
  const coded = researchToCSV(report, 'coded');
  expect(coded).toContain('plan_pins');
  expect(coded).not.toMatch(/שאלה שלי|מתוקנת|ניסוח חדש/);
  const earlier = processReport(api.state.logs.filter(e => e.actionType !== 'pre_assessment_start'));
  expect(earlier.activity.planning.availability).toBe('partial');
  const scores = { preAssessment: { total: 12, rubricVersion: 3, maxScore: 20 } };
  expect(sameScoreGroups([{ process, scores }, { process: earlier, scores }])).toEqual([]);
  const view = render(<WorkView frame={process.submission} />);
  expect(screen.getByText('תוצאה מתוקנת')).toBeInTheDocument();
  expect(screen.getByText('ניסוח חדש')).toBeInTheDocument();
  view.rerender(<WorkView frame={replay(process.revisions).frames.at(-1)} />);
  expect(screen.getByText('תוצאה מתוקנת')).toBeInTheDocument();
});

test('the first question can be written on the fixed draft and survives a return to the exam', async () => {
  const { api, app } = await start();
  click('חלוקה לחלקים');
  edit('שם או שאלה לדף 1', 'שאלה ראשונה');
  edit('תוצאת ביניים לדף 1', 'x = 2');
  click('הצמדת תוצאה · שאלה ראשונה');
  await waitFor(() => expect(api.state.session.renatoWork.workspace.boxes[0].pinned).toBe(true));
  app.unmount();
  render(<App />);
  expect(await screen.findByLabelText('תוצאה מוצמדת')).toHaveTextContent('x = 2');
  expect(screen.getByRole('button', { name: 'הגשת הבוחן' })).toBeDisabled();
  expect(screen.queryByRole('button', { name: /מחיקת שאלה/ })).toBeNull();
  edit('שאלה ראשונה', 'x+1=3');
  click('כיווץ שאלה ראשונה');
  click('חלוקה לחלקים');
  click('לדף 1 · שאלה ראשונה');
  expect(screen.getByRole('textbox', { name: 'שאלה ראשונה' })).toHaveValue('x+1=3');
  drawExamLine();
  click('הגשת הבוחן');
  click('אישור והגשה');
  await screen.findByRole('heading', { name: 'הבוחן הוגש' });
  const events = api.state.logs.filter(e => researchTypes.has(e.actionType));
  expect(events.filter(e => !validResearchEvent(e))).toEqual([]);
  expect(events.find(e => e.actionType === 'box_rename').data).toMatchObject({
    box_type: 'draft', box_id: 'student-answer', box_title: 'שאלה ראשונה',
  });
  const saved = normalizeSessionState(api.state.session).renatoWork.workspace;
  expect(saved.boxes).toMatchObject([{ name: 'שאלה ראשונה', label: 'טיוטה', pinned: true, finding: 'x = 2' }]);
  const { process } = buildResearchReport(api.state.logs).sessions[0];
  expect(process.issues).toEqual([]);
  expect(process.revisions.some(r => r.kind === 'resume')).toBe(true);
});

test('changing the pin, clearing a result and deleting a part leave no stale reference', async () => {
  const { api } = await start();
  edit('טיוטה', 'abc');
  click('הוספת דף טבלה');
  click('חלוקה לחלקים');
  edit('תוצאת ביניים לדף 1', 'A');
  edit('תוצאת ביניים לדף 2', 'B');
  click('הצמדת תוצאה · טיוטה');
  click('הצמדת תוצאה · טבלה');
  click('לדף 1 · טיוטה');
  expect(screen.getByLabelText('תוצאה מוצמדת')).toHaveTextContent('B');
  expect(screen.queryByRole('button', { name: 'הוספת דף טבלה' })).toBeNull();
  click('חלוקה לחלקים');
  edit('תוצאת ביניים לדף 2', '');
  click('חזרה למחברת');
  expect(screen.queryByLabelText('תוצאה מוצמדת')).toBeNull();
  click('חלוקה לחלקים');
  edit('תוצאת ביניים לדף 2', 'C');
  click('הצמדת תוצאה · טבלה');
  click('לדף 2 · טבלה');
  click(/מחיקת תיבה/);
  click('מחיקה');
  expect(screen.queryByLabelText('תוצאה מוצמדת')).toBeNull();
  expect(screen.getByRole('textbox', { name: 'טיוטה' })).toHaveValue('abc');
  drawExamLine();
  click('הגשת הבוחן');
  click('אישור והגשה');
  await screen.findByRole('heading', { name: 'הבוחן הוגש' });
  const { process } = buildResearchReport(api.state.logs).sessions[0];
  const { frames } = replay(process.revisions);
  const pins = frames.filter(frame => frame.revision.kind === 'pin');
  expect(pins.map(frame => frame.boxes.find(box => box.id === frame.revision.boxId).finding)).toEqual(['A','B','C']);
  expect(frames.every(frame => validPages(frame.boxes))).toBe(true);
  expect(process.activity.planning).toMatchObject({ pins: 3, finding_pages: 2 });
  expect(process.matches).toBe(true);
});

test('opening the plan alongside the graph in the standalone exam does not imply a plan or a math edit', async () => {
  const api = globalThis.__burritoTestApi;
  window.history.replaceState({}, '', '/first-exam');
  render(<App />);
  fireEvent.change(await screen.findByLabelText('קוד תלמיד/ה'), { target: { value: 'R02' } });
  click('התחל/י את הבחינה');
  await screen.findByRole('textbox', { name: 'טיוטה' });
  click('חלוקה לחלקים');
  click('הגדלת תצוגה');
  click('חזרה למחברת');
  edit('טיוטה', 'x');
  drawExamLine();
  click('הגשת הבחינה');
  click('אישור והגשה');
  await screen.findByRole('heading', { name: 'הבחינה הוגשה' });
  const { process } = buildResearchReport(api.state.logs).sessions[0];
  expect(process.activity).toMatchObject({
    edits: 2, pages_created: 0, first_component: 'draft',
    planning: { availability: 'from_start', openings: 1, titled_pages: 0, finding_pages: 0, pins: 0 },
  });
  expect(process.revisions.map(r => r.kind)).toContain('graph_zoom');
});

test('point and segment tools snap, survive zoom and resume, and cannot submit a cleared graph', async () => {
  const { api, app } = await start();
  edit('טיוטה', 'x');
  const submit = () => screen.getByRole('button', { name: 'הגשת הבוחן' });
  click('נקודה');
  pressPoint(351, 211);
  pressPoint(411, 329);
  expect(submit()).toBeDisabled();
  click('קטע');
  pressPoint(352, 211);
  pressPoint(350, 210);
  expect(submit()).toBeDisabled();
  click('הגדלת תצוגה');
  pressPoint(426, 361);
  const line = () => document.querySelector('[data-kind="segment"]');
  expect(line()).toHaveAttribute('d', 'M 350 210 L 410 330');
  expect(submit()).toBeEnabled();
  click('ביטול השרטוט האחרון');
  expect(submit()).toBeDisabled();
  click('איפוס תצוגה');
  click(/סגנון קו/);
  pressPoint(350, 210);
  pressPoint(410, 330);
  await waitFor(() => expect(api.state.session.graphWork.graphStrokeStyles).toEqual(['point','point','segment-dashed']));
  app.unmount();
  render(<App />);
  await screen.findByRole('textbox', { name: 'טיוטה' });
  expect(line()).toHaveClass('is-dashed');
  click('ניקוי השרטוט');
  click('ניקוי');
  expect(submit()).toBeDisabled();
  expect(document.querySelector('[data-kind="point"]')).toBeNull();
  click('יד חופשית');
  drawExamLine();
  click('הגשת הבוחן');
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  click('חזרה לעבודה');
  expect(api.state.logs.some(e => e.actionType === 'pre_assessment_submit')).toBe(false);
  click('הגשת הבוחן');
  click('אישור והגשה');
  await screen.findByRole('heading', { name: 'הבוחן הוגש' });
  const { process } = buildResearchReport(api.state.logs).sessions[0];
  expect(process.matches).toBe(true);
  expect(process.issues).toEqual([]);
  expect(process.activity.steps.filter(s => s.action === 'graph_point')).toHaveLength(2);
  expect(process.activity.steps.filter(s => s.action === 'graph_segment')).toHaveLength(2);
});

test('page validation accepts older pages and limits pinned notes in snapshots', () => {
  const page = { id: 'p', label: 'טיוטה', name: '', text: '' };
  const pin = { ...page, pinned: true, finding: 'x' };
  expect(validPages([page])).toBe(true);
  expect(validPages([pin, { ...pin, id: 'q' }])).toBe(false);
  expect(validPages([{ ...pin, finding: '  ' }])).toBe(false);
  expect(validPages([{ ...pin, finding: 'x'.repeat(FINDING_LIMIT + 1) }])).toBe(false);
});
