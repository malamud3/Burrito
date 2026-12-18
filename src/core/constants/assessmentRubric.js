import { FUNCTION_ASSESSMENT_QUESTIONS } from './functionAssessments';

export const ASSESSMENT_SCORE_MAX = FUNCTION_ASSESSMENT_QUESTIONS.length * 2;
export const ASSESSMENT_RUBRIC_VERSION = 3;

export const FREE_FORM_CRITERIA = Object.freeze({
  domain: 'תחום ההגדרה',
  derivative: 'נגזרת',
  criticalPoints: 'ערכים חשודים לקיצון',
  extremaPoints: 'נקודות קיצון וסיווגן',
  verticalAsymptotes: 'אסימפטוטות אנכיות',
  horizontalAsymptote: 'אסימפטוטה אופקית',
  yAxisIntercept: 'חיתוך עם ציר y',
  xAxisIntercept: 'חיתוך עם ציר x',
  signBehavior: 'סימן הנגזרת ותחומי עלייה וירידה',
  graph: 'סקיצת הגרף',
});

export const ASSESSMENT_SCORE_ANCHORS = Object.freeze({
  0: 'אין תשובה, תשובה לא רלוונטית או טעות מהותית.',
  1: 'הבנה חלקית או דרך נכונה עם חוסר/טעות משמעותיים.',
  2: 'תשובה נכונה ושלמה בהתאם למאפיינים הנדרשים בסעיף.',
});

export const ASSESSMENT_RUBRIC_CRITERIA = Object.freeze({
  domain: 'כל ערכי x שאינם בתחום מזוהים.',
  derivative: 'הנגזרת נכונה או שקולה אלגברית.',
  criticalPoints: 'ערכי x החשודים מזוהים, תוך בדיקת שייכות לתחום ההגדרה.',
  extremaPoints: 'נקודות הקיצון והסיווג שלהן נכונים.',
  verticalAsymptotes: 'האסימפטוטות האנכיות מזוהות, ללא נקודות סליקות.',
  horizontalAsymptote: 'האסימפטוטה האופקית נקבעת לפי מבנה הפונקציה.',
  yAxisIntercept: 'החיתוך עם ציר y מחושב ונכתב כנקודה.',
  xAxisIntercept: 'החיתוך עם ציר x מחושב ונבדק מול תחום ההגדרה.',
  signBehavior: 'סימן הנגזרת ותחומי העלייה/ירידה עקביים.',
  graph: 'הסקיצה עקבית עם האסימפטוטות, החיתוכים והקיצון.',
});
