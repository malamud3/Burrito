import { SESSION_STORAGE_KEY } from './SessionStorage';
import { normalizeSessionState } from '../core/session/sessionState';
import { apiRequest } from './apiClient';

const LOGS_STORAGE_KEY = 'ctAdapt.logs';
const IMPORT_ID_KEY = 'ctAdapt.serverMigration.id';
const IMPORTED_KEY = 'ctAdapt.serverMigration.complete';

function readLegacyData() {
  if (typeof window === 'undefined' || !window.localStorage) {
    throw new Error('אין גישה לאחסון המקומי בדפדפן.');
  }

  const rawSession = window.localStorage.getItem(SESSION_STORAGE_KEY);
  let session = null;
  if (rawSession) {
    let parsedSession;
    try {
      parsedSession = JSON.parse(rawSession);
    } catch {
      throw new Error('נתוני הסשן המקומיים אינם JSON תקין; הנתונים לא שונו.');
    }
    session = normalizeSessionState(parsedSession);
    if (!session) throw new Error('מבנה הסשן המקומי אינו תקין; הנתונים לא שונו.');
  }

  const rawLogs = window.localStorage.getItem(LOGS_STORAGE_KEY);
  let logs = [];
  if (rawLogs) {
    try {
      logs = JSON.parse(rawLogs);
    } catch {
      throw new Error('נתוני הלוגים המקומיים אינם JSON תקין; הנתונים לא שונו.');
    }
    if (!Array.isArray(logs)) {
      throw new Error('מבנה הלוגים המקומיים אינו תקין; הנתונים לא שונו.');
    }
  }

  return { session, logs };
}

export function getLegacyMigrationStatus() {
  if (typeof window === 'undefined' || !window.localStorage) return 'unavailable';
  try {
    if (window.localStorage.getItem(IMPORTED_KEY)) return 'complete';
    const { session, logs } = readLegacyData();
    return session || logs.length ? 'available' : 'empty';
  } catch {
    return 'error';
  }
}

export async function migrateLegacyData() {
  const status = getLegacyMigrationStatus();
  if (status === 'complete') throw new Error('הנתונים המקומיים כבר יובאו.');
  if (status !== 'available') {
    throw new Error(status === 'error'
      ? 'לא ניתן לקרוא את הנתונים המקומיים; הם נשארו ללא שינוי.'
      : 'לא נמצאו נתונים מקומיים לייבוא.');
  }

  const { session, logs } = readLegacyData();
  let importId = window.localStorage.getItem(IMPORT_ID_KEY);
  if (!importId) {
    if (!window.crypto?.randomUUID) {
      throw new Error('הדפדפן אינו תומך ביצירת מזהה ייבוא מאובטח.');
    }
    importId = window.crypto.randomUUID();
    window.localStorage.setItem(IMPORT_ID_KEY, importId);
  }

  const result = await apiRequest('/researcher/import-local', {
    method: 'POST',
    body: { importId, session, logs },
  });
  window.localStorage.setItem(IMPORTED_KEY, new Date().toISOString());
  return result;
}
