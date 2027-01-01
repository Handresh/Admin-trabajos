import type {
  AppEnvironment,
  Apu,
  Client,
  CompanySettings,
  DataMode,
  EquipmentItem,
  FinanceObligation,
  FinanceRecurringExpense,
  FinanceTransaction,
  LaborItem,
  Material,
  Profile,
  Project,
  ProjectExpense,
  ProjectNote,
  ProjectStatus,
  ProjectTask,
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
  signOut(): Promise<void>;
  consumeAuthNotice?(): string | null;
  recordUserActivity?(onSessionInvalid?: () => void): void;
  checkSessionInactivity?(): Promise<boolean>;
  forceReleaseUserSession?(targetUserId: string, appName?: SessionAppName): Promise<void>;
  switchDemoUser?(userId: string): Promise<Profile>;
  resetDemoData?(): Promise<WorkspaceSnapshot>;

  saveClient(client: Client, summary?: string): Promise<Client>;
  deleteClient(clientId: string, summary?: string): Promise<void>;

  saveQuote(quote: Quote, summary?: string): Promise<Quote>;
  deleteQuote(quoteId: string, summary?: string): Promise<void>;

  saveProject(project: Project, summary?: string): Promise<Project>;
  deleteProject(projectId: string, summary?: string): Promise<void>;
  updateProjectStatus?(
    projectId: string,
    status: ProjectStatus,
    progress: number,
    updatedAt: string,
  ): Promise<void>;
  addProjectExpense?(projectId: string, expense: ProjectExpense, updatedAt: string): Promise<void>;
  deleteProjectExpense?(projectId: string, expenseId: string, updatedAt: string): Promise<void>;
  deleteProjectAdvance?(projectId: string, advanceId: string, updatedAt: string): Promise<void>;
  addProjectTask?(
    projectId: string,
    task: ProjectTask,
    progress: number,
    updatedAt: string,
  ): Promise<void>;
  toggleProjectTask?(
    projectId: string,
    taskId: string,
    completed: boolean,
    progress: number,
    updatedAt: string,
  ): Promise<void>;
  updateProjectTaskProgress?(
    projectId: string,
    task: ProjectTask,
    progress: number,
    updatedAt: string,
  ): Promise<void>;
  deleteProjectTask?(
    projectId: string,
    taskId: string,
    progress: number,
    updatedAt: string,
  ): Promise<void>;
  addProjectNote?(projectId: string, note: ProjectNote, updatedAt: string): Promise<void>;

  saveApu(apu: Apu, summary?: string): Promise<Apu>;
  deleteApu(apuId: string, summary?: string): Promise<void>;

  saveMaterial(material: Material, summary?: string): Promise<Material>;
  saveMaterialsBatch?(materials: Material[], summary?: string): Promise<Material[]>;
  deleteMaterial(materialId: string, summary?: string): Promise<void>;

  saveEquipmentItem(item: EquipmentItem, summary?: string): Promise<EquipmentItem>;
  saveEquipmentItemsBatch?(items: EquipmentItem[], summary?: string): Promise<EquipmentItem[]>;
  deleteEquipmentItem(equipmentItemId: string, summary?: string): Promise<void>;

  saveLaborItem(item: LaborItem, summary?: string): Promise<LaborItem>;
  saveLaborItemsBatch?(items: LaborItem[], summary?: string): Promise<LaborItem[]>;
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

  createProfile?(profile: Profile, summary?: string, password?: string): Promise<Profile>;
  updateProfile(profile: Profile, summary?: string): Promise<Profile>;
  saveCompanySettings(settings: CompanySettings, summary?: string): Promise<CompanySettings>;

  subscribe(listener: (event: RealtimeNotification) => void): () => void;
  deleteStorageFiles?(bucket: 'documents' | 'receipts', paths: string[]): Promise<void>;
}
