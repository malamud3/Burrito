import { PRE_ASSESSMENT_FUNCTION } from '../core/constants/functionAssessments';
import { dimensions, REVIEW_VERSION } from '../core/processEvidence';

const traceIssues = new Set(['invalid_revision', 'revision_gap', 'revision_conflict',
  'state_changed', 'submission_mismatch', 'after_submission']);

function pairStatus(process, product, trace) {
  if (!process.matches || process.issues.some(issue => traceIssues.has(issue.reason)) ||
      (trace && trace.referenceStatus !== 'complete')) return 'incomplete_trace';
  if (!product || !trace) return 'missing_review';
  if (product.reviewerCode.trim() === trace.reviewerCode.trim()) return 'same_reviewer';
  if (product.scoreVersion !== trace.scoreVersion || product.displayedScore.total !== trace.displayedScore.total ||
      product.displayedScore.maximum !== trace.displayedScore.maximum) return 'score_mismatch';
  return 'paired';
}

function compare(before, after) {
  if (before === 'unknown') return after === 'unknown' ? 'both_unknown' : 'possible_gain';
  if (after === 'unknown') return 'only_product';
  return before === after ? 'same' : 'changed';
}

// Retain the case numbers used in the detailed exports. An interview, an
// adjudication or a second opinion must never add a new observation.
export function pilotRows(sessions) {
  return sessions.flatMap(({ process }, index) => {
    if (!process.submission || process.task?.expression !== PRE_ASSESSMENT_FUNCTION.expression) return [];
    const first = condition => process.reviews.find(r => r.version === REVIEW_VERSION &&
      r.condition === condition && ['teacher', 'coder1', 'coder2'].includes(r.reviewer));
    const product = first('product');
    const trace = first('process');
    const status = pairStatus(process, product, trace);
    const row = { case_number: index + 1, task: PRE_ASSESSMENT_FUNCTION.name, status };
    for (const key of Object.keys(dimensions)) {
      const before = product?.ratings[key];
      const after = trace?.ratings[key];
      row[key + '_product'] = before;
      row[key + '_process'] = after;
      row[key + '_comparison'] = status === 'paired' ? compare(before, after) : null;
    }
    return [row];
  });
}
