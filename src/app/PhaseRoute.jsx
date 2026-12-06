import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useSessionContext } from '../context/SessionContext';
import { useLogContext } from '../context/LogContext';
import {
  getRedirect,
  hasPreAssessmentSubmission,
} from '../coordinator/phaseCoordinator';
import { FIRST_EXAM_ONLY_PATHS } from '../core/constants/routes';
import { Phase } from '../core/types/enums';

export default function PhaseRoute({ phase, Screen }) {
  const location = useLocation();
  const { session } = useSessionContext();
  const { logs } = useLogContext();
  if (session.assessmentOnly === true && phase !== Phase.LOGIN) {
    const destination = hasPreAssessmentSubmission(logs, session.sessionId)
      ? FIRST_EXAM_ONLY_PATHS.COMPLETION
      : FIRST_EXAM_ONLY_PATHS.EXAM;
    return <Navigate to={destination} replace />;
  }

  const redirectPath = getRedirect({
    phase,
    session,
    logs,
    isTransferNavigation: location.state?.fromLearningFlow === true,
  });

  if (redirectPath) {
    return <Navigate to={redirectPath} replace />;
  }

  return <Screen />;
}
