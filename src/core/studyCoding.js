// Candidate links for the rational-function task. These are researcher prompts only.
export const links = {
  factors_domain: 'פירוק המכנה לקביעת תחום ההגדרה',
  domain_extrema: 'בדיקת שייכות של מועמדים לקיצון לתחום',
  domain_asymptotes: 'בחינת ההתנהגות ליד נקודות מחוץ לתחום',
  derivative_intervals: 'שימוש בסימן הנגזרת לקביעת עלייה וירידה',
  intervals_extrema: 'שימוש בשינוי המגמה לסיווג קיצון',
  asymptotes_graph: 'שילוב אסימפטוטות בשרטוט',
  points_graph: 'שילוב נקודות חיתוך או קיצון בשרטוט',
};
export const linkStates = {
  unknown: 'אין די ראיות', used: 'שימוש נצפה', absent: 'לא נצפה שימוש', conflict: 'נמצאה סתירה',
};
export const correctionScopes = { local: 'תיקון מקומי', linked: 'תיקון גם בחלק תלוי' };
export const correctionSources = { unknown: 'לא ידוע', self: 'יוזמה עצמית', feedback: 'בעקבות משוב' };

const choice = (options, value) => typeof value === 'string' && Object.hasOwn(options, value);
const rationale = text => typeof text === 'string' && text.trim().length > 0 && text.length <= 4000;

export function validCoding(data) {
  const { connections, correction, account } = data;
  const interview = data.reviewer === 'student';
  if (interview ? !['recall', 'think_aloud'].includes(account) : account != null) return false;
  if (connections != null) {
    if (interview || data.condition === 'score' || !rationale(connections.evidence)) return false;
    const states = connections.states;
    if (!states || Object.keys(states).length !== Object.keys(links).length ||
        !Object.keys(links).every(k => choice(linkStates, states[k]))) return false;
  }
  if (correction != null) {
    if (interview || !['trace','process'].includes(data.condition) ||
        !data.startRevisionId || data.startRevisionId === data.revisionId ||
        !choice(correctionScopes, correction.scope) || !choice(correctionSources, correction.source) ||
        !rationale(correction.evidence)) return false;
  }
  return true;
}

export function connectionCounts(review) {
  if (review?.version !== 3 || !review.connections) return null;
  const values = Object.values(review.connections.states);
  return {
    used: values.filter(v => v === 'used').length,
    assessed: values.filter(v => v !== 'unknown').length,
    conflicts: values.filter(v => v === 'conflict').length,
    unknown: values.filter(v => v === 'unknown').length,
  };
}

export const CONTEXT = 'study_context';
const experience = { none: 'ללא ניסיון', some: 'ניסיון מועט', regular: 'ניסיון קבוע' };
export const background = {
  source: ['מקור המידע', { student: 'דיווח תלמיד', teacher: 'דיווח מורה', record: 'תיעוד קודם' }],
  prior_math: ['ידע מתמטי קודם', { basic: 'בסיסי', intermediate: 'בינוני', advanced: 'מתקדם' }],
  function_familiarity: ['היכרות עם פונקציית מנה', experience],
  investigation: ['ניסיון בחקירת פונקציות', experience],
  system: ['ניסיון בסביבה זו', experience],
  complexity: ['מורכבות המשימה לפי החוקר', { low: 'נמוכה', medium: 'בינונית', high: 'גבוהה' }],
};

export function validContext({ version, fields }) {
  if (version !== 1 || !fields || typeof fields !== 'object' || Array.isArray(fields)) return false;
  const keys = Object.keys(fields);
  return keys.length > 0 && keys.every(k => Object.hasOwn(background, k) && choice(background[k][1], fields[k]))
    && keys.some(k => k !== 'source') && (fields.source != null || keys.every(k => k === 'complexity'));
}
