// @vitest-environment node

import bcrypt from 'bcryptjs';
import request from 'supertest';
import { beforeEach, describe, expect, test } from 'vitest';
import { createApp } from './app.js';
import { FUNCTION_ASSESSMENT_QUESTIONS, PRE_ASSESSMENT_FUNCTION, LEGACY_PRE_ASSESSMENT_FUNCTION } from '../src/core/constants/functionAssessments.js';
import { ASSESSMENT_ANSWER_KEYS } from './constants/assessmentAnswerKeys.js';

const makeRepository = () => {
  const sessions = new Map();
  const events = new Map();
  const imports = new Map();

  return {
    sessions,
    events,
    async getOrCreateParticipantSession(input) {
      const existing = [...sessions.values()].find((session) => (
        session.participantCode === input.participantCode
        && session.assessmentOnly === input.assessmentOnly
      ));
      if (existing) {
        return {
          session: {
            session_id: existing.sessionId,
            participant_code: existing.participantCode,
            activity_path: existing.activityPath,
            assessment_only: existing.assessmentOnly,
            state: existing.state,
          },
          resumed: true,
        };
      }
      const session = {
        sessionId: input.sessionId,
        participantCode: input.participantCode,
        activityPath: input.activityPath,
        assessmentOnly: input.assessmentOnly,
        state: {},
      };
      sessions.set(session.sessionId, session);
      return {
        session: {
          session_id: session.sessionId,
          participant_code: session.participantCode,
          activity_path: session.activityPath,
          assessment_only: session.assessmentOnly,
          state: session.state,
        },
        resumed: false,
      };
    },
    async getParticipantSession(sessionId) {
      return sessions.get(sessionId) || null;
    },
    async withParticipantSession(sessionId, work) {
      const session = sessions.get(sessionId);
      if (!session) return null;
      return work({
        state: session.state,
        save: state => this.saveParticipantSession(sessionId, state),
        append: event => this.appendEvent(event),
        findSubmission: type => [...events.values()].find(e => e.sessionId === sessionId && e.actionType === type),
      });
    },
    async saveOpenDraft(sessionId, state) {
      const saved = sessions.get(sessionId)?.state;
      if (saved?.preAssessmentSubmittedAt != null || saved?.transferSubmittedAt != null) return false;
      return this.saveParticipantSession(sessionId, state);
    },
    async saveParticipantSession(sessionId, state) {
      const current = sessions.get(sessionId);
      if (!current) return false;
      sessions.set(sessionId, { ...current, state });
      return true;
    },
    async appendEvent(event) {
      if (events.has(event.id)) return false;
      events.set(event.id, { ...event, createdAt: new Date().toISOString() });
      return true;
    },
    async listEvents({ sessionId, exclude = [], after, limit } = {}) {
      return [...events.values()]
        .filter((event) => !sessionId || event.sessionId === sessionId)
        .filter(event => !exclude.includes(event.actionType))
        .sort((a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id))
        .filter(event => !after || event.timestamp > after.timestamp ||
          (event.timestamp === after.timestamp && event.id.localeCompare(after.id) > 0))
        .slice(0, limit)
        .map((event) => ({
          id: event.id,
          timestamp: event.timestamp,
          isoTime: event.isoTime,
          serverReceivedAt: event.createdAt,
          actionType: event.actionType,
          skill: event.skill,
          data: event.data,
        }));
    },
    async importLegacy({ importId, session, events: importedEvents }) {
      if (imports.has(importId)) {
        return { ...imports.get(importId), alreadyImported: true };
      }
      if (session?.sessionId) {
        sessions.set(session.sessionId, {
          ...session,
          participantCode: session.studentId,
        });
      }
      importedEvents.forEach((event) => events.set(event.id, event));
      const result = {
        importedEvents: importedEvents.length,
        importedSessions: session?.sessionId ? 1 : 0,
      };
      imports.set(importId, result);
      return { ...result, alreadyImported: false };
    },
  };
};

const apiHeaders = {
  Origin: 'http://localhost:5173',
  'X-Requested-With': 'XMLHttpRequest',
};

describe('server API', () => {
  let repository;
  let app;
  let student;
  let researcher;

  beforeEach(async () => {
    repository = makeRepository();
    const config = {
      sessionSecret: 'test-session-secret-that-is-long-enough',
      studentAccessCodes: new Set(['R01']),
      researcherUsername: 'researcher',
      researcherPasswordHash: await bcrypt.hash('correct horse battery staple', 4),
      clientOrigins: new Set(['http://localhost:5173']),
      production: false,
    };
    app = createApp({ repository, config });
    student = request.agent(app);
    researcher = request.agent(app);
  });

  test('counts rejected credentials but releases valid class logins immediately', async () => {
    const login = code => student.post('/api/auth/login').set(apiHeaders).send({ role: 'student', code });
    for (let i = 0; i < 19; i++) await login('UNKNOWN').expect(401);
    await login('R01').expect(201);
    await login('UNKNOWN').expect(401);
    await login('UNKNOWN').expect(429);
  });

  test('validates pagination and records a consistent millisecond timestamp', async () => {
    await student.post('/api/auth/login').set(apiHeaders).send({ role: 'student', code: 'R01' }).expect(201);
    for (const query of ['limit=501', 'limit=0', 'limit=1&cursor=bad', 'limit=1&limit=2']) {
      await student.get('/api/logs?' + query).expect(400);
    }
    const send = timestamp => student.post('/api/logs').set(apiHeaders).send({
      id: 'event-time', timestamp, isoTime: 'wrong', actionType: 'edit', data: {},
    });
    await send(Number.MAX_SAFE_INTEGER).expect(400);
    await send(1234).expect(201);
    expect(repository.events.get('event-time').isoTime).toBe('1970-01-01T00:00:01.234Z');
  });

  test('requires an allow-listed student code and scopes logs to the authenticated session', async () => {
    const rejected = await student
      .post('/api/auth/login')
      .set(apiHeaders)
      .send({ role: 'student', code: 'R99' });
    expect(rejected.status).toBe(401);

    const login = await student
      .post('/api/auth/login')
      .set(apiHeaders)
      .send({ role: 'student', code: 'r01' });
    expect(login.status).toBe(201);
    expect(repository.sessions.get(login.body.sessionId).participantCode).toBe('R01');
    const sessionId = login.body.sessionId;
    const forbiddenImport = await student
      .post('/api/researcher/import-local')
      .set(apiHeaders)
      .send({
        importId: '7290e6b9-370f-4e31-b79c-1ab11febd90f',
        logs: [],
      });
    expect(forbiddenImport.status).toBe(403);

    const save = await student
      .put('/api/session')
      .set(apiHeaders)
      .send({
        session: {
          sessionId,
          studentId: 'spoofed',
          mode: 'researcher',
          isActive: false,
          activityPath: 'renato',
        },
      });
    expect(save.status).toBe(204);
    expect(repository.sessions.get(sessionId).state).toMatchObject({
      studentId: 'R01',
      sessionId,
      mode: 'student',
      isActive: true,
    });

    const log = {
      id: 'event-1',
      timestamp: Date.now(),
      actionType: 'edit',
      data: { sessionId, studentId: 'spoofed' },
    };
    expect((await student.post('/api/logs').set(apiHeaders).send(log)).status).toBe(201);
    expect(repository.events.get('event-1').data).toMatchObject({
      sessionId,
      studentId: 'R01',
    });
    expect((await student.get('/api/logs')).body.logs).toHaveLength(1);
    expect((await student.get('/api/logs')).body.logs[0].serverReceivedAt).toBeTruthy();
    const forgedScore = await student
      .post('/api/logs')
      .set(apiHeaders)
      .send({
        ...log,
        id: 'forged-score',
        actionType: 'assessment_score',
        data: { sessionId, score: 20 },
      });
    expect(forgedScore.status).toBe(403);

    const crossSessionLog = {
      ...log,
      id: 'event-2',
      data: { sessionId: 'somebody-else' },
    };
    expect((await student.post('/api/logs').set(apiHeaders).send(crossSessionLog)).status)
      .toBe(403);
  });

  test('binds research events to the authenticated actor, validates timing and deduplicates retries', async () => {
    const login = await student.post('/api/auth/login').set(apiHeaders)
      .send({ role: 'student', code: 'R01' });
    const sessionId = login.body.sessionId;
    const post = event => student.post('/api/logs').set(apiHeaders).send(event);
    const event = {
      id: 'exit-1', timestamp: 1700000000123, actionType: 'box_exit',
      data: {
        sessionId, session_id: sessionId, user_id: 'wrong', role: 'researcher',
        box_id: 'graph', box_type: 'graph', box_title: 'שרטוט הפונקציה', duration_ms: 54,
        metadata: { screen: '/pre-test', sequence: 2, stream_id: 'a', visit_id: 'v', reason: 'hidden' },
      },
    };
    expect((await post(event)).status).toBe(201);
    expect((await post(event)).status).toBe(200);
    const { body } = await student.get('/api/logs');
    expect(body.logs).toHaveLength(1);
    expect(body.logs[0].data).toMatchObject({
      user_id: 'R01', role: 'student', event_type: 'box_exit', timestamp: new Date(event.timestamp).toISOString(),
    });
    expect((await post({ ...event, data: { ...event.data, duration_ms: -1 } })).status).toBe(400);
    expect((await post({ ...event, data: { ...event.data, session_id: 'other' } })).status).toBe(403);

    const auth = await researcher.post('/api/auth/login').set(apiHeaders).send({
      role: 'researcher', username: 'researcher', password: 'correct horse battery staple',
    });
    const click = {
      id: 'click-1', timestamp: Date.now(), actionType: 'button_click',
      data: {
        button_id: 'report.json', button_label: 'דוח מלא JSON', button_group: 'general',
        metadata: { screen: '/researcher', sequence: 1, stream_id: 'b' },
      },
    };
    const audit = value => researcher.post('/api/logs').set(apiHeaders).send(value);
    expect((await audit({ ...click, data: { ...click.data, sessionId } })).status).toBe(403);
    expect((await audit(click)).status).toBe(201);
    expect(repository.events.get(click.id)).toMatchObject({
      sessionId: null,
      data: { session_id: auth.body.user.auditId, user_id: 'researcher', role: 'researcher' },
    });
    expect((await student.get('/api/logs')).body.logs).toHaveLength(1);
  });

  test('a submitted exam requires a visible line, including for clients without a schema version', async () => {
    const { body: { sessionId } } = await student.post('/api/auth/login').set(apiHeaders)
      .send({ role: 'student', code: 'R01' });
    const submit = (path, style, schemaVersion = 3) => student.post('/api/logs').set(apiHeaders).send({
      id: 'graph-required', timestamp: 1000, actionType: 'pre_assessment_submit',
      data: { sessionId, schemaVersion,
        workspace: { selectedBoxId: 'a', boxes: [{ id: 'a', label: 'טיוטה', name: '', text: 'x' }] },
        graph: { graphStrokes: [path], graphStrokeColors: ['rust'], graphStrokeStyles: [style] } },
    });
    for (const path of ['', 'M 70 70', 'M 1 1 L 1 1', 'M 20 30 L 80 900', 'not a path']) {
      await submit(path, 'solid').expect(400);
    }
    await submit('M 30 40', 'point', null).expect(400);
    await submit('M 30 40 L 50 60', 'point').expect(400);
    expect(repository.events.size).toBe(0);
    expect(repository.sessions.get(sessionId).state.preAssessmentSubmittedAt).toBeUndefined();
    await submit('M 30 40 L 50 60', 'segment-dashed').expect(201);
  });

  test('the server owns completion times and confirms only retries with unchanged answers', async () => {
    const login = await student.post('/api/auth/login').set(apiHeaders).send({ role: 'student', code: 'R01' });
    const { sessionId } = login.body;
    const save = () => student.put('/api/session').set(apiHeaders)
      .send({ session: { sessionId, preAssessmentSubmittedAt: 42, transferSubmittedAt: 42 } });
    await save().expect(204);
    expect(repository.sessions.get(sessionId).state.preAssessmentSubmittedAt).toBeNull();
    const submit = (actionType, data, timestamp = 1000) => student.post('/api/logs').set(apiHeaders)
      .send({ id: 'submit', timestamp, actionType, data: { sessionId, ...data } });
    await submit('pre_assessment_submit', { schemaVersion: 3, workspace: { boxes: [{}] } }).expect(400);
    await submit('transfer_submit', { assessment: {} }).expect(400);
    const assessment = Object.fromEntries(FUNCTION_ASSESSMENT_QUESTIONS.map(q => [q.key, 'answer']));
    await submit('transfer_submit', { assessment }).expect(201);
    const retry = await submit('transfer_submit', { assessment }, 2000).expect(200);
    expect(retry.body.saved.timestamp).toBe(1000);
    await submit('transfer_submit', { assessment: { ...assessment, domain: 'changed' } }).expect(409);
    await save().expect(204);
    expect(repository.sessions.get(sessionId).state).toMatchObject({
      transferAssessment: assessment, transferSubmittedAt: 1000,
    });
  });

  test('a saved task cannot be switched on submission, retry or a late draft', async () => {
    const { body: { sessionId } } = await student.post('/api/auth/login').set(apiHeaders)
      .send({ role: 'student', code: 'R01' });
    const save = task => student.put('/api/session').set(apiHeaders)
      .send({ session: { sessionId, preAssessmentExpression: task.expression } });
    const submit = task => student.post('/api/logs').set(apiHeaders).send({
      id: 'fixed-task', timestamp: 1000, actionType: 'pre_assessment_submit',
      data: { sessionId, functionExpression: task.expression, workspace: { boxes: [{ text: 'x' }] },
        graph: { graphStrokes: ['M 30 40 L 50 60'] } },
    });
    await save(PRE_ASSESSMENT_FUNCTION).expect(204);
    await submit(LEGACY_PRE_ASSESSMENT_FUNCTION).expect(409);
    await submit(PRE_ASSESSMENT_FUNCTION).expect(201);
    await submit(LEGACY_PRE_ASSESSMENT_FUNCTION).expect(409);
    await save(LEGACY_PRE_ASSESSMENT_FUNCTION).expect(204);
    expect(repository.sessions.get(sessionId).state.preAssessmentExpression).toEqual(PRE_ASSESSMENT_FUNCTION.expression);
  });

  test('one table per notebook, preserving tables in older saved work', async () => {
    const login = await student.post('/api/auth/login').set(apiHeaders).send({ role: 'student', code: 'R01' });
    const { sessionId } = login.body;
    const boxes = [{ id: 'a', tableColumns: 3 }, { id: 'b', tableColumns: 2 }];
    const state = pages => ({ sessionId, renatoWork: { workspace: { boxes: pages } } });
    const save = pages => student.put('/api/session').set(apiHeaders).send({ session: state(pages) });
    const submit = () => student.post('/api/logs').set(apiHeaders).send({
      id: 'submission', timestamp: Date.now(), actionType: 'pre_assessment_submit',
      data: { sessionId, workspace: { boxes }, graph: { graphStrokes: ['M 10 10 L 30 50'] } },
    });
    expect((await save(boxes.slice(0,1))).status).toBe(204);
    expect((await save(boxes)).status).toBe(400);
    expect((await submit()).status).toBe(400);
    await repository.saveParticipantSession(sessionId, state(boxes));
    expect((await save(boxes)).status).toBe(204);
    expect((await save([boxes[0], { id: 'new', tableColumns: 3 }])).status).toBe(400);
    expect((await submit()).status).toBe(201);
  });

  test('only a researcher can record coded context and it never appears in student history', async () => {
    const login = await student.post('/api/auth/login').set(apiHeaders).send({ role: 'student', code: 'R01' });
    const { sessionId } = login.body;
    await researcher.post('/api/auth/login').set(apiHeaders).send({
      role: 'researcher', username: 'researcher', password: 'correct horse battery staple',
    }).expect(200);
    const post = (agent, fields) => agent.post('/api/logs').set(apiHeaders).send({
      id: 'context', actionType: 'study_context', timestamp: 1000,
      data: { version: 1, sessionId, fields, raterId: 'other', extra: 'unwanted' },
    });
    const fields = { source: 'teacher', system: 'regular' };
    await post(student, fields).expect(403);
    await post(researcher, { system: 'regular' }).expect(400);
    await post(researcher, { ...fields, name: 'unwanted' }).expect(400);
    await post(researcher, fields).expect(201);
    expect(repository.events.get('context').data).toEqual({ version: 1, fields, raterId: 'researcher', sessionId });
    expect((await student.get('/api/logs?limit=10')).body.logs).toEqual([]);
    expect((await researcher.get('/api/logs')).body.logs).toHaveLength(1);
  });

  test('validates version chains at ingestion and keeps researcher reviews private', async () => {
    const login = await student.post('/api/auth/login').set(apiHeaders).send({ role: 'student', code: 'R01' });
    const { sessionId } = login.body;
    await researcher.post('/api/auth/login').set(apiHeaders).send({
      role: 'researcher', username: 'researcher', password: 'correct horse battery staple',
    });
    const post = (actor, event) => actor.post('/api/logs').set(apiHeaders).send(event);
    const revision = {
      id: 'revision-1', timestamp: Date.now(), actionType: 'process_revision',
      data: {
        version: 1, index: 1, kind: 'start', source: 'system', screen: '/pre-test',
        sessionId, revisionId: 'v1', previousId: null,
        checkpoint: {
          boxes: [{ id: 'draft', label: 'טיוטה', name: '', text: '' }], selectedBoxId: 'draft',
          graph: { graphStrokes: [], graphStrokeColors: [], graphStrokeStyles: [] },
        },
      },
    };
    const review = {
      id: 'review-1', timestamp: Date.now(), actionType: 'process_review',
      data: { version: 1, sessionId, reviewer: 'student', condition: 'trace', ratings: null,
        notes: 'interview', alternative: '', reviewerCode: 'a', revisionId: 'v1', raterId: 'other' },
    };
    expect((await post(student, revision)).status).toBe(201);
    expect((await post(student, { ...revision, data: { ...revision.data, sessionId: 'other' } })).status).toBe(403);
    expect((await post(student, { ...revision, data: { ...revision.data, checkpoint: {} } })).status).toBe(400);
    expect((await post(student, review)).status).toBe(403);
    expect((await post(researcher, revision)).status).toBe(403);
    expect((await post(researcher, { ...review, data: { ...review.data, reviewer: 'coder1' } })).status).toBe(400);
    expect((await post(researcher, review)).status).toBe(201);
    expect(repository.events.get(review.id).data.raterId).toBe('researcher');
    expect((await student.get('/api/logs')).body.logs.map(l => l.id)).toEqual(['revision-1']);
    expect((await researcher.get('/api/logs')).body.logs).toHaveLength(2);

    const data = { ...review.data, reviewer: 'coder1', version: 4, condition: 'product', revisionId: '',
      presentationVersion: 2, scoreVersion: 1500, displayedScore: { total: 12, maximum: 20 },
      ratings: { goals: 'partial', dependencies: 'unknown' }, evidence: { goals: 'seen in draft' } };
    const pilot = patch => post(researcher, { ...review, id: 'pilot', data: { ...data, ...patch } });
    await pilot({ condition: 'work' }).expect(400);
    await pilot({ ratings: { ...data.ratings, reuse: 'unknown' } }).expect(400);
    await pilot({ evidence: {} }).expect(400);
    await pilot({ displayedScore: null }).expect(400);
    await pilot({}).expect(201);
  });

  test('protects researcher login and makes local-data import idempotent', async () => {
    const login = await researcher
      .post('/api/auth/login')
      .set(apiHeaders)
      .send({ role: 'researcher', username: 'researcher', password: 'wrong' });
    expect(login.status).toBe(401);

    const validLogin = await researcher
      .post('/api/auth/login')
      .set(apiHeaders)
      .send({
        role: 'researcher',
        username: 'researcher',
        password: 'correct horse battery staple',
      });
    expect(validLogin.status).toBe(200);

    const payload = {
      importId: '7290e6b9-370f-4e31-b79c-1ab11febd90f',
      session: {
        sessionId: 'legacy-session',
        studentId: 'R01',
        activityPath: 'renato',
        isActive: true,
      },
      logs: [{
        id: 'legacy-event',
        timestamp: Date.now(),
        actionType: 'pre_assessment_submit',
        data: { sessionId: 'legacy-session', studentId: 'R01' },
      }],
    };
    const first = await researcher
      .post('/api/researcher/import-local')
      .set(apiHeaders)
      .send(payload);
    const second = await researcher
      .post('/api/researcher/import-local')
      .set(apiHeaders)
      .send(payload);
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ importedEvents: 1, importedSessions: 1 });
    expect(second.body.alreadyImported).toBe(true);
    expect(repository.events.size).toBe(1);

    const nonScoreEvent = await researcher
      .post('/api/logs')
      .set(apiHeaders)
      .send({
        id: 'researcher-edit',
        timestamp: Date.now(),
        actionType: 'edit',
        data: { sessionId: 'legacy-session' },
      });
    expect(nonScoreEvent.status).toBe(403);
    const scoreEvent = await researcher
      .post('/api/logs')
      .set(apiHeaders)
      .send({
        id: 'researcher-score',
        timestamp: Date.now(),
        actionType: 'assessment_score',
        data: { sessionId: 'legacy-session', score: 2, raterId: 'spoofed' },
      });
    expect(scoreEvent.status).toBe(201);
    expect(repository.events.get('researcher-score').data.raterId).toBe('researcher');
  });

  test('resumes the existing participant session and its saved state', async () => {
    const first = await student
      .post('/api/auth/login')
      .set(apiHeaders)
      .send({ role: 'student', code: 'R01' });
    const sessionId = first.body.sessionId;
    const savedState = { sessionId, preAssessmentSubmittedAt: 1234 };
    repository.sessions.get(sessionId).state = savedState;

    const second = await student
      .post('/api/auth/login')
      .set(apiHeaders)
      .send({ role: 'student', code: 'R01' });

    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.body).toMatchObject({
      sessionId,
      resumed: true,
      session: savedState,
    });
  });

  test('serves assessment answer keys to researchers only', async () => {
    expect((await request(app).get('/api/researcher/answer-keys').set(apiHeaders)).status)
      .toBe(401);

    await student
      .post('/api/auth/login')
      .set(apiHeaders)
      .send({ role: 'student', code: 'R01' });
    expect((await student.get('/api/researcher/answer-keys').set(apiHeaders)).status).toBe(403);

    await researcher
      .post('/api/auth/login')
      .set(apiHeaders)
      .send({
        role: 'researcher',
        username: 'researcher',
        password: 'correct horse battery staple',
      });
    const response = await researcher.get('/api/researcher/answer-keys').set(apiHeaders);
    expect(response.status).toBe(200);
    expect(response.body.answerKeys).toEqual(ASSESSMENT_ANSWER_KEYS);
  });

  test('rejects state-changing requests without the expected origin and request header', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .send({ role: 'student', code: 'R01' });
    expect(response.status).toBe(403);
  });
});
