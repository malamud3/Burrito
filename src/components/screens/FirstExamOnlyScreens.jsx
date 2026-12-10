import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useLogContext } from '../../context/LogContext';
import { useNotification } from '../../context/NotificationContext';
import { useSessionContext } from '../../context/SessionContext';
import { FIRST_EXAM_ONLY_PATHS } from '../../core/constants/routes';
import { PRE_ASSESSMENT_FUNCTION } from '../../core/constants/functionAssessments';
import { LogActionType, Mode } from '../../core/types/enums';
import { hasPreAssessmentSubmission } from '../../coordinator/phaseCoordinator';
import { generateLogId } from '../../core/utils/idGenerator';
import { useLogger } from '../../hooks/useLogger';
import ActionButton from '../ui/ActionButton';
import TextInputField from '../form/TextInputField';
import FunctionSketchAssessmentView from '../assessment/FunctionSketchAssessmentView';
import LearningScreen from '../layout/LearningScreen';
import ScreenCard from '../layout/ScreenCard';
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

  const handleStart = async () => {
    const participantId = studentId.trim().toUpperCase();
    if (!participantId) {
      show('נא להזין קוד תלמיד/ה', '⚠️');
      return;
    }

    setIsStarting(true);
    try {
      const result = await login({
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
      show('הפגישה החלה. בהצלחה!', '🚀');
    } catch (error) {
      show(error.message, '⚠️', 6000);
    } finally {
      setIsStarting(false);
    }
  };

  return (
    <LearningScreen wide className="login-screen" dir="rtl">
      <div className="login-layout">
        <section className="login-story" aria-labelledby="first-exam-story-title">
          <div className="login-story-brand">
            <span className="login-mark" aria-hidden="true">B</span>
            <span>Burrito</span>
          </div>
          <p className="login-story-kicker">גרסה ממוקדת לבחינה</p>
          <h1 id="first-exam-story-title">
            בחינה ראשונה.
            <br />
            <span>בלי שלבי המשך.</span>
          </h1>
          <p className="login-story-description">
            בגרסה הזו עונים על הבוחן המקדים בלבד. לאחר ההגשה יוצג מסך סיום.
          </p>
        </section>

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
            value={studentId}
            onChange={setStudentId}
            onKeyDown={(event) => event.key === 'Enter' && handleStart()}
            placeholder="הכנס קוד משתתף/ת"
          />
          <ScreenActions className="login-actions">
            <ActionButton onClick={handleStart} disabled={isStarting}>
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
    value: workspace,
  });

  const handleGraphUpdate = (patch) => {
    updateGraphWork(patch);
    log(LogActionType.EDIT, { field: 'firstExam.graph', ...patch });
  };

  const handleSubmit = async () => {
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
          schemaVersion: 2,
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
      eyebrow="בחינה בלבד"
      title="בוחן מקדים"
      description="כתבו טיוטה בדרך שנוחה לכם ושרטטו את הפונקציה. לאחר ההגשה לא יופיעו שלבי למידה או בחינת העברה."
      assessmentFunction={PRE_ASSESSMENT_FUNCTION}
      functionAriaLabel="פונקציית הבוחן המקדים"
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
  const hasSubmitted = hasPreAssessmentSubmission(logs, session.sessionId);

  if (session.assessmentOnly !== true) {
    return <Navigate to={FIRST_EXAM_ONLY_PATHS.LOGIN} replace />;
  }
  if (!hasSubmitted) {
    return <Navigate to={FIRST_EXAM_ONLY_PATHS.EXAM} replace />;
  }

  return (
    <LearningScreen className="completion-screen">
      <ScreenCard className="completion-card">
        <div className="completion-icon" aria-hidden="true">✅</div>
        <h2>הבחינה הוגשה</h2>
        <p className="completion-message">
          הטיוטה והשרטוט נשמרו בהצלחה.
          <br />
          זהו סוף הגרסה הממוקדת.
        </p>
        <p>קוד תלמיד/ה: {session.studentId}</p>
      </ScreenCard>
    </LearningScreen>
  );
}
