import { useState } from 'react';
import { loginClick } from '../../services/researchTracker';
import { useSessionContext } from '../../context/SessionContext';
import { useNotification } from '../../context/NotificationContext';
import { usePhaseNavigation } from '../../hooks/usePhaseNavigation';
import { Mode } from '../../core/types/enums';
import LoginView from '../login/LoginView';

export default function LoginScreen() {
  const [studentId, setStudentId] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState(Mode.STUDENT);
  const [isStarting, setIsStarting] = useState(false);
  const { login } = useSessionContext();
  const { goToPreAssessment, goToDashboard } = usePhaseNavigation();
  const { show } = useNotification();

  const handleStart = async (event) => {
    if (isStarting) return;
    if (mode === Mode.STUDENT && !studentId.trim()) {
      show('נא להזין קוד תלמיד/ה', '⚠️');
      return;
    }
    if (mode === Mode.RESEARCHER && (!username.trim() || !password)) {
      show('נא להזין שם משתמש וסיסמה', '⚠️');
      return;
    }
    setIsStarting(true);
    try {
      await login({
        loginClick: loginClick(event),
        mode,
        studentId: studentId.trim().toUpperCase(),
        username: username.trim(),
        password,
      });
      if (mode === Mode.RESEARCHER) {
        goToDashboard();
      } else {
        goToPreAssessment();
      }
    } catch (error) {
      show(error.message, '⚠️', 6000);
    } finally {
      setIsStarting(false);
    }
  };

  return (
    <LoginView
      studentId={studentId}
      username={username}
      password={password}
      mode={mode}
      onStudentIdChange={setStudentId}
      onUsernameChange={setUsername}
      onPasswordChange={setPassword}
      onModeChange={setMode}
      onStart={handleStart}
      isStarting={isStarting}
    />
  );
}
