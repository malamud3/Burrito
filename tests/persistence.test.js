import { expect, test, vi } from 'vitest';
import { loadLogs } from '../src/services/apiClient';
import { createSessionWriter } from '../src/services/sessionWriter';

test('saving before logout waits for the latest queued draft even when an older save fails', async () => {
  const writes = [];
  const save = createSessionWriter(snapshot => new Promise((resolve, reject) => {
    writes.push({ snapshot, resolve, reject });
  }));
  const initial = save('initial');
  const middle = save('middle');
  const latest = save('latest');
  expect(writes).toHaveLength(1);
  writes[0].reject(new Error('offline'));
  await expect(initial).rejects.toThrow('offline');
  expect(writes.map(write => write.snapshot)).toEqual(['initial', 'latest']);
  const confirmed = vi.fn();
  middle.then(confirmed);
  latest.then(confirmed);
  await Promise.resolve();
  expect(confirmed).not.toHaveBeenCalled();
  writes[1].resolve();
  await Promise.all([middle, latest]);
  expect(confirmed).toHaveBeenCalledTimes(2);
});

test('the dashboard and report load all pages in order and reject incomplete results', async () => {
  const reply = body => ({ ok: true, status: 200, text: async () => JSON.stringify(body) });
  const page1 = reply({ logs: [{ id: 'a' }], nextCursor: 'abc' });
  const fetch = vi.fn()
    .mockResolvedValueOnce(page1)
    .mockResolvedValueOnce(reply({ logs: [{ id: 'b' }], nextCursor: null }))
    .mockResolvedValueOnce(page1)
    .mockRejectedValueOnce(new Error('offline'));
  vi.stubGlobal('fetch', fetch);
  await expect(loadLogs()).resolves.toEqual([{ id: 'a' }, { id: 'b' }]);
  expect(fetch.mock.calls[1][0]).toBe('/api/logs?limit=250&cursor=abc');
  await expect(loadLogs()).rejects.toThrow(/offline/);
});
