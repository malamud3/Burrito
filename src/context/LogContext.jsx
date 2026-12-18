import { REVIEW, REVISION } from '../core/processEvidence';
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
import { researchTypes } from '../core/researchEvents';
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

// Each event gets its own key so another tab cannot overwrite the queue.
const pendingKey = id => `${PENDING_LOGS_KEY}.${id}`;

function readStoredPendingLogs() {
  const entries = new Map();
  let readError = null;
  if (typeof window === 'undefined') return { entries };
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(pendingKey(''))) continue;
      try {
        const entry = JSON.parse(localStorage.getItem(key));
        if (entry?.id) entries.set(entry.id, entry);
      } catch (error) {
        readError = error;
      }
    }
    const legacy = localStorage.getItem(PENDING_LOGS_KEY);
    if (legacy) {
      for (const entry of JSON.parse(legacy)) {
        if (!entry?.id) continue;
        entries.set(entry.id, entry);
        localStorage.setItem(pendingKey(entry.id), JSON.stringify(entry));
      }
      localStorage.removeItem(PENDING_LOGS_KEY);
    }
    return { entries, error: readError };
  } catch (error) {
    return { entries, error };
  }
}

function canSyncEntryForAuth(entry, auth, currentSessionId) {
  if (!auth) return false;
  if (auth.role === Mode.STUDENT) {
    if (entry.actionType === REVIEW || entry.actionType === LogActionType.ASSESSMENT_SCORE || entry.data?.role === 'researcher') return false;
    if (researchTypes.has(entry.actionType)) return entry.data?.session_id === currentSessionId;
    return !entry.data?.sessionId || entry.data.sessionId === currentSessionId;
  }
  if (auth.role === Mode.RESEARCHER) {
    return entry.actionType === REVIEW || entry.actionType === LogActionType.ASSESSMENT_SCORE ||
      (entry.actionType === 'button_click' && entry.data.role === 'researcher' &&
        entry.data.user_id === auth.username);
  }
  return false;
}

function isPermanentClientError(error) {
  return error instanceof ApiError && [400, 413].includes(error.status);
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
  const inFlight = useRef(new Map());
  const storageErrorShownRef = useRef(false);
  const { auth, session, isLoading: isSessionLoading } = useSessionContext();
  const { show } = useNotification();

  authRef.current = auth;
  sessionIdRef.current = session.sessionId;

  const updatePending = useCallback((entry, pending) => {
    if (pending) pendingLogs.current.set(entry.id, entry);
    else pendingLogs.current.delete(entry.id);
    try {
      if (pending) localStorage.setItem(pendingKey(entry.id), JSON.stringify(entry));
      else localStorage.removeItem(pendingKey(entry.id));
      storageErrorShownRef.current = false;
    } catch (error) {
      if (!storageErrorShownRef.current) {
        show(`לא ניתן לשמור את תור הלוגים במכשיר: ${error.message}`, '⚠️', 6000);
        storageErrorShownRef.current = true;
      }
    }
  }, [show]);

  useEffect(() => {
    if (initialQueueRef.current.error) {
      show(`לא ניתן לטעון את תור הלוגים מהמכשיר: ${initialQueueRef.current.error.message}`, '⚠️', 6000);
    }
  }, [show]);

  const commitEntryToState = useCallback((entry) => {
    const current = logsRef.current;
    logsRef.current = !current.length || entry.timestamp > current[current.length - 1].timestamp
      ? [...current, entry]
      : mergeLogs(current, [entry]);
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

  const sendEntry = useCallback((entry) => {
    if (inFlight.current.has(entry.id)) return inFlight.current.get(entry.id);
    const request = apiRequest('/logs', {
      method: 'POST',
      body: entry,
      keepalive: researchTypes.has(entry.actionType) ||
        (entry.actionType === REVISION && document.hidden && JSON.stringify(entry).length < 16000),
    }).then(() => {
      updatePending(entry, false);
      retryDelayRef.current = BASE_RETRY_MS;
    }).catch(error => {
      if (isPermanentClientError(error)) {
        updatePending(entry, false);
        show(`השרת דחה אירוע לוג: ${error.message}`, '⚠️', 6000);
      }
      throw error;
    }).finally(() => inFlight.current.delete(entry.id));
    inFlight.current.set(entry.id, request);
    return request;
  }, [updatePending, show]);

  const flushPendingLogs = useCallback(async function flush({ required = false } = {}) {
    for (const entry of [...pendingLogs.current.values()]) {
      if (!pendingLogs.current.has(entry.id) ||
          !canSyncEntryForAuth(entry, authRef.current, sessionIdRef.current)) continue;
      try {
        await sendEntry(entry);
      } catch (error) {
        if (!isPermanentClientError(error)) scheduleRetry(flush);
        if (required) throw error;
        if (!isPermanentClientError(error)) break;
      }
    }
  }, [scheduleRetry, sendEntry]);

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
        const recent = logsRef.current.filter(entry =>
          canSyncEntryForAuth(entry, auth, session.sessionId));
        logsRef.current = mergeLogs(recent, remoteLogs, localUnconfirmed);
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

  const buildEntry = useCallback((actionType, data = {}, skill = null, eventId = null, timestamp = Date.now()) => ({
    id: eventId || generateLogId(),
    timestamp,
    isoTime: new Date(timestamp).toISOString(),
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

    if (authRef.current.role === Mode.STUDENT) await flushPendingLogs({ required: true });
    await apiRequest('/logs', { method: 'POST', body: entry });
    commitEntryToState(entry);
    return entry;
  }, [buildEntry, commitEntryToState, flushPendingLogs]);

  const addLog = useCallback((actionType, data = {}, skill = null, timestamp) => {
    const entry = buildEntry(actionType, data, skill, null, timestamp);
    commitEntryToState(entry);

    if (canSyncEntryForAuth(entry, authRef.current, sessionIdRef.current)) {
      updatePending(entry, true);
      sendEntry(entry).catch((error) => {
        if (!isPermanentClientError(error) && !retryTimerRef.current) {
          scheduleRetry(flushPendingLogs);
          show(`לא ניתן לשמור אירוע לוג בשרת; ניסיון חוזר יתבצע אוטומטית: ${error.message}`, '⚠️', 6000);
        }
      });
    }
    return entry;
  }, [buildEntry, commitEntryToState, flushPendingLogs, updatePending, scheduleRetry, sendEntry, show]);

  const getLogs = useCallback(() => logsRef.current, []);

  const clearLogs = useCallback(() => {
    pendingLogs.current.forEach(entry => updatePending(entry, false));
    logsRef.current = [];
    setLogs([]);
  }, [updatePending]);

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
