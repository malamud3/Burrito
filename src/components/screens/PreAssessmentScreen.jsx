import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useSessionContext } from '../../context/SessionContext';
import { useLogContext } from '../../context/LogContext';
import { useNotification } from '../../context/NotificationContext';
import { useLogger } from '../../hooks/useLogger';
import { LogActionType, Phase } from '../../core/types/enums';
import { PRE_ASSESSMENT_FUNCTION } from '../../core/constants/functionAssessments';
import {
  FIRST_EXAM_ONLY_PATHS,
  PHASE_PATHS,
  PRE_ASSESSMENT_COMPLETION_PATH,
} from '../../core/constants/routes';
import { findPreAssessmentSubmission, hasPreAssessmentSubmission } from '../../coordinator/phaseCoordinator';
import { generateLogId } from '../../core/utils/idGenerator';
import FunctionSketchAssessmentView from '../assessment/FunctionSketchAssessmentView';
import ExamReceipt from '../assessment/ExamReceipt';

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
    selectedBoxId: workspace.selectedBoxId,
  });

  const handleGraphUpdate = (patch) => {
    updateGraphWork(patch);
    log(LogActionType.EDIT, { field: 'preAssessment.graph', changed: Object.keys(patch) });
  };

  const handleSubmit = async (revisionId) => {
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
          schemaVersion: 3,
          revisionId,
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
      title="בוחן מקדים"
      assessmentFunction={PRE_ASSESSMENT_FUNCTION}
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
