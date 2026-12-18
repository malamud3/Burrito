// Keep at most one request in flight and one pending snapshot. Every caller
// waits for the write covering its edits, including an explicit save at logout.
export function createSessionWriter(write) {
  let writing = false;
  let pending;

  async function drain() {
    writing = true;
    while (pending) {
      const batch = pending;
      pending = null;
      try {
        await write(batch.snapshot);
        batch.resolve();
      } catch (error) {
        batch.reject(error);
      }
    }
    writing = false;
  }

  return snapshot => {
    if (!pending) {
      const batch = {};
      batch.promise = new Promise((resolve, reject) => {
        batch.resolve = resolve;
        batch.reject = reject;
      });
      pending = batch;
    }
    pending.snapshot = snapshot;
    const result = pending.promise;
    if (!writing) void drain();
    return result;
  };
}
