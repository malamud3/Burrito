import { FINDING_LIMIT, hasValidNotebookSegments } from '../processEvidence';
import { EXAM_WINDOW, LEGACY_EXAM_WINDOW } from '../constants/graphWindow';
import { strokeStyle } from '../graphGeometry';
import { ActivityPath, Mode } from '../types/enums';
import { RENATO_FUNCTION } from '../constants/renato';
import {
  createEmptyFunctionAssessment,
  LEGACY_PRE_ASSESSMENT_FUNCTION,
  PRE_ASSESSMENT_FUNCTION,
  FUNCTION_ASSESSMENT_QUESTIONS,
} from '../constants/functionAssessments';

export const createInitialSessionState = () => ({
  studentId: '',
  sessionId: null,
  group: null,
  mode: Mode.STUDENT,
  activityPath: ActivityPath.RENATO,
  assessmentOnly: false,
  isActive: false,
  startTime: null,
  learningStartedAt: null,
  preAssessmentExpression: PRE_ASSESSMENT_FUNCTION.expression,
  preAssessmentSubmittedAt: null,
  learningEndedAt: null,
  graphWork: {
    viewport: EXAM_WINDOW,
    grid: true,
    graphStrokes: [],
    graphStrokeStyles: [],
    graphStrokeColors: [],
    graphStrokeStyle: 'solid',
    graphStrokeColor: 'rust',
    drawMode: false,
    graphMarkers: false,
  },
  answers: {
    main: '',
    corrected: '',
    correctionExplanation: '',
    transfer: '',
    transferDecomp: '',
    transferAbstract: '',
    transferAlgo: '',
    analogDecomp: '',
    analogAbstract: '',
    analogAnswer: '',
  },
  transferAssessment: {
    domain: '',
    derivative: '',
    criticalPoints: '',
    extremaPoints: '',
    verticalAsymptotes: '',
    horizontalAsymptote: '',
    yAxisIntercept: '',
    xAxisIntercept: '',
    signBehavior: '',
    graph: '',
  },
  preAssessment: createEmptyFunctionAssessment(),
  studyPrompts: {
    domain: '',
    extrema: '',
    asymptotes: '',
    intercepts: '',
  },
  detectedDifficulty: null,
  selectedAnalogTask: null,
  hintLevel: 0,
  maxHintReached: 0,
  effortRatings: { main: null, analog: null, transfer: null },
  toolState: {
    decomposition: { steps: [{ id: 'step_init_1', value: '' }] },
    abstraction: { rows: [] },
    algorithmic: {
      nodes: [
        { id: 'node_0', value: '', placeholder: 'התחלה: מה הנתון?' },
        { id: 'node_1', value: '', placeholder: 'פעולה ראשונה...' },
        { id: 'node_2', value: '', placeholder: 'פעולה שנייה...' },
        { id: 'node_3', value: '', placeholder: 'תוצאה / תשובה' },
      ],
    },
  },
  renatoWork: {
    functionExpression: RENATO_FUNCTION,
    cards: {
      domain: { order: 1, answer: '' },
      extrema: { order: 2, suspectedX: '', points: '', derivative: '', checked: false },
      asymptotes: { order: 3, vertical: '', horizontal: '', checked: false },
      intercepts: { order: 4, yAxis: '', xAxis: '', checked: false },
    },
    valueCache: {},
    cacheNotification: null,
    workspace: {
      text: '',
      pageHeight: 520,
      boxes: [{
        id: 'student-answer',
        label: 'טיוטה',
        name: '',
        text: '',
        width: null,
        height: 520,
      }],
      selectedBoxId: 'student-answer',
    },
    grid: true,
    graphStrokes: [],
    graphStrokeStyles: [],
    graphStrokeColors: [],
    graphStrokeStyle: 'solid',
    graphStrokeColor: 'rust',
    drawMode: false,
    graphMarkers: false,
    drawnDomains: { 1: false, 2: false, 3: false, 4: false },
    signBehavior: '',
  },
});

export function normalizeSessionState(parsed) {
  if (!parsed || typeof parsed !== 'object') return null;

  const initial = createInitialSessionState();
  // Sessions saved before the task switch used h(x), even if no stroke was saved yet.
  const legacyExam = parsed.preAssessmentExpression === LEGACY_PRE_ASSESSMENT_FUNCTION.expression ||
    (!parsed.preAssessmentExpression && (parsed.graphWork || parsed.preAssessment || parsed.renatoWork));
  const savedWorkspace = parsed.renatoWork?.workspace || {};
  const parsedGraphWork = parsed.graphWork || {};
  const {
    graphAsymptoteStyle: legacyGraphStrokeStyle,
    ...savedGraphWork
  } = parsedGraphWork;
  const graphStrokes = Array.isArray(parsedGraphWork.graphStrokes)
    ? parsedGraphWork.graphStrokes
    : (Array.isArray(parsed.renatoWork?.graphStrokes)
      ? parsed.renatoWork.graphStrokes
      : initial.graphWork.graphStrokes);
  const savedGraphStrokeStyles = Array.isArray(parsedGraphWork.graphStrokeStyles)
    ? parsedGraphWork.graphStrokeStyles
    : parsed.renatoWork?.graphStrokeStyles;
  const graphStrokeStyles = graphStrokes.map((_, index) => (
    strokeStyle(savedGraphStrokeStyles?.[index])
  ));
  const savedGraphStrokeColors = Array.isArray(parsedGraphWork.graphStrokeColors)
    ? parsedGraphWork.graphStrokeColors
    : parsed.renatoWork?.graphStrokeColors;
  const graphStrokeColors = graphStrokes.map((_, index) => (
    savedGraphStrokeColors?.[index] || 'rust'
  ));
  const savedStrokeStyle = savedGraphWork.graphStrokeStyle
    ?? legacyGraphStrokeStyle
    ?? parsed.renatoWork?.graphStrokeStyle
    ?? parsed.renatoWork?.graphAsymptoteStyle;
  const graphStrokeStyle = savedStrokeStyle === 'dashed' ? 'dashed' : 'solid';
  const graphStrokeColor = savedGraphWork.graphStrokeColor
    ?? parsed.renatoWork?.graphStrokeColor
    ?? 'rust';
  const renatoGraphStrokes = Array.isArray(parsed.renatoWork?.graphStrokes)
    ? parsed.renatoWork.graphStrokes
    : initial.renatoWork.graphStrokes;
  const renatoGraphStrokeStyles = renatoGraphStrokes.map((_, index) => (
    strokeStyle(parsed.renatoWork?.graphStrokeStyles?.[index])
  ));
  const renatoGraphStrokeColors = renatoGraphStrokes.map((_, index) => (
    parsed.renatoWork?.graphStrokeColors?.[index] || 'rust'
  ));
  const legacyNotebookEntries = [
    ['תחום ההגדרה', parsed.renatoWork?.cards?.domain?.answer],
    ['נגזרת', parsed.renatoWork?.cards?.extrema?.derivative],
    ['ערכים חשודים לקיצון', parsed.renatoWork?.cards?.extrema?.suspectedX],
    ['נקודות קיצון', parsed.renatoWork?.cards?.extrema?.points],
    ['אסימפטוטות אנכיות', parsed.renatoWork?.cards?.asymptotes?.vertical],
    ['אסימפטוטה אופקית', parsed.renatoWork?.cards?.asymptotes?.horizontal],
    ['חיתוך עם ציר y', parsed.renatoWork?.cards?.intercepts?.yAxis],
    ['חיתוך עם ציר x', parsed.renatoWork?.cards?.intercepts?.xAxis],
    ['סימן הנגזרת', parsed.renatoWork?.signBehavior],
    ['הערת עיבוד — תחום', parsed.studyPrompts?.domain],
    ['הערת עיבוד — קיצון', parsed.studyPrompts?.extrema],
    ['הערת עיבוד — אסימפטוטות', parsed.studyPrompts?.asymptotes],
    ['הערת עיבוד — חיתוכים', parsed.studyPrompts?.intercepts],
  ]
    .filter(([, value]) => typeof value === 'string' && value.trim())
    .map(([label, value]) => `${label}:\n${value.trim()}`);
  const legacyPreAssessmentText = FUNCTION_ASSESSMENT_QUESTIONS
    .map(({ key, label }) => [label, parsed.preAssessment?.[key]])
    .filter(([, value]) => typeof value === 'string' && value.trim())
    .map(([label, value]) => `${label}\n${value.trim()}`)
    .join('\n\n');
  const hasSavedWorkspace = Object.prototype.hasOwnProperty.call(
    parsed.renatoWork || {},
    'workspace',
  );
  const savedNotebookText = [
    typeof savedWorkspace.text === 'string' ? savedWorkspace.text.trim() : '',
    ...(!hasSavedWorkspace ? legacyNotebookEntries : []),
  ]
    .filter(Boolean)
    .join('\n\n');
  const savedPageHeight = Number.isFinite(savedWorkspace.pageHeight)
    ? Math.max(300, Math.min(1200, savedWorkspace.pageHeight))
    : initial.renatoWork.workspace.pageHeight;
  const savedNotebookBoxes = Array.isArray(savedWorkspace.boxes)
    ? savedWorkspace.boxes.filter(
      (box) => box && typeof box === 'object' && typeof box.text === 'string',
    )
    : [];
  const savedBoxesText = savedNotebookBoxes
    .map((box, index) => {
      const text = box.text.trim();
      if (!text) return '';
      const name = typeof box.name === 'string' ? box.name.trim() : '';
      if (index === 0 && !name) return text;
      const fallbackLabel = typeof box.label === 'string' && box.label.trim()
        ? box.label
        : `תיבה ${index + 1}`;
      const label = name || fallbackLabel;
      return `${label}:\n${text}`;
    })
    .filter(Boolean)
    .join('\n\n');
  const hasSavedWorkspaceContent = Boolean(
    savedBoxesText || (hasSavedWorkspace && savedNotebookText),
  );
  const restoredNotebookText = hasSavedWorkspaceContent
    ? savedNotebookText
    : [savedNotebookText, legacyPreAssessmentText].filter(Boolean).join('\n\n');
  const notebookBoxes = [];
  const hasSeparateSavedText = restoredNotebookText
    && restoredNotebookText !== savedBoxesText;
  if (hasSeparateSavedText || savedNotebookBoxes.length === 0) {
    notebookBoxes.push({
      id: 'student-answer',
      label: 'טיוטה',
      name: '',
      text: restoredNotebookText,
      width: null,
      height: savedPageHeight,
    });
  }
  const usedBoxIds = new Set(notebookBoxes.map((box) => box.id));
  savedNotebookBoxes.forEach((box, index) => {
    if (
      hasSeparateSavedText
      && index === 0
      && box.id === 'student-answer'
      && !box.text.trim()
    ) {
      return;
    }
    let id = typeof box.id === 'string' && box.id.trim()
      ? box.id
      : `notebook-box-${index + 1}`;
    while (usedBoxIds.has(id)) id = `${id}-${index + 1}`;
    usedBoxIds.add(id);
    const finding = typeof box.finding === 'string' ? box.finding.slice(0, FINDING_LIMIT) : undefined;
    notebookBoxes.push({
      id,
      label: box.id === 'student-answer' || box.label === 'תשובת התלמיד'
        ? 'טיוטה'
        : (typeof box.label === 'string' && box.label.trim()
          ? box.label
          : (notebookBoxes.length === 0 ? 'טיוטה' : `תיבה ${notebookBoxes.length + 1}`)),
      name: typeof box.name === 'string' ? box.name : '',
      text: box.text,
      ...(finding !== undefined ? { finding } : {}),
      ...(typeof box.pinned === 'boolean'
        ? { pinned: box.pinned && !!finding?.trim() && !notebookBoxes.some(page => page.pinned) } : {}),
      ...(typeof box.collapsed === 'boolean' ? { collapsed: box.collapsed } : {}),
      ...(Number.isInteger(box.tableColumns) && box.tableColumns > 0 &&
        hasValidNotebookSegments(box.segments) && box.segments.length % box.tableColumns === 0 &&
        box.segments.every(segment => segment.type === 'text') ? { tableColumns: box.tableColumns } : {}),
      ...(hasValidNotebookSegments(box.segments) ? { segments: box.segments } : {}),
      width: Number.isFinite(box.width)
        ? Math.max(260, Math.min(1000, box.width))
        : null,
      height: Number.isFinite(box.height)
        ? Math.max(180, Math.min(1200, box.height))
        : 360,
    });
  });
  if (notebookBoxes.length === 0) {
    notebookBoxes.push({
      ...initial.renatoWork.workspace.boxes[0],
      height: savedPageHeight,
    });
  }
  const selectedBoxId = notebookBoxes.some(
    ({ id }) => id === savedWorkspace.selectedBoxId,
  )
    ? savedWorkspace.selectedBoxId
    : notebookBoxes[0].id;
  const migratedNotebookText = notebookBoxes
    .map(({ label, name, text }, index) => {
      if (!text.trim()) return '';
      const heading = name.trim() || (index === 0 ? '' : label);
      return heading ? `${heading}:\n${text.trim()}` : text.trim();
    })
    .filter(Boolean)
    .join('\n\n');
  return {
    ...initial,
    ...parsed,
    preAssessmentExpression: legacyExam ? LEGACY_PRE_ASSESSMENT_FUNCTION.expression : PRE_ASSESSMENT_FUNCTION.expression,
    assessmentOnly: parsed.assessmentOnly === true,
    sessionId: parsed.sessionId || `session_${parsed.startTime || Date.now()}`,
    activityPath: ActivityPath.RENATO,
    graphWork: {
      ...initial.graphWork,
      ...savedGraphWork,
      viewport: parsedGraphWork.viewport || (graphStrokes.length ? null : legacyExam ? LEGACY_EXAM_WINDOW : EXAM_WINDOW),
      graphStrokeStyle,
      graphStrokeStyles,
      graphStrokeColor,
      graphStrokeColors,
      graphStrokes,
    },
    answers: { ...initial.answers, ...(parsed.answers || {}) },
    transferAssessment: {
      ...initial.transferAssessment,
      ...(parsed.transferAssessment || {}),
    },
    preAssessment: {
      ...initial.preAssessment,
      ...(parsed.preAssessment || {}),
    },
    studyPrompts: Object.fromEntries(
      Object.entries(initial.studyPrompts).map(([key, defaultValue]) => [
        key,
        typeof parsed.studyPrompts?.[key] === 'string'
          ? parsed.studyPrompts[key]
          : defaultValue,
      ]),
    ),
    effortRatings: { ...initial.effortRatings, ...(parsed.effortRatings || {}) },
    toolState: {
      ...initial.toolState,
      ...(parsed.toolState || {}),
      decomposition: {
        ...initial.toolState.decomposition,
        ...(parsed.toolState?.decomposition || {}),
      },
      abstraction: {
        ...initial.toolState.abstraction,
        ...(parsed.toolState?.abstraction || {}),
      },
      algorithmic: {
        ...initial.toolState.algorithmic,
        ...(parsed.toolState?.algorithmic || {}),
      },
    },
    renatoWork: {
      ...initial.renatoWork,
      ...Object.fromEntries(
        Object.entries(parsed.renatoWork || {}).filter(
          ([key]) => key !== 'table' && key !== 'graphAsymptoteStyle',
        ),
      ),
      graphStrokeStyle,
      graphStrokeColor,
      workspace: {
        text: migratedNotebookText,
        pageHeight: notebookBoxes[0].height,
        boxes: notebookBoxes,
        selectedBoxId,
      },
      cards: {
        ...initial.renatoWork.cards,
        ...(parsed.renatoWork?.cards || {}),
        domain: {
          ...initial.renatoWork.cards.domain,
          ...(parsed.renatoWork?.cards?.domain || {}),
        },
        extrema: {
          ...initial.renatoWork.cards.extrema,
          ...(parsed.renatoWork?.cards?.extrema || {}),
        },
        asymptotes: {
          ...initial.renatoWork.cards.asymptotes,
          ...(parsed.renatoWork?.cards?.asymptotes || {}),
        },
        intercepts: {
          ...initial.renatoWork.cards.intercepts,
          ...(parsed.renatoWork?.cards?.intercepts || {}),
        },
      },
      drawnDomains: {
        ...initial.renatoWork.drawnDomains,
        ...(parsed.renatoWork?.drawnDomains || {}),
      },
      graphStrokes: renatoGraphStrokes,
      graphStrokeStyles: renatoGraphStrokeStyles,
      graphStrokeColors: renatoGraphStrokeColors,
    },
  };
}

const updateTool = (state, tool, patch) => ({
  ...state,
  toolState: {
    ...state.toolState,
    [tool]: { ...state.toolState[tool], ...patch },
  },
});

export function sessionReducer(state, action) {
  switch (action.type) {
    case 'HYDRATE_SESSION':
      return { ...createInitialSessionState(), ...action.payload };
    case 'INIT_SESSION':
      return {
        ...createInitialSessionState(),
        ...action.payload,
        isActive: true,
        startTime: Date.now(),
      };
    case 'SET_ANSWER':
      return {
        ...state,
        answers: { ...state.answers, [action.payload.key]: action.payload.value },
      };
    case 'SET_DETECTED_DIFFICULTY':
      return { ...state, detectedDifficulty: action.payload };
    case 'SET_ANALOG_TASK':
      return { ...state, selectedAnalogTask: action.payload };
    case 'SET_HINT_LEVEL':
      return {
        ...state,
        hintLevel: action.payload,
        maxHintReached: Math.max(state.maxHintReached, action.payload),
      };
    case 'SET_EFFORT_RATING':
      return {
        ...state,
        effortRatings: {
          ...state.effortRatings,
          [action.payload.key]: action.payload.value,
        },
      };
    case 'UPDATE_DECOMP_STEPS':
      return updateTool(state, 'decomposition', { steps: action.payload });
    case 'UPDATE_ABSTRACTION_ROWS':
      return updateTool(state, 'abstraction', { rows: action.payload });
    case 'UPDATE_ALGO_NODES':
      return updateTool(state, 'algorithmic', { nodes: action.payload });
    case 'UPDATE_RENATO_WORK':
      return { ...state, renatoWork: { ...state.renatoWork, ...action.payload } };
    case 'UPDATE_TRANSFER_ASSESSMENT':
      return {
        ...state,
        transferAssessment: { ...state.transferAssessment, ...action.payload },
      };
    case 'UPDATE_GRAPH_WORK':
      return { ...state, graphWork: { ...state.graphWork, ...action.payload } };
    case 'END_LEARNING':
      return {
        ...state,
        learningEndedAt: state.learningEndedAt || action.payload,
      };
    case 'START_LEARNING':
      return state.learningStartedAt
        ? state
        : {
          ...state,
          learningStartedAt: action.payload,
          preAssessmentSubmittedAt: action.payload,
        };
    case 'UPDATE_PRE_ASSESSMENT':
      return {
        ...state,
        preAssessment: { ...state.preAssessment, ...action.payload },
      };
    case 'SUBMIT_PRE_ASSESSMENT':
      return {
        ...state,
        preAssessmentSubmittedAt: state.preAssessmentSubmittedAt || action.payload,
      };
    case 'UPDATE_STUDY_PROMPT':
      return {
        ...state,
        studyPrompts: {
          ...state.studyPrompts,
          [action.payload.key]: action.payload.value,
        },
      };
    case 'RESET_SESSION':
      return createInitialSessionState();
    default:
      return state;
  }
}

export function hasMeaningfulSessionData(state) {
  return Boolean(
    state.studentId ||
      state.group ||
      state.mode !== Mode.STUDENT ||
      state.isActive ||
      state.detectedDifficulty ||
      state.selectedAnalogTask ||
      state.hintLevel ||
      Object.values(state.effortRatings).some((value) => value !== null) ||
      Object.values(state.answers).some((value) => value && value.trim().length > 0),
  );
}
