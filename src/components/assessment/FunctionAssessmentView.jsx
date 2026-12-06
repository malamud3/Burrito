import ProgressBar from '../layout/ProgressBar';
import LearningScreen from '../layout/LearningScreen';
import ScreenTitle from '../layout/ScreenTitle';
import AssessmentIntroCard from './AssessmentIntroCard';
import AssessmentQuestionForm from './AssessmentQuestionForm';

export default function FunctionAssessmentView({
  eyebrow,
  title,
  description,
  assessmentFunction,
  functionAriaLabel,
  questions,
  answers,
  idPrefix,
  questionsAriaLabel,
  onChange,
  onSubmit,
  submitLabel,
  submitDisabled = false,
  showProgress = true,
  questionContent,
  submitBeforeQuestionKey,
  children,
  className = '',
  stickyIntro = false,
}) {
  return (
    <LearningScreen
      wide
      className={['transfer-assessment-screen', className].filter(Boolean).join(' ')}
      dir="rtl"
    >
      {showProgress && <ProgressBar />}
      <ScreenTitle eyebrow={eyebrow} title={title} />
      <AssessmentIntroCard
        description={description}
        assessmentFunction={assessmentFunction}
        ariaLabel={functionAriaLabel}
        sticky={stickyIntro}
      />
      {children ?? (
        <AssessmentQuestionForm
          questions={questions}
          answers={answers}
          idPrefix={idPrefix}
          ariaLabel={questionsAriaLabel}
          onChange={onChange}
          onSubmit={onSubmit}
          submitLabel={submitLabel}
          submitDisabled={submitDisabled}
          questionContent={questionContent}
          submitBeforeQuestionKey={submitBeforeQuestionKey}
        />
      )}
    </LearningScreen>
  );
}
