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
  return (
    <FunctionAssessmentView
      eyebrow={eyebrow}
      title={title}
      description={description}
      assessmentFunction={assessmentFunction}
      functionAriaLabel={functionAriaLabel}
      showProgress={false}
    >
      <ScreenCard aria-label="טיוטה ושרטוט הפונקציה">
        <FunctionNotebook
          workspace={workspace}
          onWorkspaceChange={onWorkspaceChange}
          onBlur={onWorkspaceBlur}
        />
        <FunctionGraph
          work={graphWork}
          onUpdate={onGraphUpdate}
          showDrawingHint={false}
        />
        <ScreenActions centered>
          <ActionButton onClick={onSubmit} disabled={submitDisabled}>
            {submitLabel}
          </ActionButton>
        </ScreenActions>
      </ScreenCard>
    </FunctionAssessmentView>
  );
}
