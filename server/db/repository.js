import { transaction } from './transaction.js';

const toLogEntry = (row) => ({
  id: row.event_id,
  timestamp: Number(row.timestamp_ms),
  isoTime: row.iso_time,
  serverReceivedAt: row.created_at ? new Date(row.created_at).toISOString() : null,
  actionType: row.action_type,
  skill: row.skill,
  data: row.data,
});

async function saveParticipantSession(client, sessionId, state, onlyOpen = false) {
  const result = await client.query(
    `UPDATE participant_sessions
     SET state = $2::jsonb,
         activity_path = $3,
         assessment_only = $4,
         updated_at = NOW()
     WHERE session_id = $1
       AND (NOT $5::boolean OR (state->>'preAssessmentSubmittedAt' IS NULL
                               AND state->>'transferSubmittedAt' IS NULL))`,
    [
      sessionId,
      JSON.stringify(state),
      state.activityPath || 'renato',
      state.assessmentOnly === true,
      onlyOpen,
    ],
  );
  return result.rowCount === 1;
}

async function appendEvent(client, event) {
  const result = await client.query(
    `INSERT INTO event_logs
      (event_id, session_id, timestamp_ms, iso_time, action_type, skill, data)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
     ON CONFLICT (event_id) DO NOTHING
     RETURNING event_id`,
    [
      event.id,
      event.sessionId,
      event.timestamp,
      event.isoTime,
      event.actionType,
      event.skill,
      JSON.stringify(event.data),
    ],
  );
  return result.rowCount === 1;
}

export function createRepository(pool) {
  return {
    async getOrCreateParticipantSession({
      sessionId,
      participantCode,
      activityPath = 'renato',
      assessmentOnly = false,
    }) {
      return transaction(pool, async client => {
        await client.query(
          'SELECT pg_advisory_xact_lock(hashtext($1))',
          [`participant:${participantCode}:${assessmentOnly}`],
        );
        const existing = await client.query(
          `SELECT session_id, participant_code, activity_path, assessment_only, state
           FROM participant_sessions
           WHERE participant_code = $1 AND assessment_only = $2
           ORDER BY created_at DESC
           LIMIT 1`,
          [participantCode, assessmentOnly],
        );
        if (existing.rowCount) {
          return { session: existing.rows[0], resumed: true };
        }
        await client.query(
          `INSERT INTO participant_sessions
            (session_id, participant_code, activity_path, assessment_only)
           VALUES ($1, $2, $3, $4)`,
          [sessionId, participantCode, activityPath, assessmentOnly],
        );
        return {
          session: {
            session_id: sessionId,
            participant_code: participantCode,
            activity_path: activityPath,
            assessment_only: assessmentOnly,
            state: {},
          },
          resumed: false,
        };
      });
    },

    async getParticipantSession(sessionId) {
      const result = await pool.query(
        `SELECT session_id, participant_code, activity_path, assessment_only, state
         FROM participant_sessions WHERE session_id = $1`,
        [sessionId],
      );
      return result.rows[0] || null;
    },

    appendEvent: event => appendEvent(pool, event),
    saveOpenDraft: (sessionId, state) => saveParticipantSession(pool, sessionId, state, true),

    // Serialize writes for this participant only. The row lock lasts until commit.
    async withParticipantSession(sessionId, work) {
      return transaction(pool, async client => {
        const { rows } = await client.query(
          'SELECT state FROM participant_sessions WHERE session_id = $1 FOR UPDATE', [sessionId],
        );
        if (!rows.length) return null;
        return work({
          state: rows[0].state,
          save: state => saveParticipantSession(client, sessionId, state),
          append: event => appendEvent(client, event),
          async findSubmission(actionType) {
            const result = await client.query(
              `SELECT event_id, timestamp_ms, iso_time, created_at, action_type, skill, data FROM event_logs
               WHERE session_id = $1 AND action_type = $2
               ORDER BY timestamp_ms, event_id LIMIT 1`, [sessionId, actionType],
            );
            return result.rowCount ? toLogEntry(result.rows[0]) : null;
          },
        });
      });
    },

    async listEvents({ sessionId = null, exclude = [], after = null, limit = null } = {}) {
      const result = await pool.query(
        `SELECT event_id, timestamp_ms, iso_time, created_at, action_type, skill, data
         FROM event_logs
         WHERE ($1::text IS NULL OR session_id = $1)
           AND action_type <> ALL($2::text[])
           AND ($3::bigint IS NULL OR (timestamp_ms, event_id) > ($3, $4))
         ORDER BY timestamp_ms, event_id LIMIT $5`,
        [sessionId, exclude, after?.timestamp, after?.id, limit],
      );
      return result.rows.map(toLogEntry);
    },

    async importLegacy({ importId, session, events }) {
      return transaction(pool, async client => {
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [importId]);
        const existing = await client.query(
          `SELECT imported_events, imported_sessions
           FROM legacy_imports WHERE import_id = $1`,
          [importId],
        );
        if (existing.rowCount) {
          return {
            importedEvents: existing.rows[0].imported_events,
            importedSessions: existing.rows[0].imported_sessions,
            alreadyImported: true,
          };
        }

        // Preserve the explicit session first, then the first event for each
        // other session. Even a full import uses only two bulk inserts.
        const sessions = new Map();
        function addSession(id, source, state = {}) {
          if (!id || sessions.has(id)) return;
          sessions.set(id, {
            id, participant: source.studentId || 'legacy-import',
            activity: source.activityPath || 'renato',
            exam: state.assessmentOnly === true, state,
          });
        }
        if (session) addSession(session.sessionId, session, session);
        for (const event of events) addSession(event.sessionId, event.data);

        const { rowCount: importedSessions } = await client.query(
          `INSERT INTO participant_sessions
             (session_id, participant_code, activity_path, assessment_only, state)
           SELECT id, participant, activity, exam, state
           FROM jsonb_to_recordset($1::jsonb) AS s(
             id text, participant text, activity text, exam boolean, state jsonb)
           ON CONFLICT (session_id) DO NOTHING`,
          [JSON.stringify([...sessions.values()])],
        );
        const { rowCount: importedEvents } = await client.query(
          `INSERT INTO event_logs
             (event_id, session_id, timestamp_ms, iso_time, action_type, skill, data)
           SELECT id, "sessionId", "timestamp", "isoTime", "actionType", skill, data
           FROM jsonb_to_recordset($1::jsonb) AS e(
             id text, "sessionId" text, "timestamp" bigint, "isoTime" text,
             "actionType" text, skill text, data jsonb)
           ON CONFLICT (event_id) DO NOTHING`,
          [JSON.stringify(events)],
        );

        await client.query(
          `INSERT INTO legacy_imports (import_id, imported_events, imported_sessions)
           VALUES ($1, $2, $3)`,
          [importId, importedEvents, importedSessions],
        );
        return { importedEvents, importedSessions, alreadyImported: false };
      });
    },
  };
}
