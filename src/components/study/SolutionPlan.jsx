import { FINDING_LIMIT } from '../../core/processEvidence';
import { notebookBox } from '../../services/researchTracker';

function pageTitle(box) {
  return box.name.trim() || (box.tableColumns ? 'טבלה' : box.label);
}

function PinButton({ box, onPin }) {
  const label = box.pinned ? 'הסרת הצמדה' : 'הצמדת תוצאה';
  return <button type="button" className="plan-pin" title={label}
    aria-label={label + ' · ' + pageTitle(box)}
    data-button-group="plan" data-button-id="plan.pin" data-button-label={label}
    data-next-value={JSON.stringify(!box.pinned)} disabled={!box.finding?.trim()}
    onClick={() => onPin(box)}>
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"
      fill={box.pinned ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8"
      strokeLinejoin="round" strokeLinecap="round">
      <path d="M14 3l7 7-3 1-4 4v4l-9-9h4l4-4zM9.5 14.5L3 21" />
    </svg>
  </button>;
}

export function PinnedFinding({ box, onPin }) {
  const info = notebookBox(box);
  return <aside className="plan-reference" aria-label="תוצאה מוצמדת"
    data-box-id={box.id} data-box-type={info.box_type} data-box-title={info.box_title}>
    <strong title={pageTitle(box)}><bdi>{pageTitle(box)}</bdi></strong>
    <bdi>{box.finding}</bdi>
    <PinButton box={box} onPin={onPin} />
  </aside>;
}

export default function SolutionPlan({ boxes, focusId, onAdd, onOpen, onEdit, onPin }) {
  return <section className="solution-plan" aria-label="חלקי הפתרון" data-button-group="plan">
    <div className="plan-intro">
      <div>
        <h3>אילו שאלות קטנות יעזרו לי לפתור?</h3>
        <p>לכל חלק יש דף משלו. אפשר להתחיל מכל חלק ולחזור אליו בהמשך.</p>
      </div>
      <button type="button" className="btn btn-primary" data-button-id="plan.add" onClick={onAdd}>
        + הוספת חלק
      </button>
    </div>
    <div className="plan-labels" aria-hidden="true">
      <span>השאלה שלי</span><span>מה מצאתי?</span>
    </div>
    <ol className="plan-parts">
      {boxes.map((box, index) => {
        const { box_title, box_type } = notebookBox(box);
        return <li key={box.id} data-box-id={box.id} data-box-type={box_type} data-box-title={box_title}>
          <span className="plan-number">{index + 1}</span>
          <textarea rows={1} dir="auto" value={box.name} autoFocus={focusId === box.id}
            aria-label={'שם או שאלה לדף ' + (index + 1)} placeholder={box.tableColumns ? 'טבלה' : 'מה ארצה לברר?'}
            onChange={event => onEdit(box, 'name', event.target.value.replace(/\n/g, ' '))} />
          <textarea dir="auto" rows={1} value={box.finding ?? ''} maxLength={FINDING_LIMIT}
            aria-label={'תוצאת ביניים לדף ' + (index + 1)} placeholder="תוצאת ביניים (רשות)"
            onChange={event => onEdit(box, 'finding', event.target.value.replace(/\n/g, ' '))} />
          <PinButton box={box} onPin={onPin} />
          <button type="button" className="plan-page" data-button-id="plan.page" data-button-label="לדף"
            aria-label={'לדף ' + (index + 1) + ' · ' + pageTitle(box)} onClick={() => onOpen(box)}>
            לדף <span aria-hidden="true">←</span>
          </button>
        </li>;
      })}
    </ol>
    <p className="plan-note">
      <strong>איזו תוצאה תעזור לי בהמשך?</strong> אפשר להצמיד תוצאה אחת בזמן הכתיבה והשרטוט.
      את דרך הפתרון כתבו בדפים עצמם.
    </p>
  </section>;
}
