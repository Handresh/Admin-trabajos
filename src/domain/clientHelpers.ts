import type { Client, ClientInput, ClientType } from './types';

export function formatChileanRut(raw: string): string {
  const cleaned = raw
    .replace(/[^0-9kK]/g, '')
    .toUpperCase()
    .slice(0, 9);

  if (cleaned.length === 0) return '';
  if (cleaned.length === 1) return cleaned === 'K' ? '' : cleaned;

  const dv = cleaned.slice(-1);
  const body = cleaned.slice(0, -1).replace(/K/g, '');
  if (!body) return dv === 'K' ? '' : dv;

  const formattedBody = body.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${formattedBody}-${dv}`;
}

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
      rut: formatChileanRut(input.rut),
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
    rut: formatChileanRut(input.rut),
    email: input.email.trim(),
    phone: input.phone.trim(),
    address: input.address.trim(),
    branchAddress: input.branchAddress.trim(),
    contactName,
    contactRut: formatChileanRut(input.contactRut),
    contactEmail: input.contactEmail.trim(),
    contactPhone: input.contactPhone.trim(),
    notes: input.notes.trim(),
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
