const toLogEntry = (row) => ({
  id: row.event_id,
  timestamp: Number(row.timestamp_ms),
  isoTime: row.iso_time,
  serverReceivedAt: row.created_at ? new Date(row.created_at).toISOString() : null,
  actionType: row.action_type,
  skill: row.skill,
  data: row.data,
});

export function createRepository(pool) {
  return {
    async getOrCreateParticipantSession({
      sessionId,
      participantCode,
      activityPath = 'renato',
      assessmentOnly = false,
    }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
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
          await client.query('COMMIT');
          return { session: existing.rows[0], resumed: true };
        }
        await client.query(
          `INSERT INTO participant_sessions
            (session_id, participant_code, activity_path, assessment_only)
           VALUES ($1, $2, $3, $4)`,
          [sessionId, participantCode, activityPath, assessmentOnly],
        );
        await client.query('COMMIT');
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
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },

    async createParticipantSession({
      sessionId,
      participantCode,
      activityPath = 'renato',
      assessmentOnly = false,
    }) {
      await pool.query(
        `INSERT INTO participant_sessions
          (session_id, participant_code, activity_path, assessment_only)
         VALUES ($1, $2, $3, $4)`,
        [sessionId, participantCode, activityPath, assessmentOnly],
      );
    },

    async getParticipantSession(sessionId) {
      const result = await pool.query(
        `SELECT session_id, participant_code, activity_path, assessment_only, state
         FROM participant_sessions WHERE session_id = $1`,
        [sessionId],
      );
      return result.rows[0] || null;
    },

    async saveParticipantSession(sessionId, state) {
      const result = await pool.query(
        `UPDATE participant_sessions
         SET state = $2::jsonb,
             activity_path = $3,
             assessment_only = $4,
             updated_at = NOW()
         WHERE session_id = $1`,
        [
          sessionId,
          JSON.stringify(state),
          state.activityPath || 'renato',
          state.assessmentOnly === true,
        ],
      );
      return result.rowCount === 1;
    },

    async appendEvent(event) {
      const result = await pool.query(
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
    },

    async listEvents({ sessionId = null } = {}) {
      const result = sessionId
        ? await pool.query(
          `SELECT event_id, timestamp_ms, iso_time, created_at, action_type, skill, data
           FROM event_logs WHERE session_id = $1 ORDER BY timestamp_ms, event_id`,
          [sessionId],
        )
        : await pool.query(
          `SELECT event_id, timestamp_ms, iso_time, created_at, action_type, skill, data
           FROM event_logs ORDER BY timestamp_ms, event_id`,
        );
      return result.rows.map(toLogEntry);
    },

    async importLegacy({ importId, session, events }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [importId]);
        const existing = await client.query(
          `SELECT imported_events, imported_sessions
           FROM legacy_imports WHERE import_id = $1`,
          [importId],
        );
        if (existing.rowCount) {
          await client.query('COMMIT');
          return {
            importedEvents: existing.rows[0].imported_events,
            importedSessions: existing.rows[0].imported_sessions,
            alreadyImported: true,
          };
        }

        let importedSessions = 0;
        const insertSession = async ({
          sessionId,
          participantCode,
          activityPath = 'renato',
          assessmentOnly = false,
          state = {},
        }) => {
          if (!sessionId) return;
          const result = await client.query(
            `INSERT INTO participant_sessions
              (session_id, participant_code, activity_path, assessment_only, state)
             VALUES ($1, $2, $3, $4, $5::jsonb)
             ON CONFLICT (session_id) DO NOTHING
             RETURNING session_id`,
            [
              sessionId,
              participantCode || 'legacy-import',
              activityPath,
              assessmentOnly,
              JSON.stringify(state),
            ],
          );
          importedSessions += result.rowCount;
        };

        if (session?.sessionId) {
          await insertSession({
            sessionId: session.sessionId,
            participantCode: session.studentId,
            activityPath: session.activityPath,
            assessmentOnly: session.assessmentOnly === true,
            state: session,
          });
        }

        let importedEvents = 0;
        for (const event of events) {
          const eventSessionId = event.sessionId || null;
          if (eventSessionId) {
            await insertSession({
              sessionId: eventSessionId,
              participantCode: event.data.studentId,
              activityPath: event.data.activityPath,
            });
          }
          const result = await client.query(
            `INSERT INTO event_logs
              (event_id, session_id, timestamp_ms, iso_time, action_type, skill, data)
             VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
             ON CONFLICT (event_id) DO NOTHING
             RETURNING event_id`,
            [
              event.id,
              eventSessionId,
              event.timestamp,
              event.isoTime,
              event.actionType,
              event.skill,
              JSON.stringify(event.data),
            ],
          );
          importedEvents += result.rowCount;
        }

        await client.query(
          `INSERT INTO legacy_imports (import_id, imported_events, imported_sessions)
           VALUES ($1, $2, $3)`,
          [importId, importedEvents, importedSessions],
        );
        await client.query('COMMIT');
        return { importedEvents, importedSessions, alreadyImported: false };
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
  };
}
