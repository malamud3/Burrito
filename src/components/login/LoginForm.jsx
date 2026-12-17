import { Mode } from '../../core/types/enums';
import TextInputField from '../form/TextInputField';
import SelectField from '../form/SelectField';
import ScreenActions from '../layout/ScreenActions';
import ActionButton from '../ui/ActionButton';
import LoginResearchNotice from './LoginResearchNotice';

const MODE_OPTIONS = [
  { value: Mode.STUDENT, label: 'תלמיד/ה' },
  { value: Mode.RESEARCHER, label: 'חוקר/ת — לוח בקרה' },
];

export default function LoginForm({
  studentId,
  username,
  password,
  mode,
  onStudentIdChange,
  onUsernameChange,
  onPasswordChange,
  onModeChange,
  onStart,
  isStarting,
}) {
  return (
    <section className="card login-card" aria-labelledby="login-form-title">
      <div className="login-card-heading">
        <h2 id="login-form-title">מתחילים כאן</h2>
      </div>
      <p className="login-subtitle">
        {mode === Mode.STUDENT
          ? 'הזינו קוד כדי להתחיל את הבוחן המקדים.'
          : 'הזינו שם משתמש וסיסמה לפתיחת לוח הבקרה.'}
      </p>

      <SelectField
        id="mode"
        className="login-field login-mode-field"
        label="כניסה בתור"
        value={mode}
        options={MODE_OPTIONS}
        onChange={onModeChange}
      />

      {mode === Mode.STUDENT ? (
        <>
          <TextInputField
            id="student-id"
            className="login-field login-id-field"
            label="קוד תלמיד/ה"
            type="text"
            dir="auto"
            autoCapitalize="characters"
            spellCheck={false}
            value={studentId}
            onChange={onStudentIdChange}
            onKeyDown={(event) => event.key === 'Enter' && onStart()}
            placeholder="הכנס קוד משתתף/ת"
          />
          <LoginResearchNotice />
        </>
      ) : (
        <>
          <TextInputField
            id="researcher-username"
            className="login-field"
            label="שם משתמש"
            type="text"
            autoComplete="username"
            value={username}
            onChange={onUsernameChange}
            onKeyDown={(event) => event.key === 'Enter' && onStart()}
          />
          <TextInputField
            id="researcher-password"
            className="login-field"
            label="סיסמה"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={onPasswordChange}
            onKeyDown={(event) => event.key === 'Enter' && onStart()}
          />
        </>
      )}

      <ScreenActions className="login-actions">
        <ActionButton data-login="true" data-button-id="login" onClick={onStart} disabled={isStarting}>
          {isStarting ? 'מתחברים…' : mode === Mode.STUDENT ? 'התחל/י בוחן מקדים' : 'פתח/י לוח בקרה'}
        </ActionButton>
      </ScreenActions>
    </section>
  );
}
