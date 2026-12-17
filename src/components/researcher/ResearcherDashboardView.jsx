import LearningScreen from '../layout/LearningScreen';
import StatCard from './StatCard';
import SegmentedTabs from '../ui/SegmentedTabs';
import ResearcherHeader from './ResearcherHeader';
import ResearcherTabContent from './ResearcherTabContent';

export default function ResearcherDashboardView({
  studentId,
  stats,
  logs,
  activeTab,
  tabs,
  onTabChange,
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
    <LearningScreen wide className="dashboard-screen">
      <ResearcherHeader
        studentId={studentId}
        onExportJSON={onExportJSON}
        onExportCSV={onExportCSV}
        onExportAssessmentScores={onExportAssessmentScores}
        onLogout={onLogout}
        onImportLegacyData={onImportLegacyData}
        migrationStatus={migrationStatus}
        isImporting={isImporting}
        logsLoading={logsLoading}
      />
      {activeTab !== 'report' && (
        <div className="dashboard-grid">
          {stats.map((stat) => (
            <StatCard key={stat.label} value={stat.value} label={stat.label} />
          ))}
        </div>
      )}
      <p className="study-protocol-note">
        נתוני המשתתפים נשמרים במסד הנתונים המרכזי. הורידו גיבוי לפני שימוש או שיתוף של נתוני המחקר.
      </p>
      <SegmentedTabs
        tabs={tabs}
        value={activeTab}
        onChange={onTabChange}
        aria-label="לשוניות לוח הבקרה"
      />
      {logsLoading
        ? <p role="status">טוען נתונים מהשרת...</p>
        : <ResearcherTabContent activeTab={activeTab} logs={logs} />}
    </LearningScreen>
  );
}
