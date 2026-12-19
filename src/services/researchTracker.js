import { generateId } from '../core/utils/idGenerator';
import { researchRecord } from '../core/researchEvents';

export function notebookBox(box) {
  const draft = box.label === 'טיוטה';
  return {
    box_id: box.id,
    box_type: draft ? 'draft' : 'custom',
    box_title: box.name?.trim() || (draft ? 'טיוטה' : 'ללא שם'),
  };
}

function readBox(target) {
  const el = target?.closest?.('[data-box-id]');
  if (!el) return null;
  const { boxId, boxType, boxTitle } = el.dataset;
  return { box_id: boxId, box_type: boxType, box_title: boxTitle };
}

function workspaceView() {
  return document.getElementById('function-notebook')?.dataset.workspaceView;
}

function buttonFields(button) {
  const { buttonId, buttonLabel } = button.dataset;
  const label = buttonLabel || button.textContent?.trim() || button.getAttribute('aria-label') ||
    button.title || button.value || 'כפתור';
  return {
    button_id: buttonId || button.id || label,
    button_label: label,
    button_group: button.closest('[data-button-group]')?.dataset.buttonGroup || 'general',
  };
}

// Bind a successful sign-in to the click time, without recording credentials or failed attempts.
export function loginClick(event) {
  if (event?.type !== 'click') return null;
  return { time: Date.now(), screen: window.location.pathname, fields: buttonFields(event.currentTarget) };
}

export function createResearchTracker(actor, screen, addLog) {
  const stream = generateId('stream');
  let sequence = 0;
  let active = null;
  let pendingName = null;
  let pointerBox = null;
  let suspended = document.hidden;

  function record(type, fields, metadata = {}, time = Date.now()) {
    const data = researchRecord(type, time, {
      ...fields,
      metadata: { screen, stream_id: stream, sequence: ++sequence, ...metadata },
    }, actor);
    if (actor.role === 'student') {
      data.sessionId = actor.sessionId;
      data.studentId = actor.userId;
    }
    addLog(type, data, null, time);
  }

  function commitName(time = Date.now()) {
    if (!pendingName) return;
    const { box, previous } = pendingName;
    pendingName = null;
    if (previous !== box.box_title) {
      record('box_rename', box, { previous_title: previous, new_title: box.box_title }, time);
    }
  }

  function exit(reason, time = Date.now(), tick = Math.round(performance.now())) {
    commitName(time);
    if (!active) return;
    const { box, started, visit, view } = active;
    active = null;
    record('box_exit', { ...box, duration_ms: Math.max(0, tick - started) },
      { visit_id: visit, reason, workspace_view: view }, time);
  }

  function activate(target, reason, time = Date.now()) {
    if (suspended || document.hidden) return;
    const box = readBox(target);
    const view = workspaceView();
    if (active?.box.box_id === box?.box_id && active?.view === view) return;
    const tick = Math.round(performance.now());
    exit(box ? 'switch' : reason, time, tick);
    if (box) {
      const visit = generateId('visit');
      active = { box, started: tick, visit, view };
      record('box_enter', box, { visit_id: visit, reason, workspace_view: view }, time);
    }
  }

  function onPointer({ target }) {
    pointerBox = readBox(target)?.box_id;
    activate(target, target.closest?.('[data-button-id="submit.review"]') ? 'submission_review' : 'pointer');
  }
  function clearPointer() { pointerBox = null; }
  function onFocusOut({ target, relatedTarget }) {
    commitName();
    if (!active || readBox(target)?.box_id !== active.box.box_id) return;
    // Clicking a non-focusable surface inside the same box can blur an input to body.
    if (!relatedTarget && pointerBox === active.box.box_id) return;
    activate(relatedTarget, 'blur');
  }
  function onClick({ target }) {
    const time = Date.now();
    const button = target.closest?.('button, [role="button"], input[type="submit"], input[type="button"]');
    clearPointer();
    if (button?.disabled || button?.getAttribute('aria-disabled') === 'true' || button?.dataset.login) return;
    activate(target, button?.dataset.buttonId === 'submit.review' ? 'submission_review' : 'click', time);
    if (!button) return;
    commitName(time);
    const meta = { workspace_view: workspaceView() };
    if (button.dataset.nextValue !== undefined) meta.new_value = JSON.parse(button.dataset.nextValue);
    if (active) meta.visit_id = active.visit;
    record('button_click', { ...readBox(button), ...buttonFields(button) }, meta, time);
  }
  function pause(reason) {
    suspended = true;
    clearPointer();
    exit(reason);
  }
  function resume() { suspended = document.hidden; }

  function listen() {
    const controller = new AbortController();
    const bind = (node, type, fn) => node.addEventListener(type, fn, {
      capture: true, signal: controller.signal,
    });
    bind(document, 'pointerdown', onPointer);
    bind(document, 'pointerup', clearPointer);
    bind(document, 'pointercancel', clearPointer);
    bind(document, 'focusin', e => activate(e.target, 'focus'));
    bind(document, 'focusout', onFocusOut);
    bind(document, 'input', e => activate(e.target, 'input'));
    bind(document, 'click', onClick);
    bind(window, 'blur', e => { if (e.target === window) pause('window_blur'); });
    bind(window, 'focus', e => { if (e.target === window) resume(); });
    bind(document, 'visibilitychange', () => document.hidden ? pause('hidden') : resume());
    bind(window, 'pagehide', () => pause('pagehide'));
    bind(window, 'pageshow', resume);
    return () => {
      controller.abort();
      exit('navigation');
    };
  }

  return {
    listen,
    login(click) {
      record('button_click', click.fields, { screen: click.screen }, click.time);
    },
    rename(box, name) {
      const next = notebookBox({ ...box, name });
      pendingName = { box: next, previous: pendingName?.previous ?? notebookBox(box).box_title };
      if (active?.box.box_id === box.id) active.box = next;
    },
    lifecycle(type, box, metadata = {}) {
      commitName();
      if (metadata.collapsed || type === 'box_delete') exit(type === 'box_delete' ? 'delete' : 'collapse');
      record(type, notebookBox(box), metadata);
    },
  };
}
