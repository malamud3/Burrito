import ActionButton from '../ui/ActionButton';
import AppBadge from '../ui/AppBadge';

function DownloadIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3v12m-5-5 5 5 5-5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
    </svg>
  );
}

export default function ResearcherHeader({
  studentId,
  onExportJSON,
  onExportCSV,
  onExportAssessmentScores,
  onLogout,
  onImportLegacyData,
  migrationStatus,
  isImporting,
  logsLoading,
}) {
  return (
    <header className="app-header">
      <h1>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 3v16a2 2 0 0 0 2 2h16M8 16v-5m6 5V5m6 11V8" />
        </svg>
        לוח בקרה — חוקר/ת
      </h1>
      <div className="header-info">
        <AppBadge>{studentId}</AppBadge>
        {migrationStatus === 'error' && (
          <span role="alert">לא ניתן לקרוא את הנתונים המקומיים; הם נשארו ללא שינוי.</span>
        )}
        <ActionButton tone="outline" size="small" data-button-id="export.logs_json" onClick={onExportJSON} disabled={logsLoading}>
          <DownloadIcon /> הורד לוגים
        </ActionButton>
        <ActionButton tone="outline" size="small" data-button-id="export.logs_csv" onClick={onExportCSV} disabled={logsLoading}>
          <DownloadIcon /> הורד CSV
        </ActionButton>
        <ActionButton
          tone="outline"
          size="small"
          data-button-id="export.scores" onClick={onExportAssessmentScores}
          disabled={logsLoading}
        >
          <DownloadIcon /> הורד ציוני בוחנים
        </ActionButton>
        {migrationStatus === 'available' && (
          <ActionButton
            tone="outline"
            size="small"
            data-button-id="import.legacy" onClick={onImportLegacyData}
            disabled={isImporting}
          >
            {isImporting ? 'מייבא נתונים...' : 'ייבוא נתונים מקומיים'}
          </ActionButton>
        )}
        <ActionButton tone="outline" size="small" data-button-id="logout" onClick={onLogout}>
          התנתקות
        </ActionButton>
      </div>
    </header>
  );
}
