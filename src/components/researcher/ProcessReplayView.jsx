import { useEffect, useState } from 'react';
import FunctionGraph from '../math/FunctionGraph';
import SubmittedPage from './SubmittedPage';

const labels = {
  start: 'תחילת התיעוד', resume: 'חזרה לבוחן', write: 'כתיבה', erase: 'מחיקת תווים',
  revise: 'שינוי ביטוי', line: 'שינוי שורות', fraction: 'הוספת שבר', remove_fraction: 'הסרת שבר',
  undo: 'ביטול פעולה', redo: 'שחזור פעולה', table: 'יצירת טבלה', resize: 'שינוי ממדי טבלה',
  select: 'בחירת דף', create: 'יצירת דף', rename: 'שינוי שם', collapse: 'קיפול דף',
  expand: 'פתיחת דף', delete: 'מחיקת דף', stroke: 'הוספת קו', remove_stroke: 'הסרת קווים',
  graph_setting: 'שינוי כלי שרטוט', submit: 'מצב בעת ניסיון הגשה',
  graph_zoom: 'שינוי קנה מידה', graph_pan: 'הזזת התצוגה',
  graph_point: 'סימון נקודה', graph_segment: 'חיבור שתי נקודות לקטע',
  plan_part: 'הוספת חלק בתכנון', plan_title: 'עריכת כותרת בתכנון', finding: 'עריכת תוצאת ביניים',
  pin: 'הצמדת תוצאה', unpin: 'הסרת הצמדה',
};
const sources = { direct: 'הקלדה', paste: 'הדבקה', shortcut: 'קיצור מקלדת',
  screen: 'כפתור', graph: 'לוח השרטוט', pointer: 'בחירה' };

export function WorkView({ frame }) {
  const [large, setLarge] = useState(false);
  const { boxes, graph, revision, selectedBoxId } = frame;
  const active = revision?.boxId === 'graph' || boxes.some(box => box.id === revision?.boxId)
    ? revision?.boxId : selectedBoxId;
  // Give both reviewers the same final written evidence. Grading uses its own view.
  const pages = revision ? boxes : boxes.filter(b => b.text?.trim() || b.name?.trim() || b.finding?.trim());
  return <div className={`work-view${large ? ' expanded-graph' : ''}`}>
    <div>
      {pages.map((box, i) => <article key={box.id || i} className={revision && box.id === active ? 'current-work' : ''}>
        <strong><bdi>{box.name?.trim() || (box.tableColumns ? 'טבלה' : box.label)}</bdi></strong>
        {box.finding?.trim() && <p className="work-finding">תוצאת ביניים{box.pinned ? ' מוצמדת' : ''} · <bdi>{box.finding}</bdi></p>}
        {revision && box.collapsed ? ' · מקופל' : <SubmittedPage box={box} highlight={revision?.segmentId} />}
      </article>)}
      {!pages.length && <p>אין כתיבה להצגה</p>}
    </div>
    <article className={active === 'graph' ? 'current-work' : ''}>
      {graph && Array.isArray(graph.graphStrokes) && (revision || graph.graphStrokes.length)
        ? <>
            <FunctionGraph readOnly work={graph} replayView={Boolean(revision)} />
            <button type="button" aria-pressed={large} onClick={() => setLarge(!large)}>
              {large ? 'חזרה לתצוגה משותפת' : 'הגדלת השרטוט'}
            </button>
          </> : <p>לא הוגש שרטוט</p>}
    </article>
  </div>;
}

export default function ProcessReplayView({ frames, position, move, interview, playing, setPlaying }) {
  const [compare, setCompare] = useState(false);
  const frame = frames[position];
  const prev = frames[position - 1];
  const r = frame.revision;
  const last = position === frames.length - 1;
  useEffect(() => {
    if (!playing) return;
    if (last) { setPlaying(false); return; }
    const timer = setTimeout(() => move(position + 1), 1250);
    return () => clearTimeout(timer);
  }, [playing, position, move, last, setPlaying]);

  const go = index => { setPlaying(false); move(index); };
  const adjacent = prev?.revision.revisionId === r.previousId && prev?.revision.index === r.index - 1;
  return <div className="process-replay">
    <div className="replay-tools">
      <button type="button" disabled={!position} onClick={() => go(position - 1)}>הקודם</button>
      <button type="button" onClick={() => {
        if (last) move(0);
        setPlaying(!playing);
      }}>{playing ? 'עצירה' : 'ניגון'}</button>
      <button type="button" disabled={last} onClick={() => go(position + 1)}>הבא</button>
      <input type="range" min={0} max={frames.length - 1} value={position} aria-label="מיקום בשחזור"
        onChange={e => go(Number(e.target.value))} />
      <span>גרסה {r.index} מתוך {frames.at(-1).revision.index}</span>
      <label><input type="checkbox" checked={compare} disabled={!adjacent}
        onChange={e => setCompare(e.target.checked)} /> השוואה לקודמת</label>
    </div>
    {(!adjacent && r.index > 1) && <p className="research-warning">יש פער בתיעוד לפני גרסה זו.</p>}
    {!interview && <p>{Object.hasOwn(labels, r.kind) ? labels[r.kind] : 'פעולה'}
      {Object.hasOwn(sources, r.source) && ' · ' + sources[r.source]} · <bdi>{r.timestamp}</bdi></p>}
    <WorkView frame={frame} />
    {compare && adjacent && <><h4>גרסה {prev.revision.index} לפני השינוי</h4><WorkView frame={prev} /></>}
  </div>;
}
