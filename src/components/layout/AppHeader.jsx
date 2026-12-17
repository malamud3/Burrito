import { useLogContext } from '../../context/LogContext';
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useSessionContext } from '../../context/SessionContext';
import { usePhaseContext } from '../../context/PhaseContext';
import { useNotification } from '../../context/NotificationContext';
import { PHASE_CONFIG } from '../../core/constants/phases';
import { FIRST_EXAM_ONLY_PATHS, PHASE_PATHS, PRE_ASSESSMENT_COMPLETION_PATH } from '../../core/constants/routes';
import { Mode, Phase } from '../../core/types/enums';
import { STUDY_DURATION_SECONDS } from '../../core/constants/study';
import { formatTime } from '../../core/utils/timeFormatter';
import AppBadge from '../ui/AppBadge';
import Chip from '@mui/material/Chip';

function StudyTimer({ startedAt }) {
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    setNow(Date.now());
    const timerId = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timerId);
  }, [startedAt]);

  const elapsedSeconds = Math.max(0, Math.floor((now - startedAt) / 1000));
  const seconds = Math.max(0, STUDY_DURATION_SECONDS - elapsedSeconds);

  return (
    <Chip
      className="timer"
      size="small"
      aria-label="זמן נותר"
      label={formatTime(seconds)}
    />
  );
}

export default function AppHeader() {
  const { flushPendingLogs } = useLogContext();
  const { session, logout, saveStatus, saveSessionNow } = useSessionContext();
  const { currentPhase } = usePhaseContext();
  const { pathname } = useLocation();
  const { show, hide } = useNotification();

  if (
    (pathname.startsWith('/first-exam') && pathname !== FIRST_EXAM_ONLY_PATHS.EXAM) ||
    pathname === PRE_ASSESSMENT_COMPLETION_PATH ||
    pathname === '/login' ||
    currentPhase === Phase.DASHBOARD
  ) {
    return null;
  }

  const isExam = pathname === PHASE_PATHS[Phase.PRE_ASSESSMENT] || pathname === FIRST_EXAM_ONLY_PATHS.EXAM;
  const phaseConfig = PHASE_CONFIG[currentPhase];
  const retrySave = async () => {
    hide();
    try {
      await saveSessionNow();
    } catch {
      show('השמירה נכשלה. בדקו את החיבור ונסו שוב.', '⚠️');
    }
  };
  const handleLogout = async () => {
    try {
      if (isExam && (saveStatus === 'saving' || saveStatus === 'error')) await saveSessionNow();
      await flushPendingLogs();
      await logout();
    } catch (error) {
      show(`לא ניתן להתנתק: ${error.message}`, '⚠️', 6000);
    }
  };

  if (isExam && session.isActive) {
    return (
      <header className="exam-header">
        <div className="app-brand"><span className="app-brand-mark" aria-hidden="true">B</span>Burrito</div>
        <span className="exam-save" role="status" data-status={saveStatus}>
          {saveStatus === 'saved' && 'השינויים נשמרו'}
          {saveStatus === 'saving' && 'שומר שינויים…'}
          {saveStatus === 'idle' && 'שמירה אוטומטית'}
          {saveStatus === 'error' && (
            <>
              טרם נשמר
              <button data-button-id="save.retry" onClick={retrySave}>
                ניסיון נוסף
              </button>
            </>
          )}
        </span>
        <bdi>{session.studentId}</bdi>
        <button data-button-id="logout" className="header-logout-button" onClick={handleLogout}>התנתקות</button>
      </header>
    );
  }

  return (
    <header className="app-header">
      <h1 className="app-brand">
        <span className="app-brand-mark" aria-hidden="true">B</span>
        <span>Burrito</span>
      </h1>
      <div className="header-info">
        <AppBadge>{session.studentId}</AppBadge>
        <AppBadge className="badge badge-renato">
          מסלול רנאטו — חשיבה חישובית
        </AppBadge>
        <AppBadge>
          {phaseConfig?.icon} {phaseConfig?.label}
        </AppBadge>
        {session.mode === Mode.STUDENT && session.learningStartedAt && !session.learningEndedAt && (
          <StudyTimer startedAt={session.learningStartedAt} />
        )}
        {session.isActive && (
          <button
            type="button"
            data-button-id="logout"
            className="header-logout-button"
            onClick={handleLogout}
          >
            התנתקות
          </button>
        )}
      </div>
    </header>
  );
}
