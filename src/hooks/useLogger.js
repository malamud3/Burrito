// ============================================================
// src/hooks/useLogger.js
// Facade: LogContext + session identity → one-line logging in components.
// ============================================================

import { useCallback } from 'react';
import { useLogContext } from '../context/LogContext';
import { useSessionContext } from '../context/SessionContext';

export function useLogger() {
  const { addLog, addLogAndSync, flushPendingLogs, logs } = useLogContext();
  const { session } = useSessionContext();

  const enrich = useCallback(
    (data = {}) => ({
      ...data,
      studentId: session.studentId,
      sessionId: session.sessionId,
      activityPath: session.activityPath,
    }),
    [session.studentId, session.sessionId, session.activityPath],
  );

  const log = useCallback(
    (actionType, data = {}, skill = null) =>
      addLog(actionType, enrich(data), skill),
    [addLog, enrich],
  );

  const logAndSync = useCallback(
    (actionType, data = {}, skill = null, eventId = null) =>
      addLogAndSync(actionType, enrich(data), skill, eventId),
    [addLogAndSync, enrich],
  );

  return { log, logAndSync, flushPendingLogs, logs };
}
