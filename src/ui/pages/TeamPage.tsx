import React, { useState } from 'react';
import { Building, RotateCcw, ShieldCheck, UserCheck } from 'lucide-react';
import { canManageTeam } from '@/domain/permissions';
import { useApp } from '@/state/AppContext';

export const TeamPage: React.FC = () => {
  const {
    currentUser,
    workspace,
    mode,
    updateTeamMemberRole,
    toggleTeamMemberActive,
    updateCompanySettings,
    resetDemoData,
  } = useApp();

  const [companyForm, setCompanyForm] = useState(() => ({
    companyName: workspace?.company.companyName ?? '',
    rut: workspace?.company.rut ?? '',
    address: workspace?.company.address ?? '',
    phone: workspace?.company.phone ?? '',
    email: workspace?.company.email ?? '',
    defaultTaxPercent: workspace?.company.defaultTaxPercent ?? 19,
    defaultQuoteNotes: workspace?.company.defaultQuoteNotes ?? '',
  }));
  const [savingCompany, setSavingCompany] = useState(false);

  if (!currentUser || !workspace || !canManageTeam(currentUser)) {
    return (
      <div className="mac-surface p-8 text-center text-sm text-[#6E6E73]">
        Solo el Administrador puede acceder a esta sección.
      </div>
    );
  }

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCompany(true);
    try {
      await updateCompanySettings(companyForm);
    } finally {
      setSavingCompany(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Gestión de usuarios */}
      <section className="mac-surface p-5 lg:col-span-6">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-[#1D1D1F]">Usuarios y Roles</h3>
            <p className="text-xs text-[#6E6E73]">
              Controla quién administra presupuestos/proyectos y quién ejecuta trabajos.
            </p>
          </div>
          {mode === 'local' && (
            <button
              type="button"
              onClick={() => {
                if (window.confirm('¿Restablecer todos los datos de demostración?')) {
                  void resetDemoData();
                }
              }}
              className="mac-btn-secondary !px-3 !py-1.5 text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reiniciar demo</span>
            </button>
          )}
        </div>

        <div className="space-y-2.5">
          {workspace.profiles.map((member) => {
            const isSelf = member.id === currentUser.id;
            return (
              <div
                key={member.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-black/[0.06] bg-[#FAFAFC] p-3.5"
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-9 w-9 items-center justify-center rounded-full ${
                      member.role === 'admin'
                        ? 'bg-[#007AFF]/15 text-[#007AFF]'
                        : 'bg-[#34C759]/15 text-[#1E7E34]'
                    }`}
                  >
                    {member.role === 'admin' ? (
                      <ShieldCheck className="h-4 w-4" />
                    ) : (
                      <UserCheck className="h-4 w-4" />
                    )}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[#1D1D1F]">
                      {member.fullName}{' '}
                      {isSelf && (
                        <span className="text-[11px] font-normal text-[#007AFF]">(Tú)</span>
                      )}
                    </p>
                    <p className="text-xs text-[#6E6E73]">
                      {member.jobTitle} • {member.email}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    aria-label={`Rol de ${member.fullName}`}
                    disabled={isSelf}
                    value={member.role}
                    onChange={(e) =>
                      void updateTeamMemberRole(
                        member.id,
                        e.target.value as 'admin' | 'employee',
                      )
                    }
                    className="mac-input !w-auto !py-1.5 text-xs"
                  >
                    <option value="admin">Administrador</option>
                    <option value="employee">Empleado</option>
                  </select>

                  <button
                    type="button"
                    disabled={isSelf}
                    onClick={() => void toggleTeamMemberActive(member.id)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                      member.active
                        ? 'bg-[#34C759]/15 text-[#1E7E34] hover:bg-[#34C759]/25'
                        : 'bg-[#FF3B30]/15 text-[#C92A22] hover:bg-[#FF3B30]/25'
                    } disabled:opacity-50`}
                  >
                    {member.active ? 'Activo' : 'Inactivo'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-4 rounded-xl border border-[#007AFF]/20 bg-[#007AFF]/[0.06] p-3 text-xs text-[#48484A]">
          {mode === 'local'
            ? 'En Modo Local puedes alternar entre estas cuentas desde el selector superior y abrir 2 pestañas para probar la sincronización en tiempo real.'
            : 'Para invitar nuevos usuarios en producción, créalos desde Authentication → Users en tu panel de Supabase; su perfil aparecerá aquí automáticamente.'}
        </div>
      </section>

      {/* Datos de empresa para PDF */}
      <section className="mac-surface p-5 lg:col-span-6">
        <div className="mb-4 flex items-center gap-2">
          <Building className="h-4 w-4 text-[#007AFF]" />
          <div>
            <h3 className="text-sm font-semibold text-[#1D1D1F]">
              Datos de la Empresa (PDF y Presupuestos)
            </h3>
            <p className="text-xs text-[#6E6E73]">
              Esta información aparece en el encabezado de todos los presupuestos descargados en PDF.
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleSaveCompany(e)} className="space-y-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">
                Razón Social / Nombre *
              </label>
              <input
                required
                className="mac-input"
                value={companyForm.companyName}
                onChange={(e) =>
                  setCompanyForm({ ...companyForm, companyName: e.target.value })
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">RUT Empresa</label>
              <input
                className="mac-input"
                value={companyForm.rut}
                onChange={(e) => setCompanyForm({ ...companyForm, rut: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">Teléfono</label>
              <input
                className="mac-input"
                value={companyForm.phone}
                onChange={(e) => setCompanyForm({ ...companyForm, phone: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">Correo</label>
              <input
                type="email"
                className="mac-input"
                value={companyForm.email}
                onChange={(e) => setCompanyForm({ ...companyForm, email: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#48484A]">Dirección</label>
              <input
                className="mac-input"
                value={companyForm.address}
                onChange={(e) => setCompanyForm({ ...companyForm, address: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">
                IVA por defecto (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                className="mac-input"
                value={companyForm.defaultTaxPercent}
                onChange={(e) =>
                  setCompanyForm({
                    ...companyForm,
                    defaultTaxPercent: Number(e.target.value) || 0,
                  })
                }
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">
              Condiciones por defecto en presupuestos
            </label>
            <textarea
              rows={3}
              className="mac-input"
              value={companyForm.defaultQuoteNotes}
              onChange={(e) =>
                setCompanyForm({ ...companyForm, defaultQuoteNotes: e.target.value })
              }
            />
          </div>

          <div className="flex justify-end pt-1">
            <button type="submit" disabled={savingCompany} className="mac-btn-primary">
              {savingCompany ? 'Guardando…' : 'Guardar datos de empresa'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};
