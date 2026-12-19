import { useState } from 'react';
import { conditions, reviewDimensions, judgments, reviewers } from '../../core/processEvidence';
import { background } from '../../core/studyCoding';
import { sameScoreGroups } from '../../services/ProcessMeasures';

function componentName(id) {
  if (!id) return '—';
  if (id === 'graph') return 'שרטוט';
  if (id === 'draft') return 'טיוטה';
  return id.replace('page_', 'דף ').replace('table_', 'טבלה ');
}

const seconds = ms => ms == null ? '—' : (ms / 1000).toFixed(3);
const time = iso => new Date(iso).toLocaleTimeString('he-IL', { hour12: false, fractionalSecondDigits: 3,
  hour: '2-digit', minute: '2-digit', second: '2-digit' });

export default function ActivitySummary({ process, expanded }) {
  const { activity: a, contexts } = process;
  const context = contexts.at(-1)?.fields;
  const [show, setShow] = useState(false);
  if (!a) return null;
  const stats = [
    ['עד פעולה ראשונה בשניות', seconds(a.first_action_ms)],
    ['עד עריכה ראשונה בשניות', seconds(a.first_edit_ms)],
    ['עד הגשה בשניות', seconds(a.elapsed_ms)],
    ['שינויי תוכן', a.edits], ['מעברים', a.transitions], ['חזרות', a.returns],
  ];
  return <div className="activity-summary">
    <dl>{stats.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value ?? '—'}</dd></div>)}</dl>
    {context && <p>{Object.entries(background).filter(([k]) => context[k]).map(([k, [label, options]]) =>
      label + ' · ' + options[context[k]]).join(' / ')}</p>}
    {a.first_component && <p>עריכה ראשונה ב{componentName(a.first_component)} · מספר הדפים שנוספו בבוחן {a.pages_created}</p>}
    {a.planning && <p>
      כלי החלוקה {a.planning.availability === 'from_start' ? 'היה זמין מתחילת הבוחן' : 'תועד בחלק מהבוחן'}
      {' · '}פתיחות {a.planning.openings} · דפים שנוסחה בהם כותרת בכלי {a.planning.titled_pages}
      {' · '}דפים עם תוצאת ביניים {a.planning.finding_pages} · הצמדות {a.planning.pins}
      <br /><small>הספירה כוללת דפים שנמחקו. יש לבדוק בשחזור מה התלמיד כתב ואיך השתמש בתוצאות.</small>
    </p>}
    {(a.interrupted || process.issues.length > 0) && <small>יש לבדוק את הרצף. מעברים וחזרות נספרים רק בתוך קטעים רציפים.</small>}
    {!!a.gaps.length && <details>
      <summary>פערים של {a.gap_threshold_ms / 1000} שניות ומעלה בין אירועים ({a.gaps.length})</summary>
      <small>הפער עשוי לכלול חשיבה, חישוב על נייר או יציאה מהחלון. הוא נכלל בזמן עד ההגשה.</small>
      {a.gaps.map(g => <p key={g.from}><bdi>{time(g.from)} – {time(g.to)}</bdi> · {seconds(g.duration_ms)} שניות</p>)}
    </details>}
    {expanded && !!a.steps.length && <details className="edit-history" onToggle={e => setShow(e.currentTarget.open)}>
      <summary>רצף העריכות לפי גרסה</summary>
      <small>גודל השינוי הוא ההפרש נטו במספר התווים או הקווים. אפשר להשוות את התוכן עצמו בשחזור.</small>
      {show && <div className="research-scroll"><table>
        <thead><tr><th>גרסה</th><th>אזור</th><th>מעבר</th><th>מההתחלה בשניות</th>
          <th>מהעריכה הקודמת בשניות</th><th>שינוי בתווים</th><th>שינוי בקווים</th></tr></thead>
        <tbody>{a.steps.map(s => <tr key={s.revision}><td>{s.revision}</td><td>{componentName(s.component)}</td>
          <td>{s.returned ? 'חזרה' : s.switched ? 'מעבר' : '—'}</td><td>{seconds(s.from_start_ms)}</td>
          <td>{seconds(s.since_previous_edit_ms)}</td><td><bdi>{s.character_delta ?? '—'}</bdi></td>
          <td><bdi>{s.stroke_delta ?? '—'}</bdi></td></tr>)}</tbody>
      </table></div>}
    </details>}
  </div>;
}

export function ScoreComparison({ sessions }) {
  const groups = sameScoreGroups(sessions);
  if (!groups.length) return null;
  return <details className="score-comparison">
    <summary>דרכי פתרון במפגשים עם אותו ציון</summary>
    <p>כל קבוצה שייכת לאותה משימה, מסלול וגרסת מחוון. מספר המקרה תואם לייצוא המקודד הנוכחי.
      ההערכה הראשונה של כל מעריך בכל תנאי מוצגת בנפרד. השוו רק תנאים זהים.</p>
    {groups.map(group => {
      const { scores: { preAssessment: score }, process: { task, activity } } = group[0].session;
      return <div key={group[0].number}>
        <h4><bdi>{score.total}/{score.maxScore}</bdi> · מחוון {score.rubricVersion} · <bdi>{task.expression}</bdi>
          {' · '}{task.variant === 'first-exam-only' ? 'בחינה בלבד' : 'בוחן מקדים'}
          {' · '}{!activity.planning ? 'ללא תיעוד כלי החלוקה' : activity.planning.availability === 'from_start'
            ? 'כלי החלוקה זמין מההתחלה' : 'תיעוד חלקי של כלי החלוקה'}</h4>
        <div className="research-scroll"><table><thead><tr><th>מקרה</th><th>עריכה ראשונה</th>
          <th>שינויים</th><th>מעברים</th><th>חזרות</th><th>שניות עד ההגשה</th><th>הערכות נפרדות</th>
        </tr></thead><tbody>{group.map(({ number, session }) => {
          const { process, issues } = session;
          const a = process.activity;
          const seen = new Set();
          return <tr key={number}><td>{number}{(issues.length || process.issues.length) ? ' · לבדיקה' : ''}</td>
            <td>{componentName(a.first_component)}</td><td>{a.edits}</td><td>{a.transitions}</td><td>{a.returns}</td>
            <td>{seconds(a.elapsed_ms)}</td><td>{process.reviews.map(r => {
              const key = JSON.stringify([r.reviewer, r.reviewerCode, r.condition, r.version]);
              if (r.version < 3 || !r.ratings || seen.has(key) ||
                  ['partial','missing'].includes(r.referenceStatus)) return null;
              seen.add(key);
              return <details key={key}><summary>{reviewers[r.reviewer]} · {conditions[r.condition]} · גרסה {r.version}</summary>
                {Object.entries(reviewDimensions(r.version)).map(([k, label]) => <p key={k}>{label} — {judgments[r.ratings[k]]}</p>)}
              </details>;
            })}</td></tr>;
        })}</tbody></table></div>
      </div>;
    })}
  </details>;
}
