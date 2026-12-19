import { useEffect, useMemo, useRef, useState } from 'react';
import { useLogActions } from '../../context/LogContext';
import { conditions, dimensions, judgments, reviewers, REVIEW, reviewDimensions, validReview } from '../../core/processEvidence';
import { CodingFields, CodingSummary } from './StudyCodingFields';
import { agreement, replay, referenceStatus } from '../../services/ProcessReplay';
import { alignedAccounts, correctionDuration } from '../../services/ProcessMeasures';
import ProcessReplayView, { WorkView } from './ProcessReplayView';
import ActionButton from '../ui/ActionButton';

const issueLabels = {
  invalid_context: 'נתוני רקע לא תקינים',
  invalid_revision: 'גרסה פגומה', revision_gap: 'חוליה חסרה ברצף',
  revision_conflict: 'גרסאות מתנגשות', submission_mismatch: 'אי התאמה להגשה או גרסת הגשה חסרה',
  invalid_review: 'רשומת הערכה פגומה', missing_reference: 'הפניה לגרסה שאינה זמינה',
  state_changed: 'שינוי במצב העבודה בין שמירה לטעינה או להגשה', after_submission: 'נמצאו שינויים אחרי ההגשה',
};

function options(choices) {
  return Object.entries(choices).map(([key, label]) => <option value={key} key={key}>{label}</option>);
}

function ReviewDialog({ session, reviewer, condition, close, onSave }) {
  const dialog = useRef(null);
  const { addLogAndSync } = useLogActions();
  const [position, move] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [start, setStart] = useState(null);
  const [notes, setNotes] = useState('');
  const [evidence, setEvidence] = useState({});
  const [alternative, setAlternative] = useState('');
  const [reviewerCode, setReviewerCode] = useState('');
  const [connections, setConnections] = useState(null);
  const [correction, setCorrection] = useState(null);
  const [account, setAccount] = useState('recall');
  const [ratings, setRatings] = useState(() => Object.fromEntries(Object.keys(dimensions).map(k => [k, ''])));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const { process, scores } = session;
  const hasTrace = condition === 'trace' || condition === 'process';
  const hasProduct = ['work','product','process'].includes(condition);
  const frames = useMemo(() => hasTrace ? replay(process.revisions).frames : [], [process, hasTrace]);
  const interview = reviewer === 'student';
  const score = scores.preAssessment;
  const showScore = ['score', 'product', 'process'].includes(condition);
  const data = {
    sessionId: session.session_id, version: 3, condition, reviewer, reviewerCode: reviewerCode.trim(),
    ...(hasProduct ? { presentationVersion: 2 } : {}),
    ...(interview ? { account } : { connections, correction }),
    evidence: interview ? null : Object.fromEntries(Object.keys(dimensions)
      .filter(k => ratings[k] && ratings[k] !== 'unknown').map(k => [k, evidence[k]?.trim() || ''])),
    notes: notes.trim(), alternative: alternative.trim(), ratings: interview ? null : ratings,
    revisionId: frames[position]?.revision.revisionId || '',
    startRevisionId: start == null ? null : frames[start].revision.revisionId,
    scoreVersion: showScore ? score.scoredAt : null,
    displayedScore: showScore ? { total: score.total, maximum: score.maxScore } : null,
  };
  const status = referenceStatus(data, frames, process.issues);
  useEffect(() => {
    const node = dialog.current;
    if (node.showModal) node.showModal();
    else node.setAttribute('open', '');
    return () => node.close?.();
  }, []);

  async function save() {
    if (saving || !validReview(data)) return;
    setSaving(true);
    try {
      const entry = await addLogAndSync(REVIEW, data);
      onSave({ ...data, referenceStatus: status, timestamp: entry.isoTime, eventId: entry.id });
      close();
    } catch (err) {
      setError('שמירת ההערכה נכשלה. ' + err.message);
      setSaving(false);
    }
  }

  return <dialog ref={dialog} dir="rtl" className="review-dialog" aria-label="עיון בראיות"
    onCancel={e => { e.preventDefault(); if (!saving) close(); }}>
    <div className="research-actions">
      <h2>{reviewer ? reviewers[reviewer] : 'שחזור העבודה'}</h2>
      {!interview && <span>{conditions[condition]}</span>}
      <button type="button" onClick={close} disabled={saving}>סגירה</button>
    </div>
    <div className={reviewer ? 'review-split' : ''}>
      <div className="review-evidence">
        {showScore && <h3>ניקוד מתמטי <bdi>{score.total}/{score.maxScore}</bdi></h3>}
        {hasProduct && <details open>
          <summary>העבודה שהוגשה</summary>
          <small>כולל כותרות ותוצאות ביניים כפי שנשמרו בהגשה. הניקוד המתמטי נפרד.</small>
          <WorkView frame={process.submission} />
        </details>}
        {hasTrace && process.issues.length > 0 && <p className="research-warning">יש ממצאים לבדיקת שלמות השחזור.</p>}
        {hasTrace && <ProcessReplayView frames={frames} position={position} move={move} interview={interview}
          playing={playing} setPlaying={setPlaying} />}
        {hasTrace && reviewer && <div className="research-actions">
          <button type="button" onClick={() => { setPlaying(false); setStart(start === null ? position : null); }}>
            {start === null ? 'סימון תחילת קטע' : 'ביטול סימון'}
          </button>
          {start != null && <span>מגרסה {frames[start].revision.index} עד לגרסה המוצגת</span>}
          {start != null && start > position && <span role="alert">יש לעבור לגרסה שאחרי תחילת הקטע.</span>}
          {status === 'partial' && <span role="alert">רצף חלקי. התיעוד יישמר ויוחרג מחישוב ההסכמה.</span>}
        </div>}
      </div>
      {reviewer && <div className="review-fields" onFocus={() => setPlaying(false)}>
        <div className="review-scroll">
          <label>קוד המעריך או המראיין
            <input maxLength={40} autoComplete="off" value={reviewerCode} onChange={e => setReviewerCode(e.target.value)} />
          </label>
          {interview
            ? <>
              <label className="account-type"><input type="checkbox" checked={account === 'think_aloud'}
                onChange={e => setAccount(e.target.checked ? 'think_aloud' : 'recall')} />תמלול חשיבה בקול בזמן העבודה</label>
              {account === 'recall' && <p>מה ניסית לברר כאן? על מה הסתמכת? מה גרם לך לעבור מכאן? אפשר גם לומר שלא זוכרים.</p>}
            </>
            : Object.entries(dimensions).map(([key, label]) => <div key={key}>
              <label>{label}
              <select required value={ratings[key]} onChange={e => setRatings({ ...ratings, [key]: e.target.value })}>
                <option value="">לבחירה</option>
                {options(judgments)}
              </select>
              </label>
              {ratings[key] && ratings[key] !== 'unknown' && <label>בסיס לדירוג — {label}
                <textarea required rows={2} maxLength={4000} value={evidence[key] || ''}
                  onChange={e => setEvidence({ ...evidence, [key]: e.target.value })} />
              </label>}
            </div>)}
          {!interview && condition !== 'score' && <CodingFields {...{ hasTrace, connections, setConnections, correction, setCorrection }}
            range={start != null && start < position} />}
          <label>{interview ? 'דברי התלמיד' : Object.values(ratings).every(v => v === 'unknown') ? 'מדוע אין די ראיות לסיווג?' : 'הערות נוספות (רשות)'}
            <textarea rows={4} maxLength={4000} value={notes} onChange={e => setNotes(e.target.value)} />
          </label>
          {!interview && <label>הסבר חלופי או מגבלה
            <textarea rows={2} maxLength={4000} value={alternative} onChange={e => setAlternative(e.target.value)} />
          </label>}
          <small>יש להימנע מפרטים מזהים. {hasTrace && `ההערה תיקשר לגרסה המוצגת (${frames[position].revision.index}).`}</small>
        </div>
        {error && <p role="alert">{error}</p>}
        <ActionButton onClick={save} disabled={saving || (start != null && start > position) || !validReview(data)}>שמירת תיעוד</ActionButton>
      </div>}
    </div>
  </dialog>;
}

export function ProcessSummary({ process }) {
  const { issues, submission, revisions, recovered, matches } = process;
  if (!revisions.length && !issues.length && !submission) return null;
  const accounts = alignedAccounts(process);
  return <>
    <p>{revisions.length ? `שוחזרו ${recovered} מתוך ${revisions.length} גרסאות` : 'אין גרסאות לשחזור'}
      {matches && ' · גרסת ההגשה תואמת לתוצר שנשמר'}
      {submission && ` · ${submission.boxes.some(b => b.text?.trim()) ? 'הוגשה כתיבה' : 'אין כתיבה במחברת'} · ${submission.graph?.graphStrokes?.length ? 'הוגש שרטוט' : 'אין שרטוט'}`}
    </p>
    {!!issues.length && <details className="research-warning">
      <summary>{issues.length} ממצאים בתיעוד הגרסאות וההערכות</summary>
      {issues.map((issue, i) => <div key={i}>{issueLabels[issue.reason]} {issue.index && `· גרסה ${issue.index}`}</div>)}
    </details>}
    {!!accounts.length && <details className="review-results">
      <summary>הצלבת דברי תלמיד והערכות לפי קטע</summary>
      <small>מוצגות הפניות שלמות לגרסאות חופפות. יש לבדוק בנפרד אם הפרשנויות מסכימות או סותרות זו את זו.</small>
      {accounts.map(({ review, number, from, to, related }) => <article key={review.eventId}>
        <strong>תיעוד {number} · גרסאות <bdi>{from}–{to}</bdi></strong>
        <p>{review.notes}</p>
        {!related.length && <small>אין הערכה חופפת עם רצף מלא.</small>}
        {related.map(item => <div key={item.review.eventId}>
          <strong>הערכה {item.number} · {reviewers[item.review.reviewer]} · {conditions[item.review.condition]}</strong>
          <p>{item.review.notes || item.review.evidence?.dependencies || item.review.connections?.evidence}</p>
          {item.review.alternative && <p>הסבר חלופי · {item.review.alternative}</p>}
        </div>)}
      </article>)}
    </details>}
    {!!process.reviews.length && <details className="review-results">
      <summary>עיון בהערכות שנשמרו ({process.reviews.length})</summary>
      {process.reviews.map((review, i) => <article key={review.eventId}>
        <strong>{i + 1} · {reviewers[review.reviewer]} · {review.reviewerCode} · {conditions[review.condition]}</strong>
        {review.startRevisionId && <span> · מגרסה {revisions.find(r => r.revisionId === review.startRevisionId)?.index ?? 'חסרה'} עד</span>}
        {review.revisionId && <span> · גרסה {revisions.find(r => r.revisionId === review.revisionId)?.index ?? 'חסרה'}</span>}
        {review.referenceStatus === 'partial' && <p className="research-warning">רצף חלקי · הוחרג מחישוב ההסכמה</p>}
        {review.ratings && Object.entries(reviewDimensions(review.version)).map(([k, label]) => <p key={k}>
          {label} — {judgments[review.ratings[k]]}
          {review.version >= 2 && review.ratings[k] !== 'unknown' && ' · ' + review.evidence[k]}
        </p>)}
        <CodingSummary review={review} />
        {correctionDuration(process, review) != null &&
          <p>משך הקטע שסומן לתיקון · {(correctionDuration(process, review) / 1000).toFixed(3)} שניות</p>}
        <p>{review.notes}</p>
        {review.alternative && <p>הסבר חלופי או מגבלה — {review.alternative}</p>}
      </article>)}
    </details>}
  </>;
}

export function AgreementSummary({ sessions }) {
  const comparisons = [3, 2, 1].flatMap(version => Object.keys(conditions)
    .map(key => ({ key, version, rows: agreement(sessions, key, version) })))
    .filter(group => group.rows[0].pairs || group.rows[0].excluded);
  if (!comparisons.length) return null;
  return <details>
    <summary>הסכמה בין שני מקודדים לפי תנאי וממד</summary>
    <p>משווים את ההערכה הראשונה מכל מקודד בקודים שונים ובאותו מחוון. הסכמה על זמינות כוללת גם זוגות שבהם שניהם מצאו שאין די ראיות. הסכמה בדירוג מחושבת רק כששניהם סיווגו.</p>
    <div className="research-scroll"><table><thead><tr><th>תנאי</th><th>ממד</th><th>הסכמה על זמינות</th><th>הסכמה בדירוג</th><th>רק אחד סיווג</th><th>שניהם נמנעו</th><th>הוחרגו</th></tr></thead>
      <tbody>{comparisons.map(group => group.rows.map(r => <tr key={group.key + group.version + r.key}>
        <td>{conditions[group.key]} · גרסה {group.version}</td><td>{reviewDimensions(group.version)[r.key]}</td>
        <td>{r.pairs ? <bdi>{r.availabilityEqual}/{r.pairs}</bdi> : '—'}</td>
        <td>{r.known ? <bdi>{r.equal}/{r.known}</bdi> : '—'}</td>
        <td>{r.oneUnknown}</td><td>{r.bothUnknown}</td><td>{r.excluded}</td>
      </tr>))}</tbody>
    </table></div>
  </details>;
}

export default function ProcessReviewPanel({ session, onSave }) {
  const [reviewer, setReviewer] = useState(session.process.recovered ? 'student' : 'teacher');
  const [condition, setCondition] = useState('trace');
  const [view, setView] = useState(null);
  const [saved, setSaved] = useState(false);
  const { process, scores } = session;
  const canReplay = !!process.recovered;
  const canRate = !!scores.preAssessment && !!process.submission;
  const hasProduct = !!process.submission?.boxes.length || !!process.submission?.graph?.graphStrokes?.length;
  if (!canReplay && !canRate && !hasProduct) return null;
  const choices = Object.fromEntries(Object.entries(conditions).filter(([key]) => {
    if (key === 'trace') return canReplay;
    if (reviewer === 'student') return false;
    if (key === 'work') return hasProduct;
    return canRate && (key === 'score' || (hasProduct && (key === 'product' || canReplay)));
  }));
  const selected = Object.hasOwn(choices, condition) ? condition : Object.keys(choices)[0];
  function open(settings) { setSaved(false); setView(settings); }
  return <section className="process-panel">
    <div className="research-actions">
      <h2>תהליך הפתרון</h2>
      {canReplay && <ActionButton onClick={() => open({ condition: 'trace' })}>שחזור העבודה</ActionButton>}
    </div>
    {process.submission && <>
      <p>התיעוד מיועד לעיון אחרי ההגשה. שמרו כל הערכה בנפרד לפני השוואת הפרשנויות.</p>
      <div className="research-actions">
        <label>מקור ההערכה
          <select value={reviewer} onChange={e => setReviewer(e.target.value)}>{options(reviewers)}</select>
        </label>
        <label>מידע שיוצג
          <select disabled={!selected} value={selected || ''} onChange={e => setCondition(e.target.value)}>
            {options(choices)}
          </select>
        </label>
        <ActionButton tone="outline" disabled={!selected}
          onClick={() => open({ reviewer, condition: selected })}>פתיחת תיעוד</ActionButton>
      </div>
      {!canRate && <small>תנאים הכוללים ציון יהיו זמינים לאחר הניקוד הידני ורענון הדוח.</small>}
      {!canReplay && <small>אין גרסאות זמינות לריאיון באמצעות שחזור.</small>}
    </>}
    {saved && <p role="status">התיעוד נשמר.</p>}
    {view && <ReviewDialog {...view} session={session} close={() => setView(null)}
      onSave={review => { onSave(review); setSaved(true); }} />}
  </section>;
}
