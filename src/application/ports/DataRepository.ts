import type {
  AppEnvironment,
  Apu,
  Client,
  CompanySettings,
  DataMode,
  FinanceObligation,
  FinanceRecurringExpense,
  FinanceTransaction,
  LaborItem,
  Material,
  Profile,
  Project,
  Quote,
  RealtimeNotification,
  SessionAppName,
  StockItem,
  StockMovement,
  WorkspaceSnapshot,
  WorkspaceSyncScope,
} from '@/domain/types';

export interface DataRepository {
  readonly environment: AppEnvironment;
  readonly mode: DataMode;
  getSnapshot(): Promise<WorkspaceSnapshot>;
  getPartialSnapshot?(scopes: WorkspaceSyncScope[]): Promise<WorkspaceSnapshot>;
  getCurrentUser(): Promise<Profile | null>;
  signIn(email: string, password: string): Promise<Profile>;
  signUp?(
    fullName: string,
    email: string,
    password: string,
  ): Promise<{ profile: Profile | null; needsEmailConfirmation: boolean }>;
  signOut(): Promise<void>;
  consumeAuthNotice?(): string | null;
  forceReleaseUserSession?(targetUserId: string, appName?: SessionAppName): Promise<void>;
  switchDemoUser?(userId: string): Promise<Profile>;
  resetDemoData?(): Promise<WorkspaceSnapshot>;

  saveClient(client: Client, summary?: string): Promise<Client>;
  deleteClient(clientId: string, summary?: string): Promise<void>;

  saveQuote(quote: Quote, summary?: string): Promise<Quote>;
  deleteQuote(quoteId: string, summary?: string): Promise<void>;

  saveProject(project: Project, summary?: string): Promise<Project>;
  deleteProject(projectId: string, summary?: string): Promise<void>;

  saveApu(apu: Apu, summary?: string): Promise<Apu>;
  deleteApu(apuId: string, summary?: string): Promise<void>;

  saveMaterial(material: Material, summary?: string): Promise<Material>;
  deleteMaterial(materialId: string, summary?: string): Promise<void>;

  saveLaborItem(item: LaborItem, summary?: string): Promise<LaborItem>;
  deleteLaborItem(laborItemId: string, summary?: string): Promise<void>;

  saveStockItem(item: StockItem, summary?: string): Promise<StockItem>;
  deleteStockItem(stockItemId: string, summary?: string): Promise<void>;
  recordStockMovement(
    movement: StockMovement,
    updatedItem: StockItem,
    summary?: string,
  ): Promise<StockMovement>;
  deleteStockMovement(
    movementId: string,
    revertedItem: StockItem,
    summary?: string,
  ): Promise<void>;

  saveFinanceTransaction(tx: FinanceTransaction, summary?: string): Promise<FinanceTransaction>;
  deleteFinanceTransaction(txId: string, summary?: string): Promise<void>;

  saveFinanceObligation(
    obligation: FinanceObligation,
    summary?: string,
  ): Promise<FinanceObligation>;
  deleteFinanceObligation(obligationId: string, summary?: string): Promise<void>;

  saveFinanceRecurringExpense(
    item: FinanceRecurringExpense,
    summary?: string,
  ): Promise<FinanceRecurringExpense>;
  deleteFinanceRecurringExpense(itemId: string, summary?: string): Promise<void>;

  createProfile?(profile: Profile, summary?: string): Promise<Profile>;
  updateProfile(profile: Profile, summary?: string): Promise<Profile>;
  saveCompanySettings(settings: CompanySettings, summary?: string): Promise<CompanySettings>;

  subscribe(listener: (event: RealtimeNotification) => void): () => void;
}
