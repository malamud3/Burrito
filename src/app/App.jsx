import AppProviders from '../context/AppProviders';
import AppErrorBoundary from '../components/system/AppErrorBoundary';
import AppRouter from './AppRouter';

export default function App() {
  return (
    <AppErrorBoundary>
      <AppProviders>
        {/* Keep logging available for the reload button after a screen error. */}
        <AppErrorBoundary>
          <AppRouter />
        </AppErrorBoundary>
      </AppProviders>
    </AppErrorBoundary>
  );
}
