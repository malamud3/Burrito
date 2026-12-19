import { isDeepStrictEqual } from 'node:util';
import { FUNCTION_ASSESSMENT_QUESTIONS } from '../src/core/constants/functionAssessments.js';
import { validPages, validDrawing } from '../src/core/processEvidence.js';
import { hasDrawnLine } from '../src/core/graphGeometry.js';
import { LogActionType } from '../src/core/types/enums.js';
import { HttpError } from './httpError.js';

const { PRE_ASSESSMENT_SUBMIT, TRANSFER_SUBMIT } = LogActionType;

export const isSubmission = type => type === PRE_ASSESSMENT_SUBMIT || type === TRANSFER_SUBMIT;

const tables = boxes => Array.isArray(boxes) ? boxes.filter(box => box?.tableColumns) : [];

function checkTableLimit(saved, workspace) {
  const incoming = tables(workspace?.boxes);
  if (incoming.length <= 1) return;
  // Older notebooks may contain multiple tables. Only let those originals survive.
  const existing = new Set(tables(saved.renatoWork?.workspace?.boxes).map(box => box.id));
  if (incoming.some(box => !box.id || !existing.delete(box.id))) {
    throw new HttpError(400, 'אפשר להוסיף טבלה אחת בלבד למחברת.');
  }
}

function studentState(auth, state) {
  return {
    ...state, studentId: auth.participantCode, sessionId: auth.sessionId,
    mode: 'student', assessmentOnly: auth.assessmentOnly, isActive: true,
  };
}

export async function saveDraft(repository, auth, input) {
  const next = studentState(auth, input);
  next.preAssessmentSubmittedAt = null;
  next.transferSubmittedAt = null;
  // Ordinary autosaves need just one conditional UPDATE. PostgreSQL rechecks
  // the condition after waiting for a concurrent submission to commit.
  if (tables(next.renatoWork?.workspace?.boxes).length <= 1 &&
      await repository.saveOpenDraft(auth.sessionId, next)) return;

  const saved = await repository.withParticipantSession(auth.sessionId, async ({ state, save }) => {
    // Only the submission transaction can set a completion time. A delayed save
    // from another tab must also preserve the content that was submitted.
    next.preAssessmentSubmittedAt = state.preAssessmentSubmittedAt ?? null;
    next.transferSubmittedAt = state.transferSubmittedAt ?? null;
    if (next.preAssessmentSubmittedAt != null) {
      next.preAssessmentExpression = state.preAssessmentExpression;
      next.graphWork = state.graphWork;
      next.renatoWork = { ...next.renatoWork, workspace: state.renatoWork?.workspace };
    } else {
      checkTableLimit(state, next.renatoWork?.workspace);
    }
    if (next.transferSubmittedAt != null) next.transferAssessment = state.transferAssessment;
    return save(next);
  });
  if (!saved) throw new HttpError(404, 'הסשן לא נמצא.');
}

function validateSubmission({ actionType, data }) {
  const { workspace, assessment, graph, submittedAt } = data;
  if (submittedAt != null && (!Number.isSafeInteger(submittedAt) || !Number.isFinite(new Date(submittedAt).getTime()))) {
    throw new HttpError(400, 'זמן הגשה לא תקין.');
  }
  if (actionType === TRANSFER_SUBMIT) {
    if (!FUNCTION_ASSESSMENT_QUESTIONS.every(({ key }) =>
      typeof assessment?.[key] === 'string' && assessment[key].trim())) {
      throw new HttpError(400, 'יש להשלים את כל סעיפי הבוחן לפני ההגשה.');
    }
    return;
  }
  const boxes = workspace?.boxes;
  if (!hasDrawnLine(graph)) {
    throw new HttpError(400, 'כדי להגיש, שרטטו קו ביד חופשית או חברו שתי נקודות לקטע.');
  }
  if (!Array.isArray(boxes) || !boxes.length ||
      (data.schemaVersion === 3 && (
        !validPages(boxes) || !validDrawing(graph) || !boxes.some(box => box.text.trim()) ||
        !boxes.some(box => box.id === workspace.selectedBoxId) ||
        new Set(boxes.map(box => box.id)).size !== boxes.length
      ))) {
    throw new HttpError(400, 'נתוני הגשת הבוחן אינם תקינים.');
  }
}

export async function submitAssessment(repository, auth, event) {
  validateSubmission(event);
  const { actionType, data } = event;
  const result = await repository.withParticipantSession(auth.sessionId, async tx => {
    const previous = await tx.findSubmission(actionType);
    if (previous) {
      // A retry can have a fresh timestamp and checkpoint, but never different answers.
      if (previous.id === event.id && ['assessment', 'workspace', 'graph', 'functionExpression'].every(
        key => isDeepStrictEqual(previous.data[key], data[key]),
      )) return { inserted: false, saved: previous };
      throw new HttpError(409, 'הבוחן כבר הוגש. יש לרענן את הדף כדי לראות את אישור ההגשה.');
    }

    const state = studentState(auth, tx.state);
    const time = data.submittedAt ?? event.timestamp;
    if (actionType === PRE_ASSESSMENT_SUBMIT) {
      if (state.preAssessmentExpression && data.functionExpression !== state.preAssessmentExpression) {
        throw new HttpError(409, 'הפונקציה בהגשה שונה מזו של הבוחן שנשמר. יש לרענן את הדף.');
      }
      if (data.functionExpression) state.preAssessmentExpression = data.functionExpression;
      checkTableLimit(state, data.workspace);
      state.preAssessmentSubmittedAt = time;
      state.renatoWork = { ...state.renatoWork, workspace: data.workspace };
      state.graphWork = data.graph ?? state.graphWork;
    } else {
      state.transferSubmittedAt = time;
      state.transferAssessment = data.assessment;
    }
    if (!await tx.append(event)) throw new HttpError(409, 'מזהה האירוע כבר נמצא בשימוש.');
    if (!await tx.save(state)) throw new HttpError(404, 'הסשן לא נמצא.');
    return { inserted: true };
  });
  if (!result) throw new HttpError(404, 'הסשן לא נמצא.');
  return result;
}
