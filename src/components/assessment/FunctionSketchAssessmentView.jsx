import { useEffect, useRef } from 'react';
import ActionButton from '../ui/ActionButton';
import FunctionGraph from '../math/FunctionGraph';
import FunctionNotebook from '../study/FunctionNotebook';
import ScreenActions from '../layout/ScreenActions';
import ScreenCard from '../layout/ScreenCard';
import FunctionAssessmentView from './FunctionAssessmentView';

export default function FunctionSketchAssessmentView({
  eyebrow,
  title,
  description,
  assessmentFunction,
  functionAriaLabel,
  workspace,
  graphWork,
  onWorkspaceChange,
  onWorkspaceBlur,
  onGraphUpdate,
  onSubmit,
  submitLabel,
  submitDisabled = false,
}) {
  const initializedDrawMode = useRef(false);

  useEffect(() => {
    if (initializedDrawMode.current) return;
    initializedDrawMode.current = true;
    if (!graphWork.drawMode && !graphWork.graphStrokes?.length) {
      onGraphUpdate({ drawMode: true });
    }
  }, [graphWork.drawMode, graphWork.graphStrokes, onGraphUpdate]);

  return (
    <FunctionAssessmentView
      eyebrow={eyebrow}
      title={title}
      description={description}
      assessmentFunction={assessmentFunction}
      functionAriaLabel={functionAriaLabel}
      showProgress={false}
      className="sketch-assessment-screen"
    >
      <ScreenCard className="sketch-workspace-card" aria-label="טיוטה ושרטוט הפונקציה">
        <div className="sketch-split-layout">
          <div className="sketch-notebook-column">
            <FunctionNotebook
              workspace={workspace}
              defaultFraction={{
                numerator: assessmentFunction.numerator,
                denominator: assessmentFunction.denominator,
              }}
              onWorkspaceChange={onWorkspaceChange}
              onBlur={onWorkspaceBlur}
            />
          </div>
          <div className="sketch-graph-column">
            <FunctionGraph
              work={graphWork}
              onUpdate={onGraphUpdate}
              showDrawingHint={false}
            />
          </div>
        </div>
        <ScreenActions centered className="sketch-submit-bar">
          <ActionButton onClick={onSubmit} disabled={submitDisabled}>
            {submitLabel}
          </ActionButton>
        </ScreenActions>
      </ScreenCard>
    </FunctionAssessmentView>
  );
}
