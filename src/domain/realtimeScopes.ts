export type WorkspaceSyncScope =
  | 'company'
  | 'team'
  | 'clients'
  | 'quotes'
  | 'projects'
  | 'apus'
  | 'materials'
  | 'equipment'
  | 'labor'
  | 'logistics'
  | 'finance';

export const TABLE_TO_WORKSPACE_SCOPE: Record<string, WorkspaceSyncScope> = {
  company_settings: 'company',
  profiles: 'team',
  user_active_sessions: 'team',
  clients: 'clients',
  quotes: 'quotes',
  quote_items: 'quotes',
  projects: 'projects',
  project_assignments: 'projects',
  project_tasks: 'projects',
  project_notes: 'projects',
  project_expenses: 'projects',
  project_advances: 'projects',
  apus: 'apus',
  apu_resources: 'apus',
  materials: 'materials',
  equipment_items: 'equipment',
  labor_items: 'labor',
  stock_items: 'logistics',
  stock_movements: 'logistics',
  logistics_purchases: 'logistics',
  finance_transactions: 'finance',
  finance_obligations: 'finance',
  finance_recurring_expenses: 'finance',
};

export function tablesToWorkspaceScopes(tables: Iterable<string>): WorkspaceSyncScope[] {
  const scopes = new Set<WorkspaceSyncScope>();
  for (const table of tables) {
    const scope = TABLE_TO_WORKSPACE_SCOPE[table];
    if (scope) {
      scopes.add(scope);
    }
  }
  return Array.from(scopes);
}

export function doesTableChangeRequireAuthCheck(tables: Iterable<string>): boolean {
  for (const table of tables) {
    if (table === 'user_active_sessions' || table === 'profiles') {
      return true;
    }
  }
  return false;
}

export const MUTATION_SYNC_SCOPES: Record<string, WorkspaceSyncScope[]> = {
  deleteClient: ['clients', 'finance'],
  updateQuote: ['quotes', 'projects'],
  deleteQuote: ['quotes', 'projects', 'finance', 'logistics'],
  convertQuoteToProject: ['quotes', 'projects'],
  deleteProject: ['projects', 'quotes', 'finance', 'logistics'],
  updateApu: ['apus', 'projects'],
  deleteApu: ['apus', 'projects', 'quotes'],
  deleteMaterial: ['materials', 'apus'],
  deleteEquipmentItem: ['equipment', 'apus'],
  deleteLaborItem: ['labor', 'apus'],
};
