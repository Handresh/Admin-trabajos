import React, { Suspense, lazy, useEffect } from 'react';
import { AppProvider, useApp } from '@/state/AppContext';
import { ThemeProvider } from '@/state/ThemeContext';
import { Sidebar } from '@/ui/components/Sidebar';
import { ToastContainer } from '@/ui/components/ToastContainer';
import { TopBar } from '@/ui/components/TopBar';
import { UpdateBanner } from '@/ui/components/UpdateBanner';
import { LoginPage } from '@/ui/pages/LoginPage';

const PRELOAD_RELOAD_KEY = 'workdesk_preload_reload_at';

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

class ModuleErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-[240px] items-center justify-center p-4">
          <div className="mac-surface max-w-sm space-y-3 p-5 text-center">
            <p className="text-sm font-semibold text-[#1D1D1F]">
              No se pudo cargar este módulo
            </p>
            <p className="text-xs text-[#6E6E73]">
              Si la aplicación se actualizó recientemente o hubo un corte de red, recarga la
              página para continuar.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mac-btn-primary text-xs"
            >
              Recargar aplicación
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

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
          <ModuleErrorBoundary key={activeTab}>
            <Suspense fallback={<ModuleFallback />}>
              {activeTab === 'dashboard' && <DashboardPage />}
              {activeTab === 'clients' && <ClientsPage />}
              {activeTab === 'quotes' && <QuotesPage />}
              {activeTab === 'projects' && <ProjectsPage />}
              {activeTab === 'logistics' && <LogisticsPage />}
              {activeTab === 'finance' && <FinancePage />}
              {activeTab === 'team' && <TeamPage />}
            </Suspense>
          </ModuleErrorBoundary>
        </main>
      </div>
      <ToastContainer />
      <UpdateBanner />
    </div>
  );
};

export function App() {
  useEffect(() => {
    const handlePreloadError = (event: Event) => {
      event.preventDefault();
      try {
        const lastReload = Number(sessionStorage.getItem(PRELOAD_RELOAD_KEY) ?? '0');
        const now = Date.now();
        if (now - lastReload >= 15_000) {
          sessionStorage.setItem(PRELOAD_RELOAD_KEY, String(now));
          window.location.reload();
        }
      } catch {
        // Ignorar si sessionStorage no está disponible
      }
    };

    window.addEventListener('vite:preloadError', handlePreloadError);
    return () => {
      window.removeEventListener('vite:preloadError', handlePreloadError);
    };
  }, []);

  return (
    <ThemeProvider>
      <AppProvider>
        <MainShell />
      </AppProvider>
    </ThemeProvider>
  );
}

export default App;
