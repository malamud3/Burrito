import { generateId } from '../core/utils/idGenerator';
import { REVISION } from '../core/processEvidence';
import { isSegment } from '../core/graphGeometry';

export const processState = (workspace, graph) => ({
  boxes: workspace.boxes, selectedBoxId: workspace.selectedBoxId, graph,
});

// The unit of capture is a change to the solution. Never record physical key presses.
function describePage(before, after, command) {
  const removed = before.boxes.find(b => !after.boxes.some(next => next.id === b.id));
  const box = command === 'pin' ? after.boxes.find(b => b.pinned)
    : after.boxes.find(b => !before.boxes.includes(b));
  if (removed) return { kind: 'delete', boxId: removed.id };
  if (!box) return { kind: 'select', boxId: after.selectedBoxId };
  const boxId = box.id;
  const old = before.boxes.find(b => b.id === boxId);
  if (!old) return { kind: command || (box.tableColumns ? 'table' : 'create'), boxId };
  if (command === 'plan_title' || command === 'finding') return { kind: command, boxId, batch: true };
  if (command) return { kind: command, boxId };
  if (!!old.collapsed !== !!box.collapsed) return { kind: box.collapsed ? 'collapse' : 'expand', boxId };
  if (old.name !== box.name) return { kind: 'rename', boxId, batch: true };
  const segments = box.segments || [];
  const prev = old.segments || [];
  const field = segments.find((s, i) => s !== prev[i]);
  const target = { boxId, segmentId: field?.id };
  if (box.tableColumns && (old.tableColumns !== box.tableColumns || segments.length !== prev.length)) {
    return { ...target, kind: 'resize' };
  }
  if (segments.length !== (prev.length || 1)) {
    return { ...target, kind: segments.length > prev.length ? 'fraction' : 'remove_fraction' };
  }
  const prior = prev.find(s => s.id === field?.id) || { value: old.text };
  const part = field?.type === 'fraction'
    ? (field.numerator !== prior.numerator ? 'numerator' : 'denominator') : 'value';
  const original = prior[part] || '';
  const next = field?.[part] || '';
  let kind = 'write';
  if (next.split('\n').length !== original.split('\n').length) kind = 'line';
  else if (next.length < original.length) kind = 'erase';
  else if (original && !next.startsWith(original)) kind = 'revise';
  return { ...target, part, kind, batch: kind !== 'line' };
}

// Only changed pages are repeated. Strokes are appended or truncated between checkpoints.
function delta(previous, next) {
  const patch = {};
  if (next.selectedBoxId !== previous.selectedBoxId) patch.selectedBoxId = next.selectedBoxId;
  if (previous.boxes !== next.boxes) {
    patch.order = next.boxes.map(b => b.id);
    patch.boxes = next.boxes.filter(b => !previous.boxes.includes(b));
  }
  if (previous.graph !== next.graph) {
    const { graphStrokes, graphStrokeColors, graphStrokeStyles, ...settings } = next.graph;
    const old = previous.graph.graphStrokes;
    let keep = 0;
    while (keep < old.length && keep < graphStrokes.length && old[keep] === graphStrokes[keep] &&
      previous.graph.graphStrokeColors[keep] === graphStrokeColors[keep] &&
      previous.graph.graphStrokeStyles[keep] === graphStrokeStyles[keep]) keep++;
    patch.graph = {
      ...settings, keep, graphStrokes: graphStrokes.slice(keep),
      graphStrokeColors: graphStrokeColors.slice(keep), graphStrokeStyles: graphStrokeStyles.slice(keep),
    };
  }
  return patch;
}

export function createRecorder({ sessionId, screen, getLogs, addLog }) {
  let previousId = null;
  let index = 0;
  let saved;
  let current;
  let pending;
  let timer;

  function save(change, force = false) {
    const revisionId = generateId('rev');
    const { batch, time, ...info } = change;
    const data = {
      version: 1, sessionId, screen, revisionId, previousId, index: ++index, ...info,
      ...(force || index % 20 === 0 ? { checkpoint: current } : { patch: delta(saved, current) }),
    };
    addLog(REVISION, data, null, time);
    previousId = revisionId;
    saved = current;
  }

  function start(state) {
    if (current) return;
    const latest = getLogs().filter(e => e.actionType === REVISION && e.data.sessionId === sessionId)
      .reduce((last, e) => !last || last.index < e.data.index ? e.data : last, null);
    index = latest?.index || 0;
    previousId = latest?.revisionId || null;
    current = state;
    save({ kind: index ? 'resume' : 'start', source: 'system' }, true);
  }

  function flush() {
    clearTimeout(timer);
    if (pending) save(pending);
    pending = null;
  }

  function change(next, event, source) {
    const update = { ...event, source, time: Date.now() };
    if (!update.batch || !pending || ['kind','boxId','segmentId','part','source'].some(k => pending[k] !== update[k])) flush();
    // Retain the time of the first change in a typing batch, without storing keystrokes.
    if (update.batch) update.startedAt = Math.min(pending?.startedAt ?? update.time, update.time);
    current = next;
    pending = update;
    if (update.batch) {
      clearTimeout(timer);
      timer = setTimeout(flush, 280);
    } else flush();
  }

  return {
    start, flush,
    workspace(patch, source, command) {
      const next = { ...current, boxes: patch.boxes || current.boxes,
        selectedBoxId: patch.selectedBoxId ?? current.selectedBoxId };
      const event = describePage(current, next, command);
      if (event.kind === 'select' && next.selectedBoxId === current.selectedBoxId) return;
      change(next, event, source);
    },
    graph(patch) {
      const graph = { ...current.graph, ...patch };
      const count = graph.graphStrokes.length;
      const old = current.graph.graphStrokes.length;
      let kind = count > old ? 'stroke' : count < old ? 'remove_stroke' : 'graph_setting';
      if (count > old) {
        const style = graph.graphStrokeStyles.at(-1);
        if (style === 'point') kind = 'graph_point';
        if (isSegment(style)) kind = 'graph_segment';
      }
      if (patch.graphView) {
        kind = patch.graphView.zoom === (current.graph.graphView?.zoom ?? 1) ? 'graph_pan' : 'graph_zoom';
      }
      change({ ...current, graph }, { kind, boxId: 'graph' }, 'graph');
    },
    finish(product = current) {
      flush();
      // The checkpoint must describe the submitted product. Replay still flags
      // unexplained changes between the last edit and this checkpoint.
      current = product;
      save({ kind: 'submit', source: 'system' }, true);
      return previousId;
    },
  };
}
