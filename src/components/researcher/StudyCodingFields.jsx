import { useState } from 'react';
import { useLogActions } from '../../context/LogContext';
import {
  CONTEXT, background, validContext, links, linkStates, connectionCounts,
  correctionScopes, correctionSources,
} from '../../core/studyCoding';
import ActionButton from '../ui/ActionButton';

function Choice({ label, options, value, onChange, placeholder }) {
  return <label>{label}
    <select value={value || ''} onChange={e => onChange(e.target.value)}>
      {placeholder && <option value="">{placeholder}</option>}
      {Object.entries(options).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
    </select>
  </label>;
}

export function ContextPanel({ session, onSave }) {
  const { addLogAndSync } = useLogActions();
  const previous = session.process.contexts.at(-1);
  const [fields, setFields] = useState(previous?.fields || {});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const data = { version: 1, sessionId: session.session_id, fields };
  const changed = Object.keys(background).some(k => fields[k] !== previous?.fields[k]);
  function change(key, value) {
    const next = { ...fields, [key]: value };
    if (!value) delete next[key];
    setFields(next);
    setMessage('');
  }
  async function save() {
    setSaving(true);
    try {
      const entry = await addLogAndSync(CONTEXT, data);
      onSave({ ...data, eventId: entry.id, timestamp: entry.isoTime });
      setMessage('נתוני הרקע נשמרו.');
    } catch (err) {
      setMessage('שמירת נתוני הרקע נכשלה. ' + err.message);
    } finally {
      setSaving(false);
    }
  }
  return <details className="study-context">
    <summary>רקע קודם ומורכבות המשימה · רשות</summary>
    <p>מלאו רק מידע שכבר נאסף בהסכמה. בחרו מקור למידע על התלמיד והשאירו פרטים שאינם ידועים ריקים.
      כל שמירה מוסיפה גרסה. הסיכום מתייחס לגרסה האחרונה.</p>
    <fieldset disabled={saving}>
      {Object.entries(background).map(([key, [label, options]]) =>
        <Choice key={key} label={label} options={options} value={fields[key]} placeholder="לא תועד"
          onChange={v => change(key, v)} />)}
    </fieldset>
    <ActionButton tone="outline" data-button-id="report.context" disabled={saving || !changed || !validContext(data)}
      onClick={save}>שמירת נתוני רקע</ActionButton>
    {message && <p role="status">{message}</p>}
  </details>;
}

const emptyLinks = Object.fromEntries(Object.keys(links).map(k => [k, 'unknown']));
export function CodingFields({ hasTrace, connections, setConnections, correction, setCorrection, range }) {
  return <div className="study-coding">
    <label><input type="checkbox" checked={!!connections} onChange={e => setConnections(e.target.checked
      ? { states: emptyLinks, evidence: '' } : null)} />תיעוד קשרים מתמטיים</label>
    {connections && <>
      <small>סמנו רק מה שאפשר לבסס בראיות המוצגות. סדר הפעולות לבדו אינו מעיד על שימוש בתוצאה.</small>
      {Object.entries(links).map(([key, label]) =>
        <Choice key={key} label={label} options={linkStates} value={connections.states[key]}
          onChange={v => setConnections({ ...connections, states: { ...connections.states, [key]: v } })} />)}
      <label>בסיס לקידוד הקשרים
        <textarea rows={3} maxLength={4000} required value={connections.evidence}
          onChange={e => setConnections({ ...connections, evidence: e.target.value })} />
      </label>
    </>}
    {hasTrace && <label><input type="checkbox" checked={!!correction} onChange={e => setCorrection(e.target.checked
      ? { scope: '', source: 'unknown', evidence: '' } : null)} />תיעוד תיקון בקטע מסומן</label>}
    {correction && <>
      {!range && <small>סמנו את גרסת ההתחלה ועברו לגרסה מאוחרת יותר שבה נצפה התיקון.</small>}
      <Choice label="היקף התיקון" options={correctionScopes} placeholder="לבחירה" value={correction.scope}
        onChange={scope => setCorrection({ ...correction, scope })} />
      <Choice label="מקור התיקון" options={correctionSources} value={correction.source}
        onChange={source => setCorrection({ ...correction, source })} />
      <label>מה השתנה ומה מעיד על מקור התיקון?
        <textarea rows={3} required maxLength={4000} value={correction.evidence}
          onChange={e => setCorrection({ ...correction, evidence: e.target.value })} />
      </label>
    </>}
  </div>;
}

export function CodingSummary({ review }) {
  if (review.version !== 3) return null;
  const counts = connectionCounts(review);
  const { correction, connections } = review;
  return <>
    {review.account && <p>{review.account === 'think_aloud' ? 'תמלול חשיבה בקול' : 'ריאיון שחזור'}</p>}
    {counts && <div>
      <strong>קשרים שבהם נצפה שימוש · {counts.assessed ? <bdi>{counts.used}/{counts.assessed}</bdi> : 'אין די ראיות'}
        {' · '}קשרים שלא סווגו {counts.unknown}</strong>
      {Object.entries(links).map(([key, label]) => <p key={key}>{label} — {linkStates[connections.states[key]]}</p>)}
      <p>{connections.evidence}</p>
    </div>}
    {correction && <p>{correctionScopes[correction.scope]} · {correctionSources[correction.source]} · {correction.evidence}</p>}
  </>;
}
