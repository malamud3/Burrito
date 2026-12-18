import { Navigate } from 'react-router-dom';
import { useSessionContext } from '../../context/SessionContext';
import { usePhaseLogs } from '../../context/LogContext';
import { Phase } from '../../core/types/enums';
import { FIRST_EXAM_ONLY_PATHS, PHASE_PATHS, PRE_ASSESSMENT_COMPLETION_PATH } from '../../core/constants/routes';
import { findPreAssessmentSubmission } from '../../coordinator/phaseCoordinator';
import SketchExam from '../assessment/SketchExam';
import ExamReceipt from '../assessment/ExamReceipt';

export default function PreAssessmentScreen() {
  const { session } = useSessionContext();
  return <SketchExam key={session.sessionId} completionPath={PRE_ASSESSMENT_COMPLETION_PATH}
    field="preAssessment" submitLabel="הגשת הבוחן" />;
}

export function PreAssessmentCompletionScreen() {
  const { session } = useSessionContext();
  const logs = usePhaseLogs();
  const submission = findPreAssessmentSubmission(logs, session.sessionId);

  if (!session.isActive) {
    return <Navigate to={PHASE_PATHS[Phase.LOGIN]} replace />;
  }
  if (session.assessmentOnly) {
    const destination = submission
      ? FIRST_EXAM_ONLY_PATHS.COMPLETION
      : FIRST_EXAM_ONLY_PATHS.LOGIN;
    return <Navigate to={destination} replace />;
  }
  if (!submission) {
    return <Navigate to={PHASE_PATHS[Phase.PRE_ASSESSMENT]} replace />;
  }

  return <ExamReceipt title="הבוחן הוגש" submission={submission} />;
}
