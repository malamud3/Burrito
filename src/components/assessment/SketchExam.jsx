import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSessionContext } from '../../context/SessionContext';
import { useLogActions } from '../../context/LogContext';
import { useNotification } from '../../context/NotificationContext';
import { useLogger } from '../../hooks/useLogger';
import { useProcessRecorder } from '../../hooks/useProcessRecorder';
import { LogActionType } from '../../core/types/enums';
import { LEGACY_PRE_ASSESSMENT_FUNCTION, PRE_ASSESSMENT_FUNCTION } from '../../core/constants/functionAssessments';
import { generateLogId } from '../../core/utils/idGenerator';
import { hasDrawnLine } from '../../core/graphGeometry';
import FunctionSketchAssessmentView from './FunctionSketchAssessmentView';

const planningVersion = 1;

// Routing and variant-specific labels stay in the two entry screens.
export default function SketchExam({ completionPath, submitLabel, field, activityVariant }) {
  const { session, updateGraphWork, updateRenatoWork, markPreAssessmentSubmitted } = useSessionContext();
  const { store } = useLogActions();
  const { log, logAndSync } = useLogger();
  const { show } = useNotification();
  const navigate = useNavigate();
  const assessmentFunction = session.preAssessmentExpression === LEGACY_PRE_ASSESSMENT_FUNCTION.expression
    ? LEGACY_PRE_ASSESSMENT_FUNCTION : PRE_ASSESSMENT_FUNCTION;
  const graph = session.graphWork;
  const workspace = session.renatoWork.workspace;
  const { recordPage, recordGraph, capture, finish } = useProcessRecorder(workspace, graph);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const submissionId = useRef(null);
  const initialized = useRef(false);

  // Commit the initial drawing mode before the first editable frame is visible.
  useLayoutEffect(() => {
    if (initialized.current || !session.isActive || session.preAssessmentSubmittedAt) return;
    initialized.current = true;
    const started = store.getPhaseLogs().some(entry =>
      entry.actionType === LogActionType.PRE_ASSESSMENT_START && entry.data?.sessionId === session.sessionId);
    if (!started) log(LogActionType.PRE_ASSESSMENT_START, {
      functionExpression: assessmentFunction.expression, activityVariant, planningVersion,
    });
    if (!graph.drawMode && !graph.graphStrokes.length) {
      updateGraphWork({ drawMode: true });
      log(LogActionType.EDIT, { field: field + '.graph', changed: ['drawMode'] });
    }
  }, [store, session.isActive, session.sessionId, session.preAssessmentSubmittedAt, log,
    graph.drawMode, graph.graphStrokes.length, updateGraphWork, field, activityVariant, assessmentFunction]);

  const changeWorkspace = useCallback((patch, command) => {
    recordPage(patch, command);
    updateRenatoWork({ workspace: { ...workspace, ...patch } });
  }, [workspace, recordPage, updateRenatoWork]);

  const blurWorkspace = useCallback(() => {
    log(LogActionType.EDIT, { field: field + '.workspace', selectedBoxId: workspace.selectedBoxId });
  }, [log, field, workspace.selectedBoxId]);

  const changeGraph = useCallback(patch => {
    recordGraph(patch);
    updateGraphWork(patch);
    log(LogActionType.EDIT, { field: field + '.graph', changed: Object.keys(patch) });
  }, [recordGraph, updateGraphWork, log, field]);

  const hasWriting = workspace.boxes.some(box => box.text.trim());
  const hasDrawing = hasDrawnLine(graph);
  async function submit() {
    if (inFlight.current || !hasWriting || !hasDrawing || session.preAssessmentSubmittedAt) return;
    inFlight.current = true;
    setSaving(true);
    submissionId.current ??= generateLogId();
    try {
      const submittedAt = Date.now();
      const confirmed = await logAndSync(LogActionType.PRE_ASSESSMENT_SUBMIT, {
        schemaVersion: 3, revisionId: finish(), submittedAt, activityVariant, planningVersion,
        functionExpression: assessmentFunction.expression,
        assessment: { draft: workspace.text }, graph, workspace,
      }, null, submissionId.current);
      markPreAssessmentSubmitted(confirmed.data.submittedAt ?? confirmed.timestamp);
      navigate(completionPath, { replace: true });
    } catch (error) {
      show(error.status === 409 ? error.message : `לא ניתן לשמור את ההגשה בשרת. ${error.message}`, '⚠️', 7000);
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return <FunctionSketchAssessmentView
    title="בוחן מקדים" assessmentFunction={assessmentFunction}
    workspace={workspace} graphWork={graph} capture={capture} hasWriting={hasWriting} hasDrawing={hasDrawing}
    onWorkspaceChange={changeWorkspace} onWorkspaceBlur={blurWorkspace} onGraphUpdate={changeGraph}
    onSubmit={submit} submitDisabled={saving}
    submitLabel={saving ? 'שומר ומגיש...' : submitLabel}
  />;
}
