// @vitest-environment node
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createApp } from '../app.js';
import { runMigrations } from './migrate.js';
import { createRepository } from './repository.js';

// Opt in explicitly. Never use DATABASE_URL or load .env for tests.
const connectionString = process.env.BURRITO_TEST_DATABASE_URL;
const headers = { 'X-Requested-With': 'XMLHttpRequest' };
const login = (agent, code) => agent.post('/api/auth/login').set(headers).send({ role: 'student', code });
const codes = Array.from({ length: 35 }, (_, i) => 'CLASS' + i);

describe.skipIf(!connectionString)('API with PostgreSQL', () => {
  const schema = 'test_' + randomUUID().replaceAll('-', '');
  let pool, store, app;

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString, options: '-c search_path=' + schema });
    await pool.query('CREATE SCHEMA ' + schema);
    expect((await pool.query('SELECT current_schema()')).rows[0].current_schema).toBe(schema);
    await Promise.all([runMigrations(pool), runMigrations(pool)]);
    const PgSession = connectPgSimple(session);
    store = new PgSession({ pool, schemaName: schema, tableName: 'http_sessions',
      createTableIfMissing: true, pruneSessionInterval: false });
    app = createApp({
      repository: createRepository(pool), sessionStore: store,
      config: { sessionSecret: randomUUID(), clientOrigins: new Set(),
        studentAccessCodes: new Set([...codes, 'SUBMIT', 'ROLLBACK', 'PAGES']) },
    });
  });

  afterAll(async () => {
    store?.close();
    try {
      await pool.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
    } finally {
      await pool.end();
    }
  });

  test('a class can log in concurrently from one address and resume the same sessions', async () => {
    const results = await Promise.all(codes.map(code => login(request(app), code)));
    expect(results.filter(r => r.status === 201)).toHaveLength(codes.length);
    const second = await login(request(app), codes[0]);
    expect(second.status).toBe(200);
    expect(second.body.sessionId).toBe(results[0].body.sessionId);
  });

  test('concurrent submissions, retries and late autosaves preserve one complete answer', async () => {
    const student = request.agent(app);
    const { body: { sessionId } } = await login(student, 'SUBMIT').expect(201);
    const save = workspace => student.put('/api/session').set(headers)
      .send({ session: { sessionId, renatoWork: { workspace }, preAssessmentSubmittedAt: null } });
    const path = id => id === 'first' ? 'M 1 1 L 20 50' : 'M 5 5 L 40 80';
    const submit = id => student.post('/api/logs').set(headers).send({
      id, actionType: 'pre_assessment_submit', timestamp: 1000,
      data: { sessionId, schemaVersion: 3, submittedAt: 999, assessment: { draft: id },
        workspace: { boxes: [{ id: 'draft', text: id, label: 'טיוטה', name: '' }], selectedBoxId: 'draft', text: id },
        graph: { graphStrokes: [path(id)], graphStrokeColors: ['rust'], graphStrokeStyles: ['solid'] } },
    });
    await save({ boxes: [] }).expect(204);
    const ids = ['first', 'second'];
    const results = await Promise.all(ids.map(submit));
    expect(results.map(r => r.status).sort()).toEqual([201, 409]);
    const winner = ids[results.findIndex(r => r.status === 201)];
    const retry = await submit(winner).expect(200);
    expect(retry.body).toMatchObject({ inserted: false, saved: { id: winner, timestamp: 1000 } });
    const afterSubmit = (await student.get('/api/session').expect(200)).body.session;
    expect(afterSubmit.preAssessmentSubmittedAt).toBe(999);
    await save({ boxes: [] }).expect(204);
    const restored = (await student.get('/api/auth/me').expect(200)).body.session;
    expect(restored).toMatchObject({
      preAssessmentSubmittedAt: 999, graphWork: { graphStrokes: [path(winner)] },
      renatoWork: { workspace: { text: winner } },
    });
    expect((await student.get('/api/logs').expect(200)).body.logs.map(e => e.id)).toEqual([winner]);
  });

  test('a failure before commit rolls back both state and the submission event', async () => {
    const student = request.agent(app);
    const { body: { sessionId } } = await login(student, 'ROLLBACK').expect(201);
    const repository = createRepository(pool);
    await expect(repository.withParticipantSession(sessionId, async tx => {
      await tx.append({ id: 'rolled-back', sessionId, timestamp: 42, actionType: 'pre_assessment_submit', data: {} });
      await tx.save({ activityPath: 'renato', preAssessmentSubmittedAt: 42 });
      throw new Error('forced rollback');
    })).rejects.toThrow('forced rollback');
    expect((await student.get('/api/logs').expect(200)).body.logs).toEqual([]);
    expect((await student.get('/api/session').expect(200)).body.session).toEqual({});
  });

  test('bulk import preserves the supplied session, skips duplicates and can be retried', async () => {
    const repository = createRepository(pool);
    const session = { sessionId: 'legacy', studentId: 'L1', assessmentOnly: true };
    const events = Array.from({ length: 1000 }, (_, i) => ({
      id: 'legacy-' + i, timestamp: i, isoTime: new Date(i).toISOString(), actionType: 'edit',
      skill: 'test', sessionId: i % 2 ? session.sessionId : 'other', data: { studentId: 'L2', i },
    }));
    const input = { importId: randomUUID(), session, events: [...events, events[0]] };
    const results = await Promise.all([repository.importLegacy(input), repository.importLegacy(input)]);
    expect(results.map(r => r.alreadyImported).sort()).toEqual([false, true]);
    expect(results[0]).toMatchObject({ importedSessions: 2, importedEvents: 1000 });
    expect((await repository.getParticipantSession('legacy')).state).toEqual(session);
    expect((await repository.getParticipantSession('other')).participant_code).toBe('L2');
    const saved = await repository.listEvents({ sessionId: 'legacy' });
    expect(saved).toHaveLength(500);
    expect(saved[0]).toMatchObject({ id: 'legacy-1', isoTime: events[1].isoTime, actionType: 'edit', data: events[1].data });
  });

  test('pages tied timestamps after excluding private assessments and other sessions', async () => {
    const student = request.agent(app);
    const { body: { sessionId } } = await login(student, 'PAGES').expect(201);
    const repository = createRepository(pool);
    for (const [id, type] of [['a', 'edit'], ['b', 'process_review'], ['c', 'assessment_score'],
      ['c2', 'study_context'], ['d', 'edit'], ['e', 'edit'], ['f', 'edit']]) {
      await repository.appendEvent({ id, sessionId: id === 'e' ? null : sessionId, timestamp: 25, actionType: type, data: {} });
    }
    const first = await student.get('/api/logs?limit=2').expect(200);
    expect(first.body.logs.map(e => e.id)).toEqual(['a', 'd']);
    expect(first.body.nextCursor).toBeTruthy();
    const second = await student.get('/api/logs').query({ limit: 2, cursor: first.body.nextCursor }).expect(200);
    expect(second.body.logs.map(e => e.id)).toEqual(['f']);
    expect(second.body.nextCursor).toBeNull();
  });
});
