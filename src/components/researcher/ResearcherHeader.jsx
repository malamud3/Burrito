import ActionButton from '../ui/ActionButton';
import AppBadge from '../ui/AppBadge';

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
      <h1>📊 לוח בקרה — חוקר/ת</h1>
      <div className="header-info">
        <AppBadge>{studentId}</AppBadge>
        {migrationStatus === 'error' && (
          <span role="alert">לא ניתן לקרוא את הנתונים המקומיים; הם נשארו ללא שינוי.</span>
        )}
        <ActionButton tone="outline" size="small" data-button-id="export.logs_json" onClick={onExportJSON} disabled={logsLoading}>
          ⬇️ הורד לוגים
        </ActionButton>
        <ActionButton tone="outline" size="small" data-button-id="export.logs_csv" onClick={onExportCSV} disabled={logsLoading}>
          ⬇️ הורד CSV
        </ActionButton>
        <ActionButton
          tone="outline"
          size="small"
          data-button-id="export.scores" onClick={onExportAssessmentScores}
          disabled={logsLoading}
        >
          ⬇️ הורד ציוני בוחנים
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
