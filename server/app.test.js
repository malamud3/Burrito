// @vitest-environment node

import bcrypt from 'bcryptjs';
import request from 'supertest';
import { beforeEach, describe, expect, test } from 'vitest';
import { createApp } from './app.js';

const makeRepository = () => {
  const sessions = new Map();
  const events = new Map();
  const imports = new Map();

  return {
    sessions,
    events,
    async createParticipantSession(input) {
      sessions.set(input.sessionId, { ...input, state: {} });
    },
    async getParticipantSession(sessionId) {
      return sessions.get(sessionId) || null;
    },
    async saveParticipantSession(sessionId, state) {
      const current = sessions.get(sessionId);
      if (!current) return false;
      sessions.set(sessionId, { ...current, state });
      return true;
    },
    async appendEvent(event) {
      if (events.has(event.id)) return false;
      events.set(event.id, event);
      return true;
    },
    async listEvents({ sessionId } = {}) {
      return [...events.values()]
        .filter((event) => !sessionId || event.sessionId === sessionId)
        .map((event) => ({
          id: event.id,
          timestamp: event.timestamp,
          isoTime: event.isoTime,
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

  test('requires an allow-listed student code and scopes logs to the authenticated session', async () => {
    const rejected = await student
      .post('/api/auth/login')
      .set(apiHeaders)
      .send({ role: 'student', code: 'R99' });
    expect(rejected.status).toBe(401);

    const login = await student
      .post('/api/auth/login')
      .set(apiHeaders)
      .send({ role: 'student', code: 'R01' });
    expect(login.status).toBe(201);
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
        data: { sessionId: 'legacy-session', score: 2 },
      });
    expect(scoreEvent.status).toBe(201);
  });

  test('rejects state-changing requests without the expected origin and request header', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .send({ role: 'student', code: 'R01' });
    expect(response.status).toBe(403);
  });
});
