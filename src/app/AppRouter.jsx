import { Suspense } from 'react';
import { useLogActions } from '../context/LogContext';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useSessionContext } from '../context/SessionContext';
import { usePhaseContext } from '../context/PhaseContext';
import { Mode, Phase } from '../core/types/enums';
import {
  FIRST_EXAM_ONLY_PATHS,
  PRE_ASSESSMENT_COMPLETION_PATH,
} from '../core/constants/routes';
import { getPathForPhase } from '../coordinator/phaseCoordinator';
import AppHeader from '../components/layout/AppHeader';
import LearningTimeoutController from './LearningTimeoutController';
import PhaseRoute from './PhaseRoute';
import {
  APP_ROUTES,
  FIRST_EXAM_ONLY_REDIRECTS,
  FIRST_EXAM_ONLY_ROUTES,
  LEGACY_REDIRECTS,
  PRE_ASSESSMENT_COMPLETION_ROUTES,
} from './routeConfig';

export default function AppRouter() {
  const { session, isLoading } = useSessionContext();
  const { isLoading: loadingLogs, loadFailed, retryLoad } = useLogActions();
  const { currentPhase } = usePhaseContext();
  const rootPath = !session.isActive
    ? getPathForPhase(Phase.LOGIN)
    : session.mode === Mode.RESEARCHER
      ? getPathForPhase(Phase.DASHBOARD)
      : session.assessmentOnly
        ? (session.preAssessmentSubmittedAt
          ? FIRST_EXAM_ONLY_PATHS.COMPLETION
          : FIRST_EXAM_ONLY_PATHS.EXAM)
        : session.preAssessmentSubmittedAt
          ? PRE_ASSESSMENT_COMPLETION_PATH
          : getPathForPhase(currentPhase === Phase.LOGIN ? Phase.PRE_ASSESSMENT : currentPhase);

  if (loadFailed) {
    return <main className="app-shell" dir="rtl">
      <p role="alert">לא ניתן לטעון את היסטוריית המפגש. בדקו את החיבור ונסו שוב.</p>
      <button type="button" className="btn btn-primary" onClick={retryLoad}>ניסיון נוסף</button>
    </main>;
  }

  if (isLoading || loadingLogs) {
    return (
      <main className="app-shell" aria-busy="true">
        <p role="status">מתחבר לשרת...</p>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <LearningTimeoutController />
      <AppHeader />
      <Suspense fallback={<p role="status">טוען מסך…</p>}>
      <Routes>
        {FIRST_EXAM_ONLY_ROUTES.map(({ path, Screen }) => (
          <Route key={path} path={path} element={<Screen />} />
        ))}
        {FIRST_EXAM_ONLY_REDIRECTS.map(({ path, to }) => (
          <Route key={path} path={path} element={<Navigate to={to} replace />} />
        ))}
        {PRE_ASSESSMENT_COMPLETION_ROUTES.map(({ path, Screen }) => (
          <Route key={path} path={path} element={<Screen />} />
        ))}
        {APP_ROUTES.map(({ phase, path, Screen }) => (
          <Route
            key={phase}
            path={path}
            element={<PhaseRoute phase={phase} Screen={Screen} />}
          />
        ))}
        {LEGACY_REDIRECTS.map(({ path, to }) => (
          <Route key={path} path={path} element={<Navigate to={to} replace />} />
        ))}
        <Route path="/" element={<Navigate to={rootPath} replace />} />
        <Route path="*" element={<Navigate to={rootPath} replace />} />
      </Routes>
      </Suspense>
    </div>
  );
}
