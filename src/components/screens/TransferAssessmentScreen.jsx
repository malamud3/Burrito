import { useEffect, useRef, useState } from 'react';
import { useSessionContext } from '../../context/SessionContext';
import { useLogContext } from '../../context/LogContext';
import { useNotification } from '../../context/NotificationContext';
import { usePhaseNavigation } from '../../hooks/usePhaseNavigation';
import { useLogger } from '../../hooks/useLogger';
import { LogActionType } from '../../core/types/enums';
import { generateLogId } from '../../core/utils/idGenerator';
import { FUNCTION_ASSESSMENT_QUESTIONS, TRANSFER_ASSESSMENT_FUNCTION } from '../../core/constants/functionAssessments';
import FunctionAssessmentView from '../assessment/FunctionAssessmentView';

export default function TransferAssessmentScreen() {
  const { session, updateTransferAssessment, saveSessionNow } = useSessionContext();
  const { logs } = useLogContext();
  const { log, logAndSync } = useLogger();
  const { goToCompletion } = usePhaseNavigation();
  const { show } = useNotification();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const submissionEventIdRef = useRef(null);
  const answers = session.transferAssessment;
  const isComplete = FUNCTION_ASSESSMENT_QUESTIONS.every(({ key }) => answers[key].trim());

  useEffect(() => {
    const alreadyLogged = logs.some(
      (entry) =>
        entry.actionType === LogActionType.TRANSFER_ASSESSMENT_START &&
        entry.data?.sessionId === session.sessionId,
    );
    if (!alreadyLogged) {
      log(LogActionType.TRANSFER_ASSESSMENT_START, {
        functionExpression: TRANSFER_ASSESSMENT_FUNCTION.expression,
        activityPath: session.activityPath,
      });
    }
  }, [logs, log, session.sessionId, session.activityPath]);

  const handleChange = (key, value) => {
    updateTransferAssessment({ [key]: value });
    log(LogActionType.EDIT, { field: `transferAssessment.${key}`, value });
  };

  const handleSubmit = async () => {
    if (isSubmittingRef.current) return;
    if (!isComplete) {
      show('יש להשלים את כל סעיפי הבוחן לפני ההגשה.', '⚠️');
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    const submittedAt = Date.now();
    if (!submissionEventIdRef.current) {
      submissionEventIdRef.current = generateLogId();
    }

    try {
      await logAndSync(
        LogActionType.TRANSFER_SUBMIT,
        {
          schemaVersion: 1,
          submittedAt,
          activityPath: session.activityPath,
          functionExpression: TRANSFER_ASSESSMENT_FUNCTION.expression,
          assessment: answers,
        },
        null,
        submissionEventIdRef.current,
      );
      await saveSessionNow();
      goToCompletion();
    } catch (error) {
      show(`לא ניתן לשמור את ההגשה בשרת. בדקו חיבור ונסו שוב: ${error.message}`, '⚠️', 7000);
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <FunctionAssessmentView
      eyebrow="בוחן משותף לשני המסלולים"
      title="בוחן העברה"
      description="בחנו את הפונקציה החדשה באופן עצמאי. ענו על כל הסעיפים ללא רמזים או כלי העזר מהפעילות. אפשר לכתוב חישובים בדף טיוטה."
      assessmentFunction={TRANSFER_ASSESSMENT_FUNCTION}
      functionAriaLabel="פונקציית הבוחן"
      questions={FUNCTION_ASSESSMENT_QUESTIONS}
      answers={answers}
      idPrefix="transfer"
      questionsAriaLabel="שאלות בוחן ההעברה"
      onChange={handleChange}
      onSubmit={handleSubmit}
      submitDisabled={isSubmitting}
      submitLabel={isSubmitting ? 'שומר ומגיש...' : 'הגשת הבוחן וסיום'}
    />
  );
}
