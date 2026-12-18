import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, vi } from 'vitest';
import { ASSESSMENT_ANSWER_KEYS } from './server/constants/assessmentAnswerKeys.js';

if (typeof window !== 'undefined') {
  window.scrollTo = () => {};

  const state = {
    auth: null,
    session: null,
    logs: [],
    failedSubmissionRequests: 0,
    submissionAttempts: [],
  };
  const response = (status, body = null) => ({
    status,
    ok: status >= 200 && status < 300,
    text: async () => (body === null ? '' : JSON.stringify(body)),
  });
  const authenticatedStudent = (code, session = {}) => {
    const sessionId = session.sessionId || `session-${code}`;
    state.auth = { role: 'student', participantCode: code, sessionId, assessmentOnly: false };
    state.session = { ...session, sessionId };
    return sessionId;
  };
  globalThis.__burritoTestApi = {
    state,
    authenticateStudent: authenticatedStudent,
  };

  beforeEach(() => {
    state.auth = null;
    state.session = null;
    state.logs = [];
    state.failedSubmissionRequests = 0;
    state.submissionAttempts = [];
    vi.stubGlobal('fetch', async (url, options = {}) => {
      const path = new URL(url, window.location.origin).pathname.replace(/^\/api/, '');
      const method = options.method || 'GET';
      const body = options.body ? JSON.parse(options.body) : {};

      if (path === '/auth/me') {
        if (!state.auth) return response(401, { message: 'יש להתחבר כדי להמשיך.' });
        if (state.auth.role === 'researcher') {
          return response(200, { user: state.auth });
        }
        return response(200, {
          user: state.auth,
          session: state.session,
          sessionId: state.auth.sessionId,
          assessmentOnly: state.auth.assessmentOnly,
        });
      }
      if (path === '/auth/login' && method === 'POST') {
        if (body.role === 'student' && /^R\d{2}$/.test(body.code || '')) {
          const sessionId = authenticatedStudent(body.code);
          state.auth.assessmentOnly = body.assessmentOnly === true;
          state.session.assessmentOnly = state.auth.assessmentOnly;
          return response(201, {
            user: { role: 'student', participantCode: body.code },
            sessionId,
            assessmentOnly: state.auth.assessmentOnly,
            session: null,
            resumed: false,
          });
        }
        if (
          body.role === 'researcher'
          && body.username === 'researcher'
          && body.password === 'correct horse battery staple'
        ) {
          state.auth = { role: 'researcher', username: body.username };
          return response(200, { user: state.auth });
        }
        return response(401, { message: 'פרטי ההתחברות אינם תקינים.' });
      }
      if (!state.auth) return response(401, { message: 'יש להתחבר כדי להמשיך.' });
      if (path === '/auth/logout' && method === 'POST') {
        state.auth = null;
        state.session = null;
        return response(204);
      }
      if (path === '/session' && method === 'PUT') {
        state.session = body.session;
        return response(204);
      }
      if (path === '/session') return response(200, { session: state.session });
      if (path === '/logs' && method === 'POST') {
        const event = { ...body };
        if (event.actionType === 'pre_assessment_submit') {
          state.submissionAttempts.push(event.id);
          if (state.failedSubmissionRequests > 0) {
            state.failedSubmissionRequests -= 1;
            return response(500, { message: 'שגיאת שרת.' });
          }
        }
        if (state.auth.role === 'student') {
          event.data = {
            ...event.data,
            studentId: state.auth.participantCode,
            sessionId: state.auth.sessionId,
          };
        } else if (event.actionType === 'assessment_score') {
          event.data = { ...event.data, raterId: state.auth.username };
        }
        const inserted = !state.logs.some((entry) => entry.id === event.id);
        if (inserted && event.actionType === 'pre_assessment_submit') {
          state.session = {
            ...state.session,
            graphWork: event.data.graph,
            renatoWork: { ...state.session.renatoWork, workspace: event.data.workspace },
            preAssessmentSubmittedAt: event.data.submittedAt,
          };
        }
        if (inserted) state.logs.push(event);
        return response(inserted ? 201 : 200, { inserted });
      }
      if (path === '/logs') return response(200, { logs: state.logs });
      if (path === '/researcher/answer-keys' && method === 'GET') {
        if (state.auth.role !== 'researcher') {
          return response(403, { message: 'הפעולה זמינה לחוקר/ת בלבד.' });
        }
        return response(200, { answerKeys: ASSESSMENT_ANSWER_KEYS });
      }
      if (path === '/researcher/import-local' && method === 'POST') {
        return response(200, {
          importedEvents: body.logs?.length || 0,
          importedSessions: body.session ? 1 : 0,
          alreadyImported: false,
        });
      }
      return response(404, { message: 'הנתיב לא נמצא.' });
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
}
