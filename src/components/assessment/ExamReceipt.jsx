import { useSessionContext } from '../../context/SessionContext';
import { useLogContext } from '../../context/LogContext';
import { useNotification } from '../../context/NotificationContext';
import ActionButton from '../ui/ActionButton';

export default function ExamReceipt({ title, submission }) {
  const { logout } = useSessionContext();
  const { flushPendingLogs } = useLogContext();
  const { show } = useNotification();
  async function signOut() {
    try {
      await flushPendingLogs();
      await logout();
    } catch {
      show('הניתוק לא הצליח. בדקו את החיבור ונסו שוב.', '⚠️');
    }
  }

  const { studentId, graph } = submission.data;
  const time = new Date(submission.timestamp);
  return (
    <main className="exam-receipt" dir="rtl">
      <div className="receipt-mark" aria-hidden="true">✓</div>
      <h1>{title}</h1>
      <p>{graph?.graphStrokes?.length ? 'המחברת והשרטוט התקבלו.' : 'המחברת התקבלה ללא שרטוט.'}</p>
      <dl>
        <div><dt>קוד תלמיד/ה</dt><dd dir="ltr">{studentId}</dd></div>
        <div><dt>מועד ההגשה</dt><dd><time dateTime={time.toISOString()}>
          {time.toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' })}
        </time></dd></div>
      </dl>
      <p>אם זה מחשב משותף, התנתקו לפני שתעזבו.</p>
      <ActionButton data-button-id="logout" onClick={signOut}>סיום והתנתקות</ActionButton>
    </main>
  );
}
