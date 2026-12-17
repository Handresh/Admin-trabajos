import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  FileCheck2,
  FileText,
  FolderKanban,
  Users,
} from 'lucide-react';
import { getClientDisplayName } from '@/domain/clientHelpers';
import { formatCLP, formatDateCL } from '@/domain/currency';
import { isAdmin } from '@/domain/permissions';
import { PROJECT_STATUS_META, QUOTE_STATUS_META } from '@/domain/workflows';
import { useApp } from '@/state/AppContext';
import { StatusBadge } from '@/ui/components/StatusBadge';

export const DashboardPage: React.FC = () => {
  const { currentUser, workspace, setActiveTab } = useApp();
  if (!currentUser || !workspace) return null;

  const admin = isAdmin(currentUser);
  const clientById = new Map(workspace.clients.map((c) => [c.id, c]));

  const activeProjects = workspace.projects.filter((p) => p.status !== 'completado');
  const reviewQuotes = workspace.quotes.filter((q) => q.status === 'en_revision');
  const readyToConvertQuotes = workspace.quotes.filter(
    (q) => q.status === 'aprobado' && !q.convertedProjectId,
  );
  const approvedTotal = workspace.quotes
    .filter((q) => q.status === 'aprobado')
    .reduce((acc, q) => acc + q.total, 0);

  const pendingTasksCount = workspace.projects.reduce(
    (acc, p) => acc + p.tasks.filter((t) => !t.completed).length,
    0,
  );

  return (
    <div className="space-y-6">
      {/* Bienvenida */}
      <div className="mac-surface flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-medium text-[#6E6E73]">
            Hola, {currentUser.fullName} • {admin ? 'Administrador' : currentUser.jobTitle}
          </p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-[#1D1D1F]">
            {admin
              ? 'Control operativo y financiero en tiempo real'
              : 'Tus trabajos asignados y presupuestos'}
          </h2>
          <p className="mt-1 text-xs text-[#6E6E73]">
            {admin
              ? 'Supervisa proyectos activos, aprueba presupuestos en CLP y coordina al equipo al instante.'
              : 'Actualiza el avance de tus proyectos asignados o crea borradores de presupuestos para revisión.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('quotes')}
            className="mac-btn-secondary"
          >
            <FileText className="h-4 w-4 text-[#007AFF]" />
            <span>Ir a Presupuestos</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('projects')}
            className="mac-btn-primary"
          >
            <FolderKanban className="h-4 w-4" />
            <span>Ver Proyectos</span>
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="mac-surface p-4">
          <div className="flex items-center justify-between text-[#6E6E73]">
            <span className="text-xs font-medium">
              {admin ? 'Proyectos activos' : 'Mis proyectos activos'}
            </span>
            <FolderKanban className="h-4 w-4 text-[#007AFF]" />
          </div>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-[#1D1D1F]">
            {activeProjects.length}
          </p>
          <p className="mt-1 text-[11px] text-[#6E6E73]">
            {workspace.projects.length} proyectos visibles en total
          </p>
        </div>

        {admin ? (
          <>
            <div className="mac-surface p-4">
              <div className="flex items-center justify-between text-[#6E6E73]">
                <span className="text-xs font-medium">Presupuestos en revisión</span>
                <Clock className="h-4 w-4 text-[#FF9500]" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-[#1D1D1F]">
                {reviewQuotes.length}
              </p>
              <p className="mt-1 text-[11px] text-[#6E6E73]">
                {readyToConvertQuotes.length} aprobados listos para convertir
              </p>
            </div>

            <div className="mac-surface p-4">
              <div className="flex items-center justify-between text-[#6E6E73]">
                <span className="text-xs font-medium">Total aprobado (CLP)</span>
                <FileCheck2 className="h-4 w-4 text-[#34C759]" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-[#1D1D1F]">
                {formatCLP(approvedTotal)}
              </p>
              <p className="mt-1 text-[11px] text-[#6E6E73]">Incluye IVA 19%</p>
            </div>

            <div className="mac-surface p-4">
              <div className="flex items-center justify-between text-[#6E6E73]">
                <span className="text-xs font-medium">Clientes registrados</span>
                <Users className="h-4 w-4 text-[#AF52DE]" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-[#1D1D1F]">
                {workspace.clients.length}
              </p>
              <p className="mt-1 text-[11px] text-[#6E6E73]">
                {workspace.profiles.filter((p) => p.active).length} usuarios activos
              </p>
            </div>
          </>
        ) : (
          <>
            <div className="mac-surface p-4">
              <div className="flex items-center justify-between text-[#6E6E73]">
                <span className="text-xs font-medium">Tareas pendientes</span>
                <CheckCircle2 className="h-4 w-4 text-[#34C759]" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-[#1D1D1F]">
                {pendingTasksCount}
              </p>
              <p className="mt-1 text-[11px] text-[#6E6E73]">En tus proyectos asignados</p>
            </div>

            <div className="mac-surface p-4">
              <div className="flex items-center justify-between text-[#6E6E73]">
                <span className="text-xs font-medium">Mis presupuestos</span>
                <FileText className="h-4 w-4 text-[#FF9500]" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-[#1D1D1F]">
                {workspace.quotes.length}
              </p>
              <p className="mt-1 text-[11px] text-[#6E6E73]">
                {workspace.quotes.filter((q) => q.status === 'borrador').length} en borrador
              </p>
            </div>

            <div className="mac-surface p-4">
              <div className="flex items-center justify-between text-[#6E6E73]">
                <span className="text-xs font-medium">Clientes</span>
                <Users className="h-4 w-4 text-[#AF52DE]" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-[#1D1D1F]">
                {workspace.clients.length}
              </p>
              <p className="mt-1 text-[11px] text-[#6E6E73]">Disponibles para cotizar</p>
            </div>
          </>
        )}
      </div>

      {/* Dos columnas de resumen operativo */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Proyectos recientes */}
        <section className="mac-surface p-5">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#1D1D1F]">
              {admin ? 'Proyectos en curso y pendientes' : 'Mis proyectos asignados'}
            </h3>
            <button
              type="button"
              onClick={() => setActiveTab('projects')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#007AFF] hover:underline"
            >
              <span>Ver todos</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-3">
            {workspace.projects.slice(0, 4).map((project) => {
              const client = clientById.get(project.clientId);
              const meta = PROJECT_STATUS_META[project.status];
              return (
                <div
                  key={project.id}
                  onClick={() => setActiveTab('projects')}
                  className="cursor-pointer rounded-xl border border-black/[0.06] bg-[#FAFAFC] p-3.5 transition hover:border-[#007AFF]/40 hover:bg-white"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-[#6E6E73]">
                        {project.projectNumber} • {getClientDisplayName(client)}
                      </p>
                      <p className="truncate text-sm font-semibold text-[#1D1D1F]">
                        {project.title}
                      </p>
                    </div>
                    <StatusBadge label={meta.label} tone={meta.tone} />
                  </div>
                  <div className="mt-3 flex items-center gap-3">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/[0.07]">
                      <div
                        className="h-full rounded-full bg-[#007AFF] transition-all"
                        style={{ width: `${project.progress}%` }}
                      />
                    </div>
                    <span className="text-[11px] font-semibold text-[#48484A]">
                      {project.progress}%
                    </span>
                    <span className="text-[11px] text-[#8E8E93]">
                      Entrega: {formatDateCL(project.dueDate)}
                    </span>
                  </div>
                </div>
              );
            })}
            {workspace.projects.length === 0 && (
              <p className="py-6 text-center text-xs text-[#6E6E73]">
                No tienes proyectos asignados por el momento.
              </p>
            )}
          </div>
        </section>

        {/* Presupuestos destacados */}
        <section className="mac-surface p-5">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#1D1D1F]">
              {admin ? 'Presupuestos recientes y por revisar' : 'Mis presupuestos'}
            </h3>
            <button
              type="button"
              onClick={() => setActiveTab('quotes')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#007AFF] hover:underline"
            >
              <span>Gestionar</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-3">
            {workspace.quotes.slice(0, 4).map((quote) => {
              const client = clientById.get(quote.clientId);
              const meta = QUOTE_STATUS_META[quote.status];
              return (
                <div
                  key={quote.id}
                  onClick={() => setActiveTab('quotes')}
                  className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-black/[0.06] bg-[#FAFAFC] p-3.5 transition hover:border-[#007AFF]/40 hover:bg-white"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-semibold text-[#007AFF]">
                        {quote.quoteNumber}
                      </span>
                      <StatusBadge label={meta.label} tone={meta.tone} />
                    </div>
                    <p className="mt-1 truncate text-sm font-semibold text-[#1D1D1F]">
                      {quote.title}
                    </p>
                    <p className="truncate text-[11px] text-[#6E6E73]">
                      {getClientDisplayName(client)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold text-[#1D1D1F]">
                      {formatCLP(quote.total)}
                    </p>
                    <p className="text-[10px] text-[#8E8E93]">IVA {quote.taxPercent}% incl.</p>
                  </div>
                </div>
              );
            })}
            {workspace.quotes.length === 0 && (
              <p className="py-6 text-center text-xs text-[#6E6E73]">
                Aún no hay presupuestos registrados.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
