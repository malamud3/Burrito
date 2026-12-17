// ============================================================
// src/context/SessionContext.jsx
// React adapter for session state and intent-revealing actions.
// ============================================================

import {
  createContext,
  useContext,
  useReducer,
  useMemo,
  useEffect,
  useRef,
  useState,
  useCallback,
} from 'react';
import { Mode } from '../core/types/enums';
import {
  createInitialSessionState,
  normalizeSessionState,
  sessionReducer,
} from '../core/session/sessionState';
import { apiRequest, ApiError } from '../services/apiClient';
import { useNotification } from './NotificationContext';

const SessionContext = createContext(null);

export function SessionProvider({ children }) {
  const [state, dispatch] = useReducer(
    sessionReducer,
    undefined,
    createInitialSessionState,
  );
  const [auth, setAuth] = useState(null);
  const [saveStatus, setSaveStatus] = useState('idle');
  const [isLoading, setIsLoading] = useState(true);
  const { show } = useNotification();
  const saveErrorShown = useRef(false);
  const latestStateRef = useRef(state);
  const authRef = useRef(auth);
  const debounceTimerRef = useRef(null);
  const inFlightSaveRef = useRef(null);
  const pendingSaveRef = useRef(false);
  const skipNextAutoSaveRef = useRef(false);

  latestStateRef.current = state;
  authRef.current = auth;

  const persistSessionSerialized = useCallback(async (explicitState = null) => {
    if (explicitState !== null) {
      latestStateRef.current = explicitState;
    }
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    const currentAuth = authRef.current;
    if (currentAuth?.role !== Mode.STUDENT || !latestStateRef.current.sessionId) {
      return;
    }

    if (inFlightSaveRef.current) {
      pendingSaveRef.current = true;
      await inFlightSaveRef.current.catch(() => {});
      if (pendingSaveRef.current) {
        pendingSaveRef.current = false;
        await persistSessionSerialized();
      }
      return;
    }

    const snapshot = latestStateRef.current;
    setSaveStatus('saving');
    const requestPromise = apiRequest('/session', {
      method: 'PUT',
      body: { session: snapshot },
    })
      .then(() => {
        saveErrorShown.current = false;
        if (latestStateRef.current === snapshot) setSaveStatus('saved');
      })
      .catch(error => {
        if (latestStateRef.current === snapshot) setSaveStatus('error');
        throw error;
      })
      .finally(() => {
        inFlightSaveRef.current = null;
      });

    inFlightSaveRef.current = requestPromise;
    await requestPromise;

    if (pendingSaveRef.current) {
      pendingSaveRef.current = false;
      await persistSessionSerialized();
    }
  }, []);

  useEffect(() => {
    let active = true;
    apiRequest('/auth/me')
      .then(({ user, session: storedSession, sessionId, assessmentOnly }) => {
        if (!active || !user) return;
        skipNextAutoSaveRef.current = true;
        if (user.role === Mode.STUDENT) {
          const restored = storedSession?.sessionId
            ? normalizeSessionState(storedSession)
            : createInitialSessionState();
          dispatch({
            type: 'HYDRATE_SESSION',
            payload: {
              ...restored,
              studentId: user.participantCode,
              sessionId,
              mode: Mode.STUDENT,
              assessmentOnly: assessmentOnly === true,
              isActive: true,
            },
          });
        } else {
          dispatch({
            type: 'HYDRATE_SESSION',
            payload: {
              ...createInitialSessionState(),
              studentId: user.username,
              mode: Mode.RESEARCHER,
              isActive: true,
            },
          });
        }
        setAuth(user);
      })
      .catch((error) => {
        if (error instanceof ApiError && error.status === 401) return;
        if (active) show(`לא ניתן לטעון את הסשן מהשרת: ${error.message}`, '⚠️', 6000);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [show]);

  useEffect(() => {
    if (isLoading || auth?.role !== Mode.STUDENT || !state.sessionId) return undefined;
    if (skipNextAutoSaveRef.current) {
      skipNextAutoSaveRef.current = false;
      return undefined;
    }
    setSaveStatus('saving');
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      persistSessionSerialized().catch(() => {
        if (!saveErrorShown.current) {
          show('השינויים טרם נשמרו. בדקו את החיבור ונסו לשמור שוב.', '⚠️', 6000);
          saveErrorShown.current = true;
        }
      });
    }, 350);
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [auth, isLoading, persistSessionSerialized, show, state]);

  useEffect(() => {
    if (!auth || (saveStatus !== 'saving' && saveStatus !== 'error')) return;
    const warnBeforeLeaving = event => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warnBeforeLeaving);
    return () => window.removeEventListener('beforeunload', warnBeforeLeaving);
  }, [auth, saveStatus]);

  const actions = useMemo(
    () => ({
      login: async ({ mode, studentId, username, password, loginClick, assessmentOnly = false }) => {
        const credentials = mode === Mode.RESEARCHER
          ? { role: Mode.RESEARCHER, username, password }
          : { role: Mode.STUDENT, code: studentId, assessmentOnly: assessmentOnly === true };
        const result = await apiRequest('/auth/login', {
          method: 'POST',
          body: credentials,
        });
        let nextState;
        if (mode === Mode.STUDENT) {
          const restored = result.resumed && result.session?.sessionId
            ? normalizeSessionState(result.session)
            : createInitialSessionState();
          nextState = {
            ...restored,
            studentId: result.user.participantCode,
            sessionId: result.sessionId,
            mode: Mode.STUDENT,
            assessmentOnly: result.assessmentOnly === true,
            isActive: true,
            startTime: restored.startTime || Date.now(),
          };
          if (!result.resumed) {
            await apiRequest('/session', {
              method: 'PUT',
              body: { session: nextState },
            });
          }
        } else {
          nextState = {
            ...createInitialSessionState(),
            studentId: result.user.username,
            mode: Mode.RESEARCHER,
            isActive: true,
            startTime: Date.now(),
          };
        }
        skipNextAutoSaveRef.current = true;
        latestStateRef.current = nextState;
        authRef.current = result.user;
        dispatch({ type: 'HYDRATE_SESSION', payload: nextState });
        setSaveStatus('idle');
        setAuth({ ...result.user, loginClick });
        setIsLoading(false);
        return result;
      },
      logout: async () => {
        await apiRequest('/auth/logout', { method: 'POST' });
        setAuth(null);
        dispatch({ type: 'RESET_SESSION' });
      },
      saveSessionNow: (overrideState = null) => persistSessionSerialized(overrideState),
      setAnswer: (key, value) =>
        dispatch({ type: 'SET_ANSWER', payload: { key, value } }),
      setDetectedDifficulty: (difficulty) =>
        dispatch({ type: 'SET_DETECTED_DIFFICULTY', payload: difficulty }),
      setAnalogTask: (task) => dispatch({ type: 'SET_ANALOG_TASK', payload: task }),
      setHintLevel: (level) => dispatch({ type: 'SET_HINT_LEVEL', payload: level }),
      setEffortRating: (key, value) =>
        dispatch({ type: 'SET_EFFORT_RATING', payload: { key, value } }),
      updateDecompSteps: (steps) =>
        dispatch({ type: 'UPDATE_DECOMP_STEPS', payload: steps }),
      updateAbstractionRows: (rows) =>
        dispatch({ type: 'UPDATE_ABSTRACTION_ROWS', payload: rows }),
      updateAlgoNodes: (nodes) =>
        dispatch({ type: 'UPDATE_ALGO_NODES', payload: nodes }),
      updateRenatoWork: (patch) =>
        dispatch({ type: 'UPDATE_RENATO_WORK', payload: patch }),
      updateTransferAssessment: (patch) =>
        dispatch({ type: 'UPDATE_TRANSFER_ASSESSMENT', payload: patch }),
      updateGraphWork: (patch) =>
        dispatch({ type: 'UPDATE_GRAPH_WORK', payload: patch }),
      endLearning: (endedAt = Date.now()) => {
        dispatch({ type: 'END_LEARNING', payload: endedAt });
        return endedAt;
      },
      startLearning: (startedAt = Date.now()) => {
        dispatch({ type: 'START_LEARNING', payload: startedAt });
        return startedAt;
      },
      updatePreAssessment: (patch) =>
        dispatch({ type: 'UPDATE_PRE_ASSESSMENT', payload: patch }),
      markPreAssessmentSubmitted: (submittedAt = Date.now()) =>
        dispatch({ type: 'SUBMIT_PRE_ASSESSMENT', payload: submittedAt }),
      updateStudyPrompt: (key, value) =>
        dispatch({ type: 'UPDATE_STUDY_PROMPT', payload: { key, value } }),
      resetSession: () => dispatch({ type: 'RESET_SESSION' }),
    }),
    [persistSessionSerialized],
  );

  const value = useMemo(
    () => ({ session: state, auth, isLoading, saveStatus, ...actions }),
    [state, auth, isLoading, saveStatus, actions],
  );

  return (
    <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
  );
}

export function useSessionContext() {
  const context = useContext(SessionContext);
  if (!context) {
    throw new Error('useSessionContext must be used within SessionProvider');
  }
  return context;
}
