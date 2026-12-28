import { DEFAULT_TAX_PERCENT } from '@/domain/currency';
import type { WorkspaceSnapshot } from '@/domain/types';

export function createCleanProductionSnapshot(): WorkspaceSnapshot {
  const now = new Date().toISOString();

  return {
    company: {
      id: 'company-prod',
      companyName: 'Mi Empresa',
      rut: '',
      address: '',
      phone: '',
      email: '',
      defaultTaxPercent: DEFAULT_TAX_PERCENT,
      defaultQuoteNotes: 'Valores expresados en pesos chilenos (CLP). IVA 19% incluido.',
      updatedAt: now,
    },
    profiles: [
      {
        id: 'admin-principal',
        fullName: 'Administrador',
        email: 'admin@empresa.cl',
        role: 'admin',
        jobTitle: 'Administrador General',
        active: true,
        createdAt: now,
      },
    ],
    clients: [],
    quotes: [],
    projects: [],
    apus: [],
    materials: [],
    equipmentItems: [],
    laborItems: [],
    stockItems: [],
    stockMovements: [],
    logisticsPurchases: [],
    financeTransactions: [],
    financeObligations: [],
    financeRecurringExpenses: [],
    activeSessions: [],
  };
}
