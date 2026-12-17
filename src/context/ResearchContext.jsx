import { createContext, useContext, useLayoutEffect, useMemo, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useSessionContext } from './SessionContext';
import { useLogContext } from './LogContext';
import { createResearchTracker } from '../services/researchTracker';

const ResearchContext = createContext(null);
export const useResearch = () => useContext(ResearchContext);

export function ResearchProvider({ children }) {
  const { auth, session } = useSessionContext();
  const { addLog } = useLogContext();
  const { pathname } = useLocation();
  const loggedLogin = useRef(null);
  const tracker = useMemo(() => {
    if (!auth) return null;
    return createResearchTracker({
      role: auth.role,
      userId: session.studentId,
      sessionId: session.sessionId || auth.auditId,
    }, pathname, addLog);
  }, [auth, session.studentId, session.sessionId, pathname, addLog]);

  useLayoutEffect(() => {
    if (!tracker) return;
    if (auth.loginClick && loggedLogin.current !== auth.loginClick) {
      loggedLogin.current = auth.loginClick;
      tracker.login(auth.loginClick);
    }
    return tracker.listen();
  }, [tracker, auth]);

  return <ResearchContext.Provider value={tracker}>{children}</ResearchContext.Provider>;
}
