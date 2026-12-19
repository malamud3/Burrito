import ProcessReviewPanel, { ProcessSummary, AgreementSummary } from './ProcessReviewPanel';
import ActivitySummary, { ScoreComparison } from './ActivitySummary';
import { ContextPanel } from './StudyCodingFields';
import { useEffect, useState } from 'react';
import { loadLogs } from '../../services/apiClient';
import { pilotRows } from '../../services/PilotReport';
import { dimensions } from '../../core/processEvidence';
import { buildResearchReport } from '../../services/ResearchReport';
import { downloadResearchReport } from '../../services/ExportService';
import ActionButton from '../ui/ActionButton';
import StatCard from './StatCard';

const screenNames = {
  '/login': 'כניסה',
  '/first-exam': 'כניסה לבחינה',
  '/first-exam/test': 'בחינה בלבד',
  '/pre-test': 'בוחן מקדים',
  '/transfer-test': 'בוחן העברה',
  '/complete': 'סיום',
};
const groupNames = {
  table: 'טבלה', operations: 'פעולות', notation: 'חקירה', expressions: 'תבניות', fraction: 'שבר',
  graph: 'שרטוט', box: 'תיבה', plan: 'חלוקה לחלקים', general: 'כללי',
};
const issueLabels = {
  missing_interactions: 'אין אירועי שהייה או לחיצות',
  missing_exit: 'כניסה ללא יציאה',
  missing_enter: 'יציאה ללא כניסה',
  inconsistent_time: 'אי התאמה בין השעונים או בסדר האירועים',
  overlap: 'חפיפה שנוכתה',
  duplicate_boundary: 'כניסה או יציאה כפולה',
  invalid_event: 'אירוע לא תקין',
  sequence_gap: 'אי רציפות בסדר האירועים',
};

function PilotSummary({ rows }) {
  const paired = rows.filter(row => row.status === 'paired');
  const count = status => rows.filter(row => row.status === status).length;
  return <section>
    <h3>פירוק הבעיה · <bdi>f(x)</bdi></h3>
    <p>מתוך {rows.length} עבודות, {paired.length} מאפשרות השוואה בין תוצר וניקוד לבין אותו מידע עם שחזור.</p>
    {paired.length < rows.length && <small>חסרה הערכה {count('missing_review')} · שחזור לא תקין {count('incomplete_trace')}
      {' · '}אותו מעריך {count('same_reviewer')} · ניקוד שונה {count('score_mismatch')}</small>}
    {!!paired.length && <>
      <div className="research-scroll"><table>
        <thead><tr><th>ממד</th><th>סיווג רק עם שחזור</th><th>סיווג רק מהתוצר</th><th>סיווג זהה</th>
          <th>סיווג שונה</th><th>אין די ראיות בשניהם</th></tr></thead>
        <tbody>{Object.entries(dimensions).map(([key, label]) =>
          <tr key={key}><td>{label}</td>{['possible_gain','only_product','same','changed','both_unknown'].map(result =>
            <td key={result}><bdi>{paired.filter(row => row[key + '_comparison'] === result).length}/{paired.length}</bdi></td>)}
          </tr>)}</tbody>
      </table></div>
      <small>נכללת ההערכה הראשונה של מורה או מקודד בכל תצוגה. סיווג רק עם שחזור דורש בדיקה ידנית שהראיה אכן חסרה בתוצר.</small>
    </>}
  </section>;
}

function SessionReport({ session, expanded }) {
  const { boxes, buttons, issues, pre_assessment_submitted, scores } = session;
  return (
    <section>
      <h3>קוד משתתף <bdi>{session.user_id}</bdi> · {pre_assessment_submitted ? 'הבוחן המקדים הוגש' : 'טרם הוגש בוחן מקדים'}</h3>
      <small dir="ltr">{session.session_id}</small>
      <ProcessSummary process={session.process} />
      <details>
        <summary>נתוני פעילות, זמני שהייה ולחיצות</summary>
        <p>שהייה בתיבות {(session.duration_ms / 1000).toFixed(3)} שניות · {session.clicks} לחיצות</p>
        <ActivitySummary process={session.process} expanded={expanded} />
        {session.focus_ms && <p>זמן מיקוד בשניות · תכנון {(session.focus_ms.plan / 1000).toFixed(3)}
          {' · '}מחברת {(session.focus_ms.notebook / 1000).toFixed(3)}
          {' · '}שרטוט {(session.focus_ms.graph / 1000).toFixed(3)}
          {session.focus_ms.unknown > 0 && <> · ללא סיווג {(session.focus_ms.unknown / 1000).toFixed(3)}</>}
        </p>}
      </details>
      {scores.preAssessment && <p>ציון ידני בבוחן המקדים <bdi>{scores.preAssessment.total}/{scores.preAssessment.maxScore}</bdi>
        {' · '}מחוון v{scores.preAssessment.rubricVersion}
        {scores.preAssessment.evidence?.graph === 'unobservable' && ' · השרטוט הוחרג בגלל מגבלת התצוגה הישנה'}
      </p>}
      {scores.transferAssessment && <p>ציון ידני בבוחן ההעברה {scores.transferAssessment.total}/{scores.transferAssessment.maxScore}</p>}
      {issues.length > 0 && (
        <details className="research-warning">
          <summary>{issues.length} ממצאים לבדיקת איכות הנתונים</summary>
          {issues.map((issue, index) => (
            <div key={index}>
              {issueLabels[issue.reason]} {issue.removed_ms ? `(${issue.removed_ms} מ״ש)` : ''}
              {' · '}<bdi>{issue.visit_id || issue.event_id}</bdi>
            </div>
          ))}
        </details>
      )}
      <details>
        <summary>פירוט תיבות וכפתורים</summary>
        <div className="research-scroll">
          <table>
            <thead><tr>
              <th>מסך</th><th>תיבה</th><th>כניסות</th><th>ביקורים מלאים</th>
              <th>שהייה (שניות)</th><th>לחיצות</th><th>יצירות</th><th>שינויי שם</th><th>קיפול ופתיחה</th>
            </tr></thead>
            <tbody>
              {boxes.map(row => (
                <tr key={JSON.stringify([row.screen, row.box_id])}>
                  <td>{screenNames[row.screen] || row.screen}</td>
                  <td>
                    <bdi>{row.box_title || 'כללי'}</bdi>{row.deleted > 0 && ' (נמחקה)'}
                    {row.box_type === 'custom' && <small dir="ltr">{row.box_id}</small>}
                  </td>
                  <td>{row.entries}</td><td>{row.completed_visits}</td>
                  <td>{(row.duration_ms / 1000).toFixed(3)}</td><td>{row.clicks}</td>
                  <td>{row.created}</td><td>{row.renamed}</td><td>{row.toggled}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {buttons.length > 0 && (
          <details>
            <summary>פירוט לחיצות לפי כפתור</summary>
            <div className="research-scroll">
              <table>
                <thead><tr><th>מסך</th><th>תיבה</th><th>קבוצה</th><th>כפתור</th><th>לחיצות</th></tr></thead>
                <tbody>
                  {buttons.map((button, index) => (
                    <tr key={index}>
                      <td>{screenNames[button.screen] || button.screen}</td>
                      <td><bdi>{button.box_title || 'כללי'}</bdi></td>
                      <td>{groupNames[button.button_group] || button.button_group}</td><td><bdi>{button.button_label}</bdi></td>
                      <td>{button.clicks}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
      </details>
    </section>
  );
}

export default function ResearchReportPanel() {
  const [report, setReport] = useState(null);
  const [selected, setSelected] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setReport(null);
    setError('');
    loadLogs(controller.signal)
      .then(logs => { if (!controller.signal.aborted) setReport(buildResearchReport(logs)); })
      .catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [refresh]);

  const sessions = report?.sessions.filter(s => !selected || s.session_id === selected) || [];
  const pilot = pilotRows(sessions);
  const total = field => sessions.reduce((sum, s) => sum + s[field], 0);
  function appendRecord(key, record) {
    setReport(current => ({ ...current, generated_at: new Date().toISOString(),
      sessions: current.sessions.map(s => s.session_id !== selected ? s : {
        ...s, process: { ...s.process, [key]: [...s.process[key], record] },
      }),
    }));
  }
  const download = table => downloadResearchReport({
    schema_version: report.schema_version,
    generated_at: report.generated_at,
    ...(selected ? {} : { untracked_sessions: report.untracked_sessions }),
    sessions,
  }, table);

  const printReport = () => {
    const closed = document.querySelectorAll('.research-report details:not([open])');
    closed.forEach(item => { item.open = true; });
    window.addEventListener('afterprint', () => {
      closed.forEach(item => { item.open = false; });
    }, { once: true });
    window.print();
  };

  return (
    <div className="research-report" dir="rtl" data-button-group="report">
      <div className="research-actions">
        <h2>דוח מחקר מסכם</h2>
        <ActionButton tone="outline" data-button-id="report.refresh" onClick={() => setRefresh(n => n + 1)}>
          רענון מהשרת
        </ActionButton>
      </div>
      {error && <p role="alert">טעינת הדוח נכשלה. {error}</p>}
      {!report && !error && <p role="status">מכין את הדוח…</p>}
      {!selected && report?.untracked_sessions > 0 && (
        <p className="research-warning">
          נמצאו {report.untracked_sessions} מפגשים ללא אירועי מחקר מתאימים. הם אינם נכללים בסיכום.
        </p>
      )}
      {report && !report.sessions.length && <p>אין עדיין אירועי תיבות או לחיצות של משתתפים.</p>}
      {report?.sessions.length > 0 && (
        <>
          <label>בחירת מפגש להצגה ולהורדה
            <select value={selected} onChange={event => setSelected(event.target.value)}>
              <option value="">כל המפגשים</option>
              {report.sessions.map(s => (
                <option key={s.session_id} value={s.session_id}>{s.user_id} · {s.session_id}</option>
              ))}
            </select>
          </label>
          {pilot.length > 0 && <PilotSummary rows={pilot} />}
          <details>
            <summary>סיכום פעילות ואיכות נתונים בכל המפגשים שנבחרו</summary>
            <div className="dashboard-grid">
              <StatCard label="מפגשים" value={sessions.length} />
              <StatCard label="שהייה בתיבות (שניות)" value={(total('duration_ms') / 1000).toFixed(3)} />
              <StatCard label="לחיצות" value={total('clicks')} />
              <StatCard label="ממצאים לבדיקה" value={sessions.reduce((n, s) => n + s.issues.length + s.process.issues.length, 0)} />
            </div>
            <p>
              נכון ל־{new Date(report.generated_at).toLocaleString('he-IL')}. הזמן כולל רק ביקורים עם כניסה ויציאה תקינות.
              זמן חופף נספר פעם אחת. שורות ״כללי״ כוללות לחיצות מחוץ לתיבות.
              מעברים וחזרות נספרים בין עריכות תוכן בדפים ובשרטוט. הקלדות רצופות מאוגדות.
              שינוי אינו בהכרח תיקון, ודף יכול לכלול כמה תתי־בעיות. מקף מציין נתון חסר.
            </p>
            {sessions.some(s => Object.keys(s.scores).length > 0) && (
              <p>ניקוד הנכונות הוזן ידנית. יש לבדוק את גרסת המחוון ואת הניקוד המרבי לפני השוואה.</p>
            )}
          </details>
          <div className="research-actions">
            {pilot.length > 0 && <ActionButton data-button-id="report.pilot" onClick={() => download('pilot')}>השוואת פירוק CSV</ActionButton>}
            <ActionButton tone="outline" data-button-id="report.print" onClick={printReport}>הדפסה / שמירה כ־PDF</ActionButton>
          </div>
          <details>
            <summary>ייצוא מפורט לניתוח נוסף</summary>
            <div className="research-actions">
              <ActionButton tone="outline" data-button-id="report.json" onClick={() => download('json')}>דוח מלא JSON</ActionButton>
              <ActionButton tone="outline" data-button-id="report.boxes" onClick={() => download('boxes')}>סיכום תיבות CSV</ActionButton>
              <ActionButton tone="outline" data-button-id="report.buttons" disabled={!total('clicks')} onClick={() => download('buttons')}>סיכום לחיצות CSV</ActionButton>
              <ActionButton tone="outline" data-button-id="report.coded" onClick={() => download('coded')}>הערכות מקודדות CSV</ActionButton>
              <ActionButton tone="outline" data-button-id="report.steps" disabled={!sessions.some(s => s.process.activity.steps.length)}
                onClick={() => download('steps')}>רצף עריכות מקודד CSV</ActionButton>
              <ActionButton tone="outline" data-button-id="report.events" onClick={() => download('events')}>כל האירועים CSV</ActionButton>
            </div>
            <small>קובץ JSON מלא עשוי לכלול גם טקסט שנמחק והערות. להצלבת המקרים הורידו את הקבצים מאותה בחירה ולפני רענון.</small>
          </details>
          {selected && sessions.length === 1
            ? <div key={selected}>
                <ProcessReviewPanel session={sessions[0]} onSave={review => appendRecord('reviews', review)} />
                {sessions[0].process.submission &&
                  <ContextPanel session={sessions[0]} onSave={context => appendRecord('contexts', context)} />}
              </div>
            : <p>בחרו מפגש יחיד כדי לשחזר את העבודה ולתעד הערכה.</p>}
          <AgreementSummary sessions={sessions} />
          <ScoreComparison sessions={sessions} />
          {sessions.map(s => <SessionReport key={s.session_id} session={s} expanded={!!selected} />)}
        </>
      )}
    </div>
  );
}
