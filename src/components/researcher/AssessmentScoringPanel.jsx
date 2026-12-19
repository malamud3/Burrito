import SubmittedPage from './SubmittedPage';
import { graphScale } from '../../core/constants/graphWindow';
import { useEffect, useMemo, useState } from 'react';
import { FUNCTION_ASSESSMENT_QUESTIONS, PRE_ASSESSMENT_FUNCTION } from '../../core/constants/functionAssessments';
import {
  ASSESSMENT_RUBRIC_VERSION,
  ASSESSMENT_RUBRIC_CRITERIA,
  ASSESSMENT_SCORE_ANCHORS,
  ASSESSMENT_SCORE_MAX,
  FREE_FORM_CRITERIA,
} from '../../core/constants/assessmentRubric';
import { LogActionType } from '../../core/types/enums';
import { calculateAssessmentScore, getAssessmentScoringRecords } from '../../services/AssessmentScoringService';
import { useLogActions } from '../../context/LogContext';
import { useNotification } from '../../context/NotificationContext';
import { apiRequest } from '../../services/apiClient';
import FunctionGraph from '../math/FunctionGraph';

const blankScores = () => Object.fromEntries(
  FUNCTION_ASSESSMENT_QUESTIONS.map(({ key }) => [key, '']),
);

export default function AssessmentScoringPanel({ logs }) {
  const { addLogAndSync } = useLogActions();
  const { show } = useNotification();
  const records = useMemo(() => getAssessmentScoringRecords(logs), [logs]);
  const [selectedId, setSelectedId] = useState('');
  const selected = records.find((record) => record.id === selectedId) || records[0] || null;
  const [draftScores, setDraftScores] = useState(blankScores);
  const [answerKeys, setAnswerKeys] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest('/researcher/answer-keys')
      .then(({ answerKeys: loadedAnswerKeys }) => {
        if (active) setAnswerKeys(loadedAnswerKeys);
      })
      .catch((error) => {
        if (active) {
          show(`לא ניתן לטעון את מפתח התשובות מהשרת: ${error.message}`, '⚠️', 6000);
        }
      });
    return () => {
      active = false;
    };
  }, [show]);

  useEffect(() => {
    if (!selected) {
      setSelectedId('');
      setDraftScores(blankScores());
      return;
    }
    setSelectedId(selected.id);
    setDraftScores(
      selected.scoredAt
        ? Object.fromEntries(
          Object.entries(selected.scores).map(([key, score]) => [
            key,
            selected.evidence?.[key] || (score === '' ? '' : String(score)),
          ]),
        )
        : blankScores(),
    );
  }, [selected?.id, selected?.scoredAt]);

  const free = selected?.isFreeFormDraft && selected.assessmentType === 'preAssessment';
  const rubric = free ? ASSESSMENT_RUBRIC_VERSION : 2;
  const legacyGraph = free && graphScale(selected.graph?.viewport).legacy;
  const answerKey = selected?.assessmentType === 'preAssessment' && selected.functionExpression !== PRE_ASSESSMENT_FUNCTION.expression
    ? answerKeys?.legacyPreAssessment : answerKeys?.[selected?.assessmentType];
  const maxScore = ASSESSMENT_SCORE_MAX - (draftScores.graph === 'unobservable' ? 2 : 0);
  const complete = FUNCTION_ASSESSMENT_QUESTIONS.every(
    ({ key }) => draftScores[key] !== '',
  );
  const scores = Object.fromEntries(Object.entries(draftScores).map(([key, score]) => [
    key, score === 'missing' ? 0 : ['', 'unobservable'].includes(score) ? null : Number(score),
  ]));
  const total = calculateAssessmentScore(scores);

  const handleSelect = (event) => {
    setSelectedId(event.target.value);
  };

  const handleScoreChange = (key, value) => {
    setDraftScores((current) => ({ ...current, [key]: value }));
  };

  const handleSave = async () => {
    if (!selected || !complete || isSaving) return;
    setIsSaving(true);
    try {
      await addLogAndSync(LogActionType.ASSESSMENT_SCORE, {
        sessionId: selected.sessionId,
        assessmentType: selected.assessmentType,
        rubricVersion: rubric,
        evidence: Object.fromEntries(Object.entries(draftScores)
          .filter(([, value]) => ['missing','unobservable'].includes(value))),
        scores,
        total,
        maxScore,
      });
      show('הניקוד נשמר בשרת.', '✅');
    } catch (error) {
      show(`לא ניתן לשמור את הניקוד בשרת: ${error.message}`, '⚠️', 6000);
    } finally {
      setIsSaving(false);
    }
  };

  if (!records.length) {
    return <p>לא נמצאו בוחנים שהוגשו לניקוד במסד הנתונים.</p>;
  }

  return (
    <section className="assessment-scoring" aria-label="ניקוד בוחנים">
      <h2>ניקוד בוחנים — מחוון אחיד</h2>
      <p>
        זהו ניקוד ידני של עשרה סעיפים, 0–2 נקודות לכל סעיף (עד 20). קוד המשתתף
        והמסלול אינם מוצגים. נתוני הבוחן והניקוד נשמרים בשרת.
      </p>
      <ul className="assessment-rubric-anchors">
        {Object.entries(ASSESSMENT_SCORE_ANCHORS).map(([score, description]) => (
          <li key={score}><strong>{score}:</strong> {description}</li>
        ))}
      </ul>

      <div className="field">
        <label htmlFor="assessment-to-score">בחירת בוחן לפי מזהה סשן</label>
        <select id="assessment-to-score" value={selected?.id || ''} onChange={handleSelect}>
          {records.map((record) => (
            <option key={record.id} value={record.id}>
              {record.assessmentLabel} · {record.sessionId}
              {record.total === null ? ' · טרם נוקד' : ` · ציון ${record.total}/${record.maxScore}`}
            </option>
          ))}
        </select>
      </div>

      {selected && (
        <>
          <div className="assessment-scoring-meta">
            <span>{selected.assessmentLabel}</span>
            <span>מזהה סשן: {selected.sessionId}</span>
            <span>
              הוגש: {new Intl.DateTimeFormat('he-IL', {
                dateStyle: 'short',
                timeStyle: 'short',
              }).format(new Date(selected.submittedAt))}
            </span>
            {selected.functionExpression && (
              <span dir="ltr">הפונקציה: {selected.functionExpression}</span>
            )}
          </div>

          {selected.isFreeFormDraft && (
            <section className="assessment-student-submission" aria-label="עבודת התלמיד שהוגשה">
              <h3>טיוטת הפתרון של התלמיד</h3>
              {free && <p>מחוון תוצר v3. קבלו ראיות מכל דף, טבלה או שרטוט, בכל סדר ובכל דרך שקולה.
                סמנו בנפרד סעיף שהושמט. ניקוד זה מתייחס לתוצר המתמטי בלבד.</p>}
              {legacyGraph && <p className="research-warning">חלון השרטוט הישן הגביל את הצגת הענפים.
                אם הדבר מונע הערכה, אפשר להוציא את סעיף השרטוט ממניין הנקודות.</p>}
              {selected.workspace?.boxes?.length ? (
                <div className="assessment-submission-boxes">
                  {selected.workspace.boxes
                    .filter((box) => box.text?.trim())
                    .map((box) => (
                      <article key={box.id} className="assessment-submission-box">
                        <h4>{box.name?.trim() || box.label}</h4>
                        <SubmittedPage box={box} />
                      </article>
                    ))}
                </div>
              ) : (
                <blockquote>{selected.draft || 'לא נכתבה טיוטה.'}</blockquote>
              )}

              <h3>שרטוט הפונקציה של התלמיד</h3>
              {selected.graph?.graphStrokes?.length ? (
                <FunctionGraph work={selected.graph} readOnly />
              ) : (
                <p>התלמיד לא שרטט קווים על מערכת הצירים.</p>
              )}
            </section>
          )}

          {FUNCTION_ASSESSMENT_QUESTIONS.map(({ key, label }) => (
            <div className="assessment-score-row" key={key}>
              <div>
                <h3>{free ? FREE_FORM_CRITERIA[key] : label}</h3>
                <p>{ASSESSMENT_RUBRIC_CRITERIA[key]}</p>
                {(!selected.isFreeFormDraft || selected.answers[key]) && (
                  <blockquote>{selected.answers[key] || 'לא נמסרה תשובה.'}</blockquote>
                )}
                {answerKey?.[key] && (
                  <details className="assessment-answer-key">
                    <summary>מפתח תשובה ומדיניות ניקוד</summary>
                    <p><strong>תשובה צפויה:</strong> {answerKey[key].expected}</p>
                    <p><strong>2 נקודות:</strong> {answerKey[key].fullCredit}</p>
                    <p><strong>1 נקודה:</strong> {answerKey[key].partialCredit}</p>
                  </details>
                )}
              </div>
              <label>
                ציון
                <select
                  aria-label={`ציון ${free ? FREE_FORM_CRITERIA[key] : label}`}
                  value={draftScores[key]}
                  onChange={(event) => handleScoreChange(key, event.target.value)}
                >
                  <option value="">לבחירה</option>
                  {free && <option value="missing">לא הוצג (0)</option>}
                  {legacyGraph && key === 'graph' && <option value="unobservable">לא ניתן להעריך בחלון הישן</option>}
                  <option value="0">0</option>
                  <option value="1">1</option>
                  <option value="2">2</option>
                </select>
              </label>
            </div>
          ))}

          <div className="assessment-scoring-footer">
            <strong>סך הכול {total}/{maxScore}</strong>
            <button
              className="btn btn-primary"
              data-button-id="score.save"
              onClick={handleSave}
              disabled={!complete || isSaving}
            >
              {isSaving ? 'שומר...' : 'שמירת ניקוד'}
            </button>
            {selected.scoredAt && (
              <span>
                ניקוד קודם לפי מחוון v{selected.rubricVersion}. הניקוד החדש יישמר לפי גרסה v{rubric}.
              </span>
            )}
          </div>
        </>
      )}
    </section>
  );
}
