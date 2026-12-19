import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import App from '../src/app/App';
import { dimensions, reviewDimensions, validReview } from '../src/core/processEvidence';
import { connectionCounts, links } from '../src/core/studyCoding';
import { processReport } from '../src/services/ProcessReplay';
import { createRecorder } from '../src/services/ProcessRecorder';
import { alignedAccounts, correctionDuration, sameScoreGroups } from '../src/services/ProcessMeasures';
import { buildResearchReport } from '../src/services/ResearchReport';
import { researchToCSV } from '../src/services/ExportService';

const base = { sessionId: 'private-key', studentId: 'private-student' };
const event = (actionType, timestamp, data = {}) => ({
  id: actionType + timestamp, timestamp, actionType, data: { ...base, ...data },
});
const state = (text, drawn) => ({
  selectedBoxId: 'page-id', boxes: [{ id: 'page-id', label: 'טיוטה', name: 'private-title', text }],
  graph: { graphStrokes: drawn ? ['M 0 0'] : [], graphStrokeColors: drawn ? ['green'] : [],
    graphStrokeStyles: drawn ? ['solid'] : [] },
});
function frame(index, timestamp, kind, checkpoint, boxId, startedAt) {
  return event('process_revision', timestamp, { version: 1, screen: '/pre-test', kind, boxId, index,
    source: 'direct', checkpoint, startedAt, revisionId: 'r' + index, previousId: index === 1 ? null : 'r' + (index - 1) });
}
const final = state('private-answer', true);
const logs = [
  event('pre_assessment_start', 1000),
  frame(1, 1200, 'start', state('')),
  frame(2, 2000, 'write', state('x'), 'page-id', 1500),
  frame(3, 2500, 'graph_zoom', state('x'), 'graph'),
  frame(4, 3500, 'stroke', state('x', true), 'graph'),
  frame(5, 38500, 'revise', final, 'page-id'),
  frame(6, 39000, 'submit', final),
  event('pre_assessment_submit', 39001, { schemaVersion: 3, assessment: { draft: 'private-answer' }, functionExpression: 'h(x)', revisionId: 'r6',
    workspace: { boxes: final.boxes, selectedBoxId: 'page-id' }, graph: final.graph }),
];

test('the final checkpoint uses the submitted snapshot and flags an unrecorded intermediate change', () => {
  const history = [];
  const recorder = createRecorder({ sessionId: base.sessionId, screen: '/pre-test', getLogs: () => history,
    addLog: (type, data) => history.push(event(type, 100 + history.length, data)) });
  recorder.start(state('before'));
  const revisionId = recorder.finish(final);
  history.push(event('pre_assessment_submit', 200, {
    revisionId, workspace: { boxes: final.boxes, selectedBoxId: final.selectedBoxId }, graph: final.graph,
  }));
  const report = processReport(history);
  expect(report.matches).toBe(true);
  expect(report.issues.map(item => item.reason)).toEqual(['state_changed']);
});

test('measures first activity, batched edits, gaps and revisits without counting zoom or post-submission actions', () => {
  const { activity: a } = processReport([...logs, frame(7, 41000, 'stroke', final, 'graph')].reverse(), [
    { event_type: 'box_enter', timestamp: new Date(1100).toISOString(), metadata: { screen: '/pre-test' } },
    { event_type: 'button_click', timestamp: new Date(20000).toISOString(), metadata: { screen: '/login' } },
  ]);
  expect(a).toMatchObject({ elapsed_ms: 38001, first_action_ms: 100, first_edit_ms: 500,
    edits: 3, transitions: 2, returns: 1, first_component: 'draft', gaps: [{ duration_ms: 35000 }] });
  expect(a.steps[1]).toMatchObject({ component: 'graph', stroke_delta: 1, since_previous_edit_ms: 1500 });
  expect(a.steps[2]).toMatchObject({ returned: true, character_delta: 13 });
  const partial = processReport(logs.filter(l => l.data.index !== 3 && l.actionType !== 'pre_assessment_start'));
  expect(partial.activity).toMatchObject({ elapsed_ms: null, first_action_ms: null, interrupted: true, returns: 0 });
  expect(partial.activity.steps[1].stroke_delta).toBeNull();
  expect(processReport([frame(1, 1000, 'start', state('')), frame(2, 40001, 'write', state('x'), 'page-id', 1001)])
    .activity.gaps).toEqual([]);
});

const unknown = keys => Object.fromEntries(Object.keys(keys).map(k => [k, 'unknown']));
const review = { version: 3, condition: 'trace', reviewer: 'coder1', reviewerCode: 'secret-rater',
  notes: 'private-note', alternative: '', ratings: unknown(reviewDimensions(3)), revisionId: 'r5', startRevisionId: 'r2',
  connections: { states: { ...unknown(links), factors_domain: 'used', points_graph: 'conflict' }, evidence: 'secret-link' },
  correction: { scope: 'linked', source: 'unknown', evidence: 'private-correction' } };

test('coded evidence keeps unknown links separate, protects free text and supports historical reviews', () => {
  expect(validReview(review)).toBe(true);
  expect(validReview({ ...review, version: 2, ratings: unknown(reviewDimensions(2)), connections: null, correction: null })).toBe(true);
  expect(validReview({ ...review, connections: { ...review.connections, evidence: ' ' } })).toBe(false);
  expect(validReview({ ...review, startRevisionId: null })).toBe(false);
  expect(connectionCounts(review)).toEqual({ used: 1, assessed: 2, conflicts: 1, unknown: 5 });
  const interview = { version: 3, account: 'think_aloud', reviewer: 'student', condition: 'trace',
    revisionId: 'r3', reviewerCode: 'secret-rater', notes: 'private-account', alternative: '', ratings: null };
  const report = buildResearchReport([...logs, event('process_review', 50000, review),
    event('process_review', 51000, interview), event('study_context', 52000, {
      version: 1, fields: { source: 'teacher', prior_math: 'basic' },
    })]);
  const { process } = report.sessions[0];
  expect(alignedAccounts(process)[0].related[0].number).toBe(1);
  expect(correctionDuration(process, process.reviews[0])).toBe(36500);
  expect(correctionDuration(process, { ...review, referenceStatus: 'partial' })).toBeNull();
  const coded = researchToCSV(report, 'coded');
  const steps = researchToCSV(report, 'steps');
  expect(coded).toContain('links_assessed');
  expect(coded).toContain('think_aloud');
  expect(coded).toContain('basic');
  expect(steps.split('\r\n')).toHaveLength(4);
  expect(steps + coded).not.toMatch(/private-|secret-|page-id/);
});

test('same-score cases must share task, route, rubric version and maximum', () => {
  const process = processReport(logs);
  const example = (patch, task = process.task) => ({ process: { ...process, task },
    scores: { preAssessment: { total: 12, rubricVersion: 3, maxScore: 20, ...patch } } });
  expect(sameScoreGroups([example(), example({ maxScore: 18 }), example({ rubricVersion: 2 }),
    example({}, { expression: 'g(x)' }), example({ total: 11 }), example()])[0].map(x => x.number)).toEqual([1, 6]);
});

test('researcher records optional context and codes only the two pilot dimensions after scoring', async () => {
  const api = globalThis.__burritoTestApi;
  api.state.auth = { role: 'researcher', username: 'researcher', auditId: 'audit' };
  api.state.logs = [...logs, event('process_review', 50000, review), event('assessment_score', 51000, {
    assessmentType: 'preAssessment', scores: { domain: 2 }, rubricVersion: 3,
  })];
  window.history.replaceState({}, '', '/researcher');
  render(<App />);
  const change = (element, value) => fireEvent.change(element, { target: { value } });
  fireEvent.click(await screen.findByRole('tab', { name: 'דוח מחקר' }));
  change(await screen.findByLabelText(/בחירת מפגש/), base.sessionId);
  fireEvent.click(screen.getByText(/רקע קודם ומורכבות/));
  change(screen.getByLabelText('ידע מתמטי קודם'), 'basic');
  expect(screen.getByText('שמירת נתוני רקע')).toBeDisabled();
  change(screen.getByLabelText('מקור המידע'), 'teacher');
  fireEvent.click(screen.getByText('שמירת נתוני רקע'));
  await screen.findByText('נתוני הרקע נשמרו.');
  change(screen.getByLabelText('מקור ההערכה'), 'teacher');
  change(screen.getByLabelText('מידע שיוצג'), 'product');
  fireEvent.click(screen.getByText('פתיחת תיעוד'));
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.getByText('private-answer')).toBeVisible();
  expect(dialog.queryByText('private-note')).toBeNull();
  expect(dialog.queryByRole('slider')).toBeNull();
  expect(dialog.getByText('2/20')).toBeVisible();
  change(dialog.getByLabelText(/קוד המעריך/), 'A');
  for (const label of Object.values(dimensions)) change(dialog.getByLabelText(label), 'unknown');
  change(dialog.getByLabelText(/מדוע אין די/), 'unavailable');
  fireEvent.click(dialog.getByText('דוגמאות לקשרים מתמטיים'));
  expect(dialog.getByText(links.domain_extrema)).toBeVisible();
  expect(dialog.getAllByRole('combobox')).toHaveLength(2);
  fireEvent.click(dialog.getByText('שמירת תיעוד'));
  await screen.findByText('התיעוד נשמר.');
  const saved = api.state.logs.filter(e => e.actionType === 'process_review').at(-1);
  expect(saved.data).toMatchObject({ version: 4, condition: 'product', displayedScore: { total: 2 } });
  expect(saved.data.ratings).toEqual({ goals: 'unknown', dependencies: 'unknown' });
  expect(saved.data).not.toHaveProperty('connections');
});
