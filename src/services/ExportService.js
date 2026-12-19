import { pilotRows } from './PilotReport';
import { reviewDimensions } from '../core/processEvidence';
import { background, links, connectionCounts } from '../core/studyCoding';
import { correctionDuration } from './ProcessMeasures';
// ============================================================
// src/services/ExportService.js
// Single Responsibility: turning session data into downloadable files.
// ============================================================

import { formatTimestamp } from '../core/utils/timeFormatter';
import {
  getAssessmentScoringRecords,
  getLatestAssessmentScores,
} from './AssessmentScoringService';
import { FUNCTION_ASSESSMENT_QUESTIONS, PRE_ASSESSMENT_FUNCTION, LEGACY_PRE_ASSESSMENT_FUNCTION } from '../core/constants/functionAssessments';
import { LogActionType } from '../core/types/enums';

function triggerDownload(content, filename, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function logsToJSON(logs, session) {
  const sessions = new Map();
  const assessmentScores = getLatestAssessmentScores(logs);
  logs.forEach((entry) => {
    const sessionId = entry.data?.sessionId;
    if (!sessionId) return;
    const metadata = sessions.get(sessionId) || {
      studentId: entry.data?.studentId || '',
      sessionId,
      activityPath: entry.data?.activityPath || '',
      mode: entry.data?.mode || '',
    };
    if (entry.actionType === 'activity_start') {
      Object.assign(metadata, {
        studentId: entry.data.studentId,
        activityPath: entry.data.activityPath,
        mode: entry.data.mode,
        allocation: entry.data.method
          ? {
            method: entry.data.method,
            allocationIndex: entry.data.allocationIndex,
            blockNumber: entry.data.blockNumber,
            positionInBlock: entry.data.positionInBlock,
          }
          : null,
        startTime: entry.timestamp,
      });
    }
    sessions.set(sessionId, metadata);
  });
  assessmentScores.forEach((scores, sessionId) => {
    const metadata = sessions.get(sessionId) || { sessionId };
    metadata.assessmentScores = scores;
    sessions.set(sessionId, metadata);
  });

  return JSON.stringify(
    {
      schemaVersion: 2,
      exportedAt: formatTimestamp(),
      session: {
        studentId: session.studentId,
        sessionId: session.sessionId,
        activityPath: session.activityPath,
        mode: session.mode,
        startTime: session.startTime,
        learningStartedAt: session.learningStartedAt,
        preAssessmentSubmittedAt: session.preAssessmentSubmittedAt,
        learningEndedAt: session.learningEndedAt,
        preAssessment: session.preAssessment,
        studyPrompts: session.studyPrompts,
        renatoWork: session.renatoWork,
        graphWork: session.graphWork,
        transferAssessment: session.transferAssessment,
        assessmentScores: assessmentScores.get(session.sessionId) || {},
      },
      sessions: Array.from(sessions.values()),
      logs,
    },
    null,
    2,
  );
}

const csvEscape = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;

export function logsToCSV(logs) {
  const header = ['id', 'isoTime', 'timestamp', 'actionType', 'skill', 'data'];
  const rows = logs.map((l) =>
    [l.id, l.isoTime, l.timestamp, l.actionType, l.skill || '', JSON.stringify(l.data)]
      .map(csvEscape)
      .join(','),
  );
  // BOM so Excel opens Hebrew correctly
  return '\uFEFF' + [header.join(','), ...rows].join('\n');
}

export function logsToAssessmentScoresCSV(logs) {
  const sessionPaths = new Map();
  logs.forEach((entry) => {
    const sessionId = entry.data?.sessionId;
    const activityPath = entry.data?.activityPath;
    if (
      sessionId &&
      activityPath &&
      [LogActionType.ACTIVITY_START, LogActionType.TRANSFER_SUBMIT].includes(entry.actionType)
    ) {
      sessionPaths.set(sessionId, activityPath);
    }
  });

  const sessions = new Map();
  getAssessmentScoringRecords(logs).forEach((record) => {
    const session = sessions.get(record.sessionId) || {
      sessionId: record.sessionId,
      preAssessment: null,
      transferAssessment: null,
    };
    session[record.assessmentType] = record;
    sessions.set(record.sessionId, session);
  });

  const assessmentColumns = ['preAssessment', 'transferAssessment'];
  const header = [
    'sessionId',
    'activityPath',
    'preStatus',
    'preTotal',
    'preMaxScore',
    'preRubricVersion',
    'transferStatus',
    'transferTotal',
    'transferMaxScore',
    'transferRubricVersion',
    ...FUNCTION_ASSESSMENT_QUESTIONS.flatMap(({ key }) =>
      assessmentColumns.map((assessmentType) => `${assessmentType}_${key}`)),
  ];
  const rows = Array.from(sessions.values()).map((session) => {
    const status = (record) => (
      !record ? 'not_submitted' : record.total === null ? 'unscored' : 'scored'
    );
    const values = [
      session.sessionId,
      sessionPaths.get(session.sessionId) || '',
      status(session.preAssessment),
      session.preAssessment?.total ?? '',
      session.preAssessment ? session.preAssessment.maxScore : '',
      session.preAssessment?.rubricVersion ?? '',
      status(session.transferAssessment),
      session.transferAssessment?.total ?? '',
      session.transferAssessment ? session.transferAssessment.maxScore : '',
      session.transferAssessment?.rubricVersion ?? '',
      ...FUNCTION_ASSESSMENT_QUESTIONS.flatMap(({ key }) =>
        assessmentColumns.map((assessmentType) => session[assessmentType]?.scores[key] ?? '')),
    ];
    return values.map(csvEscape).join(',');
  });

  return '\uFEFF' + [header.join(','), ...rows].join('\n');
}

export function downloadJSON(logs, session) {
  const name = `burrito_${session.studentId || 'session'}_${Date.now()}.json`;
  triggerDownload(logsToJSON(logs, session), name, 'application/json');
}

export function downloadCSV(logs, session) {
  const name = `burrito_${session.studentId || 'session'}_${Date.now()}.csv`;
  triggerDownload(logsToCSV(logs), name, 'text/csv;charset=utf-8');
}

export function downloadAssessmentScoresCSV(logs) {
  const name = `burrito_assessment_scores_${Date.now()}.csv`;
  triggerDownload(logsToAssessmentScoresCSV(logs), name, 'text/csv;charset=utf-8');
}

function researchCSV(rows) {
  if (!rows.length) return '';
  const columns = Object.keys(rows[0]);
  const lines = rows.map(row => columns.map(column => {
    const value = row[column];
    // Spreadsheet programs may evaluate a participant-provided title as a formula.
    const text = typeof value === 'string' && /^\s*[=+@-]./.test(value) ? "'" + value : value;
    return csvEscape(text);
  }).join(','));
  return '\uFEFF' + [columns.join(','), ...lines].join('\r\n');
}

export function researchToCSV(report, table) {
  if (table === 'pilot') return researchCSV(pilotRows(report.sessions));
  const codes = new Map();
  return researchCSV(report.sessions.flatMap((session, i) => {
    if (table === 'steps') return session.process.activity.steps.map(step => ({ case_number: i + 1, ...step }));
    if (table === 'coded') {
      const { process, scores } = session;
      const a = process.activity;
      const context = process.contexts.at(-1)?.fields;
      const reviews = process.reviews.length ? process.reviews : [null];
      return reviews.map((review, index) => {
        const coding = review?.version >= 3 ? review : null;
        const counts = connectionCounts(coding);
        if (review && !codes.has(review.reviewerCode)) codes.set(review.reviewerCode, codes.size + 1);
        return {
          task: [PRE_ASSESSMENT_FUNCTION, LEGACY_PRE_ASSESSMENT_FUNCTION].find(fn => fn.expression === process.task?.expression)?.name,
          case_number: i + 1, review_number: review ? index + 1 : null,
          reviewer_number: review ? codes.get(review.reviewerCode) : null,
          submitted: session.pre_assessment_submitted, score: scores.preAssessment?.total,
          maximum: scores.preAssessment?.maxScore,
          rubric: Number.isInteger(scores.preAssessment?.rubricVersion) ? scores.preAssessment.rubricVersion : null,
          revisions: process.recovered,
          displayed_score: Number.isInteger(review?.displayedScore?.total) ? review.displayedScore.total : null,
          displayed_maximum: Number.isInteger(review?.displayedScore?.maximum) ? review.displayedScore.maximum : null,
          issues: process.issues.length + session.issues.length, submission_matched: process.matches,
          drawing: process.submission ? !!process.submission.graph?.graphStrokes?.length : null,
          reviewer: review?.reviewer, condition: review?.condition,
          review_version: review?.version, reference_status: review?.referenceStatus,
          presentation_version: review ? (review.presentationVersion === 2 ? 2 : 1) : null,
          start_revision: process.revisions.find(r => r.revisionId === review?.startRevisionId)?.index,
          end_revision: process.revisions.find(r => r.revisionId === review?.revisionId)?.index,
          ...Object.fromEntries(Object.keys(reviewDimensions(3)).map(key => [key,
            Object.hasOwn(reviewDimensions(review?.version), key) ? review?.ratings?.[key] : null])),
          first_action_ms: a.first_action_ms, first_edit_ms: a.first_edit_ms, elapsed_ms: a.elapsed_ms,
          first_component: a.first_component, edits: a.edits, pages_created: a.pages_created,
          plan_availability: a.planning?.availability, plan_openings: a.planning?.openings,
          plan_titled_pages: a.planning?.titled_pages, plan_finding_pages: a.planning?.finding_pages,
          plan_pins: a.planning?.pins,
          plan_focus_ms: session.focus_ms?.plan, notebook_focus_ms: session.focus_ms?.notebook,
          graph_focus_ms: session.focus_ms?.graph, unclassified_focus_ms: session.focus_ms?.unknown,
          transitions: a.transitions, returns: a.returns, interrupted: a.interrupted,
          gap_threshold_ms: a.gap_threshold_ms, gaps: a.gaps.length,
          longest_gap_ms: a.gaps.reduce((n, gap) => Math.max(n, gap.duration_ms), 0) || null,
          account: coding?.account, correction_scope: coding?.correction?.scope,
          correction_source: coding?.correction?.source, correction_interval_ms: correctionDuration(process, coding),
          links_used: counts?.used, links_assessed: counts?.assessed, links_unknown: counts?.unknown,
          ...Object.fromEntries(Object.keys(links).map(key => ['link_' + key, coding?.connections?.states[key]])),
          ...Object.fromEntries(Object.keys(background).map(key => ['context_' + key, context?.[key]])),
        };
      });
    }
    const { session_id, user_id } = session;
    if (table === 'events') return session.events.map(({ metadata, ...event }) => ({
      ...event, screen: metadata.screen, stream_id: metadata.stream_id,
      sequence: metadata.sequence, visit_id: metadata.visit_id, metadata: JSON.stringify(metadata),
    }));
    if (table === 'buttons') return session.buttons.map(row => ({ session_id, user_id, ...row }));
    return session.boxes.map(row => ({
      session_id, user_id, ...row,
      pre_assessment_submitted: session.pre_assessment_submitted,
      pre_score: session.scores.preAssessment?.total,
      transfer_score: session.scores.transferAssessment?.total,
      session_issues: session.issues.length,
    }));
  }));
}

export function downloadResearchReport(report, table) {
  const stem = `burrito_research_${Date.now()}`;
  if (table === 'json') {
    triggerDownload(JSON.stringify(report, null, 2), stem + '.json', 'application/json');
  } else {
    triggerDownload(researchToCSV(report, table), `${stem}_${table}.csv`, 'text/csv;charset=utf-8');
  }
}
