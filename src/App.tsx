import React from 'react';
import { AppProvider, useApp } from '@/state/AppContext';
import { Sidebar } from '@/ui/components/Sidebar';
import { ToastContainer } from '@/ui/components/ToastContainer';
import { TopBar } from '@/ui/components/TopBar';
import { UpdateBanner } from '@/ui/components/UpdateBanner';
import { ClientsPage } from '@/ui/pages/ClientsPage';
import { DashboardPage } from '@/ui/pages/DashboardPage';
import { FinancePage } from '@/ui/pages/FinancePage';
import { LoginPage } from '@/ui/pages/LoginPage';
import { LogisticsPage } from '@/ui/pages/LogisticsPage';
import { ProjectsPage } from '@/ui/pages/ProjectsPage';
import { QuotesPage } from '@/ui/pages/QuotesPage';
import { TeamPage } from '@/ui/pages/TeamPage';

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
          {activeTab === 'dashboard' && <DashboardPage />}
          {activeTab === 'clients' && <ClientsPage />}
          {activeTab === 'quotes' && <QuotesPage />}
          {activeTab === 'projects' && <ProjectsPage />}
          {activeTab === 'logistics' && <LogisticsPage />}
          {activeTab === 'finance' && <FinancePage />}
          {activeTab === 'team' && <TeamPage />}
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
