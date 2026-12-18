import { REVIEW } from '../src/core/processEvidence.js';
import { CONTEXT } from '../src/core/studyCoding.js';
import { HttpError } from './httpError.js';

const privateEvents = [REVIEW, CONTEXT, 'assessment_score'];

function readCursor(cursor) {
  if (cursor === undefined) return null;
  if (typeof cursor === 'string' && cursor.length <= 2048) {
    try {
      const pair = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
      if (Array.isArray(pair) && pair.length === 2 && Number.isSafeInteger(pair[0])
          && typeof pair[1] === 'string' && pair[1].length > 0 && pair[1].length <= 200
          && !pair[1].includes('\0')) {
        return { timestamp: pair[0], id: pair[1] };
      }
    } catch {
      // Invalid cursor encoding or JSON.
    }
  }
  throw new HttpError(400, 'סמן הדפדוף אינו תקין.');
}

export async function readLogPage(repository, auth, { limit, cursor }) {
  const student = auth.role === 'student';
  if (student && !auth.sessionId) throw new HttpError(401, 'יש להתחבר כדי להמשיך.');
  const scope = {
    sessionId: student ? auth.sessionId : null,
    exclude: student ? privateEvents : [],
  };
  // Older clients request one full export without pagination parameters.
  if (limit === undefined && cursor === undefined) return { logs: await repository.listEvents(scope) };
  if (typeof limit !== 'string' || !/^[1-9]\d{0,2}$/.test(limit) || Number(limit) > 500) {
    throw new HttpError(400, 'מספר האירועים בעמוד חייב להיות בין 1 ל־500.');
  }
  const size = Number(limit);
  const logs = await repository.listEvents({ ...scope, after: readCursor(cursor), limit: size + 1 });
  if (logs.length <= size) return { logs, nextCursor: null };
  logs.pop();
  const { timestamp, id } = logs.at(-1);
  return { logs, nextCursor: Buffer.from(JSON.stringify([timestamp, id])).toString('base64url') };
}
