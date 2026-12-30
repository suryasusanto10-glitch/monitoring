import { AppShell } from './components/AppShell';
import { ContractDetailModal } from './components/ContractDetailModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginScreen } from './components/LoginScreen';
import { AdminAuditView } from './components/views/AdminAuditView';
import { BucketsView } from './components/views/BucketsView';
import { ChangeHistoryView } from './components/views/ChangeHistoryView';
import { CollectorsView } from './components/views/CollectorsView';
import { DailyMonitoringView } from './components/views/DailyMonitoringView';
import { DashboardView } from './components/views/DashboardView';
import { DataQualityView } from './components/views/DataQualityView';
import { DelinquencyView } from './components/views/DelinquencyView';
import { ImportView } from './components/views/ImportView';
import { KpiView } from './components/views/KpiView';
import { PortfolioView } from './components/views/PortfolioView';
import { PredictionView } from './components/views/PredictionView';
import { UpdateAbrNView } from './components/views/UpdateAbrNView';
import { VisitsMapView } from './components/views/VisitsMapView';
import { AppProvider, useApp } from './context/AppContext';

function WorkspaceRouter() {
  const { ready, profile, authNotice, completeAuth, activeSection, isLoadingData, dataError } = useApp();

  if (!ready) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F6F9] text-slate-600 text-sm">
        Menyiapkan Gresik Collection Intelligence...
      </div>
    );
  }

  if (!profile) {
    return <LoginScreen onAuthenticated={completeAuth} notice={authNotice} />;
  }

  const renderView = () => {
    switch (activeSection) {
      case 'update_abrn':
        return <UpdateAbrNView />;
      case 'history':
        return <ChangeHistoryView />;
      case 'dashboard':
        return <DashboardView />;
      case 'portfolio':
        return <PortfolioView />;
      case 'buckets':
        return <BucketsView />;
      case 'daily':
        return <DailyMonitoringView />;
      case 'collectors':
        return <CollectorsView />;
      case 'kpi':
        return <KpiView />;
      case 'prediction':
        return <PredictionView />;
      case 'visits':
        return <VisitsMapView />;
      case 'delinquency':
        return <DelinquencyView />;
      case 'import':
        return <ImportView />;
      case 'quality':
        return <DataQualityView />;
      case 'admin':
        return <AdminAuditView />;
      default:
        return <UpdateAbrNView />;
    }
  };

  return (
    <AppShell>
      {dataError && (
        <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
          {dataError}
        </div>
      )}
      {isLoadingData ? (
        <div className="py-20 text-center text-sm text-slate-500">
          Memuat data ABR N dari database pusat...
        </div>
      ) : (
        renderView()
      )}
      <ContractDetailModal />
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <WorkspaceRouter />
      </AppProvider>
    </ErrorBoundary>
  );
}
