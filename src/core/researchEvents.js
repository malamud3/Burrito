// Shared by the browser, API and exports. The outer event keeps the existing numeric timestamp.
export const researchTypes = new Set([
  'box_enter', 'box_exit', 'button_click', 'box_create', 'box_rename', 'box_toggle', 'box_delete',
]);

export function researchRecord(type, time, data, actor) {
  return {
    session_id: actor.sessionId,
    user_id: actor.userId,
    role: actor.role,
    timestamp: new Date(time).toISOString(),
    event_type: type,
    box_id: data.box_id ?? null,
    box_type: data.box_type ?? null,
    box_title: data.box_title ?? null,
    duration_ms: type === 'box_exit' ? data.duration_ms : null,
    button_id: type === 'button_click' ? data.button_id : null,
    button_label: type === 'button_click' ? data.button_label : null,
    button_group: type === 'button_click' ? data.button_group : null,
    metadata: data.metadata,
  };
}

const nonempty = value => typeof value === 'string' && value.trim().length > 0;

export function validResearchEvent({ actionType, timestamp, data }) {
  const meta = data.metadata;
  if (!Number.isFinite(new Date(timestamp).getTime()) || !meta ||
      !nonempty(meta.screen) || !nonempty(meta.stream_id) ||
      !Number.isSafeInteger(meta.sequence) || meta.sequence < 1) return false;

  if (actionType === 'button_click' &&
      ![data.button_id, data.button_label, data.button_group].every(nonempty)) return false;
  if (data.box_id == null) {
    return actionType === 'button_click' && data.box_type == null && data.box_title == null;
  }
  if (!nonempty(data.box_id) || !nonempty(data.box_title) ||
      !['draft', 'custom', 'graph'].includes(data.box_type)) return false;
  switch (actionType) {
    case 'box_exit':
      return nonempty(meta.visit_id) && nonempty(meta.reason) &&
        Number.isSafeInteger(data.duration_ms) && data.duration_ms >= 0;
    case 'box_enter': return nonempty(meta.visit_id);
    case 'box_toggle': return typeof meta.collapsed === 'boolean' && data.box_type !== 'graph';
    case 'box_rename': return data.box_type === 'custom' && nonempty(meta.previous_title) &&
      meta.new_title === data.box_title;
    case 'box_create':
    case 'box_delete': return data.box_type === 'custom';
    default: return actionType === 'button_click';
  }
}
