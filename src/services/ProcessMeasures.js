import { FIRST_EXAM_ONLY_PATHS, PHASE_PATHS } from '../core/constants/routes';
import { Phase } from '../core/types/enums';

const examScreens = new Set([PHASE_PATHS[Phase.PRE_ASSESSMENT], FIRST_EXAM_ONLY_PATHS.EXAM]);
const edits = new Set(['write', 'line', 'erase', 'revise', 'undo', 'redo', 'fraction', 'remove_fraction',
  'stroke', 'remove_stroke', 'graph_point', 'graph_segment']);
const gapThreshold = 30_000;

const elapsed = (a, b) => Number.isFinite(a) && Number.isFinite(b) && b >= a ? b - a : null;

// Only count observable changes to a solution. Focus, zoom, page selection and
// the researcher's interpretation of a change are separate sources of evidence.
export function processMeasures({ frames, events, start, end, submission, issues, planningFromStart, planningAtSubmit }) {
  const steps = [];
  const intervals = [];
  const pageNumbers = new Map();
  const seen = new Set();
  let previous, lastEdit;
  let firstAction = Infinity;
  let pagesCreated = 0;
  let openings = 0, pins = 0;
  const titles = new Set();
  const findings = new Set();
  let transitions = 0;
  let returns = 0;
  let interrupted = false;
  const recordTime = (t, until = t) => {
    if (Number.isFinite(t) && (start == null || t >= start) && (end == null || until <= end)) {
      intervals.push({ from: t, until });
    }
  };
  recordTime(start);
  recordTime(end);
  for (const e of events) {
    if (!examScreens.has(e.metadata?.screen)) continue;
    const time = Date.parse(e.timestamp);
    if (!Number.isFinite(time) || (start != null && time < start) || (end != null && time > end)) continue;
    recordTime(time);
    if (e.event_type === 'button_click' && e.button_id === 'plan.open') openings++;
    if (e.event_type !== 'box_exit') firstAction = Math.min(firstAction, time);
  }

  const discontinuities = new Set(issues.filter(i => i.reason === 'state_changed').map(i => i.index));
  for (const frame of frames) {
    const r = frame.revision;
    const timestamp = Date.parse(r.timestamp);
    if (submission?.revisionId === r.revisionId) break;
    if (end != null && timestamp > end) continue;
    const from = Number.isSafeInteger(r.startedAt) && r.startedAt <= timestamp ? r.startedAt : timestamp;
    recordTime(from, timestamp);
    if (!['start', 'resume', 'submit'].includes(r.kind)) firstAction = Math.min(firstAction, from);
    const adjacent = previous && previous.revision.revisionId === r.previousId &&
      previous.revision.index + 1 === r.index && !discontinuities.has(r.index);
    if (!adjacent || r.kind === 'resume') {
      if (previous || r.index !== 1) interrupted = true;
      seen.clear();
      lastEdit = null;
    }
    if (['create','table','plan_part'].includes(r.kind)) pagesCreated++;
    if (r.kind === 'plan_title' && frame.boxes.find(b => b.id === r.boxId)?.name.trim()) titles.add(r.boxId);
    if (r.kind === 'finding' && frame.boxes.find(b => b.id === r.boxId)?.finding?.trim()) findings.add(r.boxId);
    if (r.kind === 'pin') pins++;
    if (edits.has(r.kind) && r.boxId) {
      const graph = r.boxId === 'graph';
      const page = graph ? null : frame.boxes.find(b => b.id === r.boxId);
      const prior = adjacent && !graph ? previous.boxes.find(b => b.id === r.boxId) : null;
      let component = 'graph';
      if (!graph) {
        if (!pageNumbers.has(r.boxId)) pageNumbers.set(r.boxId, pageNumbers.size + 1);
        component = page?.label === 'טיוטה' ? 'draft' :
          (page?.tableColumns ? 'table_' : 'page_') + pageNumbers.get(r.boxId);
      }
      const switched = !!lastEdit && lastEdit.component !== component;
      const returned = switched && seen.has(component);
      if (switched) transitions++;
      if (returned) returns++;
      seen.add(component);
      steps.push({
        revision: r.index, component, action: r.kind, switched, returned,
        from_start_ms: elapsed(start, from),
        since_previous_edit_ms: lastEdit ? elapsed(lastEdit.timestamp, from) : null,
        character_delta: page && prior ? page.text.length - prior.text.length : null,
        stroke_delta: graph && adjacent ? frame.graph.graphStrokes.length - previous.graph.graphStrokes.length : null,
      });
      lastEdit = { component, timestamp };
    }
    previous = frame;
  }

  // A gap describes only the time between records, including time spent away.
  intervals.sort((a,b) => a.from - b.from);
  const gaps = [];
  let covered = intervals[0]?.from;
  for (const { from, until } of intervals) {
    const duration = from - covered;
    if (duration >= gapThreshold) gaps.push({
      from: new Date(covered).toISOString(), to: new Date(from).toISOString(), duration_ms: duration,
    });
    covered = Math.max(covered, until);
  }
  const hasFrames = frames.length > 0;
  // Count tool use separately from mathematical edits, including pages later removed.
  const planning = planningFromStart || planningAtSubmit || openings || titles.size || findings.size || pins ? {
    availability: planningFromStart && (!submission || planningAtSubmit) ? 'from_start' : 'partial',
    openings, titled_pages: titles.size, finding_pages: findings.size, pins,
  } : null;
  return {
    planning,
    start: start == null ? null : new Date(start).toISOString(),
    end: end == null ? null : new Date(end).toISOString(),
    elapsed_ms: elapsed(start, end), first_action_ms: elapsed(start, firstAction),
    first_edit_ms: steps[0]?.from_start_ms ?? null, first_component: steps[0]?.component ?? null,
    edits: hasFrames ? steps.length : null, pages_created: hasFrames ? pagesCreated : null,
    transitions: hasFrames ? transitions : null, returns: hasFrames ? returns : null,
    interrupted, gap_threshold_ms: gapThreshold, gaps, steps,
  };
}

// A case is a session, not a stable trait of a participant. Keep task and
// grading conditions fixed, including graph observability in older rubrics.
export function sameScoreGroups(sessions) {
  const groups = new Map();
  sessions.forEach((session, i) => {
    const { task, activity } = session.process;
    const score = session.scores.preAssessment;
    if (!task?.expression || !activity?.steps.length || !Number.isFinite(score?.total) ||
        !Number.isFinite(score.maxScore) || !Number.isInteger(score.rubricVersion)) return;
    const key = JSON.stringify([task.expression, task.variant, activity.planning?.availability,
      score.rubricVersion, score.maxScore, score.total]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ number: i + 1, session });
  });
  return [...groups.values()].filter(group => group.length > 1);
}

export function correctionDuration(process, review) {
  if (review?.version !== 3 || !review.correction || review.referenceStatus !== 'complete') return null;
  const time = id => Date.parse(process.revisions.find(r => r.revisionId === id)?.timestamp);
  return elapsed(time(review.startRevisionId), time(review.revisionId));
}

// Match independently saved sources by the cited interval, never by the text
// or by the time the researcher entered the review.
export function alignedAccounts(process) {
  const indices = new Map(process.revisions.map(r => [r.revisionId, r.index]));
  const ranges = process.reviews.flatMap((review, i) => {
    if (review.referenceStatus !== 'complete') return [];
    return [{ review, number: i + 1, from: indices.get(review.startRevisionId || review.revisionId),
      to: indices.get(review.revisionId) }];
  });
  const ratings = ranges.filter(item => item.review.ratings);
  return ranges.filter(item => item.review.reviewer === 'student').map(account => ({
    ...account,
    related: ratings.filter(item => item.from <= account.to && account.from <= item.to),
  }));
}
