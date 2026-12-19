import { drawExamLine } from './examDrawing';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, test } from 'vitest';
import App from '../src/app/App';
import { EXAM_WINDOW, LEGACY_EXAM_WINDOW, graphScale } from '../src/core/constants/graphWindow';
import { createInitialSessionState, normalizeSessionState } from '../src/core/session/sessionState';
import { REVIEW, validRevision, dimensions } from '../src/core/processEvidence';
import { buildResearchReport } from '../src/services/ResearchReport';
import { pilotRows } from '../src/services/PilotReport';
import { researchToCSV } from '../src/services/ExportService';
import { createRecorder, processState } from '../src/services/ProcessRecorder';
import { replay, processReport, agreement, referenceStatus } from '../src/services/ProcessReplay';
import { getLatestAssessmentScores } from '../src/services/AssessmentScoringService';

const api = globalThis.__burritoTestApi;
const click = name => fireEvent.click(screen.getByRole('button', { name }));
const change = (field, value) => fireEvent.change(field, { target: { value } });
const session = () => buildResearchReport([...api.state.logs].reverse()).sessions[0];
const init = () => api.authenticateStudent('R01', { isActive: true, studentId: 'R01', mode: 'student' });

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState({}, '', '/pre-test');
});

async function student() {
  init();
  const app = render(<App />);
  const draft = await screen.findByRole('textbox', { name: 'טיוטה' });
  act(() => draft.focus());
  return { app, draft };
}

async function submit() {
  drawExamLine();
  click('הגשת הבוחן');
  click('אישור והגשה');
  await screen.findByRole('heading', { name: 'הבוחן הוגש' });
  const { process } = session();
  expect(process.issues).toEqual([]);
  expect(process.matches).toBe(true);
  return replay(process.revisions).frames;
}

test('a draft from before the switch retains h, its keyboard, axes, and scoring key', async () => {
  const { preAssessmentExpression, ...legacy } = createInitialSessionState();
  api.authenticateStudent('R01', { ...legacy, graphWork: { ...legacy.graphWork, viewport: LEGACY_EXAM_WINDOW } });
  const app = render(<App />);
  const draft = await screen.findByRole('textbox', { name: 'טיוטה' });
  expect(screen.getByLabelText('h(x) = x² / (x² − 8x + 15)')).toBeInTheDocument();
  click('הרחבת המקלדת');
  expect(document.querySelector('[data-button-label="h′(x)"]')).not.toBeNull();
  change(draft, 'x≠3,5');
  const frames = await submit();
  expect(session().process.task.expression).toBe('x² / (x² − 8x + 15)');
  expect(frames.at(-1).graph.viewport).toEqual(LEGACY_EXAM_WINDOW);
  app.unmount();
  api.state.auth = { role: 'researcher', username: 'researcher', auditId: 'audit1' };
  window.history.replaceState({}, '', '/researcher');
  render(<App />);
  fireEvent.click(await screen.findByRole('tab', { name: 'ניקוד בוחנים' }));
  expect(await screen.findByText(/15\/4, −15/)).toBeInTheDocument();
  expect(screen.queryByText(/3\/2, −3/)).toBeNull();
});

const restriction = 'x≠1,3';
const lines = 'x=1, x=3';
const finalText = restriction + '\n' + lines;
test.each([
  ['restriction first', [restriction, finalText]],
  ['equations first', [lines, finalText]],
  ['correction', ['x≠3,4', restriction, finalText]],
  ['both lines at once', [finalText]],
])('reconstructs the same final answer with a distinct path – %s', async (_, steps) => {
  const { draft } = await student();
  steps.forEach(value => change(draft, value));
  const frames = await submit();
  expect(frames.map(f => f.boxes[0].text)).toEqual(['', ...steps, finalText, finalText]);
  expect(frames.slice(1, -2).every(f => f.revision.source === 'direct')).toBe(true);
  expect(frames.at(-1).graph.viewport).toEqual(EXAM_WINDOW);
});

test('screen input, undo, redo, table geometry and deletion remain inspectable', async () => {
  await student();
  click('הרחבת המקלדת');
  for (const label of ['מספרים ועריכה','x','≠','1',',','3']) {
    fireEvent.click([...document.querySelectorAll('.exam-keyboard button')]
      .find(b => (b.dataset.buttonLabel || b.textContent) === label));
  }
  click('הוספת דף טבלה');
  expect(screen.queryByLabelText('הוספת דף טבלה')).toBeNull();
  const cell = screen.getByLabelText('שורה 1 עמודה 1');
  change(cell, 'x^2');
  expect(cell).toHaveValue('x²');
  click('הוספת עמודה');
  expect(screen.getAllByRole('cell')).toHaveLength(12);
  fireEvent.keyDown(cell, { key: 'z', ctrlKey: true });
  expect(screen.getAllByRole('cell')).toHaveLength(9);
  fireEvent.keyDown(cell, { key: 'y', ctrlKey: true });
  const bottom = screen.getByLabelText('שורה 3 עמודה 4');
  act(() => bottom.focus());
  change(bottom, 'a');
  expect(screen.getByLabelText('הסרת העמודה האחרונה')).toBeDisabled();
  fireEvent.keyDown(bottom, { key: 'Enter' });
  expect(screen.getByLabelText('שורה 4 עמודה 4')).toHaveFocus();
  click(/כיווץ/);
  click(/פתיחת/);
  click(/^מחיקת /);
  click('מחיקה');
  expect(screen.getByLabelText('הוספת דף טבלה')).toBeEnabled();
  const frames = await submit();
  const table = frames.find(f => f.revision.kind === 'collapse').boxes[1];
  expect(table.tableColumns).toBe(4);
  expect(table.segments[11].value).toBe('a');
  expect(frames.at(-1).boxes).toHaveLength(1);
  expect(frames.map(f => f.revision.kind)).toEqual(expect.arrayContaining(['undo','redo','table','delete','expand']));
  expect(frames.find(f => f.boxes[0].text === restriction).revision.source).toBe('screen');
  expect(session().buttons.some(b => b.button_group === 'table')).toBe(true);
});

test('a table survives saving, normalization and remounting without duplicate draft or lost links', async () => {
  const { app } = await student();
  click('הוספת דף טבלה');
  expect(screen.getByRole('button', { name: 'הגשת הבוחן' })).toBeDisabled();
  change(screen.getByLabelText('שורה 2 עמודה 3'), 'z');
  await waitFor(() => expect(api.state.session?.renatoWork?.workspace?.text).toContain('z'));
  app.unmount();
  render(<App />);
  expect(await screen.findByLabelText('שורה 2 עמודה 3')).toHaveValue('z');
  expect(screen.queryByLabelText('הוספת דף טבלה')).toBeNull();
  change(screen.getByLabelText('שורה 2 עמודה 3'), 'z=1');
  const frames = await submit();
  expect(frames.at(-1).boxes).toHaveLength(2);
  expect(frames.map(f => f.revision.kind)).toContain('resume');
});

test('zoom is a graph action in the same visit and the recorded view survives submission', async () => {
  const { draft } = await student();
  change(draft, 'x');
  const board = screen.getByRole('img', { name: /לוח שרטוט/ });
  fireEvent.wheel(board, { deltaY: -100, clientX: 200, clientY: 100 });
  click('הגדלת תצוגה');
  click('הקטנת תצוגה');
  click('איפוס תצוגה');
  click('הגדלת תצוגה');
  const frames = await submit();
  const views = frames.filter(f => f.revision.kind === 'graph_zoom').map(f => f.graph.graphView);
  expect(views[0]).toEqual({ zoom: 1.25, left: 40, top: 20 });
  expect(views.map(v => v.zoom)).toEqual([1.25, 1.5, 1.25, 1, 1.25]);
  expect(frames.at(-1).graph.graphView).toEqual(views.at(-1));
  expect(session().process.submission.graph.graphStrokes).toHaveLength(1);
  const graphEvents = session().events.filter(e => e.box_type === 'graph');
  expect(graphEvents.filter(e => e.event_type === 'box_enter')).toHaveLength(1);
  expect(graphEvents.filter(e => e.event_type === 'button_click').map(e => e.metadata.new_value))
    .toEqual([1.5, 1.25, 1, 1.25]);
});

test('new axes include all branches and old coordinates are preserved', () => {
  const previous = normalizeSessionState({ graphWork: { graphStrokes: ['M1 1L2 2'] } });
  const old = graphScale(previous.graphWork.viewport);
  expect(old.fromPoint(0, 0)).toEqual({ x: -3.5, y: 4.5 });
  const scale = graphScale(createInitialSessionState().graphWork.viewport);
  const previousWide = normalizeSessionState({ graphWork: { viewport: LEGACY_EXAM_WINDOW } });
  expect(previousWide.preAssessmentExpression).toContain('8x + 15');
  expect(graphScale(previousWide.graphWork.viewport).fromPoint(0, 0)).toEqual({ x: -5, y: 10 });
  expect(scale.y(0) - scale.y(1)).toBeGreaterThanOrEqual(40);
  for (const x of [0, 1.5, 6.5]) {
    const y = x*x/(x*x - 4*x + 3);
    expect(scale.y(y)).toBeGreaterThan(0);
    expect(scale.y(y)).toBeLessThan(420);
    expect(scale.fromPoint(scale.x(x),scale.y(y)).y).toBeCloseTo(y);
  }
});

test('stroke deltas preserve styles and colors, detect lost or conflicting links, and resume at checkpoints', () => {
  const { renatoWork, graphWork } = createInitialSessionState();
  const logs = [];
  const recorder = createRecorder({ sessionId: 's', screen: '/pre-test', getLogs: () => logs,
    addLog: (actionType, data) => logs.push({ actionType, data, id: data.revisionId, timestamp: 100 }) });
  recorder.start(processState(renatoWork.workspace, graphWork));
  const stroke = { graphStrokes: ['M1 1L2 2'], graphStrokeStyles: ['dashed'], graphStrokeColors: ['green'] };
  recorder.graph(stroke);
  recorder.graph({ graphStrokes: [], graphStrokeStyles: [], graphStrokeColors: [] });
  recorder.graph(stroke);
  const revisionId = recorder.finish();
  expect(logs.every(l => validRevision(l.data))).toBe(true);
  const { frames } = replay(processReport(logs).revisions);
  expect(frames[1].graph).toMatchObject(stroke);
  expect(frames[2].graph.graphStrokes).toEqual([]);
  const gap = processReport(logs.filter((_, i) => i !== 1));
  expect(gap.issues[0].reason).toBe('revision_gap');
  expect(replay(gap.revisions).frames.map(f => f.revision.index)).toEqual([1,5]);
  expect(processReport([...logs, logs[1]]).issues.some(i => i.reason === 'revision_conflict')).toBe(true);
  const wrong = { actionType: 'pre_assessment_submit', timestamp: 101, data: { revisionId, workspace: renatoWork.workspace, graph: graphWork } };
  expect(processReport([...logs, wrong]).matches).toBe(false);
  expect(processReport([wrong]).recovered).toBe(0);
});

test('researcher can record an interview linked to the displayed version, with no grade or rubric shown', async () => {
  const { app, draft } = await student();
  change(draft, 'x=5');
  const frames = await submit();
  app.unmount();
  api.state.auth = { role: 'researcher', username: 'researcher', auditId: 'audit1' };
  window.history.replaceState({}, '', '/researcher');
  render(<App />);
  fireEvent.click(await screen.findByRole('tab', { name: 'דוח מחקר' }));
  change(await screen.findByRole('combobox', { name: /בחירת מפגש/ }), 'session-R01');
  click('פתיחת תיעוד');
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.queryByText(/ניקוד מתמטי/)).toBeNull();
  expect(dialog.queryAllByRole('combobox')).toHaveLength(0);
  click('סימון תחילת קטע');
  click('הבא');
  expect(dialog.getByText('x=5')).toBeInTheDocument();
  change(dialog.getByLabelText(/קוד המעריך/), 'observer-id');
  change(dialog.getByLabelText('דברי התלמיד'), 'private-note');
  click('שמירת תיעוד');
  await screen.findByText('התיעוד נשמר.');
  const review = api.state.logs.find(e => e.actionType === REVIEW);
  expect(review.data).toMatchObject({ reviewer: 'student', ratings: null,
    startRevisionId: frames[0].revision.revisionId, revisionId: frames[1].revision.revisionId });
  const csv = researchToCSV({ sessions: [session()] }, 'coded');
  expect(csv).toContain('"student","trace"');
  for (const value of ['R01','observer-id','private-note','x=5','session-R01',review.id]) expect(csv).not.toContain(value);
});

test('manual scoring and evidence conditions never expose other ratings in the review dialog', async () => {
  const { app, draft } = await student();
  change(draft, 'initial-answer');
  change(draft, 'final-answer');
  click('חלוקה לחלקים');
  change(screen.getByLabelText('תוצאת ביניים לדף 1'), 'final-plan-result');
  click('חזרה למחברת');
  await submit();
  app.unmount();
  api.state.auth = { role: 'researcher', username: 'researcher', auditId: 'audit1' };
  window.history.replaceState({}, '', '/researcher');
  render(<App />);
  fireEvent.click(await screen.findByRole('tab', { name: 'ניקוד בוחנים' }));
  expect(await screen.findByText(/3\/2, −3/)).toBeInTheDocument();
  expect(screen.queryByText(/15\/4, −15/)).toBeNull();
  expect(screen.queryByText('final-plan-result')).toBeNull();
  for (const select of screen.getAllByRole('combobox', { name: /^ציון / })) change(select, 'missing');
  change(screen.getByLabelText('ציון תחום ההגדרה'), '2');
  click('שמירת ניקוד');
  await waitFor(() => expect(session().scores.preAssessment).toMatchObject({
    rubricVersion: 3, total: 2, maxScore: 20, evidence: { graph: 'missing' },
  }));
  fireEvent.click(screen.getByRole('tab', { name: 'דוח מחקר' }));
  change(await screen.findByRole('combobox', { name: /בחירת מפגש/ }), 'session-R01');
  change(screen.getByLabelText('מקור ההערכה'), 'coder1');
  expect([...screen.getByLabelText('מידע שיוצג').options].map(item => item.value)).toEqual(['product', 'process']);
  for (const condition of ['product', 'process']) {
    change(screen.getByLabelText('מידע שיוצג'), condition);
    click('פתיחת תיעוד');
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByText('2/20')).toBeInTheDocument();
    expect(dialog.getByText('final-answer')).toBeInTheDocument();
    expect(dialog.getByText('final-plan-result')).toBeInTheDocument();
    expect(!!dialog.queryByRole('slider')).toBe(condition === 'process');
    expect(dialog.getAllByRole('combobox')).toHaveLength(2);
    expect(dialog.queryByText('private-code')).toBeNull();
    if (condition === 'product') {
      change(dialog.getByLabelText(/קוד המעריך/), 'A');
      expect(dialog.getByLabelText(dimensions.goals)).toHaveValue('');
      for (const label of Object.values(dimensions)) change(dialog.getByLabelText(label), 'unknown');
      change(dialog.getByLabelText(dimensions.goals), 'partial');
      expect(dialog.getByRole('button', { name: 'שמירת תיעוד' })).toBeDisabled();
      change(dialog.getByLabelText(/בסיס לדירוג/), 'private-code');
      click('שמירת תיעוד');
      await screen.findByText('התיעוד נשמר.');
      expect(session().process.reviews[0]).toMatchObject({
        ratings: { goals: 'partial', dependencies: 'unknown' }, evidence: { goals: 'private-code' },
        displayedScore: { total: 2, maximum: 20 },
      });
    } else {
      change(dialog.getByLabelText(/קוד המעריך/), 'B');
      change(dialog.getByLabelText(dimensions.goals), 'partial');
      change(dialog.getByLabelText(dimensions.dependencies), 'supported');
      change(dialog.getByLabelText(/בסיס לדירוג — זיהוי/), 'example');
      change(dialog.getByLabelText(/בסיס לדירוג — שימוש/), 'intermediate finding');
      click('שמירת תיעוד');
      await screen.findByText('התיעוד נשמר.');
    }
  }
  expect(screen.getByText(/עבודות שהוגשו 1 · זוגות הערכות להשוואה 1/)).toBeVisible();
  const csv = researchToCSV({ sessions: [session()] }, 'pilot');
  expect(csv.split('\r\n')).toHaveLength(2);
  expect(csv).toContain('"paired","partial","partial","same","unknown","supported","possible_gain"');
  expect(csv).not.toContain('private-code');
});

test('agreement uses the first paired ratings, excluding unknown judgments and repeated raters', () => {
  const review = (reviewer, reviewerCode, goals) => ({ reviewer, reviewerCode, condition: 'trace',
    ratings: { ...Object.fromEntries(Object.keys(dimensions).map(k => [k, 'unknown'])), goals } });
  const a = review('coder1','a','partial');
  const pair = (b, ...others) => ({ process: { reviews: [a, b, ...others] } });
  const sessions = [pair(review('coder2','b','partial'),review('coder2','b','contrary')),pair(review('coder2','a','partial'))];
  expect(agreement(sessions,'trace')[0]).toMatchObject({ key: 'goals', known: 1, equal: 1, pairs: 1 });
  expect(agreement(sessions,'trace')[1].known).toBe(0);
  expect(agreement(sessions,'score')[0].pairs).toBe(0);
});

test('agreement on evidence availability differs from agreement on classification', () => {
  const pair = (a, b, referenceStatus = 'complete') => ({ process: { reviews: [a,b].map((goals,i) => ({
    reviewer: 'coder' + (i + 1), reviewerCode: String(i), ratings: { goals }, condition: 'trace', referenceStatus,
  })) } });
  const sessions = [pair('partial','partial'), pair('supported','supported'), pair('partial','unknown'),
    pair('unknown','unknown'), pair('partial','contrary','partial'), pair('partial','partial','missing')];
  expect(agreement(sessions, 'trace')[0]).toMatchObject({
    availabilityEqual: 3, pairs: 4, equal: 2, known: 2, oneUnknown: 1, bothUnknown: 1, excluded: 2,
  });
});

test('an internal gap invalidates only intervals spanning that gap', () => {
  const frames = [1, 5, 6].map(index => ({ revision: { index, revisionId: String(index), previousId: String(index - 1) } }));
  const status = (startRevisionId, revisionId, issues = []) => referenceStatus({ startRevisionId, revisionId }, frames, issues);
  expect(status('1','5')).toBe('partial');
  expect(status('5','6')).toBe('complete');
  expect(status('5','6', [{ reason: 'state_changed', index: 6 }])).toBe('partial');
  expect(status('2','6')).toBe('missing');
  expect(status('6','5')).toBe('missing');
});

test('an unobservable legacy graph reduces the maximum separately from a missing answer', () => {
  const data = { sessionId:'s', assessmentType:'preAssessment' };
  const logs = [
    { timestamp: 1, actionType: 'pre_assessment_submit', data: { ...data, assessment: { draft:'x' } } },
    { timestamp: 2, actionType: 'assessment_score', data: { ...data, scores: { graph:null, domain:0, derivative:2 },
      evidence: { graph:'unobservable', domain:'missing' }, rubricVersion:3 } },
  ];
  expect(getLatestAssessmentScores(logs).get('s').preAssessment).toMatchObject({
    total: 2, maxScore:18, evidence: { graph:'unobservable', domain:'missing' },
  });
});

test('the pilot counts only the first pair per submitted Renato case with the same grade and an intact replay', () => {
  const product = { version: 4, reviewer: 'coder1', reviewerCode: 'A', condition: 'product',
    ratings: { goals: 'unknown', dependencies: 'supported' }, scoreVersion: 120, displayedScore: { total: 8, maximum: 20 } };
  const trace = { ...product, reviewerCode: 'B', reviewer: 'teacher', condition: 'process', referenceStatus: 'complete',
    ratings: { goals: 'unknown', dependencies: 'partial' } };
  const submitted = { task: { expression: createInitialSessionState().preAssessmentExpression },
    submission: {}, matches: true, issues: [], reviews: [product, trace] };
  const example = patch => ({ process: { ...submitted, ...patch } });
  const rows = pilotRows([
    example({ task: { expression: 'h(x)' } }),
    example({ submission: null }),
    example({ reviews: [product, trace, { ...trace, ratings: product.ratings }] }),
    example({ reviews: [product, { ...trace, reviewerCode: 'A' }] }),
    example({ reviews: [product, { ...trace, scoreVersion: 121 }] }),
    example({ reviews: [product, { ...trace, reviewer: 'researcher' }] }),
    example({ issues: [{ reason: 'revision_gap' }] }),
    example({ matches: false }),
  ]);
  expect(rows[0]).toMatchObject({ case_number: 3, goals_comparison: 'both_unknown', dependencies_comparison: 'changed' });
  expect(rows.map(row => row.status)).toEqual([
    'paired', 'same_reviewer', 'score_mismatch', 'missing_review', 'incomplete_trace', 'incomplete_trace',
  ]);
  expect(rows.slice(1).every(row => row.goals_comparison === null)).toBe(true);
});
