// ============================================================
// src/context/LogContext.jsx
// Collects in-memory events and synchronizes them with the API.
// ============================================================

import {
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
import { apiRequest, ApiError } from '../services/apiClient';
import { useNotification } from './NotificationContext';
import { useSessionContext } from './SessionContext';
import { LogActionType, Mode } from '../core/types/enums';

const LogContext = createContext(null);
const PENDING_LOGS_KEY = 'burrito.pendingLogs';
const BASE_RETRY_MS = 2000;
const MAX_RETRY_MS = 30000;

const mergeLogs = (...collections) => {
  const entries = new Map();
  collections.flat().forEach((entry) => {
    if (entry?.id) entries.set(entry.id, entry);
  });
  return [...entries.values()].sort((left, right) => left.timestamp - right.timestamp);
};

function readStoredPendingLogs() {
  if (typeof window === 'undefined') return { entries: new Map(), error: null };
  try {
    const raw = window.localStorage.getItem(PENDING_LOGS_KEY);
    if (!raw) return { entries: new Map(), error: null };
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return {
        entries: new Map(),
        error: new Error('Pending logs in local storage are not an array.'),
      };
    }
    return {
      entries: new Map(parsed.filter((item) => item?.id).map((item) => [item.id, item])),
      error: null,
    };
  } catch (error) {
    return { entries: new Map(), error };
  }
}

function writeStoredPendingLogs(entries) {
  if (typeof window === 'undefined') return null;
  try {
    const values = [...entries.values()];
    if (values.length === 0) {
      window.localStorage.removeItem(PENDING_LOGS_KEY);
    } else {
      window.localStorage.setItem(PENDING_LOGS_KEY, JSON.stringify(values));
    }
    return null;
  } catch (error) {
    return error;
  }
}

function canSyncEntryForAuth(entry, auth, currentSessionId) {
  if (!auth) return false;
  if (auth.role === Mode.STUDENT) {
    if (entry.actionType === LogActionType.ASSESSMENT_SCORE) return false;
    return !entry.data?.sessionId || entry.data.sessionId === currentSessionId;
  }
  if (auth.role === Mode.RESEARCHER) {
    return entry.actionType === LogActionType.ASSESSMENT_SCORE;
  }
  return false;
}

function isPermanentClientError(error) {
  return error instanceof ApiError && [400, 401, 403].includes(error.status);
}

export function LogProvider({ children }) {
  const [logs, setLogs] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const initialQueueRef = useRef(null);
  if (!initialQueueRef.current) initialQueueRef.current = readStoredPendingLogs();
  const logsRef = useRef(logs);
  const authRef = useRef(null);
  const sessionIdRef = useRef(null);
  const pendingLogs = useRef(initialQueueRef.current.entries);
  const retryDelayRef = useRef(BASE_RETRY_MS);
  const retryTimerRef = useRef(null);
  const isFlushingRef = useRef(false);
  const storageErrorShownRef = useRef(false);
  const { auth, session, isLoading: isSessionLoading } = useSessionContext();
  const { show } = useNotification();

  authRef.current = auth;
  sessionIdRef.current = session.sessionId;

  const persistPendingLogs = useCallback(() => {
    const error = writeStoredPendingLogs(pendingLogs.current);
    if (error) {
      if (!storageErrorShownRef.current) {
        show(`לא ניתן לשמור את תור הלוגים במכשיר: ${error.message}`, '⚠️', 6000);
        storageErrorShownRef.current = true;
      }
      return false;
    }
    storageErrorShownRef.current = false;
    return true;
  }, [show]);

  useEffect(() => {
    if (initialQueueRef.current.error) {
      show(`לא ניתן לטעון את תור הלוגים מהמכשיר: ${initialQueueRef.current.error.message}`, '⚠️', 6000);
    }
  }, [show]);

  const commitEntryToState = useCallback((entry) => {
    logsRef.current = mergeLogs(logsRef.current, [entry]);
    setLogs(logsRef.current);
  }, []);

  const scheduleRetry = useCallback((flushFn) => {
    if (retryTimerRef.current) return;
    const delay = retryDelayRef.current;
    retryDelayRef.current = Math.min(MAX_RETRY_MS, delay * 2);
    retryTimerRef.current = setTimeout(() => {
      retryTimerRef.current = null;
      flushFn().catch((error) => {
        show(`ניסיון חוזר לשמירת לוגים נכשל: ${error.message}`, '⚠️', 6000);
      });
    }, delay);
  }, [show]);

  const sendEntry = useCallback(async (entry) => {
    await apiRequest('/logs', { method: 'POST', body: entry });
    pendingLogs.current.delete(entry.id);
    persistPendingLogs();
    retryDelayRef.current = BASE_RETRY_MS;
    return entry;
  }, [persistPendingLogs]);

  const flushPendingLogs = useCallback(async () => {
    const currentAuth = authRef.current;
    const currentSessionId = sessionIdRef.current;
    if (!currentAuth || isFlushingRef.current) return;

    const toSend = [...pendingLogs.current.values()].filter((entry) =>
      canSyncEntryForAuth(entry, currentAuth, currentSessionId),
    );
    if (toSend.length === 0) return;

    isFlushingRef.current = true;
    try {
      for (const entry of toSend) {
        try {
          await sendEntry(entry);
        } catch (error) {
          if (isPermanentClientError(error)) {
            pendingLogs.current.delete(entry.id);
            persistPendingLogs();
            show(`השרת דחה אירוע לוג ולא יבוצע ניסיון נוסף: ${error.message}`, '⚠️', 6000);
          } else {
            show(`לא ניתן לשמור אירוע לוג בשרת; ניסיון חוזר יתבצע אוטומטית: ${error.message}`, '⚠️', 6000);
            scheduleRetry(flushPendingLogs);
            break;
          }
        }
      }
    } finally {
      isFlushingRef.current = false;
    }
  }, [persistPendingLogs, scheduleRetry, sendEntry, show]);

  useEffect(() => {
    const handleOnline = () => {
      retryDelayRef.current = BASE_RETRY_MS;
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      flushPendingLogs();
    };
    const handleBeforeUnload = (event) => {
      const hasUnsentForSession = [...pendingLogs.current.values()].some((entry) =>
        canSyncEntryForAuth(entry, authRef.current, sessionIdRef.current),
      );
      if (hasUnsentForSession) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    };
  }, [flushPendingLogs]);

  useEffect(() => {
    let active = true;
    if (isSessionLoading) return () => { active = false; };
    if (!auth) {
      logsRef.current = [];
      setLogs([]);
      setIsLoading(false);
      return () => { active = false; };
    }

    setIsLoading(true);
    apiRequest('/logs')
      .then(({ logs: remoteLogs }) => {
        if (!active) return;
        const localUnconfirmed = [...pendingLogs.current.values()].filter((entry) =>
          canSyncEntryForAuth(entry, auth, session.sessionId),
        );
        logsRef.current = mergeLogs(remoteLogs, localUnconfirmed);
        setLogs(logsRef.current);
        flushPendingLogs();
      })
      .catch((error) => {
        if (!active) return;
        show(`לא ניתן לטעון את הלוגים מהשרת: ${error.message}`, '⚠️', 6000);
        if (!isPermanentClientError(error)) scheduleRetry(flushPendingLogs);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => { active = false; };
  }, [auth, session.sessionId, isSessionLoading, show, flushPendingLogs, scheduleRetry]);

  const buildEntry = useCallback((actionType, data = {}, skill = null, eventId = null) => ({
    id: eventId || generateLogId(),
    timestamp: Date.now(),
    isoTime: formatTimestamp(),
    actionType,
    skill,
    data,
  }), []);

  const addLogAndSync = useCallback(async (
    actionType,
    data = {},
    skill = null,
    eventId = null,
  ) => {
    const entry = buildEntry(actionType, data, skill, eventId);
    if (!canSyncEntryForAuth(entry, authRef.current, sessionIdRef.current)) {
      commitEntryToState(entry);
      return entry;
    }

    await apiRequest('/logs', { method: 'POST', body: entry });
    commitEntryToState(entry);
    return entry;
  }, [buildEntry, commitEntryToState]);

  const addLog = useCallback((actionType, data = {}, skill = null) => {
    const entry = buildEntry(actionType, data, skill);
    commitEntryToState(entry);

    if (canSyncEntryForAuth(entry, authRef.current, sessionIdRef.current)) {
      pendingLogs.current.set(entry.id, entry);
      persistPendingLogs();
      sendEntry(entry).catch((error) => {
        if (isPermanentClientError(error)) {
          pendingLogs.current.delete(entry.id);
          persistPendingLogs();
          show(`השרת דחה אירוע לוג ולא יבוצע ניסיון נוסף: ${error.message}`, '⚠️', 6000);
        } else {
          scheduleRetry(flushPendingLogs);
          show(`לא ניתן לשמור אירוע לוג בשרת; ניסיון חוזר יתבצע אוטומטית: ${error.message}`, '⚠️', 6000);
        }
      });
    }
    return entry;
  }, [buildEntry, commitEntryToState, flushPendingLogs, persistPendingLogs, scheduleRetry, sendEntry, show]);

  const getLogs = useCallback(() => logsRef.current, []);

  const clearLogs = useCallback(() => {
    pendingLogs.current.clear();
    persistPendingLogs();
    logsRef.current = [];
    setLogs([]);
  }, [persistPendingLogs]);

  const value = useMemo(
    () => ({
      logs,
      isLoading,
      addLog,
      addLogAndSync,
      flushPendingLogs,
      getLogs,
      clearLogs,
    }),
    [logs, isLoading, addLog, addLogAndSync, flushPendingLogs, getLogs, clearLogs],
  );

  return <LogContext.Provider value={value}>{children}</LogContext.Provider>;
}

export function useLogContext() {
  const ctx = useContext(LogContext);
  if (!ctx) throw new Error('useLogContext must be used within LogProvider');
  return ctx;
}
