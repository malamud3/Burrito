import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useLogContext } from '../../context/LogContext';
import { useNotification } from '../../context/NotificationContext';
import { loginClick } from '../../services/researchTracker';
import { useSessionContext } from '../../context/SessionContext';
import { FIRST_EXAM_ONLY_PATHS } from '../../core/constants/routes';
import { PRE_ASSESSMENT_FUNCTION } from '../../core/constants/functionAssessments';
import { LogActionType, Mode } from '../../core/types/enums';
import { findPreAssessmentSubmission, hasPreAssessmentSubmission } from '../../coordinator/phaseCoordinator';
import { generateLogId } from '../../core/utils/idGenerator';
import { useLogger } from '../../hooks/useLogger';
import ActionButton from '../ui/ActionButton';
import TextInputField from '../form/TextInputField';
import FunctionSketchAssessmentView from '../assessment/FunctionSketchAssessmentView';
import LearningScreen from '../layout/LearningScreen';
import LoginStory from '../login/LoginStory';
import LoginResearchNotice from '../login/LoginResearchNotice';
import ExamReceipt from '../assessment/ExamReceipt';
import ScreenActions from '../layout/ScreenActions';

export function FirstExamOnlyLoginScreen() {
  const [studentId, setStudentId] = useState('');
  const [isStarting, setIsStarting] = useState(false);
  const { session, login } = useSessionContext();
  const { addLog, logs } = useLogContext();
  const { show } = useNotification();
  const navigate = useNavigate();

  if (
    session.assessmentOnly === true &&
    !hasPreAssessmentSubmission(logs, session.sessionId)
  ) {
    return <Navigate to={FIRST_EXAM_ONLY_PATHS.EXAM} replace />;
  }

  const handleStart = async (event) => {
    if (isStarting) return;
    const participantId = studentId.trim().toUpperCase();
    if (!participantId) {
      show('נא להזין קוד תלמיד/ה', '⚠️');
      return;
    }

    setIsStarting(true);
    try {
      const result = await login({
        loginClick: loginClick(event),
        mode: Mode.STUDENT,
        studentId: participantId,
        assessmentOnly: true,
      });
      addLog(LogActionType.ACTIVITY_START, {
        schemaVersion: 1,
        studentId: participantId,
        sessionId: result.sessionId,
        activityPath: 'renato',
        activityVariant: 'first-exam-only',
        mode: Mode.STUDENT,
      });
      navigate(FIRST_EXAM_ONLY_PATHS.EXAM, { replace: true });
    } catch (error) {
      show(error.message, '⚠️', 6000);
    } finally {
      setIsStarting(false);
    }
  };

  return (
    <LearningScreen wide className="login-screen" dir="rtl">
      <div className="login-layout">
        <LoginStory />
        <section className="card login-card" aria-labelledby="first-exam-login-title">
          <div className="login-card-heading">
            <span className="login-form-eyebrow">הכניסה לבחינה</span>
            <h2 id="first-exam-login-title">מתחילים כאן</h2>
          </div>
          <TextInputField
            id="first-exam-student-id"
            className="login-field login-id-field"
            label="קוד תלמיד/ה"
            type="text"
            dir="auto"
            autoCapitalize="characters"
            spellCheck={false}
            value={studentId}
            onChange={setStudentId}
            onKeyDown={(event) => event.key === 'Enter' && handleStart()}
            placeholder="הכנס קוד משתתף/ת"
          />
          <LoginResearchNotice />
          <ScreenActions className="login-actions">
            <ActionButton data-login="true" data-button-id="login.exam" onClick={handleStart} disabled={isStarting}>
              {isStarting ? 'מתחבר/ת...' : 'התחל/י את הבחינה'}
            </ActionButton>
          </ScreenActions>
        </section>
      </div>
    </LearningScreen>
  );
}

export function FirstExamOnlyScreen() {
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
    if (session.assessmentOnly !== true || !session.isActive || submitted) return;

    const alreadyLogged = logs.some(
      (entry) =>
        entry.actionType === LogActionType.PRE_ASSESSMENT_START &&
        entry.data?.sessionId === session.sessionId,
    );
    if (!alreadyLogged) {
      log(LogActionType.PRE_ASSESSMENT_START, {
        functionExpression: PRE_ASSESSMENT_FUNCTION.expression,
        activityVariant: 'first-exam-only',
      });
    }
  }, [logs, log, session.assessmentOnly, session.isActive, session.sessionId, submitted]);

  if (session.assessmentOnly !== true) {
    return <Navigate to={FIRST_EXAM_ONLY_PATHS.LOGIN} replace />;
  }
  if (submitted) {
    return <Navigate to={FIRST_EXAM_ONLY_PATHS.COMPLETION} replace />;
  }

  const handleWorkspaceChange = (patch) => {
    updateRenatoWork({ workspace: { ...workspace, ...patch } });
  };

  const handleWorkspaceBlur = () => log(LogActionType.EDIT, {
    field: 'firstExam.workspace',
    selectedBoxId: workspace.selectedBoxId,
  });

  const handleGraphUpdate = (patch) => {
    updateGraphWork(patch);
    log(LogActionType.EDIT, { field: 'firstExam.graph', changed: Object.keys(patch) });
  };

  const handleSubmit = async (revisionId) => {
    if (isSubmittingRef.current) return;
    const hasDraft = workspace.boxes.some((box) => box.text.trim());
    if (!hasDraft) {
      show('נא לכתוב טיוטה לפני הגשת הבוחן.', '⚠️');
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
          activityVariant: 'first-exam-only',
          assessment: { draft: workspace.text },
          graph: graphWork,
          workspace,
        },
        null,
        submissionEventIdRef.current,
      );
      markPreAssessmentSubmitted(submittedAt);
      await saveSessionNow({ ...session, preAssessmentSubmittedAt: submittedAt });
      navigate(FIRST_EXAM_ONLY_PATHS.COMPLETION, { replace: true });
    } catch (error) {
      show(`לא ניתן לשמור את ההגשה בשרת. בדקו חיבור ונסו שוב: ${error.message}`, '⚠️', 7000);
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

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
      submitLabel={isSubmitting ? 'שומר ומגיש...' : 'הגשת הבחינה'}
    />
  );
}

export function FirstExamOnlyCompletionScreen() {
  const { session } = useSessionContext();
  const { logs } = useLogContext();
  const submission = findPreAssessmentSubmission(logs, session.sessionId);

  if (session.assessmentOnly !== true) {
    return <Navigate to={FIRST_EXAM_ONLY_PATHS.LOGIN} replace />;
  }
  if (!submission) {
    return <Navigate to={FIRST_EXAM_ONLY_PATHS.EXAM} replace />;
  }

  return <ExamReceipt title="הבחינה הוגשה" submission={submission} />;
}
