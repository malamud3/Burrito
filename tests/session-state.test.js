import {
  createInitialSessionState,
  hasMeaningfulSessionData,
  normalizeSessionState,
  sessionReducer,
} from '../src/core/session/sessionState';
import {
  createSessionStorageInitializer,
  loadSession,
  saveSession,
  SESSION_STORAGE_KEY,
} from '../src/services/SessionStorage';
import { ActivityPath } from '../src/core/types/enums';

function createMemoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

test('normalizes legacy and partial session data with complete defaults', () => {
  const session = normalizeSessionState({
    studentId: 'S-01',
    activityPath: ActivityPath.RENATO,
    renatoWork: {
      cards: { domain: { answer: 'x ≠ 1' } },
      graphStrokes: [{ points: [1, 2] }],
    },
  });

  expect(session).toMatchObject({
    studentId: 'S-01',
    activityPath: ActivityPath.RENATO,
    renatoWork: {
      cards: { domain: { order: 1, answer: 'x ≠ 1' } },
      graphStrokes: [{ points: [1, 2] }],
      workspace: {
        text: 'תחום ההגדרה:\nx ≠ 1',
        pageHeight: 520,
        boxes: [{
          id: 'student-answer',
          label: 'טיוטה',
          name: '',
          text: 'תחום ההגדרה:\nx ≠ 1',
          width: null,
          height: 520,
        }],
        selectedBoxId: 'student-answer',
      },
    },
    graphWork: { graphStrokes: [{ points: [1, 2] }] },
    answers: { main: '', transfer: '' },
  });
  expect(normalizeSessionState(null)).toBeNull();
});

test('preserves selected and per-stroke styles while migrating legacy graph settings', () => {
  const session = normalizeSessionState({
    graphWork: {
      graphStrokeStyle: 'solid',
      graphStrokeStyles: ['solid', 'dashed'],
      graphStrokeColor: 'green',
      graphStrokeColors: ['blue', 'green'],
      graphStrokes: ['M 0 0 L 10 10', 'M 10 10 L 20 20'],
    },
  });
  expect(session.graphWork).toMatchObject({
    graphStrokeStyle: 'solid',
    graphStrokeStyles: ['solid', 'dashed'],
    graphStrokeColor: 'green',
    graphStrokeColors: ['blue', 'green'],
  });

  const legacySession = normalizeSessionState({
    graphWork: {
      graphAsymptoteStyle: 'dashed',
      graphStrokes: ['M 0 0 L 10 10'],
    },
  });
  expect(legacySession.graphWork).toMatchObject({
    graphStrokeStyle: 'dashed',
    graphStrokeStyles: ['solid'],
    graphStrokeColor: 'rust',
    graphStrokeColors: ['rust'],
  });
  expect(legacySession.graphWork).not.toHaveProperty('graphAsymptoteStyle');
});

test('restores a starter box and preserves additional saved writing boxes', () => {
  const session = normalizeSessionState({
    renatoWork: {
      workspace: {
        text: 'נגזרת: ...',
        pageHeight: 700,
        boxes: [{ id: 'box-1', text: 'אסימפטוטות', width: 540, height: 360 }],
      },
    },
  });

  expect(session.renatoWork.workspace).toEqual({
    text: 'נגזרת: ...\n\nתיבה 2:\nאסימפטוטות',
    pageHeight: 700,
    boxes: [
      {
        id: 'student-answer',
        label: 'טיוטה',
        name: '',
        text: 'נגזרת: ...',
        width: null,
        height: 700,
      },
      {
        id: 'box-1',
        label: 'תיבה 2',
        name: '',
        text: 'אסימפטוטות',
        width: 540,
        height: 360,
      },
    ],
    selectedBoxId: 'student-answer',
  });

  const normalized = normalizeSessionState({
    renatoWork: {
      workspace: {
        pageHeight: 2000,
        boxes: [{ id: 'box-2', width: 1200, height: 100 }],
      },
    },
  });
  expect(normalized.renatoWork.workspace).toMatchObject({
    text: '',
    pageHeight: 1200,
    boxes: [{
      id: 'student-answer',
      label: 'טיוטה',
      name: '',
      text: '',
      width: null,
      height: 1200,
    }],
  });
});

test('preserves valid inline fraction segments when restoring notebook boxes', () => {
  const segments = [
    { id: 'text-before', type: 'text', value: 'f(x) = ' },
    {
      id: 'fraction-1',
      type: 'fraction',
      numerator: 'x+1',
      denominator: 'x-2',
    },
    { id: 'text-after', type: 'text', value: ' + 3' },
  ];
  const session = normalizeSessionState({
    renatoWork: {
      workspace: {
        text: 'f(x) = (x+1)/(x-2) + 3',
        boxes: [{
          id: 'student-answer',
          label: 'טיוטה',
          text: 'f(x) = (x+1)/(x-2) + 3',
          segments,
        }],
      },
    },
  });

  expect(session.renatoWork.workspace.boxes[0].segments).toEqual(segments);
  expect(normalizeSessionState({
    renatoWork: {
      workspace: {
        boxes: [{
          id: 'student-answer',
          text: 'legacy text',
          segments: [{ id: 'bad-segment', type: 'fraction', numerator: 'x' }],
        }],
      },
    },
  }).renatoWork.workspace.boxes[0]).not.toHaveProperty('segments');
});

test('preserves legacy pre-assessment answers in the draft workspace', () => {
  const session = normalizeSessionState({
    preAssessment: {
      domain: 'x ≠ 3, 5',
      derivative: 'נגזרת קודמת',
    },
    renatoWork: {
      workspace: {
        text: '',
        boxes: [{ id: 'student-answer', text: '', height: 520 }],
      },
    },
  });

  expect(session.renatoWork.workspace.boxes).toHaveLength(1);
  expect(session.renatoWork.workspace.boxes).toMatchObject([
    {
      label: 'טיוטה',
      text: 'א. מצאו את תחום ההגדרה.\nx ≠ 3, 5\n\nב. מצאו את הנגזרת.\nנגזרת קודמת',
    },
  ]);
});

test('restores the selected box without duplicating text mirrored for legacy sessions', () => {
  const session = normalizeSessionState({
    renatoWork: {
      workspace: {
        text: 'דרך ראשית\n\nהסבר משלים:\nהערה נוספת',
        selectedBoxId: 'box-2',
        boxes: [
          {
            id: 'student-answer',
            label: 'תשובת התלמיד',
            text: 'דרך ראשית',
            width: null,
            height: 520,
          },
          {
            id: 'box-2',
            label: 'תיבה 2',
            name: 'הסבר משלים',
            text: 'הערה נוספת',
            width: 600,
            height: 360,
          },
        ],
      },
    },
  });

  expect(session.renatoWork.workspace.boxes).toHaveLength(2);
  expect(session.renatoWork.workspace.selectedBoxId).toBe('box-2');
  expect(session.renatoWork.workspace.boxes[1].name).toBe('הסבר משלים');
  expect(session.renatoWork.workspace.text).toBe('דרך ראשית\n\nהסבר משלים:\nהערה נוספת');
});

test('drops the legacy prefilled sign table from restored Renato work', () => {
  const session = normalizeSessionState({
    activityPath: ActivityPath.RENATO,
    renatoWork: {
      table: { columns: [{ id: 'legacy', derivative: '-', behavior: '↘' }] },
    },
  });

  expect(session.renatoWork).not.toHaveProperty('table');
  expect(session.renatoWork.signBehavior).toBe('');
});

test('session reducer preserves immutable updates and monotonic hint progress', () => {
  const initial = createInitialSessionState();
  const withHint = sessionReducer(initial, {
    type: 'SET_HINT_LEVEL',
    payload: 2,
  });
  const lowerHint = sessionReducer(withHint, {
    type: 'SET_HINT_LEVEL',
    payload: 1,
  });

  expect(withHint.maxHintReached).toBe(2);
  expect(lowerHint.hintLevel).toBe(1);
  expect(lowerHint.maxHintReached).toBe(2);
  expect(initial.hintLevel).toBe(0);
});

test('session storage loads, persists, and removes only meaningful sessions', () => {
  const storage = createMemoryStorage();
  const initial = createInitialSessionState();

  expect(createSessionStorageInitializer(storage)).toEqual(initial);
  saveSession({ ...initial, studentId: 'S-02' }, storage);
  expect(loadSession(storage)).toMatchObject({ studentId: 'S-02' });

  saveSession(initial, storage);
  expect(storage.getItem(SESSION_STORAGE_KEY)).toBeNull();
});

test('session storage restores defaults when persisted JSON is malformed', () => {
  const storage = createMemoryStorage({
    [SESSION_STORAGE_KEY]: '{invalid',
  });
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});

  expect(loadSession(storage)).toBeNull();
  expect(createSessionStorageInitializer(storage)).toEqual(createInitialSessionState());
  expect(warning).toHaveBeenCalled();

  warning.mockRestore();
});

test('session persistence failures do not crash the application', () => {
  const storage = {
    setItem: () => { throw new Error('quota exceeded'); },
    removeItem: () => {},
  };
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});

  expect(() => saveSession({ ...createInitialSessionState(), studentId: 'S-03' }, storage))
    .not.toThrow();
  expect(warning).toHaveBeenCalledWith(
    'Failed to persist session to localStorage',
    expect.any(Error),
  );

  warning.mockRestore();
});

test('session meaningful-data policy recognizes active and previously used sessions', () => {
  const initial = createInitialSessionState();

  expect(hasMeaningfulSessionData(initial)).toBe(false);
  expect(hasMeaningfulSessionData({ ...initial, isActive: true })).toBe(true);
  expect(hasMeaningfulSessionData({
    ...initial,
    answers: { ...initial.answers, main: 'saved response' },
  })).toBe(true);
});
