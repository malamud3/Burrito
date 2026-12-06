import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useSessionContext } from '../../context/SessionContext';
import { useLogContext } from '../../context/LogContext';
import { useNotification } from '../../context/NotificationContext';
import { useLogger } from '../../hooks/useLogger';
import { LogActionType } from '../../core/types/enums';
import { PRE_ASSESSMENT_FUNCTION } from '../../core/constants/functionAssessments';
import {
  FIRST_EXAM_ONLY_PATHS,
  PHASE_PATHS,
  PRE_ASSESSMENT_COMPLETION_PATH,
} from '../../core/constants/routes';
import { hasPreAssessmentSubmission } from '../../coordinator/phaseCoordinator';
import { generateLogId } from '../../core/utils/idGenerator';
import FunctionSketchAssessmentView from '../assessment/FunctionSketchAssessmentView';
import LearningScreen from '../layout/LearningScreen';
import ScreenCard from '../layout/ScreenCard';

export default function PreAssessmentScreen() {
  const {
    session,
    updateGraphWork,
    updateRenatoWork,
    markPreAssessmentSubmitted,
    saveSessionNow,
  } = useSessionContext();
  const { logs } = useLogContext();
  const { log, logAndSync } = useLogger();
  const { show } = useNotification();
  const navigate = useNavigate();
  const graphWork = session.graphWork;
  const workspace = session.renatoWork.workspace;
  const submitted = hasPreAssessmentSubmission(logs, session.sessionId);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const submissionEventIdRef = useRef(null);

  useEffect(() => {
    const alreadyLogged = logs.some(
      (entry) =>
        entry.actionType === LogActionType.PRE_ASSESSMENT_START &&
        entry.data?.sessionId === session.sessionId,
    );
    if (!alreadyLogged) {
      log(LogActionType.PRE_ASSESSMENT_START, {
        functionExpression: PRE_ASSESSMENT_FUNCTION.expression,
      });
    }
  }, [logs, log, session.sessionId]);

  const handleWorkspaceChange = (patch) => {
    updateRenatoWork({ workspace: { ...workspace, ...patch } });
  };

  const handleWorkspaceBlur = () => log(LogActionType.EDIT, {
    field: 'preAssessment.workspace',
    value: workspace,
  });

  const handleGraphUpdate = (patch) => {
    updateGraphWork(patch);
    log(LogActionType.EDIT, { field: 'preAssessment.graph', ...patch });
  };

  const handleSubmit = async () => {
    if (isSubmittingRef.current) return;
    const hasDraft = workspace.boxes.some((box) => box.text.trim());
    if (!hasDraft) {
      show('נא לכתוב טיוטה לפני הגשת הבוחן.', '⚠️');
      return;
    }
    if (session.preAssessmentSubmittedAt || submitted) {
      show('הבוחן המקדים כבר הוגש בסשן הזה.', 'ℹ️');
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    const submittedAt = Date.now();
    if (!submissionEventIdRef.current) {
      submissionEventIdRef.current = generateLogId();
    }

    try {
      await logAndSync(
        LogActionType.PRE_ASSESSMENT_SUBMIT,
        {
          schemaVersion: 2,
          submittedAt,
          functionExpression: PRE_ASSESSMENT_FUNCTION.expression,
          assessment: { draft: workspace.text },
          graph: graphWork,
          workspace,
        },
        null,
        submissionEventIdRef.current,
      );
      markPreAssessmentSubmitted(submittedAt);
      await saveSessionNow({ ...session, preAssessmentSubmittedAt: submittedAt });
      navigate(PRE_ASSESSMENT_COMPLETION_PATH, { replace: true });
    } catch (error) {
      show(`לא ניתן לשמור את ההגשה בשרת. בדקו חיבור ונסו שוב: ${error.message}`, '⚠️', 7000);
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  if (session.assessmentOnly) {
    const destination = submitted
      ? FIRST_EXAM_ONLY_PATHS.COMPLETION
      : FIRST_EXAM_ONLY_PATHS.EXAM;
    return <Navigate to={destination} replace />;
  }

  return (
    <FunctionSketchAssessmentView
      eyebrow="בחינה עצמאית"
      title="בוחן מקדים"
      description="כתבו טיוטה בדרך שנוחה לכם ושרטטו את הפונקציה. לאחר ההגשה יוצג מסך סיום; בשלב זה לא יתחיל מסלול למידה."
      assessmentFunction={PRE_ASSESSMENT_FUNCTION}
      functionAriaLabel="פונקציית הבוחן המקדים"
      workspace={workspace}
      graphWork={graphWork}
      onWorkspaceChange={handleWorkspaceChange}
      onWorkspaceBlur={handleWorkspaceBlur}
      onGraphUpdate={handleGraphUpdate}
      onSubmit={handleSubmit}
      submitDisabled={isSubmitting}
      submitLabel={isSubmitting ? 'שומר ומגיש...' : 'הגשת הבוחן'}
    />
  );
}

export function PreAssessmentCompletionScreen() {
  const { session } = useSessionContext();
  const { logs } = useLogContext();
  const submitted = hasPreAssessmentSubmission(logs, session.sessionId);

  if (!session.isActive) {
    return <Navigate to={PHASE_PATHS.LOGIN} replace />;
  }
  if (session.assessmentOnly) {
    const destination = submitted
      ? FIRST_EXAM_ONLY_PATHS.COMPLETION
      : FIRST_EXAM_ONLY_PATHS.LOGIN;
    return <Navigate to={destination} replace />;
  }
  if (!submitted) {
    return <Navigate to={PHASE_PATHS.PRE_ASSESSMENT} replace />;
  }

  return (
    <LearningScreen className="completion-screen">
      <ScreenCard className="completion-card">
        <div className="completion-icon" aria-hidden="true">✅</div>
        <h2>הבוחן הוגש</h2>
        <p className="completion-message">
          הטיוטה והשרטוט נשמרו בהצלחה.
          <br />
          הפעילות הסתיימה בשלב זה.
        </p>
        <p>קוד תלמיד/ה: {session.studentId}</p>
      </ScreenCard>
    </LearningScreen>
  );
}
