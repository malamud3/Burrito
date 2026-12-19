import { validCoding } from './studyCoding.js';

export const REVISION = 'process_revision';
export const REVIEW = 'process_review';

const originalDimensions = {
  goals: 'זיהוי ויצירת תתי־מטרות',
  organization: 'ארגון תהליך הפתרון',
  dependencies: 'שימוש בתוצאות וקשרים בין חלקים',
  monitoring: 'גמישות, בדיקה ותיקון',
  integration: 'שילוב חלקי הפתרון והייצוגים',
};
const expandedDimensions = {
  ...originalDimensions,
  monitoring: 'בקרה, זיהוי סתירות ותיקון',
  autonomy: 'עצמאות בבניית תתי־מטרות',
  reuse: 'שימוש חוזר בתוצאה במספר חלקים',
  flexibility: 'שינוי אסטרטגיה בעקבות מידע חדש',
};

export const REVIEW_VERSION = 4;
export const dimensions = {
  goals: originalDimensions.goals,
  dependencies: originalDimensions.dependencies,
};

export function reviewDimensions(version) {
  if (version === REVIEW_VERSION) return dimensions;
  return version === 3 ? expandedDimensions : originalDimensions;
}

export const judgments = {
  unknown: 'אין די ראיות', supported: 'נתמך', partial: 'נתמך חלקית', contrary: 'ראיה סותרת',
};
export const reviewers = {
  student: 'הסבר תלמיד', teacher: 'הערכת מורה', coder1: 'מקודד א׳', coder2: 'מקודד ב׳',
  researcher: 'הכרעת חוקר',
};
export const pilotConditions = {
  product: 'ניקוד ותוצר',
  process: 'ניקוד, תוצר ושחזור',
};
export const conditions = {
  ...pilotConditions,
  trace: 'רצף העבודה בלבד',
  score: 'ניקוד בלבד',
  work: 'תוצר בלבד, בלי ציון',
};

export function sameDisplayedScore(a, b) {
  return a.scoreVersion === b.scoreVersion && a.displayedScore?.total === b.displayedScore?.total &&
    a.displayedScore?.maximum === b.displayedScore?.maximum;
}

function validPilotReview(data) {
  if (data.connections != null || data.correction != null) return false;
  if (data.reviewer === 'student') return data.condition === 'trace' && data.displayedScore == null;
  const score = data.displayedScore;
  return Object.hasOwn(pilotConditions, data.condition) && data.presentationVersion === 2 &&
    Number.isSafeInteger(data.scoreVersion) && Number.isSafeInteger(score?.total) &&
    Number.isSafeInteger(score.maximum) && score.total >= 0 && score.maximum > 0 && score.total <= score.maximum &&
    Object.keys(data.ratings ?? {}).length === Object.keys(dimensions).length &&
    Object.keys(data.evidence ?? {}).every(key => Object.hasOwn(dimensions, key));
}

export function validReview(data) {
  if (data.presentationVersion !== undefined && ![1, 2].includes(data.presentationVersion)) return false;
  const text = value => typeof value === 'string' && value.length <= 4000;
  if (data.version === REVIEW_VERSION && !validPilotReview(data)) return false;
  if (data.version >= 3 ? !validCoding(data) : data.condition === 'work') return false;
  const keys = Object.keys(reviewDimensions(data.version));
  const classified = keys.filter(k => data.ratings?.[k] !== 'unknown');
  const structured = data.version >= 2 && data.reviewer !== 'student';
  if (structured && !classified.every(k => text(data.evidence?.[k]) && data.evidence[k].trim())) return false;
  return [1, 2, 3, REVIEW_VERSION].includes(data.version) && typeof data.reviewer === 'string' && Object.hasOwn(reviewers, data.reviewer) &&
    typeof data.condition === 'string' && Object.hasOwn(conditions, data.condition) && text(data.notes) &&
    (data.notes.trim().length > 0 || (structured && classified.length > 0)) &&
    text(data.alternative) && text(data.revisionId) && text(data.reviewerCode) &&
    (data.startRevisionId == null || (text(data.startRevisionId) && data.revisionId.length > 0)) &&
    (['trace', 'process'].includes(data.condition) === Boolean(data.revisionId)) &&
    data.reviewerCode.length <= 40 && data.reviewerCode.trim().length > 0 &&
    (data.reviewer === 'student'
      ? data.condition === 'trace' && data.ratings === null
      : keys.every(key => typeof data.ratings?.[key] === 'string' && Object.hasOwn(judgments, data.ratings[key])));
}

export function hasValidNotebookSegments(segments) {
  return Array.isArray(segments)
    && segments.length > 0
    && segments.every((segment) => (
      segment
      && typeof segment === 'object'
      && typeof segment.id === 'string'
      && segment.id.length > 0
      && (
        (segment.type === 'text' && typeof segment.value === 'string')
        || (
          segment.type === 'fraction'
          && typeof segment.numerator === 'string'
          && typeof segment.denominator === 'string'
        )
      )
    ));
}

export const FINDING_LIMIT = 120;
const strings = values => Array.isArray(values) && values.every(item => typeof item === 'string');
export const validPages = boxes => Array.isArray(boxes) && boxes.every(box =>
  typeof box?.id === 'string' && typeof box.text === 'string' &&
  typeof box.name === 'string' && typeof box.label === 'string' &&
  (box.finding === undefined || (typeof box.finding === 'string' && box.finding.length <= FINDING_LIMIT)) &&
  (box.pinned === undefined || box.pinned === false || (box.pinned === true && !!box.finding?.trim())) &&
  (!box.segments || hasValidNotebookSegments(box.segments)) &&
  (!box.tableColumns || (Number.isSafeInteger(box.tableColumns) && box.tableColumns > 0 &&
    box.segments?.length % box.tableColumns === 0 && box.segments.every(cell => cell.type === 'text'))))
  && boxes.filter(box => box.pinned).length <= 1;
export const validDrawing = graph => strings(graph?.graphStrokes) &&
  strings(graph.graphStrokeColors) && strings(graph.graphStrokeStyles) &&
  graph.graphStrokes.length === graph.graphStrokeColors.length &&
  graph.graphStrokes.length === graph.graphStrokeStyles.length;

export function validRevision(data) {
  const { checkpoint, patch } = data;
  if (data.startedAt != null && (!Number.isSafeInteger(data.startedAt) || data.startedAt < 0)) return false;
  if (data.version !== 1 || typeof data.revisionId !== 'string' || !data.revisionId ||
      !(data.previousId === null || typeof data.previousId === 'string') ||
      !Number.isSafeInteger(data.index) || data.index < 1 || typeof data.kind !== 'string' ||
      typeof data.source !== 'string' || typeof data.screen !== 'string') return false;
  if (checkpoint) return !patch && validPages(checkpoint.boxes) && validDrawing(checkpoint.graph) &&
    checkpoint.boxes.some(b => b.id === checkpoint.selectedBoxId);
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return false;
  if (patch.order || patch.boxes) {
    if (!strings(patch.order) || new Set(patch.order).size !== patch.order.length || !validPages(patch.boxes)) return false;
  }
  return !patch.graph || (validDrawing(patch.graph) && Number.isSafeInteger(patch.graph.keep) && patch.graph.keep >= 0);
}
