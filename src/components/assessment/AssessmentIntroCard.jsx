import ScreenCard from '../layout/ScreenCard';
import FunctionFraction from '../math/FunctionFraction';

export default function AssessmentIntroCard({
  description,
  assessmentFunction,
  ariaLabel,
  sticky = false,
}) {
  return (
    <ScreenCard className={`assessment-intro-card${sticky ? ' is-sticky' : ''}`}>
      <p className="assessment-intro-description">{description}</p>
      <div className="renato-function assessment-function-banner" aria-label={ariaLabel}>
        <span className="renato-function-label">הפונקציה לבחינה</span>
        <FunctionFraction
          numerator={assessmentFunction.numerator}
          denominator={assessmentFunction.denominator}
          ariaLabel={`${assessmentFunction.name} = ${assessmentFunction.expression}`}
          functionName={assessmentFunction.name}
          className="renato-function-expression"
        />
      </div>
    </ScreenCard>
  );
}
