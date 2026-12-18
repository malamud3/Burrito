import ActionButton from '../ui/ActionButton';
import FunctionGraph from '../math/FunctionGraph';
import FunctionFraction from '../math/FunctionFraction';
import FunctionNotebook from '../study/FunctionNotebook';

export default function FunctionSketchAssessmentView({
  title,
  assessmentFunction,
  workspace,
  hasWriting,
  capture,
  graphWork,
  onWorkspaceChange,
  onWorkspaceBlur,
  onGraphUpdate,
  onSubmit,
  submitLabel,
  submitDisabled = false,
}) {
  const hasDrawing = graphWork.graphStrokes?.length > 0;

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
            {!hasWriting ? 'כדי להגיש, כתבו את דרך הפתרון במחברת.'
              : !hasDrawing ? 'לוח השרטוט עדיין ריק.' : 'המחברת והשרטוט יישלחו יחד.'}
          </strong>
          <p id="exam-final">לאחר ההגשה אי אפשר לערוך את התשובה.</p>
        </div>
        <ActionButton data-button-id="submit" onClick={onSubmit} disabled={!hasWriting || submitDisabled}
          aria-describedby="exam-review exam-final">
          {submitLabel}
        </ActionButton>
      </footer>
    </main>
  );
}
