import { Phase } from '../types/enums';

export const PHASE_PATHS = Object.freeze({
  [Phase.LOGIN]: '/login',
  [Phase.PRE_ASSESSMENT]: '/pre-test',
  [Phase.RENATO]: '/renato/domain',
  [Phase.RENATO_ASYMPTOTES]: '/renato/asymptotes',
  [Phase.RENATO_INTERCEPTS]: '/renato/intercepts',
  [Phase.RENATO_EXTREMA]: '/renato/extrema',
  [Phase.RENATO_GRAPH]: '/renato/graph',
  [Phase.TRANSFER_EXAM]: '/transfer-test',
  [Phase.COMPLETION]: '/complete',
  [Phase.DASHBOARD]: '/researcher',
});

export const FIRST_EXAM_ONLY_PATHS = Object.freeze({
  LOGIN: '/first-exam',
  EXAM: '/first-exam/test',
  COMPLETION: '/first-exam/complete',
});

export const PRE_ASSESSMENT_COMPLETION_PATH = '/pre-test/complete';

export const PATH_PHASES = Object.freeze(
  Object.fromEntries(
    Object.entries(PHASE_PATHS).map(([phase, path]) => [path, phase]),
  ),
);

export function getPhaseFromPath(pathname) {
  return PATH_PHASES[pathname.replace(/\/+$/, '') || '/'] || null;
}
