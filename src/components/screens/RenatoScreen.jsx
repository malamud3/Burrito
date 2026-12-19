import { useSessionContext } from '../../context/SessionContext';
import { LogActionType } from '../../core/types/enums';
import { RENATO_FUNCTION } from '../../core/constants/renato';
import { hasDrawnLine } from '../../core/graphGeometry';
import { STUDY_DURATION_MINUTES } from '../../core/constants/study';
import { useLogger } from '../../hooks/useLogger';
import { usePhaseNavigation } from '../../hooks/usePhaseNavigation';
import { useNotification } from '../../context/NotificationContext';
import FunctionFraction from '../math/FunctionFraction';
import FunctionGraph from '../math/FunctionGraph';
import FunctionNotebook from '../study/FunctionNotebook';

export default function RenatoScreen() {
  const {
    session,
    updateRenatoWork,
    updateGraphWork,
  } = useSessionContext();
  const { log } = useLogger();
  const { goToTransferAssessment } = usePhaseNavigation();
  const { show } = useNotification();
  const work = session.renatoWork;
  const graphWork = session.graphWork;
  const workspace = work.workspace;

  const updateWorkspace = (patch) => {
    updateRenatoWork({ workspace: { ...workspace, ...patch } });
  };
  const logWorkspace = () => log(LogActionType.EDIT, {
    field: 'renato.workspace.boxes',
    value: workspace.boxes,
  });
  const notebook = {
    workspace,
    defaultFraction: {
      numerator: 'x²',
      denominator: 'x² − 4x + 3',
    },
    onWorkspaceChange: updateWorkspace,
    onBlur: logWorkspace,
  };

  const updateGraph = (patch) => {
    updateGraphWork(patch);
    updateRenatoWork(patch);
    log(LogActionType.EDIT, {
      field: 'renato.graph',
      ...patch,
    });
  };

  const handleFinish = () => {
    if (!hasDrawnLine(graphWork)) {
      show('לפני הסיום, יש לשרטט את הפונקציה על מערכת הצירים.', '⚠️');
      return;
    }

    log(LogActionType.ANSWER_SUBMIT, {
      answerType: 'function_graph',
      strokeCount: graphWork.graphStrokes.length,
      workspace,
    });
    log(LogActionType.ACTIVITY_COMPLETE, {
      schemaVersion: 1,
      assessment: {
        domain: work.cards.domain.answer,
        derivative: work.cards.extrema.derivative,
        criticalPoints: work.cards.extrema.suspectedX,
        extremaPoints: work.cards.extrema.points,
        verticalAsymptotes: work.cards.asymptotes.vertical,
        horizontalAsymptote: work.cards.asymptotes.horizontal,
        yAxisIntercept: work.cards.intercepts.yAxis,
        xAxisIntercept: work.cards.intercepts.xAxis,
        signBehavior: work.signBehavior,
        workspace,
        graph: { ...graphWork },
        processResponses: session.studyPrompts,
      },
      work: {
        ...work,
        studyPrompts: session.studyPrompts,
        graph: graphWork,
      },
    });
    goToTransferAssessment();
  };

  return (
    <div className="container-wide learning-screen renato-screen" dir="rtl">
      <header className="renato-title">
        <span className="renato-eyebrow">מסלול רנאטו סאיג</span>
        <h1>חקירת פונקציה — הכול בדף אחד</h1>
      </header>
      <p className="study-protocol-note">
        לרשותכם {STUDY_DURATION_MINUTES} דקות. חקרו את הפונקציה וכתבו בדרך שנוחה לכם
        בדף החופשי; בסיום שרטטו את הגרף באותו מסך.
      </p>

      <section className="renato-function" aria-label="הפונקציה הנחקרת">
        <span className="renato-function-label">הפונקציה הנחקרת</span>
        <FunctionFraction
          numerator="x²"
          denominator="x² − 4x + 3"
          ariaLabel={`f(x) = ${RENATO_FUNCTION}`}
          className="renato-function-expression"
        />
      </section>

      <div className="renato-one-page-workspace">
        <FunctionNotebook {...notebook} />
        <section
          id="function-graph"
          className="card"
          aria-label="שרטוט משותף לשני המסלולים"
        >
          <FunctionGraph work={graphWork} onUpdate={updateGraph} />
        </section>
      </div>

      <div className="renato-step-actions">
        <button className="btn btn-primary" data-button-id="submit" onClick={handleFinish}>
          סיימתי את חקירת הפונקציה
        </button>
      </div>
    </div>
  );
}

export function RenatoAsymptotesScreen() {
  return <RenatoScreen />;
}

export function RenatoInterceptsScreen() {
  return <RenatoScreen />;
}

export function RenatoExtremaScreen() {
  return <RenatoScreen />;
}

export function RenatoGraphScreen() {
  return <RenatoScreen />;
}
