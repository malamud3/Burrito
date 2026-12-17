import { useMemo, useState } from 'react';
import { useSessionContext } from '../../context/SessionContext';
import { useLogContext } from '../../context/LogContext';
import { useNotification } from '../../context/NotificationContext';
import { useLogExport } from '../../hooks/useLogExport';
import { computeLearningDurations, computeSessionSummary } from '../../services/LogAnalyticsService';
import { LogActionType } from '../../core/types/enums';
import { formatTime } from '../../core/utils/timeFormatter';
import {
  getLegacyMigrationStatus,
  migrateLegacyData,
} from '../../services/LegacyDataMigration';
import ResearcherDashboardView from '../researcher/ResearcherDashboardView';

const TABS = [
  { id: 'report', label: 'דוח מחקר' },
  { id: 'log', label: 'לוג מלא' },
  { id: 'timeline', label: 'ציר זמן' },
  { id: 'scoring', label: 'ניקוד בוחנים' },
];

export default function ResearcherDashboard() {
  const { session, logout } = useSessionContext();
  const { logs: allLogs, flushPendingLogs, isLoading: logsLoading } = useLogContext();
  const logs = useMemo(() => allLogs.filter(entry => entry.data?.role !== 'researcher'), [allLogs]);
  const { show } = useNotification();
  const { exportJSON, exportCSV, exportAssessmentScoresCSV } = useLogExport();
  const [activeTab, setActiveTab] = useState('log');
  const [migrationStatus, setMigrationStatus] = useState(getLegacyMigrationStatus);
  const [isImporting, setIsImporting] = useState(false);

  const summary = useMemo(() => computeSessionSummary(logs), [logs]);

  const handleLogout = async () => {
    try {
      await flushPendingLogs();
      await logout();
    } catch (error) {
      show(`לא ניתן להתנתק: ${error.message}`, '⚠️', 6000);
    }
  };

  const handleImportLegacyData = async () => {
    if (!window.confirm(
      'לייבא את הסשן והלוגים המקומיים למסד הנתונים? המידע המקומי יישאר בדפדפן כגיבוי.',
    )) return;
    setIsImporting(true);
    try {
      const result = await migrateLegacyData();
      setMigrationStatus(getLegacyMigrationStatus());
      show(
        `הייבוא הסתיים: ${result.importedEvents} אירועים ו-${result.importedSessions} סשנים.`,
        '✅',
        6000,
      );
    } catch (error) {
      show(`ייבוא הנתונים נכשל: ${error.message}`, '⚠️', 6000);
    } finally {
      setIsImporting(false);
    }
  };

  const participantCount = new Set(
    logs.filter(entry => entry.data?.studentId && entry.actionType !== LogActionType.ASSESSMENT_SCORE)
      .map(entry => entry.data.studentId),
  ).size;
  const learningSeconds = computeLearningDurations(logs).reduce(
    (total, duration) => total + duration.seconds,
    0,
  );
  const stats = [
    { label: 'משתתפים', value: participantCount },
    { label: 'זמן למידה מצטבר', value: formatTime(learningSeconds) },
    { label: 'סה"כ פעולות', value: summary.totalActions },
    { label: 'משך כולל', value: formatTime(summary.totalDurationSeconds) },
  ];

  return (
    <ResearcherDashboardView
      studentId={session.studentId}
      stats={stats}
      logs={logs}
      activeTab={activeTab}
      tabs={TABS}
      onTabChange={setActiveTab}
      onExportJSON={exportJSON}
      onExportCSV={exportCSV}
      onExportAssessmentScores={exportAssessmentScoresCSV}
      onLogout={handleLogout}
      onImportLegacyData={handleImportLegacyData}
      migrationStatus={migrationStatus}
      isImporting={isImporting}
      logsLoading={logsLoading}
    />
  );
}
