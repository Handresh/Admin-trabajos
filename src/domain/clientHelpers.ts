import type { Client, ClientInput, ClientType } from './types';

export function getClientDisplayName(client?: Client | null): string {
  if (!client) return 'Cliente';
  if (client.clientType === 'empresa') {
    return client.company || client.contactName || client.name || 'Empresa';
  }
  return client.name || 'Cliente';
}

export function getClientSubtitle(client: Client): string {
  if (client.clientType === 'empresa') {
    if (client.contactName) return `Contacto: ${client.contactName}`;
    return client.email || client.phone || 'Empresa';
  }
  return client.email || client.phone || 'Persona Natural';
}

export function getClientPrimaryAddress(client?: Client | null): string {
  if (!client) return '';
  if (client.clientType === 'empresa') {
    return client.branchAddress || client.address || '';
  }
  return client.address || '';
}

export function validateClientInput(input: ClientInput): string | null {
  if (input.clientType === 'persona_natural') {
    if (!input.name.trim()) {
      return 'El nombre es obligatorio.';
    }
    return null;
  }

  if (!input.company.trim()) {
    return 'La razón social es obligatoria.';
  }
  return null;
}

export function normalizeClientFields(input: ClientInput): ClientInput {
  if (input.clientType === 'persona_natural') {
    return {
      clientType: 'persona_natural',
      name: input.name.trim(),
      company: '',
      rut: input.rut.trim(),
      email: input.email.trim(),
      phone: input.phone.trim(),
      address: input.address.trim(),
      branchAddress: '',
      contactName: '',
      contactRut: '',
      contactEmail: '',
      contactPhone: '',
      notes: input.notes.trim(),
    };
  }

  const company = input.company.trim();
  const contactName = input.contactName.trim();

  return {
    clientType: 'empresa',
    name: contactName || company,
    company,
    rut: input.rut.trim(),
    email: input.email.trim(),
    phone: input.phone.trim(),
    address: input.address.trim(),
    branchAddress: input.branchAddress.trim(),
    contactName,
    contactRut: input.contactRut.trim(),
    contactEmail: input.contactEmail.trim(),
    contactPhone: input.contactPhone.trim(),
    notes: '',
  };
}

export function migrateLegacyClient(raw: Partial<Client>): Client {
  const inferredType: ClientType =
    raw.clientType === 'persona_natural' || raw.clientType === 'empresa'
      ? raw.clientType
      : raw.company?.trim()
        ? 'empresa'
        : 'persona_natural';

  const now = new Date().toISOString();

  return {
    id: raw.id ?? '',
    clientType: inferredType,
    name: raw.name ?? '',
    company: raw.company ?? '',
    rut: raw.rut ?? '',
    email: raw.email ?? '',
    phone: raw.phone ?? '',
    address: raw.address ?? '',
    branchAddress: raw.branchAddress ?? '',
    contactName:
      raw.contactName ?? (inferredType === 'empresa' ? (raw.name ?? '') : ''),
    contactRut: raw.contactRut ?? '',
    contactEmail: raw.contactEmail ?? '',
    contactPhone: raw.contactPhone ?? '',
    notes: raw.notes ?? '',
    createdAt: raw.createdAt ?? now,
    updatedAt: raw.updatedAt ?? now,
  };
}
