import { REVIEW } from '../core/processEvidence';
import { CONTEXT } from '../core/studyCoding';
import { researchTypes } from '../core/researchEvents';
import { LogActionType, Mode } from '../core/types/enums';

const PENDING_LOGS_KEY = 'burrito.pendingLogs';

// Each event gets its own key so another tab cannot overwrite the queue.
export const pendingKey = id => `${PENDING_LOGS_KEY}.${id}`;

export function readStoredPendingLogs() {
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

export function canSyncEntryForAuth(entry, auth, currentSessionId) {
  if (!auth) return false;
  if (auth.role === Mode.STUDENT) {
    if ([REVIEW, CONTEXT, LogActionType.ASSESSMENT_SCORE].includes(entry.actionType) || entry.data?.role === 'researcher') return false;
    if (researchTypes.has(entry.actionType)) return entry.data?.session_id === currentSessionId;
    return !entry.data?.sessionId || entry.data.sessionId === currentSessionId;
  }
  if (auth.role === Mode.RESEARCHER) {
    return [REVIEW, CONTEXT, LogActionType.ASSESSMENT_SCORE].includes(entry.actionType) ||
      (entry.actionType === 'button_click' && entry.data.role === 'researcher' &&
        entry.data.user_id === auth.username);
  }
  return false;
}
