import { useLayoutEffect, useRef, useState } from 'react';
import ActionButton from '../ui/ActionButton';
import FunctionGraph from '../math/FunctionGraph';
import FunctionFraction from '../math/FunctionFraction';
import FunctionNotebook from '../study/FunctionNotebook';

function SubmissionReview({ boxes, onReturn, onConfirm }) {
  const dialog = useRef(null);
  const pages = boxes.filter(box => box.text.trim());
  const hasFindings = boxes.some(box => box.finding?.trim());
  useLayoutEffect(() => {
    const node = dialog.current;
    if (node.showModal) node.showModal();
    else node.setAttribute('open', '');
    return () => node.close?.();
  }, []);

  return <dialog ref={dialog} className="submission-review" aria-labelledby="review-title"
    aria-describedby="review-graph review-final" onCancel={onReturn}>
    <h2 id="review-title">בדיקה לפני הגשה</h2>
    <p>דפים עם פתרון שיועברו לניקוד</p>
    <ul>{pages.map(box => <li key={box.id}><bdi>{box.name?.trim() || (box.tableColumns ? 'טבלה' : box.label)}</bdi></li>)}</ul>
    {hasFindings && <p>תוצאות הביניים בתכנון נשמרות למחקר. כדי לקבל ניקוד על חישוב, כתבו אותו בדף עצמו.</p>}
    <p id="review-graph">השרטוט יוגש יחד עם המחברת.</p>
    <p id="review-final">לאחר ההגשה אי אפשר לערוך את התשובה.</p>
    <div className="review-actions">
      <ActionButton tone="outline" data-button-id="submit.cancel" onClick={onReturn}>חזרה לעבודה</ActionButton>
      <ActionButton data-button-id="submit" onClick={onConfirm}>אישור והגשה</ActionButton>
    </div>
  </dialog>;
}

export default function FunctionSketchAssessmentView({
  title,
  assessmentFunction,
  workspace,
  hasWriting,
  hasDrawing,
  capture,
  graphWork,
  onWorkspaceChange,
  onWorkspaceBlur,
  onGraphUpdate,
  onSubmit,
  submitLabel,
  submitDisabled = false,
}) {
  const [reviewing, setReviewing] = useState(false);

  return (
    <main className="sketch-assessment-screen" dir="rtl">
      <header className="exam-brief">
        <div className="exam-task">
          <h1>{title}</h1>
          <p>חקרו את הפונקציה, כתבו את דרך הפתרון ושרטטו את הגרף.</p>
        </div>
        <FunctionFraction
          functionName={assessmentFunction.name}
          numerator={assessmentFunction.numerator}
          denominator={assessmentFunction.denominator}
          ariaLabel={`${assessmentFunction.name} = ${assessmentFunction.expression}`}
        />
      </header>
      <div className="sketch-split-layout" {...capture} inert={submitDisabled ? '' : undefined}>
        <FunctionNotebook
          paged
          workspace={workspace}
          defaultFraction={assessmentFunction}
          onWorkspaceChange={onWorkspaceChange}
          onBlur={onWorkspaceBlur}
        />
        <div className="sketch-graph-column">
          <FunctionGraph work={graphWork} onUpdate={onGraphUpdate} showDrawingHint={false} />
        </div>
      </div>
      <footer className="sketch-submit-bar">
        <div>
          <strong id="exam-review">
            {!hasWriting && !hasDrawing ? 'להגשה נדרשים פתרון כתוב ושרטוט.'
              : !hasWriting ? 'כדי להגיש, כתבו את דרך הפתרון במחברת.'
              : !hasDrawing ? 'כדי להגיש, שרטטו קו ביד חופשית או חברו שתי נקודות לקטע.'
              : 'המחברת והשרטוט יישלחו יחד.'}
          </strong>
          <p id="exam-final">לאחר ההגשה אי אפשר לערוך את התשובה.</p>
        </div>
        <ActionButton data-button-id="submit.review" aria-haspopup="dialog"
          onClick={() => setReviewing(true)} disabled={!hasWriting || !hasDrawing || submitDisabled}
          aria-describedby="exam-review exam-final">
          {submitLabel}
        </ActionButton>
      </footer>
      {reviewing && hasDrawing && hasWriting && <SubmissionReview boxes={workspace.boxes}
        onReturn={() => setReviewing(false)} onConfirm={() => { setReviewing(false); onSubmit(); }} />}
    </main>
  );
}
