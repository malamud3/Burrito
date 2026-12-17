export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function apiRequest(path, { method = 'GET', body, keepalive = false } = {}) {
  const headers = { 'X-Requested-With': 'XMLHttpRequest' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers,
      keepalive,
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
