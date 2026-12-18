import { LogActionType } from '../core/types/enums';

const milestones = new Set([
  LogActionType.PRE_ASSESSMENT_START,
  LogActionType.PRE_ASSESSMENT_SUBMIT,
  LogActionType.TRANSFER_ASSESSMENT_START,
  LogActionType.TRANSFER_SUBMIT,
  LogActionType.TIME_LIMIT_REACHED,
]);

// One store per provider. Only materialize sorted arrays for views that read them.
// React's useSyncExternalStore requires the same array until that view changes.
export function createLogStore() {
  const entries = new Map();
  const listeners = new Set();
  const notify = () => listeners.forEach(listener => listener());
  function view(include) {
    let snapshot;
    return {
      read() {
        if (!snapshot) {
          snapshot = Array.from(entries.values()).filter(include)
            .sort((a, b) => a.timestamp - b.timestamp);
        }
        return snapshot;
      },
      invalidate(entry, previous) {
        if (!entry || include(entry) || (previous && include(previous))) snapshot = undefined;
      },
    };
  }
  const all = view(() => true);
  const phase = view(entry => milestones.has(entry.actionType));
  const research = view(entry => entry.data?.role !== 'researcher');
  const views = [all, phase, research];

  return {
    getLogs: all.read,
    getPhaseLogs: phase.read,
    getResearchLogs: research.read,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    append(entry) {
      const previous = entries.get(entry.id);
      entries.set(entry.id, entry);
      views.forEach(v => v.invalidate(entry, previous));
      notify();
    },
    replace(...collections) {
      entries.clear();
      for (const collection of collections) {
        for (const entry of collection) if (entry?.id) entries.set(entry.id, entry);
      }
      views.forEach(v => v.invalidate());
      notify();
    },
  };
}
