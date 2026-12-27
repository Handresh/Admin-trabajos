import React from 'react';
import { ExternalLink, LogOut, Moon, RefreshCw, ShieldCheck, Sun, UserCheck } from 'lucide-react';
import type { RealtimeStatus } from '@/domain/types';
import { useApp, type NavTab } from '@/state/AppContext';
import { useTheme } from '@/state/ThemeContext';
import { MacSelect } from './MacSelect';

const REALTIME_STATUS_UI: Record<
  RealtimeStatus,
  { badgeClass: string; dotClass: string; label: string; title: string }
> = {
  live: {
    badgeClass: 'border-[#34C759]/30 bg-[#34C759]/10 text-[#1E7E34]',
    dotClass: 'animate-pulse bg-[#34C759]',
    label: 'En vivo',
    title: 'Sincronización en tiempo real activa',
  },
  syncing: {
    badgeClass: 'border-[#FF9500]/30 bg-[#FF9500]/10 text-[#B25E00]',
    dotClass: 'animate-ping bg-[#FF9500]',
    label: 'Sincronizando…',
    title: 'Sincronizando cambios con el servidor',
  },
  offline: {
    badgeClass: 'border-[#FF3B30]/30 bg-[#FF3B30]/10 text-[#C92A2A]',
    dotClass: 'bg-[#FF3B30]',
    label: 'Sin conexión',
    title: 'Sin conexión a internet o error al sincronizar',
  },
};

const TAB_TITLES: Record<NavTab, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Resumen General',
    subtitle: 'Estado en tiempo real de clientes, presupuestos y trabajos',
  },
  clients: {
    title: 'Clientes',
    subtitle: 'Directorio de empresas, contactos e historial comercial',
  },
  quotes: {
    title: 'Presupuestos',
    subtitle: 'Cotizaciones en pesos chilenos (CLP) con IVA 19% y PDF',
  },
  projects: {
    title: 'Proyectos',
    subtitle: 'Seguimiento de trabajos, tareas y bitácora en vivo',
  },
  logistics: {
    title: 'Logística',
    subtitle: 'Control de stock de materiales, EPP, herramientas y retiros a proyectos',
  },
  finance: {
    title: 'Finanzas',
    subtitle: 'Flujo de caja, rentabilidad, cobros, pagos, IVA 19% y costos fijos',
  },
  team: {
    title: 'Equipo y Empresa',
    subtitle: 'Roles de usuario y datos corporativos para documentos',
  },
};

export const TopBar: React.FC = () => {
  const {
    activeTab,
    currentUser,
    workspace,
    environment,
    mode,
    realtimeStatus,
    switchDemoUser,
    signOut,
    refreshWorkspace,
  } = useApp();
  const { isDark, toggleTheme } = useTheme();

  if (!currentUser || !workspace) return null;

  const meta = TAB_TITLES[activeTab];
  const statusUi = REALTIME_STATUS_UI[realtimeStatus];

  const openSecondWindowHint = () => {
    window.open(window.location.href, '_blank', 'noopener');
  };

  return (
    <header className="mac-topbar sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
      <div className="min-w-0">
        <div className="flex items-center gap-2.5">
          <h1 className="truncate text-lg font-semibold tracking-tight text-[#1D1D1F]">
            {meta.title}
          </h1>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${statusUi.badgeClass}`}
            title={statusUi.title}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${statusUi.dotClass}`} />
            {statusUi.label}
          </span>
          {environment === 'demo' && (
            <span className="rounded-full border border-[#FF9500]/30 bg-[#FF9500]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#B25E00]">
              PRUEBA
            </span>
          )}
        </div>
        <p className="hidden truncate text-xs text-[#6E6E73] sm:block">{meta.subtitle}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {mode === 'local' ? (
          <>
            {environment === 'demo' || workspace.profiles.filter((p) => p.active).length > 1 ? (
              <div className="flex items-center gap-1.5 rounded-[10px] border border-black/10 bg-white px-2.5 py-1.5 shadow-sm">
                {currentUser.role === 'admin' ? (
                  <ShieldCheck className="h-3.5 w-3.5 text-[#007AFF]" />
                ) : (
                  <UserCheck className="h-3.5 w-3.5 text-[#34C759]" />
                )}
                <MacSelect
                  size="ghost"
                  aria-label="Cambiar cuenta activa"
                  value={currentUser.id}
                  onChange={(val) => void switchDemoUser(val)}
                  menuClassName="min-w-[220px]"
                  options={workspace.profiles
                    .filter((p) => p.active)
                    .map((profile) => ({
                      value: profile.id,
                      label: `${profile.fullName} (${profile.role === 'admin' ? 'Admin' : 'Empleado'})`,
                    }))}
                />
              </div>
            ) : (
              <div className="flex items-center gap-1.5 rounded-[10px] border border-black/10 bg-white px-3 py-1.5 text-xs shadow-sm">
                <ShieldCheck className="h-3.5 w-3.5 text-[#007AFF]" />
                <span className="font-medium text-[#1D1D1F]">{currentUser.fullName}</span>
              </div>
            )}
            {environment === 'demo' && (
              <button
                type="button"
                onClick={openSecondWindowHint}
                className="mac-btn-secondary hidden sm:inline-flex"
                title="Abre otra pestaña para probar cambios en tiempo real entre dos usuarios"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span className="text-xs">Probar 2ª pestaña</span>
              </button>
            )}
          </>
        ) : (
          <div className="flex items-center gap-2">
            <div className="rounded-[10px] border border-black/10 bg-white px-3 py-1.5 text-xs">
              <span className="font-medium text-[#1D1D1F]">{currentUser.fullName}</span>
              <span className="ml-1.5 text-[#6E6E73]">
                ({currentUser.role === 'admin' ? 'Admin' : 'Empleado'})
              </span>
            </div>
            <button
              type="button"
              onClick={() => void signOut()}
              className="mac-btn-secondary"
              title="Cerrar sesión"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={toggleTheme}
          className="mac-btn-secondary !px-2.5"
          title={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
          aria-label={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
        >
          {isDark ? (
            <Sun className="h-3.5 w-3.5 text-[#FFB340]" />
          ) : (
            <Moon className="h-3.5 w-3.5" />
          )}
        </button>

        <button
          type="button"
          onClick={() => void refreshWorkspace(false)}
          className="mac-btn-secondary !px-2.5"
          title="Actualizar ahora"
        >
          <RefreshCw className="h-3.5 w-3.5" />
        </button>
      </div>
    </header>
  );
};
