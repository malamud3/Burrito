// ============================================================
// src/context/AppProviders.jsx
// Composition root for all providers.
// ============================================================

import { NotificationProvider } from './NotificationContext';
import { SessionProvider } from './SessionContext';
import { ResearchProvider } from './ResearchContext';
import { LogProvider } from './LogContext';
import { PhaseProvider } from './PhaseContext';
import { BrowserRouter } from 'react-router-dom';
import AppThemeProvider from '../theme/AppThemeProvider';

export default function AppProviders({ children }) {
  return (
    <AppThemeProvider>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <NotificationProvider>
          <SessionProvider>
            <LogProvider>
              <ResearchProvider>
                <PhaseProvider>{children}</PhaseProvider>
              </ResearchProvider>
            </LogProvider>
          </SessionProvider>
        </NotificationProvider>
      </BrowserRouter>
    </AppThemeProvider>
  );
}
