export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function apiRequest(path, { method = 'GET', body, keepalive = false, signal } = {}) {
  const headers = { 'X-Requested-With': 'XMLHttpRequest' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers,
      keepalive,
      signal,
      credentials: 'same-origin',
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch (error) {
    throw new ApiError(`לא ניתן להתחבר לשרת: ${error.message}`);
  }

  if (response.status === 204) return null;
  const responseText = await response.text();
  let payload = null;
  if (responseText) {
    try {
      payload = JSON.parse(responseText);
    } catch {
      throw new ApiError('השרת החזיר תשובה לא תקינה.', response.status);
    }
  }
  if (!response.ok) {
    throw new ApiError(
      payload?.message || `בקשת השרת נכשלה (${response.status}).`,
      response.status,
    );
  }
  return payload;
}

export async function loadLogs(signal) {
  const logs = [];
  let cursor;
  do {
    const path = '/logs?limit=250' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : '');
    const page = await apiRequest(path, { signal });
    if (!Array.isArray(page?.logs) || (page.nextCursor && page.nextCursor === cursor)) {
      throw new ApiError('לא ניתן לקרוא את רצף האירועים מהשרת.');
    }
    for (const entry of page.logs) logs.push(entry);
    cursor = page.nextCursor;
  } while (cursor);
  return logs;
}
