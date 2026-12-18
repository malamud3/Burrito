import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useLogActions } from '../context/LogContext';
import { useSessionContext } from '../context/SessionContext';
import { createRecorder, processState } from '../services/ProcessRecorder';

export function useProcessRecorder(workspace, graph) {
  const { session: { sessionId } } = useSessionContext();
  const { addLog, getLogs } = useLogActions();
  const { pathname } = useLocation();
  const source = useRef('direct');
  const recorder = useMemo(() => createRecorder({
    sessionId, screen: pathname, getLogs, addLog,
  }), [sessionId, pathname, getLogs, addLog]);

  useEffect(() => {
    const hide = () => { if (document.hidden) recorder.flush(); };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', recorder.flush);
    window.addEventListener('blur', recorder.flush);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', recorder.flush);
      window.removeEventListener('blur', recorder.flush);
      recorder.flush();
    };
  }, [recorder]);

  // The first action snapshots both surfaces. Later callbacks only need the recorder.
  const initial = useRef();
  useLayoutEffect(() => { initial.current = processState(workspace, graph); }, [workspace, graph]);
  const recordPage = useCallback((patch, command) => {
    recorder.start(initial.current);
    recorder.workspace(patch, source.current, command);
  }, [recorder]);
  const recordGraph = useCallback(patch => {
    recorder.start(initial.current);
    recorder.graph(patch);
  }, [recorder]);
  return {
    recordPage, recordGraph,
    capture: {
      onClickCapture: e => { source.current = e.target.closest('button') ? 'screen' : 'pointer'; },
      onKeyDownCapture: e => { source.current = e.ctrlKey || e.metaKey ? 'shortcut' : 'direct'; },
      onInputCapture: e => { source.current = e.nativeEvent.inputType === 'insertFromPaste' ? 'paste' : 'direct'; },
      onBlurCapture: recorder.flush,
    },
    finish() {
      const product = processState(workspace, graph);
      recorder.start(product);
      return recorder.finish(product);
    },
  };
}
