// ============================================================
// src/services/logUtils.js
// Pure helpers shared by services (DRY).
// ============================================================

/** Seconds between first and last log entry in the given list. */
export function getTimeInTool(logs) {
  if (!logs || logs.length < 2) return 0;
  let start = Infinity;
  let end = -Infinity;
  for (const { timestamp } of logs) {
    start = Math.min(start, timestamp);
    end = Math.max(end, timestamp);
  }
  return (end - start) / 1000;
}

export function countBy(array, key) {
  return array.reduce((acc, item) => {
    const val = item[key] || 'unknown';
    acc[val] = (acc[val] || 0) + 1;
    return acc;
  }, {});
}
