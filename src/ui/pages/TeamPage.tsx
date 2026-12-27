import React, { useEffect, useRef, useState } from 'react';
import { Building, Eye, EyeOff, ImagePlus, LogOut, Plus, RotateCcw, ShieldCheck, Trash2, UserCheck } from 'lucide-react';
import { canManageTeam } from '@/domain/permissions';
import {
  DEFAULT_ADVANCE_PERCENT,
  DEFAULT_ESTIMATED_DURATION,
  DEFAULT_QUOTE_TERMS_TEMPLATE,
} from '@/domain/quotePdfHelpers';
import { SESSION_APP_LABELS } from '@/domain/sessionHelpers';
import type { CreateProfileInput, SessionAppName } from '@/domain/types';
import { useApp } from '@/state/AppContext';
import { MacSelect } from '@/ui/components/MacSelect';

async function resizeLogoToPngDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
      el.src = objectUrl;
    });
    const maxW = 560;
    const maxH = 180;
    const scale = Math.min(1, maxW / (img.naturalWidth || maxW), maxH / (img.naturalHeight || maxH));
    const width = Math.max(1, Math.round((img.naturalWidth || maxW) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || maxH) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No se pudo procesar el logotipo en este navegador.');
    ctx.drawImage(img, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/png');
    if (dataUrl.length > 250_000) {
      throw new Error('El logotipo es demasiado pesado. Usa una imagen más compacta (máx. 250 KB).');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export const TeamPage: React.FC = () => {
  const {
    currentUser,
    workspace,
    environment,
    mode,
    createTeamMember,
    updateTeamMemberRole,
    toggleTeamMemberActive,
    forceReleaseUserSession,
    updateCompanySettings,
    resetDemoData,
    notify,
  } = useApp();
  const [releasingKey, setReleasingKey] = useState<string | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const [newMember, setNewMember] = useState<CreateProfileInput>({
    fullName: '',
    email: '',
    password: '',
    role: 'employee',
    jobTitle: '',
  });
  const [creatingMember, setCreatingMember] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);

  const [companyForm, setCompanyForm] = useState(() => ({
    companyName: workspace?.company.companyName ?? '',
    rut: workspace?.company.rut ?? '',
    address: workspace?.company.address ?? '',
    phone: workspace?.company.phone ?? '',
    email: workspace?.company.email ?? '',
    logoDataUrl: workspace?.company.logoDataUrl ?? '',
    transferHolder: workspace?.company.transferHolder ?? '',
    transferRut: workspace?.company.transferRut ?? '',
    transferBank: workspace?.company.transferBank ?? '',
    transferAccountType: workspace?.company.transferAccountType ?? '',
    transferAccountNumber: workspace?.company.transferAccountNumber ?? '',
    transferEmail: workspace?.company.transferEmail ?? '',
    defaultAdvancePercent:
      workspace?.company.defaultAdvancePercent ?? DEFAULT_ADVANCE_PERCENT,
    defaultEstimatedDuration:
      workspace?.company.defaultEstimatedDuration ?? DEFAULT_ESTIMATED_DURATION,
    defaultTaxPercent: workspace?.company.defaultTaxPercent ?? 19,
    defaultQuoteNotes: workspace?.company.defaultQuoteNotes ?? '',
  }));
  const [companyDirty, setCompanyDirty] = useState(false);
  const [savingCompany, setSavingCompany] = useState(false);

  useEffect(() => {
    if (!workspace?.company || companyDirty) return;
    setCompanyForm({
      companyName: workspace.company.companyName ?? '',
      rut: workspace.company.rut ?? '',
      address: workspace.company.address ?? '',
      phone: workspace.company.phone ?? '',
      email: workspace.company.email ?? '',
      logoDataUrl: workspace.company.logoDataUrl ?? '',
      transferHolder: workspace.company.transferHolder ?? '',
      transferRut: workspace.company.transferRut ?? '',
      transferBank: workspace.company.transferBank ?? '',
      transferAccountType: workspace.company.transferAccountType ?? '',
      transferAccountNumber: workspace.company.transferAccountNumber ?? '',
      transferEmail: workspace.company.transferEmail ?? '',
      defaultAdvancePercent:
        workspace.company.defaultAdvancePercent ?? DEFAULT_ADVANCE_PERCENT,
      defaultEstimatedDuration:
        workspace.company.defaultEstimatedDuration ?? DEFAULT_ESTIMATED_DURATION,
      defaultTaxPercent: workspace.company.defaultTaxPercent ?? 19,
      defaultQuoteNotes: workspace.company.defaultQuoteNotes ?? '',
    });
  }, [workspace?.company, companyDirty]);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await resizeLogoToPngDataUrl(file);
      updateCompanyField('logoDataUrl', dataUrl);
      notify('Logotipo cargado. Guarda los datos de empresa para aplicarlo en los PDF.', 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'No se pudo cargar el logotipo.', 'error');
    }
  };

  const updateCompanyField = <K extends keyof typeof companyForm>(
    field: K,
    value: (typeof companyForm)[K],
  ) => {
    setCompanyDirty(true);
    setCompanyForm((prev) => ({ ...prev, [field]: value }));
  };

  if (!currentUser || !workspace || !canManageTeam(currentUser)) {
    return (
      <div className="mac-surface p-8 text-center text-sm text-[#6E6E73]">
        Solo el Administrador puede acceder a esta sección.
      </div>
    );
  }

  const handleCreateMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingMember(true);
    try {
      await createTeamMember(newMember);
      setNewMember({ fullName: '', email: '', password: '', role: 'employee', jobTitle: '' });
      setShowNewPassword(false);
    } finally {
      setCreatingMember(false);
    }
  };

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCompany(true);
    try {
      await updateCompanySettings(companyForm);
      setCompanyDirty(false);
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
          {environment === 'demo' && mode === 'local' && (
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
            const memberSessions = (workspace.activeSessions ?? []).filter(
              (s) => s.userId === member.id,
            );
            const handleReleaseSession = async (appName: SessionAppName) => {
              const label = SESSION_APP_LABELS[appName];
              if (
                !window.confirm(
                  `¿Cerrar la sesión remota de ${member.fullName} en ${label}?`,
                )
              ) {
                return;
              }
              const key = `${member.id}:${appName}`;
              setReleasingKey(key);
              try {
                await forceReleaseUserSession(member.id, appName);
              } finally {
                setReleasingKey(null);
              }
            };
            return (
              <div
                key={member.id}
                className="rounded-xl border border-black/[0.06] bg-[#FAFAFC] p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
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
                    <MacSelect
                      size="sm"
                      aria-label={`Rol de ${member.fullName}`}
                      disabled={isSelf}
                      value={member.role}
                      onChange={(val) =>
                        void updateTeamMemberRole(
                          member.id,
                          val as 'admin' | 'employee',
                        )
                      }
                      className="!w-auto min-w-[130px]"
                      options={[
                        { value: 'admin', label: 'Administrador' },
                        { value: 'employee', label: 'Empleado' },
                      ]}
                    />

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

                {mode === 'supabase' && (
                  <div className="mt-2.5 border-t border-black/[0.06] pt-2.5">
                    {memberSessions.length === 0 ? (
                      <p className="text-[11px] text-[#8E8E93]">Sin sesiones activas</p>
                    ) : (
                      <div className="space-y-1.5">
                        {memberSessions.map((session) => {
                          const disableRemote = isSelf && session.appName === 'workdesk';
                          const key = `${member.id}:${session.appName}`;
                          const startedLabel = session.startedAt
                            ? new Date(session.startedAt).toLocaleString('es-CL', {
                                day: '2-digit',
                                month: '2-digit',
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : '';
                          return (
                            <div
                              key={session.appName}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 ring-1 ring-black/[0.05]"
                            >
                              <div className="flex min-w-0 items-center gap-2 text-[11px] text-[#48484A]">
                                <span className="h-2 w-2 shrink-0 rounded-full bg-[#34C759]" />
                                <span className="font-semibold text-[#1D1D1F]">
                                  {SESSION_APP_LABELS[session.appName]}
                                </span>
                                <span className="truncate text-[#6E6E73]">
                                  {session.deviceLabel || 'Otro dispositivo'}
                                  {startedLabel ? ` · ${startedLabel}` : ''}
                                </span>
                              </div>
                              <button
                                type="button"
                                disabled={disableRemote || releasingKey === key}
                                onClick={() => void handleReleaseSession(session.appName)}
                                title={
                                  disableRemote
                                    ? "Usa 'Cerrar sesión' en tu menú para cerrar esta sesión actual"
                                    : 'Cerrar sesión en el otro dispositivo'
                                }
                                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#FF3B30]/25 bg-[#FF3B30]/[0.08] px-2 py-1 text-[11px] font-medium text-[#C92A22] transition hover:bg-[#FF3B30]/15 disabled:cursor-not-allowed disabled:opacity-45"
                              >
                                <LogOut className="h-3 w-3" />
                                <span>
                                  {releasingKey === key
                                    ? 'Cerrando…'
                                    : 'Cerrar sesión remota'}
                                </span>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <form
          onSubmit={(e) => void handleCreateMember(e)}
          className="mt-4 space-y-3 rounded-xl border border-black/[0.07] bg-[#FAFAFC] p-3.5"
        >
          <p className="text-xs font-semibold text-[#1D1D1F]">Agregar miembro al equipo</p>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <input
              required
              className="mac-input !py-1.5 text-xs"
              placeholder="Nombre completo *"
              value={newMember.fullName}
              onChange={(e) => setNewMember({ ...newMember, fullName: e.target.value })}
            />
            <input
              type="email"
              required
              className="mac-input !py-1.5 text-xs"
              placeholder="Correo electrónico *"
              value={newMember.email}
              onChange={(e) => setNewMember({ ...newMember, email: e.target.value })}
            />
            <input
              className="mac-input !py-1.5 text-xs"
              placeholder="Cargo (ej: Técnico, Supervisor)"
              value={newMember.jobTitle}
              onChange={(e) => setNewMember({ ...newMember, jobTitle: e.target.value })}
            />
            <MacSelect
              size="sm"
              value={newMember.role}
              onChange={(val) =>
                setNewMember({
                  ...newMember,
                  role: val as 'admin' | 'employee',
                })
              }
              options={[
                { value: 'employee', label: 'Empleado / Técnico' },
                { value: 'admin', label: 'Administrador' },
              ]}
            />
            {mode === 'supabase' && (
              <div className="relative sm:col-span-2">
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  className="mac-input !py-1.5 pr-9 text-xs"
                  placeholder="Contraseña inicial * (mín. 6 caracteres)"
                  value={newMember.password ?? ''}
                  onChange={(e) => setNewMember({ ...newMember, password: e.target.value })}
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((prev) => !prev)}
                  aria-label={showNewPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8E8E93] hover:text-[#1D1D1F]"
                >
                  {showNewPassword ? (
                    <EyeOff className="h-3.5 w-3.5" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            )}
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={creatingMember}
              className="mac-btn-primary !px-3 !py-1.5 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{creatingMember ? 'Agregando…' : 'Agregar usuario'}</span>
            </button>
          </div>
        </form>

        <div className="mt-4 rounded-xl border border-[#007AFF]/20 bg-[#007AFF]/[0.06] p-3 text-xs text-[#48484A]">
          {mode === 'local'
            ? 'Al agregar usuarios, podrás seleccionarlos desde la barra superior o abrir otra pestaña para trabajar en tiempo real.'
            : 'Los usuarios creados aquí quedan activos de inmediato para iniciar sesión en WorkDesk y WorkDesk Gastos con el correo y contraseña asignados.'}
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
          {/* Logotipo para encabezado del PDF */}
          <div className="rounded-xl border border-black/[0.07] bg-[#FAFAFC] p-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {companyForm.logoDataUrl ? (
                  <img
                    src={companyForm.logoDataUrl}
                    alt="Logotipo de la empresa"
                    className="h-11 max-w-[160px] rounded-md border border-black/10 bg-white object-contain p-1"
                  />
                ) : (
                  <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#1B365D]/10 text-[#1B365D]">
                    <ImagePlus className="h-5 w-5" />
                  </div>
                )}
                <div>
                  <p className="text-xs font-semibold text-[#1D1D1F]">Logotipo para PDF</p>
                  <p className="text-[11px] text-[#6E6E73]">
                    {companyForm.logoDataUrl
                      ? 'Imagen personalizada activa en cotizaciones.'
                      : 'Usando isotipo MAELSTROM por defecto.'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  className="hidden"
                  onChange={(e) => void handleLogoUpload(e)}
                />
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="mac-btn-secondary !px-3 !py-1.5 text-xs"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>{companyForm.logoDataUrl ? 'Cambiar logo' : 'Subir logo'}</span>
                </button>
                {companyForm.logoDataUrl && (
                  <button
                    type="button"
                    onClick={() => updateCompanyField('logoDataUrl', '')}
                    className="mac-btn-secondary !p-1.5 text-[#FF3B30]"
                    title="Quitar logo y usar isotipo por defecto"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">
                Razón Social / Nombre *
              </label>
              <input
                required
                className="mac-input"
                value={companyForm.companyName}
                onChange={(e) => updateCompanyField('companyName', e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">RUT Empresa</label>
              <input
                className="mac-input"
                value={companyForm.rut}
                onChange={(e) => updateCompanyField('rut', e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">Teléfono</label>
              <input
                className="mac-input"
                value={companyForm.phone}
                onChange={(e) => updateCompanyField('phone', e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">Correo</label>
              <input
                type="email"
                className="mac-input"
                value={companyForm.email}
                onChange={(e) => updateCompanyField('email', e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#48484A]">Dirección</label>
              <input
                className="mac-input"
                value={companyForm.address}
                onChange={(e) => updateCompanyField('address', e.target.value)}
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
                  updateCompanyField('defaultTaxPercent', Number(e.target.value) || 0)
                }
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">
                Anticipo por defecto (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                step="any"
                className="mac-input"
                value={companyForm.defaultAdvancePercent}
                onChange={(e) =>
                  updateCompanyField(
                    'defaultAdvancePercent',
                    Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                  )
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">
                Plazo estimado por defecto
              </label>
              <input
                className="mac-input"
                placeholder="Ej: 2 días hábiles"
                value={companyForm.defaultEstimatedDuration}
                onChange={(e) =>
                  updateCompanyField('defaultEstimatedDuration', e.target.value)
                }
              />
            </div>
          </div>

          <div className="space-y-2.5 rounded-xl border border-black/[0.07] bg-[#FAFAFC] p-3">
            <p className="text-xs font-semibold text-[#1D1D1F]">
              Datos de Transferencia (Página 2 del PDF)
            </p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <input
                className="mac-input !py-1.5 text-xs"
                placeholder="Titular / Razón Social"
                value={companyForm.transferHolder}
                onChange={(e) => updateCompanyField('transferHolder', e.target.value)}
              />
              <input
                className="mac-input !py-1.5 text-xs"
                placeholder="RUT titular"
                value={companyForm.transferRut}
                onChange={(e) => updateCompanyField('transferRut', e.target.value)}
              />
              <input
                className="mac-input !py-1.5 text-xs"
                placeholder="Banco (ej: Banco Estado)"
                value={companyForm.transferBank}
                onChange={(e) => updateCompanyField('transferBank', e.target.value)}
              />
              <input
                className="mac-input !py-1.5 text-xs"
                placeholder="Tipo de cuenta (ej: Cta. vista.)"
                value={companyForm.transferAccountType}
                onChange={(e) =>
                  updateCompanyField('transferAccountType', e.target.value)
                }
              />
              <input
                className="mac-input !py-1.5 text-xs"
                placeholder="N° de cuenta"
                value={companyForm.transferAccountNumber}
                onChange={(e) =>
                  updateCompanyField('transferAccountNumber', e.target.value)
                }
              />
              <input
                type="email"
                className="mac-input !py-1.5 text-xs"
                placeholder="Correo para comprobantes"
                value={companyForm.transferEmail}
                onChange={(e) => updateCompanyField('transferEmail', e.target.value)}
              />
            </div>
          </div>

          <div>
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-medium text-[#48484A]">
                Condiciones por defecto en presupuestos
              </label>
              <button
                type="button"
                onClick={() => {
                  if (
                    companyForm.defaultQuoteNotes.trim() &&
                    companyForm.defaultQuoteNotes.trim() !==
                      DEFAULT_QUOTE_TERMS_TEMPLATE.trim() &&
                    !window.confirm(
                      '¿Reemplazar las condiciones actuales por la plantilla MAELSTROM de 14 cláusulas?',
                    )
                  ) {
                    return;
                  }
                  updateCompanyField('defaultQuoteNotes', DEFAULT_QUOTE_TERMS_TEMPLATE);
                }}
                className="text-[11px] font-semibold text-[#007AFF] hover:underline"
              >
                Cargar plantilla MAELSTROM
              </button>
            </div>
            <textarea
              rows={5}
              className="mac-input"
              value={companyForm.defaultQuoteNotes}
              onChange={(e) => updateCompanyField('defaultQuoteNotes', e.target.value)}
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
