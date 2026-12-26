import React, { useMemo, useState } from 'react';
import {
  Building2,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import { formatChileanRut, getClientDisplayName, getClientSubtitle } from '@/domain/clientHelpers';
import { formatCLP } from '@/domain/currency';
import { canCreateClient, canDeleteClient, canEditClient } from '@/domain/permissions';
import type { Client, ClientInput, ClientType } from '@/domain/types';
import { PROJECT_STATUS_META, QUOTE_STATUS_META } from '@/domain/workflows';
import { useApp } from '@/state/AppContext';
import { EmptyState } from '@/ui/components/EmptyState';
import { Modal } from '@/ui/components/Modal';
import { SegmentedControl } from '@/ui/components/SegmentedControl';
import { StatusBadge } from '@/ui/components/StatusBadge';

const createEmptyForm = (clientType: ClientType = 'persona_natural'): ClientInput => ({
  clientType,
  name: '',
  company: '',
  rut: '',
  email: '',
  phone: '',
  address: '',
  branchAddress: '',
  contactName: '',
  contactRut: '',
  contactEmail: '',
  contactPhone: '',
  notes: '',
});

export const ClientsPage: React.FC = () => {
  const { currentUser, workspace, createClient, updateClient, deleteClient } = useApp();
  const [search, setSearch] = useState('');
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [typeSelected, setTypeSelected] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [form, setForm] = useState<ClientInput>(() => createEmptyForm());
  const [saving, setSaving] = useState(false);

  const filteredClients = useMemo(() => {
    if (!workspace) return [];
    const term = search.trim().toLowerCase();
    if (!term) return workspace.clients;
    return workspace.clients.filter((c) =>
      [
        c.name,
        c.company,
        c.rut,
        c.email,
        c.phone,
        c.address,
        c.branchAddress,
        c.contactName,
        c.contactRut,
        c.contactEmail,
        c.contactPhone,
      ].some((v) => v.toLowerCase().includes(term)),
    );
  }, [search, workspace]);

  if (!currentUser || !workspace) return null;

  const selectedClient =
    workspace.clients.find((c) => c.id === selectedClientId) ?? filteredClients[0] ?? null;

  const clientQuotes = selectedClient
    ? workspace.quotes.filter((q) => q.clientId === selectedClient.id)
    : [];
  const clientProjects = selectedClient
    ? workspace.projects.filter((p) => p.clientId === selectedClient.id)
    : [];

  const openCreate = () => {
    setEditingClient(null);
    setForm(createEmptyForm('persona_natural'));
    setTypeSelected(false);
    setModalOpen(true);
  };

  const selectInitialType = (clientType: ClientType) => {
    setForm(createEmptyForm(clientType));
    setTypeSelected(true);
  };

  const openEdit = (client: Client) => {
    setEditingClient(client);
    setForm({
      clientType: client.clientType,
      name: client.name,
      company: client.company,
      rut: client.rut,
      email: client.email,
      phone: client.phone,
      address: client.address,
      branchAddress: client.branchAddress,
      contactName: client.contactName,
      contactRut: client.contactRut,
      contactEmail: client.contactEmail,
      contactPhone: client.contactPhone,
      notes: client.notes,
    });
    setTypeSelected(true);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingClient) {
        await updateClient(editingClient.id, form);
      } else {
        await createClient(form);
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (client: Client) => {
    if (!window.confirm(`¿Eliminar al cliente "${getClientDisplayName(client)}"?`)) return;
    await deleteClient(client.id);
    if (selectedClientId === client.id) setSelectedClientId(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-md flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8E93]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nombre, razón social, RUT, contacto o correo…"
            className="mac-input pl-9"
          />
        </div>

        {canCreateClient(currentUser) && (
          <button type="button" onClick={openCreate} className="mac-btn-primary">
            <Plus className="h-4 w-4" />
            <span>Nuevo Cliente</span>
          </button>
        )}
      </div>

      {filteredClients.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="No se encontraron clientes"
          description="Agrega tu primer cliente (Persona Natural o Empresa) para emitir presupuestos y gestionar proyectos."
          action={
            canCreateClient(currentUser) ? (
              <button type="button" onClick={openCreate} className="mac-btn-primary">
                <Plus className="h-4 w-4" />
                <span>Agregar Cliente</span>
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Lista izquierda */}
          <div className="mac-surface overflow-hidden lg:col-span-5">
            <div className="border-b border-black/[0.06] bg-[#FAFAFC] px-4 py-3">
              <p className="text-xs font-semibold text-[#6E6E73]">
                {filteredClients.length} clientes registrados
              </p>
            </div>
            <div className="divide-y divide-black/[0.06]">
              {filteredClients.map((client) => {
                const active = selectedClient?.id === client.id;
                const isCompany = client.clientType === 'empresa';
                return (
                  <button
                    key={client.id}
                    type="button"
                    onClick={() => setSelectedClientId(client.id)}
                    className={`flex w-full items-start justify-between gap-3 px-4 py-3.5 text-left transition ${
                      active ? 'bg-[#007AFF]/[0.08]' : 'hover:bg-black/[0.025]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        {isCompany ? (
                          <Building2 className="h-3.5 w-3.5 shrink-0 text-[#007AFF]" />
                        ) : (
                          <User className="h-3.5 w-3.5 shrink-0 text-[#34C759]" />
                        )}
                        <p className="truncate text-sm font-semibold text-[#1D1D1F]">
                          {getClientDisplayName(client)}
                        </p>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-[#6E6E73]">
                        {getClientSubtitle(client)}
                      </p>
                    </div>
                    {client.rut && (
                      <span className="shrink-0 rounded-md bg-black/[0.05] px-2 py-0.5 text-[11px] font-medium text-[#48484A]">
                        {client.rut}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Ficha derecha */}
          {selectedClient && (
            <div className="space-y-4 lg:col-span-7">
              <div className="mac-surface p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      {selectedClient.clientType === 'empresa' ? (
                        <Building2 className="h-4 w-4 text-[#007AFF]" />
                      ) : (
                        <User className="h-4 w-4 text-[#34C759]" />
                      )}
                      <h3 className="text-base font-semibold text-[#1D1D1F]">
                        {getClientDisplayName(selectedClient)}
                      </h3>
                      <StatusBadge
                        label={
                          selectedClient.clientType === 'empresa'
                            ? 'Empresa'
                            : 'Persona Natural'
                        }
                        tone={selectedClient.clientType === 'empresa' ? 'blue' : 'green'}
                      />
                    </div>
                    {selectedClient.rut && (
                      <p className="mt-1 text-xs text-[#6E6E73]">
                        RUT: <strong className="text-[#1D1D1F]">{selectedClient.rut}</strong>
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {canEditClient(currentUser) && (
                      <button
                        type="button"
                        onClick={() => openEdit(selectedClient)}
                        className="mac-btn-secondary !px-3 !py-1.5 text-xs"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Editar</span>
                      </button>
                    )}
                    {canDeleteClient(currentUser) && (
                      <button
                        type="button"
                        onClick={() => void handleDelete(selectedClient)}
                        className="mac-btn-secondary !px-2.5 !py-1.5 text-xs text-[#FF3B30] hover:bg-[#FF3B30]/10"
                        title="Eliminar cliente"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {selectedClient.clientType === 'empresa' ? (
                  <div className="mt-4 space-y-4">
                    <div className="grid grid-cols-1 gap-3 text-xs text-[#48484A] sm:grid-cols-2">
                      <div className="flex items-center gap-2 rounded-xl bg-[#F5F5F7] px-3 py-2.5">
                        <Phone className="h-3.5 w-3.5 text-[#6E6E73]" />
                        <span className="truncate">{selectedClient.phone || 'Sin teléfono'}</span>
                      </div>
                      <div className="flex items-center gap-2 rounded-xl bg-[#F5F5F7] px-3 py-2.5">
                        <Mail className="h-3.5 w-3.5 text-[#6E6E73]" />
                        <span className="truncate">{selectedClient.email || 'Sin correo'}</span>
                      </div>
                      <div className="flex items-start gap-2 rounded-xl bg-[#F5F5F7] px-3 py-2.5">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6E6E73]" />
                        <div>
                          <span className="block text-[10px] font-semibold uppercase text-[#8E8E93]">
                            Dirección matriz
                          </span>
                          <span>{selectedClient.address || 'Sin dirección matriz'}</span>
                        </div>
                      </div>
                      <div className="flex items-start gap-2 rounded-xl bg-[#F5F5F7] px-3 py-2.5">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6E6E73]" />
                        <div>
                          <span className="block text-[10px] font-semibold uppercase text-[#8E8E93]">
                            Dirección local
                          </span>
                          <span>{selectedClient.branchAddress || 'Sin dirección local'}</span>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-xl border border-black/[0.06] bg-[#FAFAFC] p-3.5 text-xs">
                      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#6E6E73]">
                        Datos de contacto
                      </p>
                      <div className="grid grid-cols-1 gap-2 text-[#48484A] sm:grid-cols-2">
                        <p>
                          <span className="text-[#8E8E93]">Nombre: </span>
                          <strong className="text-[#1D1D1F]">
                            {selectedClient.contactName || '—'}
                          </strong>
                        </p>
                        <p>
                          <span className="text-[#8E8E93]">RUT: </span>
                          <strong className="text-[#1D1D1F]">
                            {selectedClient.contactRut || '—'}
                          </strong>
                        </p>
                        <p>
                          <span className="text-[#8E8E93]">Correo: </span>
                          <span>{selectedClient.contactEmail || '—'}</span>
                        </p>
                        <p>
                          <span className="text-[#8E8E93]">Teléfono: </span>
                          <span>{selectedClient.contactPhone || '—'}</span>
                        </p>
                      </div>
                    </div>

                    {selectedClient.notes && (
                      <p className="rounded-xl border border-black/[0.06] bg-[#FAFAFC] p-3 text-xs text-[#48484A]">
                        {selectedClient.notes}
                      </p>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="mt-4 grid grid-cols-1 gap-3 text-xs text-[#48484A] sm:grid-cols-2">
                      <div className="flex items-center gap-2 rounded-xl bg-[#F5F5F7] px-3 py-2.5">
                        <Phone className="h-3.5 w-3.5 text-[#6E6E73]" />
                        <span className="truncate">{selectedClient.phone || 'Sin teléfono'}</span>
                      </div>
                      <div className="flex items-center gap-2 rounded-xl bg-[#F5F5F7] px-3 py-2.5">
                        <Mail className="h-3.5 w-3.5 text-[#6E6E73]" />
                        <span className="truncate">{selectedClient.email || 'Sin correo'}</span>
                      </div>
                      <div className="flex items-center gap-2 rounded-xl bg-[#F5F5F7] px-3 py-2.5 sm:col-span-2">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-[#6E6E73]" />
                        <span>{selectedClient.address || 'Sin dirección registrada'}</span>
                      </div>
                    </div>

                    {selectedClient.notes && (
                      <p className="mt-3 rounded-xl border border-black/[0.06] bg-[#FAFAFC] p-3 text-xs text-[#48484A]">
                        {selectedClient.notes}
                      </p>
                    )}
                  </>
                )}
              </div>

              {/* Historial asociado */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="mac-surface p-4">
                  <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#6E6E73]">
                    Presupuestos ({clientQuotes.length})
                  </h4>
                  <div className="space-y-2">
                    {clientQuotes.map((q) => (
                      <div
                        key={q.id}
                        className="flex items-center justify-between rounded-xl bg-[#F5F5F7] px-3 py-2 text-xs"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="font-semibold text-[#1D1D1F]">{q.quoteNumber}</p>
                          <p className="truncate text-[11px] text-[#6E6E73]">{q.title}</p>
                        </div>
                        <div className="text-right">
                          <p className="font-semibold text-[#1D1D1F]">{formatCLP(q.total)}</p>
                          <StatusBadge
                            label={QUOTE_STATUS_META[q.status].label}
                            tone={QUOTE_STATUS_META[q.status].tone}
                          />
                        </div>
                      </div>
                    ))}
                    {clientQuotes.length === 0 && (
                      <p className="text-xs text-[#8E8E93]">Sin presupuestos visibles.</p>
                    )}
                  </div>
                </div>

                <div className="mac-surface p-4">
                  <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#6E6E73]">
                    Proyectos ({clientProjects.length})
                  </h4>
                  <div className="space-y-2">
                    {clientProjects.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded-xl bg-[#F5F5F7] px-3 py-2 text-xs"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="font-semibold text-[#1D1D1F]">{p.projectNumber}</p>
                          <p className="truncate text-[11px] text-[#6E6E73]">{p.title}</p>
                        </div>
                        <StatusBadge
                          label={PROJECT_STATUS_META[p.status].label}
                          tone={PROJECT_STATUS_META[p.status].tone}
                        />
                      </div>
                    ))}
                    {clientProjects.length === 0 && (
                      <p className="text-xs text-[#8E8E93]">Sin proyectos visibles.</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editingClient
            ? 'Editar Cliente'
            : !typeSelected
              ? 'Nuevo Cliente'
              : form.clientType === 'persona_natural'
                ? 'Nuevo Cliente — Persona Natural'
                : 'Nuevo Cliente — Empresa'
        }
        subtitle={
          !typeSelected
            ? 'Primero selecciona si el cliente es Persona Natural o Empresa.'
            : 'Completa los datos para registrar al cliente.'
        }
        maxWidthClass="max-w-xl"
      >
        {!typeSelected ? (
          <div className="space-y-4 py-2">
            <p className="text-sm font-medium text-[#1D1D1F]">
              ¿Qué tipo de cliente deseas registrar?
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => selectInitialType('persona_natural')}
                className="group flex flex-col items-start gap-2 rounded-2xl border border-black/10 bg-[#FAFAFC] p-4 text-left transition hover:border-[#007AFF] hover:bg-[#007AFF]/[0.04]"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#34C759]/15 text-[#1E7E34]">
                  <User className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#1D1D1F]">Persona Natural</p>
                  <p className="mt-0.5 text-xs text-[#6E6E73]">
                    Nombre, RUT, teléfono, correo, dirección y notas.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => selectInitialType('empresa')}
                className="group flex flex-col items-start gap-2 rounded-2xl border border-black/10 bg-[#FAFAFC] p-4 text-left transition hover:border-[#007AFF] hover:bg-[#007AFF]/[0.04]"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#007AFF]/12 text-[#007AFF]">
                  <Building2 className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#1D1D1F]">Empresa</p>
                  <p className="mt-0.5 text-xs text-[#6E6E73]">
                    Razón social, RUT, dirección matriz/local, contacto y notas.
                  </p>
                </div>
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="flex items-center justify-between border-b border-black/[0.06] pb-3">
              <span className="text-xs font-medium text-[#6E6E73]">Tipo de cliente</span>
              <SegmentedControl
                value={form.clientType}
                onChange={(nextType) => setForm((prev) => ({ ...prev, clientType: nextType }))}
                options={[
                  { value: 'persona_natural', label: 'Persona Natural' },
                  { value: 'empresa', label: 'Empresa' },
                ]}
              />
            </div>

            {form.clientType === 'persona_natural' ? (
              <div className="space-y-3.5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#48484A]">
                      Nombre *
                    </label>
                    <input
                      required
                      className="mac-input"
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      placeholder="Nombre completo"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#48484A]">RUT</label>
                    <input
                      className="mac-input"
                      value={form.rut}
                      onChange={(e) => setForm({ ...form, rut: formatChileanRut(e.target.value) })}
                      maxLength={12}
                      placeholder="12.345.678-9"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#48484A]">
                      Teléfono
                    </label>
                    <input
                      className="mac-input"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      placeholder="+56 9 1234 5678"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#48484A]">
                      Correo
                    </label>
                    <input
                      type="email"
                      className="mac-input"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      placeholder="nombre@correo.cl"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#48484A]">
                    Dirección
                  </label>
                  <input
                    className="mac-input"
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    placeholder="Calle, número, comuna, ciudad"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#48484A]">Notas</label>
                  <textarea
                    rows={3}
                    className="mac-input"
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    placeholder="Observaciones o indicaciones del cliente…"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="space-y-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6E6E73]">
                    Datos de la empresa
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#48484A]">
                        Razón social *
                      </label>
                      <input
                        required
                        className="mac-input"
                        value={form.company}
                        onChange={(e) => setForm({ ...form, company: e.target.value })}
                        placeholder="Ej: Comercial Andes SpA"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#48484A]">RUT</label>
                      <input
                        className="mac-input"
                        value={form.rut}
                        onChange={(e) => setForm({ ...form, rut: formatChileanRut(e.target.value) })}
                        maxLength={12}
                        placeholder="76.123.456-7"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#48484A]">
                        Dirección matriz
                      </label>
                      <input
                        className="mac-input"
                        value={form.address}
                        onChange={(e) => setForm({ ...form, address: e.target.value })}
                        placeholder="Casa matriz"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#48484A]">
                        Dirección local
                      </label>
                      <input
                        className="mac-input"
                        value={form.branchAddress}
                        onChange={(e) => setForm({ ...form, branchAddress: e.target.value })}
                        placeholder="Sucursal o faena"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#48484A]">
                        Teléfono
                      </label>
                      <input
                        className="mac-input"
                        value={form.phone}
                        onChange={(e) => setForm({ ...form, phone: e.target.value })}
                        placeholder="+56 2 2345 6789"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#48484A]">
                        Correo
                      </label>
                      <input
                        type="email"
                        className="mac-input"
                        value={form.email}
                        onChange={(e) => setForm({ ...form, email: e.target.value })}
                        placeholder="contacto@empresa.cl"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-3 rounded-xl border border-black/[0.06] bg-[#FAFAFC] p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6E6E73]">
                    Datos de contacto
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#48484A]">
                        Nombre
                      </label>
                      <input
                        className="mac-input"
                        value={form.contactName}
                        onChange={(e) => setForm({ ...form, contactName: e.target.value })}
                        placeholder="Ej: Rodrigo Fuentes"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#48484A]">
                        RUT
                      </label>
                      <input
                        className="mac-input"
                        value={form.contactRut}
                        onChange={(e) =>
                          setForm({ ...form, contactRut: formatChileanRut(e.target.value) })
                        }
                        maxLength={12}
                        placeholder="15.432.198-7"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#48484A]">
                        Correo
                      </label>
                      <input
                        type="email"
                        className="mac-input"
                        value={form.contactEmail}
                        onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
                        placeholder="persona@empresa.cl"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#48484A]">
                        Teléfono
                      </label>
                      <input
                        className="mac-input"
                        value={form.contactPhone}
                        onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
                        placeholder="+56 9 8765 4321"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#48484A]">Notas</label>
                  <textarea
                    rows={3}
                    className="mac-input"
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    placeholder="Observaciones o indicaciones del cliente…"
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="mac-btn-secondary"
              >
                Cancelar
              </button>
              <button type="submit" disabled={saving} className="mac-btn-primary">
                {saving ? 'Guardando…' : editingClient ? 'Guardar cambios' : 'Crear cliente'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
