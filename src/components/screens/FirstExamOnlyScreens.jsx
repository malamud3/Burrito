import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useLogActions, usePhaseLogs } from '../../context/LogContext';
import { useNotification } from '../../context/NotificationContext';
import { loginClick } from '../../services/researchTracker';
import { useSessionContext } from '../../context/SessionContext';
import { FIRST_EXAM_ONLY_PATHS } from '../../core/constants/routes';
import { LogActionType, Mode } from '../../core/types/enums';
import { findPreAssessmentSubmission, hasPreAssessmentSubmission } from '../../coordinator/phaseCoordinator';
import ActionButton from '../ui/ActionButton';
import TextInputField from '../form/TextInputField';
import SketchExam from '../assessment/SketchExam';
import LearningScreen from '../layout/LearningScreen';
import LoginStory from '../login/LoginStory';
import LoginResearchNotice from '../login/LoginResearchNotice';
import ExamReceipt from '../assessment/ExamReceipt';
import ScreenActions from '../layout/ScreenActions';

export function FirstExamOnlyLoginScreen() {
  const [studentId, setStudentId] = useState('');
  const [isStarting, setIsStarting] = useState(false);
  const { session, login } = useSessionContext();
  const { addLog } = useLogActions();
  const logs = usePhaseLogs();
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
  const { session } = useSessionContext();
  const logs = usePhaseLogs();
  if (!session.assessmentOnly) return <Navigate to={FIRST_EXAM_ONLY_PATHS.LOGIN} replace />;
  if (hasPreAssessmentSubmission(logs, session.sessionId)) {
    return <Navigate to={FIRST_EXAM_ONLY_PATHS.COMPLETION} replace />;
  }

  return <SketchExam key={session.sessionId} completionPath={FIRST_EXAM_ONLY_PATHS.COMPLETION}
    field="firstExam" activityVariant="first-exam-only" submitLabel="הגשת הבחינה" />;
}

export function FirstExamOnlyCompletionScreen() {
  const { session } = useSessionContext();
  const logs = usePhaseLogs();
  const submission = findPreAssessmentSubmission(logs, session.sessionId);

  if (session.assessmentOnly !== true) {
    return <Navigate to={FIRST_EXAM_ONLY_PATHS.LOGIN} replace />;
  }
  if (!submission) {
    return <Navigate to={FIRST_EXAM_ONLY_PATHS.EXAM} replace />;
  }

  return <ExamReceipt title="הבחינה הוגשה" submission={submission} />;
}
