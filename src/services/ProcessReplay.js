import { REVIEW, REVIEW_VERSION, REVISION, validRevision, validReview, reviewDimensions } from '../core/processEvidence';
import { CONTEXT, validContext } from '../core/studyCoding';
import { processMeasures } from './ProcessMeasures';

const arrays = ['graphStrokes', 'graphStrokeColors', 'graphStrokeStyles'];
const sameState = (a, b) => a === b || (a != null && b != null &&
  typeof a === 'object' && typeof b === 'object' && Object.keys(a).length === Object.keys(b).length &&
  Object.keys(a).every(key => Object.hasOwn(b, key) && sameState(a[key], b[key])));

function applyPatch(state, patch) {
  let { boxes, graph } = state;
  if (patch.order) {
    const pages = new Map([...boxes, ...patch.boxes].map(box => [box.id, box]));
    boxes = patch.order.map(id => pages.get(id));
    if (boxes.some(box => !box)) return null;
  }
  if (patch.graph) {
    const { keep, ...next } = patch.graph;
    if (keep > graph.graphStrokes.length) return null;
    for (const field of arrays) next[field] = graph[field].slice(0, keep).concat(next[field]);
    graph = next;
  }
  const selectedBoxId = patch.selectedBoxId ?? state.selectedBoxId;
  return boxes.some(box => box.id === selectedBoxId) ? { boxes, graph, selectedBoxId } : null;
}

// Do not apply a delta after a gap or ambiguous branch. A checkpoint can stand alone.
export function replay(revisions) {
  const frames = [];
  const issues = [];
  let state = null;
  let previousId = null;
  let index = 0;
  const seen = new Set();
  for (const [i, item] of revisions.entries()) {
    const problem = reason => issues.push({ reason, index: item.index, event_id: item.eventId });
    if (item.index !== index + 1 || item.previousId !== previousId) {
      problem('revision_gap');
      state = null;
    }
    const ambiguous = seen.has(item.revisionId) || item.index === index || item.index === revisions[i + 1]?.index;
    seen.add(item.revisionId);
    previousId = item.revisionId;
    index = item.index;
    if (ambiguous) {
      problem('revision_conflict');
      state = null;
      continue;
    }
    if (item.checkpoint) {
      if (state && ['submit', 'resume'].includes(item.kind) && !sameState(state, item.checkpoint)) {
        problem('state_changed');
      }
      state = item.checkpoint;
    } else if (state) {
      state = applyPatch(state, item.patch);
      if (!state) problem('invalid_revision');
    } else if (!issues.length) problem('revision_gap');
    if (state) frames.push({ ...state, revision: item });
  }
  return { frames, issues };
}

// Check the actual links inside the cited interval. Recovery at a later checkpoint
// does not repair an earlier gap, or invalidate a subsequent continuous interval.
export function referenceStatus(review, frames, issues) {
  if (!review.revisionId) return null;
  const end = frames.findIndex(f => f.revision.revisionId === review.revisionId);
  const start = review.startRevisionId
    ? frames.findIndex(f => f.revision.revisionId === review.startRevisionId) : end;
  if (start < 0 || end < start) return 'missing';
  for (let i = start + 1; i <= end; i++) {
    const current = frames[i].revision;
    const previous = frames[i - 1].revision;
    if (current.previousId !== previous.revisionId || current.index !== previous.index + 1 ||
        issues.some(issue => issue.reason === 'state_changed' && issue.index === current.index)) return 'partial';
  }
  return 'complete';
}

export function processReport(entries = [], events = []) {
  const revisions = [];
  const reviews = [];
  const issues = [];
  let submission = null;
  let start = null;
  let planningFromStart = false;
  let planningAtSubmit = false;
  let task = null;
  const contexts = [];
  let submittedAt = Infinity;
  for (const { actionType, data, id, timestamp, serverReceivedAt } of entries) {
    const date = new Date(timestamp);
    if (!Number.isFinite(date.getTime())) continue;
    const record = { ...data, eventId: id, timestamp: date.toISOString(), serverReceivedAt: serverReceivedAt ?? null };
    if (actionType === CONTEXT) {
      if (validContext(data)) contexts.push(record);
      else issues.push({ reason: 'invalid_context', event_id: id });
    } else if (actionType === 'pre_assessment_start') {
      if (start == null || timestamp < start) {
        start = timestamp;
        planningFromStart = data.planningVersion === 1;
      }
    } else if (actionType === REVISION) {
      if (validRevision(data) && !(data.startedAt > timestamp)) revisions.push(record);
      else issues.push({ reason: 'invalid_revision', event_id: id });
    } else if (actionType === REVIEW) {
      if (validReview(data)) reviews.push(record);
      else issues.push({ reason: 'invalid_review', event_id: id });
    } else if (actionType === 'pre_assessment_submit' && timestamp < submittedAt) {
      submittedAt = timestamp;
      planningAtSubmit = data.planningVersion === 1;
      task = { expression: data.functionExpression ?? null, variant: data.activityVariant ?? 'pre-assessment' };
      const { workspace, graph, revisionId, assessment } = data;
      const boxes = workspace?.boxes || (assessment?.draft ? [{ text: assessment.draft, label: 'טיוטה' }] : []);
      submission = { boxes: Array.isArray(boxes) ? boxes : [], graph, selectedBoxId: workspace?.selectedBoxId, revisionId };
      if (data.schemaVersion >= 3 && !revisionId) issues.push({ reason: 'submission_mismatch', event_id: id });
    }
  }
  reviews.sort((a,b) => a.timestamp.localeCompare(b.timestamp));
  contexts.sort((a,b) => a.timestamp.localeCompare(b.timestamp));
  revisions.sort((a,b) => a.index - b.index);
  const result = replay(revisions);
  issues.push(...result.issues);
  for (const review of reviews) {
    review.referenceStatus = referenceStatus(review, result.frames, result.issues);
    if (review.referenceStatus === 'missing') {
      issues.push({ reason: 'missing_reference', event_id: review.eventId });
    }
  }
  let matches = null;
  if (submission?.revisionId) {
    const { revisionId, ...product } = submission;
    const frame = result.frames.find(f => f.revision.revisionId === revisionId);
    matches = frame?.revision.kind === 'submit' && sameState(frame.revision.checkpoint, product);
    if (!matches) issues.push({ reason: 'submission_mismatch', event_id: revisionId });
    else if (frame !== result.frames.at(-1)) issues.push({ reason: 'after_submission', event_id: revisionId });
  }
  const activity = processMeasures({ frames: result.frames, events, issues, start, planningFromStart, planningAtSubmit,
    end: submission ? submittedAt : null, submission });
  return { revisions, reviews, issues, submission, matches, recovered: result.frames.length, activity, task, contexts };
}

// Compare only the first independent ratings for a given case and evidence condition.
export function agreement(sessions, condition, version = REVIEW_VERSION) {
  const candidates = sessions.map(({ process }) => {
    const first = role => process.reviews.find(r => r.condition === condition && r.reviewer === role
      && (r.version ?? REVIEW_VERSION) === version);
    return [first('coder1'), first('coder2')];
  }).filter(([a,b]) => a && b && a.reviewerCode.trim() !== b.reviewerCode.trim());
  return Object.keys(reviewDimensions(version)).map(key => {
    const pairs = candidates.filter(pair => (pair[0].presentationVersion ?? 1) === (pair[1].presentationVersion ?? 1)
      && (version !== REVIEW_VERSION || (pair[0].scoreVersion === pair[1].scoreVersion &&
        pair[0].displayedScore?.total === pair[1].displayedScore?.total &&
        pair[0].displayedScore?.maximum === pair[1].displayedScore?.maximum))
      && pair.every(r => !['partial','missing'].includes(r.referenceStatus) && r.ratings?.[key] != null));
    const known = pairs.filter(pair => pair.every(review => review.ratings[key] !== 'unknown'));
    const bothUnknown = pairs.filter(pair => pair.every(r => r.ratings[key] === 'unknown')).length;
    return { key, pairs: pairs.length, known: known.length,
      excluded: candidates.length - pairs.length, bothUnknown,
      availabilityEqual: known.length + bothUnknown,
      oneUnknown: pairs.length - known.length - bothUnknown,
      equal: known.filter(([a,b]) => a.ratings[key] === b.ratings[key]).length };
  });
}
