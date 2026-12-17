import { Fragment } from 'react';
import TextAreaField from '../form/TextAreaField';
import ScreenCard from '../layout/ScreenCard';
import ScreenActions from '../layout/ScreenActions';
import ActionButton from '../ui/ActionButton';

export default function AssessmentQuestionForm({
  questions,
  answers,
  idPrefix,
  ariaLabel,
  onChange,
  onSubmit,
  submitLabel,
  submitDisabled = false,
  questionContent = {},
  submitBeforeQuestionKey = null,
}) {
  const hasSubmitPosition = questions.some(
    ({ key }) => key === submitBeforeQuestionKey,
  );
  const submitAction = (
    <ScreenActions centered>
      <ActionButton data-button-id="submit" onClick={onSubmit} disabled={submitDisabled}>
        {submitLabel}
      </ActionButton>
    </ScreenActions>
  );

  return (
    <ScreenCard aria-label={ariaLabel}>
      {questions.map(({ key, label, rows }) => (
        <Fragment key={key}>
          <TextAreaField
            id={`${idPrefix}-${key}`}
            label={label}
            rows={rows}
            dir="auto"
            value={answers[key]}
            onChange={(value) => onChange(key, value)}
          />
          {hasSubmitPosition && key === submitBeforeQuestionKey && submitAction}
          {questionContent[key]}
        </Fragment>
      ))}
      {!hasSubmitPosition && submitAction}
    </ScreenCard>
  );
}
