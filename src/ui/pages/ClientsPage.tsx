import React, { useMemo, useState } from 'react';
import { Building2, Mail, MapPin, Pencil, Phone, Plus, Search, Trash2, Users } from 'lucide-react';
import { formatCLP } from '@/domain/currency';
import { canCreateClient, canDeleteClient, canEditClient } from '@/domain/permissions';
import type { Client, ClientInput } from '@/domain/types';
import { PROJECT_STATUS_META, QUOTE_STATUS_META } from '@/domain/workflows';
import { useApp } from '@/state/AppContext';
import { EmptyState } from '@/ui/components/EmptyState';
import { Modal } from '@/ui/components/Modal';
import { StatusBadge } from '@/ui/components/StatusBadge';

const emptyForm: ClientInput = {
  name: '',
  company: '',
  rut: '',
  email: '',
  phone: '',
  address: '',
  notes: '',
};

export const ClientsPage: React.FC = () => {
  const { currentUser, workspace, createClient, updateClient, deleteClient } = useApp();
  const [search, setSearch] = useState('');
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [form, setForm] = useState<ClientInput>(emptyForm);
  const [saving, setSaving] = useState(false);

  const filteredClients = useMemo(() => {
    if (!workspace) return [];
    const term = search.trim().toLowerCase();
    if (!term) return workspace.clients;
    return workspace.clients.filter((c) =>
      [c.name, c.company, c.rut, c.email, c.phone].some((v) =>
        v.toLowerCase().includes(term),
      ),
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
    setForm(emptyForm);
    setModalOpen(true);
  };

  const openEdit = (client: Client) => {
    setEditingClient(client);
    setForm({
      name: client.name,
      company: client.company,
      rut: client.rut,
      email: client.email,
      phone: client.phone,
      address: client.address,
      notes: client.notes,
    });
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
    if (!window.confirm(`¿Eliminar al cliente "${client.company || client.name}"?`)) return;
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
            placeholder="Buscar por empresa, contacto, RUT o correo…"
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
          description="Agrega tu primer cliente para comenzar a emitir presupuestos y gestionar proyectos."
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
                      <p className="truncate text-sm font-semibold text-[#1D1D1F]">
                        {client.company || client.name}
                      </p>
                      <p className="truncate text-xs text-[#6E6E73]">
                        {client.company ? `Contacto: ${client.name}` : client.email || 'Sin correo'}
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
                    <div className="flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-[#007AFF]" />
                      <h3 className="text-base font-semibold text-[#1D1D1F]">
                        {selectedClient.company || selectedClient.name}
                      </h3>
                    </div>
                    <p className="mt-1 text-xs text-[#6E6E73]">
                      Contacto principal: <strong className="text-[#1D1D1F]">{selectedClient.name}</strong>
                      {selectedClient.rut ? ` • RUT ${selectedClient.rut}` : ''}
                    </p>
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

                <div className="mt-4 grid grid-cols-1 gap-3 text-xs text-[#48484A] sm:grid-cols-2">
                  <div className="flex items-center gap-2 rounded-xl bg-[#F5F5F7] px-3 py-2.5">
                    <Mail className="h-3.5 w-3.5 text-[#6E6E73]" />
                    <span className="truncate">{selectedClient.email || 'Sin correo'}</span>
                  </div>
                  <div className="flex items-center gap-2 rounded-xl bg-[#F5F5F7] px-3 py-2.5">
                    <Phone className="h-3.5 w-3.5 text-[#6E6E73]" />
                    <span className="truncate">{selectedClient.phone || 'Sin teléfono'}</span>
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
        title={editingClient ? 'Editar Cliente' : 'Nuevo Cliente'}
        subtitle="Completa los datos comerciales para emitir presupuestos y asignar trabajos."
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">
                Nombre contacto *
              </label>
              <input
                required
                className="mac-input"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Ej: Rodrigo Fuentes"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">
                Empresa / Razón Social
              </label>
              <input
                className="mac-input"
                value={form.company}
                onChange={(e) => setForm({ ...form, company: e.target.value })}
                placeholder="Ej: Bodegas del Pacífico Ltda."
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">RUT</label>
              <input
                className="mac-input"
                value={form.rut}
                onChange={(e) => setForm({ ...form, rut: e.target.value })}
                placeholder="77.123.456-8"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">Teléfono</label>
              <input
                className="mac-input"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+56 9 8421 3301"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">Correo</label>
            <input
              type="email"
              className="mac-input"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="contacto@empresa.cl"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">Dirección</label>
            <input
              className="mac-input"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              placeholder="Dirección comercial o de faena"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">Notas internas</label>
            <textarea
              rows={2}
              className="mac-input"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Requisitos de acceso, horarios, facturación…"
            />
          </div>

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
      </Modal>
    </div>
  );
};
