import React from 'react';
import {
  Boxes,
  Briefcase,
  FileText,
  FolderKanban,
  Landmark,
  LayoutDashboard,
  Settings2,
  Users,
} from 'lucide-react';
import { getEffectiveObligationStatus } from '@/domain/financeHelpers';
import { getStockStatus } from '@/domain/logisticsHelpers';
import { canManageTeam, canViewFinance } from '@/domain/permissions';
import { useApp, type NavTab } from '@/state/AppContext';

export const Sidebar: React.FC = () => {
  const { activeTab, setActiveTab, currentUser, workspace, mode, environment } = useApp();
  if (!currentUser || !workspace) return null;

  const reviewCount = workspace.quotes.filter((q) => q.status === 'en_revision').length;
  const activeProjectsCount = workspace.projects.filter(
    (p) => p.status !== 'completado',
  ).length;
  const lowStockCount = workspace.stockItems.filter(
    (item) => getStockStatus(item) !== 'disponible',
  ).length;
  const overdueObligationsCount = workspace.financeObligations.filter(
    (obl) => getEffectiveObligationStatus(obl) === 'vencida',
  ).length;

  const navItems: {
    id: NavTab;
    label: string;
    icon: React.ReactNode;
    badge?: number;
    hidden?: boolean;
  }[] = [
    {
      id: 'dashboard',
      label: 'Inicio',
      icon: <LayoutDashboard className="h-4 w-4" />,
    },
    {
      id: 'clients',
      label: 'Clientes',
      icon: <Users className="h-4 w-4" />,
    },
    {
      id: 'quotes',
      label: 'Presupuestos',
      icon: <FileText className="h-4 w-4" />,
      badge: currentUser.role === 'admin' && reviewCount > 0 ? reviewCount : undefined,
    },
    {
      id: 'projects',
      label: 'Proyectos',
      icon: <FolderKanban className="h-4 w-4" />,
      badge: activeProjectsCount > 0 ? activeProjectsCount : undefined,
    },
    {
      id: 'logistics',
      label: 'Logística',
      icon: <Boxes className="h-4 w-4" />,
      badge: lowStockCount > 0 ? lowStockCount : undefined,
    },
    {
      id: 'finance',
      label: 'Finanzas',
      icon: <Landmark className="h-4 w-4" />,
      badge: overdueObligationsCount > 0 ? overdueObligationsCount : undefined,
      hidden: !canViewFinance(currentUser),
    },
    {
      id: 'team',
      label: 'Equipo y Empresa',
      icon: <Settings2 className="h-4 w-4" />,
      hidden: !canManageTeam(currentUser),
    },
  ];

  const visibleItems = navItems.filter((item) => !item.hidden);

  return (
    <>
      {/* Sidebar escritorio estilo macOS */}
      <aside className="mac-sidebar sticky top-0 hidden h-screen w-64 shrink-0 flex-col justify-between overflow-y-auto p-4 md:flex">
        <div>
          <div className="mb-6 flex items-center gap-2.5 px-2 pt-1">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#007AFF] text-white shadow-sm">
              <Briefcase className="h-[18px] w-[18px]" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold tracking-tight text-[#1D1D1F]">
                WorkDesk
              </p>
              <p className="truncate text-[11px] text-[#6E6E73]">
                {workspace.company.companyName}
              </p>
            </div>
          </div>

          <p className="mb-2 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93]">
            Espacio de trabajo
          </p>
          <nav className="space-y-1">
            {visibleItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex w-full items-center justify-between rounded-[10px] px-3 py-2 text-[13px] font-medium transition ${
                    active
                      ? 'bg-[#007AFF] text-white shadow-sm'
                      : 'text-[#1D1D1F] hover:bg-black/[0.05]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    {item.icon}
                    <span>{item.label}</span>
                  </span>
                  {item.badge !== undefined && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                        active
                          ? 'bg-white/25 text-white'
                          : 'bg-black/[0.07] text-[#48484A]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="rounded-xl border border-black/[0.07] bg-white/75 p-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[#1D1D1F]">
              {environment === 'demo'
                ? mode === 'supabase'
                  ? 'Prueba • Supabase'
                  : 'Entorno de Prueba'
                : mode === 'supabase'
                  ? 'Producción • Supabase'
                  : 'Producción'}
            </span>
            <span
              className={`h-2 w-2 rounded-full ${
                environment === 'demo' ? 'bg-[#FF9500]' : 'bg-[#34C759]'
              }`}
            />
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-[#6E6E73]">
            {environment === 'demo'
              ? mode === 'supabase'
                ? 'Base de datos de prueba y Realtime conectados.'
                : 'Datos de demostración aislados para probar en vivo.'
              : mode === 'supabase'
                ? 'Base de datos y Realtime conectados.'
                : 'Espacio limpio en local, listo para conectar Supabase.'}
          </p>
        </div>
      </aside>

      {/* Barra inferior móvil */}
      <nav className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t border-black/10 bg-white/90 px-2 py-1.5 backdrop-blur-lg md:hidden">
        {visibleItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center gap-0.5 rounded-lg px-2.5 py-1 text-[10px] font-medium ${
                active ? 'text-[#007AFF]' : 'text-[#6E6E73]'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
};
