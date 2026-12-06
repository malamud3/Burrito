// ============================================================
// src/context/LogContext.jsx
// Collects in-memory events and synchronizes them with the API.
// ============================================================

import React, {
  createContext,
  useContext,
  useCallback,
  useMemo,
  useRef,
  useState,
  useEffect,
} from 'react';
import { generateLogId } from '../core/utils/idGenerator';
import { formatTimestamp } from '../core/utils/timeFormatter';
import { apiRequest } from '../services/apiClient';
import { useNotification } from './NotificationContext';
import { useSessionContext } from './SessionContext';
import { LogActionType, Mode } from '../core/types/enums';

const LogContext = createContext(null);

const mergeLogs = (...collections) => {
  const entries = new Map();
  collections.flat().forEach((entry) => entries.set(entry.id, entry));
  return [...entries.values()].sort((left, right) => left.timestamp - right.timestamp);
};

export function LogProvider({ children }) {
  const [logs, setLogs] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const logsRef = useRef(logs);
  const authRef = useRef(null);
  const pendingLogs = useRef(new Map());
  const { auth, isLoading: isSessionLoading } = useSessionContext();
  const { show } = useNotification();

  authRef.current = auth;

  useEffect(() => {
    let active = true;
    if (isSessionLoading) return () => { active = false; };
    if (!auth) {
      pendingLogs.current.clear();
      logsRef.current = [];
      setLogs([]);
      setIsLoading(false);
      return () => { active = false; };
    }

    setIsLoading(true);
    apiRequest('/logs')
      .then(({ logs: remoteLogs }) => {
        if (!active) return;
        const unconfirmed = [...pendingLogs.current.values()];
        logsRef.current = mergeLogs(remoteLogs, unconfirmed);
        setLogs(logsRef.current);
      })
      .catch((error) => {
        if (active) show(`לא ניתן לטעון את הלוגים מהשרת: ${error.message}`, '⚠️', 6000);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => { active = false; };
  }, [auth, isSessionLoading, show]);

  const addLog = useCallback((actionType, data = {}, skill = null) => {
    const entry = {
      id: generateLogId(),
      timestamp: Date.now(),
      isoTime: formatTimestamp(),
      actionType,
      skill,
      data,
    };
    logsRef.current = mergeLogs(logsRef.current, [entry]);
    setLogs(logsRef.current);

    const auth = authRef.current;
    if (
      auth?.role === Mode.STUDENT
      || (auth?.role === Mode.RESEARCHER && actionType === LogActionType.ASSESSMENT_SCORE)
    ) {
      pendingLogs.current.set(entry.id, entry);
      apiRequest('/logs', { method: 'POST', body: entry })
        .then(() => pendingLogs.current.delete(entry.id))
        .catch((error) => {
          show(`לא ניתן לשמור אירוע בשרת: ${error.message}`, '⚠️', 6000);
        });
    }
    return entry;
  }, [show]);

  const getLogs = useCallback(() => logsRef.current, []);

  const clearLogs = useCallback(() => {
    pendingLogs.current.clear();
    logsRef.current = [];
    setLogs([]);
  }, []);

  const value = useMemo(
    () => ({ logs, isLoading, addLog, getLogs, clearLogs }),
    [logs, isLoading, addLog, getLogs, clearLogs],
  );

  return <LogContext.Provider value={value}>{children}</LogContext.Provider>;
}

export function useLogContext() {
  const ctx = useContext(LogContext);
  if (!ctx) throw new Error('useLogContext must be used within LogProvider');
  return ctx;
}
