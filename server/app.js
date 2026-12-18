import { REVIEW, REVISION, validRevision, validReview } from '../src/core/processEvidence.js';
import crypto from 'node:crypto';
import express from 'express';
import session from 'express-session';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { researchRecord, researchTypes, validResearchEvent } from '../src/core/researchEvents.js';
import { ASSESSMENT_ANSWER_KEYS } from './constants/assessmentAnswerKeys.js';

const SESSION_DURATION_MS = 8 * 60 * 60 * 1000;
const MAX_IMPORT_EVENTS = 20_000;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const asyncRoute = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};

const isRecord = (value) => (
  value !== null && typeof value === 'object' && !Array.isArray(value)
);

const safeEqual = (left, right) => {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length
    && crypto.timingSafeEqual(leftBuffer, rightBuffer);
};

const requireAuth = (req, res, next) => {
  if (!req.session.auth) return next(new HttpError(401, 'יש להתחבר כדי להמשיך.'));
  return next();
};

const requireResearcher = (req, res, next) => {
  if (req.session.auth?.role !== 'researcher') {
    return next(new HttpError(403, 'הפעולה זמינה לחוקר/ת בלבד.'));
  }
  return next();
};

const regenerateSession = (req) => new Promise((resolve, reject) => {
  req.session.regenerate((error) => (error ? reject(error) : resolve()));
});

const destroySession = (req) => new Promise((resolve, reject) => {
  req.session.destroy((error) => (error ? reject(error) : resolve()));
});

const parseEvent = (input, { requireSessionId = false } = {}) => {
  if (!isRecord(input)) throw new HttpError(400, 'מבנה אירוע לא תקין.');
  if (
    typeof input.id !== 'string'
    || input.id.length < 1
    || input.id.length > 200
    || typeof input.actionType !== 'string'
    || input.actionType.length < 1
    || input.actionType.length > 100
    || !Number.isSafeInteger(input.timestamp)
    || !isRecord(input.data)
  ) {
    throw new HttpError(400, 'נתוני אירוע לא תקינים.');
  }
  const sessionId = typeof input.data.sessionId === 'string'
    && input.data.sessionId.length <= 200
    ? input.data.sessionId
    : null;
  if (requireSessionId && !sessionId) {
    throw new HttpError(400, 'אירוע ניקוד חייב לכלול מזהה סשן.');
  }

  return {
    id: input.id,
    timestamp: input.timestamp,
    isoTime: typeof input.isoTime === 'string' ? input.isoTime.slice(0, 100) : null,
    actionType: input.actionType,
    skill: typeof input.skill === 'string' ? input.skill.slice(0, 100) : null,
    data: input.data,
    sessionId,
  };
};

const parseLegacySession = (input) => {
  if (input === null || input === undefined) return null;
  if (
    !isRecord(input)
    || typeof input.sessionId !== 'string'
    || input.sessionId.length < 1
    || input.sessionId.length > 200
  ) {
    throw new HttpError(400, 'נתוני הסשן לייבוא לא תקינים.');
  }
  return input;
};

const validateImportId = (value) => {
  if (
    typeof value !== 'string'
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  ) {
    throw new HttpError(400, 'מזהה הייבוא אינו תקין.');
  }
  return value;
};

export function createApp({ repository, sessionStore, config }) {
  if (!repository || !config) {
    throw new Error('createApp requires a repository and server configuration');
  }

  const app = express();
  app.disable('x-powered-by');
  if (config.production) {
    app.set('trust proxy', 1);
  }
  app.use(helmet());
  app.use(express.json({ limit: '10mb', strict: true }));
  app.use(session({
    name: 'burrito.sid',
    secret: config.sessionSecret,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.production,
      maxAge: SESSION_DURATION_MS,
    },
  }));
  app.use('/api', (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.get('origin');
    if (origin && !config.clientOrigins.has(origin)) {
      return next(new HttpError(403, 'מקור הבקשה אינו מורשה.'));
    }
    if (req.get('x-requested-with') !== 'XMLHttpRequest') {
      return next(new HttpError(403, 'בקשת API אינה מורשית.'));
    }
    return next();
  });

  const api = express.Router();
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { message: 'יותר מדי ניסיונות התחברות. נסו שוב מאוחר יותר.' },
  });

  api.get('/health', (req, res) => res.json({ status: 'ok' }));

  api.post('/auth/login', loginLimiter, asyncRoute(async (req, res) => {
    const body = isRecord(req.body) ? req.body : {};
    if (body.role === 'student') {
      const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
      if (!code || !config.studentAccessCodes.has(code)) {
        throw new HttpError(401, 'קוד הכניסה אינו תקין.');
      }

      const assessmentOnly = body.assessmentOnly === true;
      const generatedSessionId = `session_${crypto.randomUUID()}`;
      let sessionId = generatedSessionId;
      let resumed = false;
      let existingState = null;

      if (typeof repository.getOrCreateParticipantSession === 'function') {
        const result = await repository.getOrCreateParticipantSession({
          sessionId: generatedSessionId,
          participantCode: code,
          activityPath: 'renato',
          assessmentOnly,
        });
        sessionId = result.session.session_id;
        resumed = result.resumed;
        existingState = result.resumed ? result.session.state : null;
      } else {
        await repository.createParticipantSession({
          sessionId,
          participantCode: code,
          activityPath: 'renato',
          assessmentOnly,
        });
      }
      await regenerateSession(req);
      req.session.auth = {
        role: 'student',
        participantCode: code,
        sessionId,
        assessmentOnly,
      };
      return res.status(resumed ? 200 : 201).json({
        user: { role: 'student', participantCode: code },
        sessionId,
        assessmentOnly,
        session: existingState,
        resumed,
      });
    }

    if (body.role === 'researcher') {
      const username = typeof body.username === 'string' ? body.username.trim() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      const validUsername = safeEqual(username, config.researcherUsername);
      const validPassword = await bcrypt.compare(password, config.researcherPasswordHash);
      if (!validUsername || !validPassword) {
        throw new HttpError(401, 'שם המשתמש או הסיסמה אינם תקינים.');
      }
      await regenerateSession(req);
      req.session.auth = {
        role: 'researcher', username: config.researcherUsername, auditId: crypto.randomUUID(),
      };
      return res.status(200).json({ user: req.session.auth });
    }

    throw new HttpError(400, 'סוג הכניסה אינו תקין.');
  }));

  api.get('/auth/me', requireAuth, asyncRoute(async (req, res) => {
    const auth = req.session.auth;
    if (auth.role === 'researcher') {
      auth.auditId ||= crypto.randomUUID();
      return res.json({ user: { role: auth.role, username: auth.username, auditId: auth.auditId } });
    }
    const sessionRow = await repository.getParticipantSession(auth.sessionId);
    if (!sessionRow) {
      await destroySession(req);
      res.clearCookie('burrito.sid');
      throw new HttpError(401, 'הסשן אינו קיים עוד.');
    }
    return res.json({
      user: {
        role: auth.role,
        participantCode: auth.participantCode,
      },
      session: sessionRow.state,
      sessionId: auth.sessionId,
      assessmentOnly: auth.assessmentOnly,
    });
  }));

  api.post('/auth/logout', requireAuth, asyncRoute(async (req, res) => {
    await destroySession(req);
    res.clearCookie('burrito.sid');
    return res.status(204).end();
  }));

  api.get('/session', requireAuth, asyncRoute(async (req, res) => {
    if (req.session.auth.role !== 'student') {
      throw new HttpError(403, 'אין סשן משתתף פעיל.');
    }
    const result = await repository.getParticipantSession(req.session.auth.sessionId);
    if (!result) throw new HttpError(404, 'הסשן לא נמצא.');
    return res.json({ session: result.state });
  }));

  async function checkTableLimit(sessionId, workspace) {
    const tables = boxes => Array.isArray(boxes) ? boxes.filter(box => box?.tableColumns) : [];
    const incoming = tables(workspace?.boxes);
    if (incoming.length <= 1) return;
    // Older notebooks may contain multiple tables. Only let those originals survive.
    const saved = await repository.getParticipantSession(sessionId);
    const existing = new Set(tables(saved?.state?.renatoWork?.workspace?.boxes).map(box => box.id));
    if (incoming.some(box => !box.id || !existing.delete(box.id))) {
      throw new HttpError(400, 'אפשר להוסיף טבלה אחת בלבד למחברת.');
    }
  }

  api.put('/session', requireAuth, asyncRoute(async (req, res) => {
    const auth = req.session.auth;
    if (auth.role !== 'student') {
      throw new HttpError(403, 'אין הרשאה לשמור סשן משתתף.');
    }
    if (!isRecord(req.body?.session)) {
      throw new HttpError(400, 'נתוני הסשן אינם תקינים.');
    }
    if (req.body.session.sessionId !== auth.sessionId) {
      throw new HttpError(403, 'מזהה הסשן אינו תואם לחשבון הפעיל.');
    }
    const state = {
      ...req.body.session,
      studentId: auth.participantCode,
      sessionId: auth.sessionId,
      mode: 'student',
      assessmentOnly: auth.assessmentOnly,
      isActive: true,
    };
    await checkTableLimit(auth.sessionId, state.renatoWork?.workspace);
    const saved = await repository.saveParticipantSession(auth.sessionId, state);
    if (!saved) throw new HttpError(404, 'הסשן לא נמצא.');
    return res.status(204).end();
  }));

  api.get('/logs', requireAuth, asyncRoute(async (req, res) => {
    const auth = req.session.auth;
    const events = await repository.listEvents({
      sessionId: auth.role === 'student' ? auth.sessionId : null,
    });
    return res.json({ logs: auth.role === 'student'
      ? events.filter(e => e.actionType !== REVIEW && e.actionType !== 'assessment_score')
      : events });
  }));

  api.post('/logs', requireAuth, asyncRoute(async (req, res) => {
    const auth = req.session.auth;
    let event = parseEvent(req.body);
    if (event.actionType === REVISION || event.actionType === REVIEW) {
      if (!Number.isFinite(new Date(event.timestamp).getTime())) throw new HttpError(400, 'זמן אירוע לא תקין.');
      event.isoTime = new Date(event.timestamp).toISOString();
      if (event.actionType === REVISION && !validRevision(event.data)) {
        throw new HttpError(400, 'גרסת פתרון לא תקינה.');
      }
    }
    if (researchTypes.has(event.actionType)) {
      const isStudent = auth.role === 'student';
      if (!isStudent && (event.actionType !== 'button_click' || event.sessionId || event.data.box_id)) {
        throw new HttpError(403, 'לא ניתן לשייך פעולת חוקר לסשן של תלמיד.');
      }
      if (isStudent && (event.sessionId !== auth.sessionId || event.data.session_id !== auth.sessionId)) {
        throw new HttpError(403, 'לא ניתן לכתוב אירוע לסשן אחר.');
      }
      if (!validResearchEvent(event)) throw new HttpError(400, 'נתוני אירוע מחקר לא תקינים.');
      event.data = researchRecord(event.actionType, event.timestamp, event.data, {
        sessionId: isStudent ? auth.sessionId : auth.auditId,
        userId: isStudent ? auth.participantCode : auth.username,
        role: auth.role,
      });
      event.isoTime = event.data.timestamp;
    }
    if (auth.role === 'student') {
      if (event.actionType === 'assessment_score' || event.actionType === REVIEW) {
        throw new HttpError(403, 'רק חוקר/ת יכול/ה לשמור הערכה.');
      }
      if (event.sessionId && event.sessionId !== auth.sessionId) {
        throw new HttpError(403, 'לא ניתן לכתוב אירוע לסשן אחר.');
      }
      if (event.actionType === 'pre_assessment_submit') {
        await checkTableLimit(auth.sessionId, event.data.workspace);
      }
      event = {
        ...event,
        sessionId: auth.sessionId,
        data: {
          ...event.data,
          studentId: auth.participantCode,
          sessionId: auth.sessionId,
        },
      };
    } else if (event.actionType !== 'button_click') {
      if (event.actionType === REVIEW && !validReview(event.data)) {
        throw new HttpError(400, 'הערכת תהליך לא תקינה.');
      }
      if (event.actionType !== 'assessment_score' && event.actionType !== REVIEW) {
        throw new HttpError(403, 'סוג האירוע אינו מורשה לחוקר.');
      }
      if (!event.sessionId) throw new HttpError(400, 'אירוע ניקוד חייב לכלול מזהה סשן.');
      event = {
        ...event,
        data: {
          ...event.data,
          raterId: auth.username,
        },
      };
    }
    const inserted = await repository.appendEvent(event);
    return res.status(inserted ? 201 : 200).json({ inserted });
  }));

  api.post('/researcher/import-local', requireAuth, requireResearcher, asyncRoute(async (req, res) => {
    const importId = validateImportId(req.body?.importId);
    const session = parseLegacySession(req.body?.session ?? null);
    const rawEvents = req.body?.logs ?? [];
    if (!Array.isArray(rawEvents) || rawEvents.length > MAX_IMPORT_EVENTS) {
      throw new HttpError(400, 'כמות אירועי הייבוא חורגת מהמותר.');
    }
    if (!session && rawEvents.length === 0) {
      throw new HttpError(400, 'לא נמצאו נתונים לייבוא.');
    }
    const events = rawEvents.map((event) => parseEvent(event));
    const result = await repository.importLegacy({ importId, session, events });
    return res.json(result);
  }));

  api.get('/researcher/answer-keys', requireAuth, requireResearcher, (req, res) => (
    res.json({ answerKeys: ASSESSMENT_ANSWER_KEYS })
  ));

  app.use('/api', api);
  app.use((req, res) => res.status(404).json({ message: 'הנתיב לא נמצא.' }));
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = Number.isInteger(error.status) ? error.status : 500;
    if (status >= 500) console.error(error);
    return res.status(status).json({
      message: status >= 500 ? 'אירעה שגיאת שרת.' : error.message,
    });
  });

  return app;
}
