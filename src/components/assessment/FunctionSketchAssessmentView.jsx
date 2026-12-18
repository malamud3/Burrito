import { useProcessRecorder } from '../../hooks/useProcessRecorder';
import { useEffect, useRef } from 'react';
import ActionButton from '../ui/ActionButton';
import FunctionGraph from '../math/FunctionGraph';
import FunctionFraction from '../math/FunctionFraction';
import FunctionNotebook from '../study/FunctionNotebook';

export default function FunctionSketchAssessmentView({
  title,
  assessmentFunction,
  workspace,
  graphWork,
  onWorkspaceChange,
  onWorkspaceBlur,
  onGraphUpdate,
  onSubmit,
  submitLabel,
  submitDisabled = false,
}) {
  const process = useProcessRecorder(workspace, graphWork);
  const initializedDrawMode = useRef(false);
  const hasWriting = workspace.boxes.some(box => box.text.trim());
  const hasDrawing = graphWork.graphStrokes?.length > 0;

  useEffect(() => {
    if (initializedDrawMode.current || process.isLoading) return;
    initializedDrawMode.current = true;
    if (!graphWork.drawMode && !graphWork.graphStrokes?.length) {
      onGraphUpdate({ drawMode: true });
    }
  }, [graphWork.drawMode, graphWork.graphStrokes, onGraphUpdate, process.isLoading]);

  if (process.isLoading) return <p role="status">טוען את המחברת…</p>;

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
      <div className="sketch-split-layout" {...process.capture} inert={submitDisabled ? '' : undefined}>
        <FunctionNotebook
          paged
          workspace={workspace}
          defaultFraction={assessmentFunction}
          onWorkspaceChange={(patch, command) => {
            process.recordPage(patch, command);
            onWorkspaceChange(patch);
          }}
          onBlur={onWorkspaceBlur}
        />
        <div className="sketch-graph-column">
          <FunctionGraph work={graphWork} onUpdate={patch => {
            process.recordGraph(patch);
            onGraphUpdate(patch);
          }} showDrawingHint={false} />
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
        <ActionButton data-button-id="submit" onClick={() => onSubmit(process.finish())} disabled={!hasWriting || submitDisabled}
          aria-describedby="exam-review exam-final">
          {submitLabel}
        </ActionButton>
      </footer>
    </main>
  );
}
