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
  useSyncExternalStore,
} from 'react';
import { generateLogId } from '../core/utils/idGenerator';
import { researchTypes } from '../core/researchEvents';
import { apiRequest, ApiError, loadLogs } from '../services/apiClient';
import { useNotification } from './NotificationContext';
import { useSessionContext } from './SessionContext';
import { createLogStore } from '../services/logStore';
import { canSyncEntryForAuth, pendingKey, readStoredPendingLogs } from '../services/pendingLogs';
import { REVISION } from '../core/processEvidence';
import { Mode } from '../core/types/enums';

const LogContext = createContext(null);
const BASE_RETRY_MS = 2000;
const MAX_RETRY_MS = 30000;

function isPermanentClientError(error) {
  return error instanceof ApiError && [400, 413].includes(error.status);
}

export function LogProvider({ children }) {
  const [store] = useState(createLogStore);
  const [loadedFor, setLoadedFor] = useState(null);
  const [failedFor, setFailedFor] = useState(null);
  const retryLoad = useCallback(() => setFailedFor(null), []);
  const initialQueueRef = useRef(null);
  if (!initialQueueRef.current) initialQueueRef.current = readStoredPendingLogs();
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

  const { append: commitEntryToState, getLogs } = store;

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
    if (isSessionLoading || (auth && failedFor === auth)) return;
    if (!auth) {
      store.replace();
      setLoadedFor(null);
      return;
    }

    const controller = new AbortController();
    loadLogs(controller.signal)
      .then(remoteLogs => {
        if (controller.signal.aborted) return;
        const localUnconfirmed = [...pendingLogs.current.values()].filter((entry) =>
          canSyncEntryForAuth(entry, auth, session.sessionId),
        );
        const recent = getLogs().filter(entry =>
          canSyncEntryForAuth(entry, auth, session.sessionId));
        store.replace(recent, remoteLogs, localUnconfirmed);
        setLoadedFor(auth);
        flushPendingLogs();
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailedFor(auth);
      });
    return () => controller.abort();
  }, [auth, session.sessionId, isSessionLoading, flushPendingLogs, store, getLogs, failedFor]);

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
      throw new Error('אין הרשאה לשמור את האירוע במפגש הנוכחי.');
    }

    if (authRef.current.role === Mode.STUDENT) await flushPendingLogs({ required: true });
    const result = await apiRequest('/logs', { method: 'POST', body: entry });
    const confirmed = result?.saved ?? entry;
    commitEntryToState(confirmed);
    return confirmed;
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

  const clearLogs = useCallback(() => {
    pendingLogs.current.forEach(entry => updatePending(entry, false));
    store.replace();
  }, [updatePending, store]);

  const loadFailed = Boolean(auth && auth === failedFor);
  const isLoading = isSessionLoading || (auth !== loadedFor && !loadFailed);

  const value = useMemo(
    () => ({
      store, loadFailed, retryLoad,
      isLoading,
      addLog,
      addLogAndSync,
      flushPendingLogs,
      getLogs,
      clearLogs,
    }),
    [store, isLoading, loadFailed, retryLoad, addLog, addLogAndSync, flushPendingLogs, getLogs, clearLogs],
  );

  return <LogContext.Provider value={value}>{children}</LogContext.Provider>;
}

export function useLogActions() {
  const ctx = useContext(LogContext);
  if (!ctx) throw new Error('useLogActions must be used within LogProvider');
  return ctx;
}

export function usePhaseLogs() {
  const { store } = useLogActions();
  return useSyncExternalStore(store.subscribe, store.getPhaseLogs);
}

export function useResearchLogs() {
  const { store } = useLogActions();
  return useSyncExternalStore(store.subscribe, store.getResearchLogs);
}

export function useLogContext() {
  const actions = useLogActions();
  const logs = useSyncExternalStore(actions.store.subscribe, actions.getLogs);
  return { ...actions, logs };
}
