import { REVIEW, REVISION } from '../core/processEvidence';
import { processReport } from './ProcessReplay';
import { CONTEXT } from '../core/studyCoding';
import { researchTypes, validResearchEvent } from '../core/researchEvents';
import { getLatestAssessmentScores } from './AssessmentScoringService';

function compareEvents(a, b) {
  const left = a.data.metadata;
  const right = b.data.metadata;
  return a.timestamp - b.timestamp || left.stream_id.localeCompare(right.stream_id) ||
    left.sequence - right.sequence;
}

function summarize(sessionId, logs, scores) {
  const rows = new Map();
  const buttons = new Map();
  const visits = new Map();
  const issues = [];
  const events = [];
  let removedOverlap = 0;
  const sequences = new Map();

  const ordered = logs.filter(entry => {
    if (validResearchEvent(entry)) return true;
    issues.push({ reason: 'invalid_event', event_id: entry.id });
    return false;
  }).sort(compareEvents);

  for (const entry of ordered) {
    const { sessionId: _session, studentId: _student, ...event } = entry.data;
    const { box_id, box_title, box_type, event_type, metadata } = event;
    const { screen, visit_id, stream_id } = metadata;
    const expected = (sequences.get(stream_id) || 0) + 1;
    if (metadata.sequence !== expected) {
      issues.push({ reason: 'sequence_gap', event_id: entry.id, expected, received: metadata.sequence });
    }
    sequences.set(stream_id, metadata.sequence);
    events.push({ event_id: entry.id, ...event, server_received_at: entry.serverReceivedAt ?? null });
    const key = JSON.stringify([screen, box_id]);
    if (!rows.has(key)) {
      rows.set(key, {
        screen, box_id, box_type, box_title,
        entries: 0, completed_visits: 0, duration_ms: 0, clicks: 0,
        created: 0, renamed: 0, toggled: 0, deleted: 0,
      });
    }
    const row = rows.get(key);
    row.box_title = box_title;
    switch (event_type) {
      case 'box_enter':
      case 'box_exit': {
        const visitKey = JSON.stringify([stream_id, visit_id, key]);
        const visit = visits.get(visitKey) || { row, stream_id, visit_id };
        if (visit[event_type]) issues.push({ reason: 'duplicate_boundary', event_id: entry.id });
        else visit[event_type] = entry;
        visits.set(visitKey, visit);
        if (event_type === 'box_enter') row.entries++;
        break;
      }
      case 'button_click': {
        row.clicks++;
        const { button_id, button_label, button_group } = event;
        const id = JSON.stringify([key, button_id, button_label]);
        const button = buttons.get(id) || { screen, box_id, button_id, button_label, button_group, clicks: 0 };
        button.clicks++;
        buttons.set(id, button);
        break;
      }
      case 'box_create': row.created++; break;
      case 'box_rename': row.renamed++; break;
      case 'box_toggle': row.toggled++; break;
      case 'box_delete': row.deleted++; break;
    }
  }

  // A missing boundary is not evidence of time spent. Overlapping tabs share one timeline.
  let coveredUntil = -Infinity;
  const pairs = [];
  for (const visit of visits.values()) {
    if (!visit.box_enter || !visit.box_exit) {
      issues.push({ reason: visit.box_enter ? 'missing_exit' : 'missing_enter', visit_id: visit.visit_id });
    } else pairs.push(visit);
  }
  pairs.sort((a, b) => compareEvents(a.box_enter, b.box_enter));
  const focus = { plan: 0, notebook: 0, graph: 0, unknown: 0 };
  for (const { box_enter: start, box_exit: end, row, visit_id } of pairs) {
    const duration = end.data.duration_ms;
    if (end.timestamp < start.timestamp || end.data.metadata.sequence <= start.data.metadata.sequence ||
        Math.abs(end.timestamp - start.timestamp - duration) > 1000) {
      issues.push({ reason: 'inconsistent_time', visit_id });
      continue;
    }
    const overlap = Math.min(duration, Math.max(0, coveredUntil - start.timestamp));
    if (overlap) {
      removedOverlap += overlap;
      issues.push({ reason: 'overlap', visit_id, removed_ms: overlap });
    }
    row.completed_visits++;
    row.duration_ms += duration - overlap;
    const view = start.data.metadata.workspace_view;
    const area = start.data.box_type === 'graph' ? 'graph'
      : view === 'plan' || view === 'notebook' ? view : 'unknown';
    focus[area] += duration - overlap;
    coveredUntil = Math.max(coveredUntil, end.timestamp);
  }

  const boxes = [...rows.values()];
  return {
    session_id: sessionId,
    focus_ms: focus,
    user_id: logs[0]?.data.user_id,
    first_event: events[0]?.timestamp,
    last_event: events.at(-1)?.timestamp,
    duration_ms: boxes.reduce((sum, row) => sum + row.duration_ms, 0),
    clicks: boxes.reduce((sum, row) => sum + row.clicks, 0),
    overlap_removed_ms: removedOverlap,
    scores: scores || {},
    boxes,
    buttons: [...buttons.values()].map(button => ({
      ...button,
      box_title: rows.get(JSON.stringify([button.screen, button.box_id])).box_title,
    })),
    issues, events,
  };
}

export function buildResearchReport(logs) {
  const groups = new Map();
  const seen = new Set();
  const evidence = new Map();
  const knownSessions = new Set();
  const scores = getLatestAssessmentScores(logs);
  for (const entry of logs) {
    const { actionType, data, id } = entry;
    if (data?.sessionId && data.studentId && actionType !== 'assessment_score') knownSessions.add(data.sessionId);
    if ([REVISION, REVIEW, CONTEXT, 'pre_assessment_start', 'pre_assessment_submit'].includes(actionType) && data?.sessionId && !seen.has(id)) {
      seen.add(id);
      if (!evidence.has(data.sessionId)) evidence.set(data.sessionId, []);
      evidence.get(data.sessionId).push(entry);
      if (![REVIEW, CONTEXT].includes(actionType) && !groups.has(data.sessionId)) groups.set(data.sessionId, []);
    }
    if (!researchTypes.has(actionType) || data?.role !== 'student' || !data.session_id || seen.has(id)) continue;
    seen.add(id);
    if (!groups.has(data.session_id)) groups.set(data.session_id, []);
    groups.get(data.session_id).push(entry);
  }
  return {
    schema_version: 3,
    untracked_sessions: [...knownSessions].filter(id => !groups.has(id)).length,
    generated_at: new Date().toISOString(),
    sessions: Array.from(groups, ([id, entries]) => {
      const session = summarize(id, entries, scores.get(id));
      const process = processReport(evidence.get(id), session.events);
      if (!entries.length) {
        session.user_id = evidence.get(id).find(entry => entry.data.studentId)?.data.studentId || 'לא ידוע';
        session.issues.push({ reason: 'missing_interactions' });
      }
      return { ...session, process, pre_assessment_submitted: !!process.submission };
    }),
  };
}
