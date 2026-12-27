import React, { Suspense, lazy } from 'react';
import { AppProvider, useApp } from '@/state/AppContext';
import { Sidebar } from '@/ui/components/Sidebar';
import { ToastContainer } from '@/ui/components/ToastContainer';
import { TopBar } from '@/ui/components/TopBar';
import { UpdateBanner } from '@/ui/components/UpdateBanner';
import { LoginPage } from '@/ui/pages/LoginPage';

const DashboardPage = lazy(() =>
  import('@/ui/pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const ClientsPage = lazy(() =>
  import('@/ui/pages/ClientsPage').then((m) => ({ default: m.ClientsPage })),
);
const QuotesPage = lazy(() =>
  import('@/ui/pages/QuotesPage').then((m) => ({ default: m.QuotesPage })),
);
const ProjectsPage = lazy(() =>
  import('@/ui/pages/ProjectsPage').then((m) => ({ default: m.ProjectsPage })),
);
const LogisticsPage = lazy(() =>
  import('@/ui/pages/LogisticsPage').then((m) => ({ default: m.LogisticsPage })),
);
const FinancePage = lazy(() =>
  import('@/ui/pages/FinancePage').then((m) => ({ default: m.FinancePage })),
);
const TeamPage = lazy(() =>
  import('@/ui/pages/TeamPage').then((m) => ({ default: m.TeamPage })),
);

const ModuleFallback: React.FC = () => (
  <div className="flex min-h-[240px] items-center justify-center">
    <div className="mac-surface px-5 py-3 text-xs font-medium text-[#6E6E73]">
      Cargando módulo…
    </div>
  </div>
);

const MainShell: React.FC = () => {
  const { loading, currentUser, activeTab } = useApp();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F5F7]">
        <div className="mac-surface px-6 py-4 text-sm font-medium text-[#6E6E73]">
          Cargando WorkDesk…
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <>
        <LoginPage />
        <ToastContainer />
        <UpdateBanner />
      </>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#F5F5F7]">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0">
        <TopBar />
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
          <Suspense fallback={<ModuleFallback />}>
            {activeTab === 'dashboard' && <DashboardPage />}
            {activeTab === 'clients' && <ClientsPage />}
            {activeTab === 'quotes' && <QuotesPage />}
            {activeTab === 'projects' && <ProjectsPage />}
            {activeTab === 'logistics' && <LogisticsPage />}
            {activeTab === 'finance' && <FinancePage />}
            {activeTab === 'team' && <TeamPage />}
          </Suspense>
        </main>
      </div>
      <ToastContainer />
      <UpdateBanner />
    </div>
  );
};

export function App() {
  return (
    <AppProvider>
      <MainShell />
    </AppProvider>
  );
}

export default App;
