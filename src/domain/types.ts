export type UserRole = 'admin' | 'employee';

export type QuoteStatus =
  | 'borrador'
  | 'en_revision'
  | 'enviado'
  | 'aprobado'
  | 'rechazado';

export type ProjectStatus =
  | 'pendiente'
  | 'en_curso'
  | 'en_revision'
  | 'completado'
  | 'pausado';

export type ProjectPriority = 'baja' | 'media' | 'alta' | 'urgente';

export type RealtimeStatus = 'live' | 'syncing' | 'offline';

export type DataMode = 'local' | 'supabase';

export type AppEnvironment = 'production' | 'demo';

export type SessionAppName = 'workdesk' | 'workdesk_gastos';

export interface UserActiveSession {
  userId: string;
  appName: SessionAppName;
  deviceId: string;
  deviceLabel: string;
  startedAt: string;
  lastSeenAt: string;
}

export type ClientType = 'persona_natural' | 'empresa';

export interface CreateProfileInput {
  fullName: string;
  email: string;
  password?: string;
  role: UserRole;
  jobTitle: string;
}

export interface Profile {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  jobTitle: string;
  active: boolean;
  createdAt: string;
}

export interface CompanySettings {
  id: string;
  companyName: string;
  rut: string;
  address: string;
  phone: string;
  email: string;
  logoDataUrl?: string;
  transferHolder?: string;
  transferRut?: string;
  transferBank?: string;
  transferAccountType?: string;
  transferAccountNumber?: string;
  transferEmail?: string;
  defaultAdvancePercent?: number;
  defaultEstimatedDuration?: string;
  defaultTaxPercent: number;
  defaultQuoteNotes: string;
  updatedAt: string;
}

export interface Client {
  id: string;
  clientType: ClientType;
  name: string;
  company: string;
  rut: string;
  email: string;
  phone: string;
  address: string;
  branchAddress: string;
  contactName: string;
  contactRut: string;
  contactEmail: string;
  contactPhone: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface QuoteItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  apuId?: string | null;
  apuCode?: string | null;
  unit?: string;
  sectionTitle?: string;
}

export type ApuResourceCategory = 'materiales' | 'mano_obra' | 'equipos' | 'otros';

export type LaborCategory = 'mano_obra' | 'servicios';

export type StockCategory = 'materiales' | 'epp' | 'herramientas';

export type StockMovementType = 'retiro' | 'devolucion' | 'ingreso';

export interface StockItem {
  id: string;
  code: string;
  name: string;
  category: StockCategory;
  unit: string;
  quantity: number;
  minStock: number;
  location: string;
  notes: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface StockItemInput {
  name: string;
  category: StockCategory;
  unit: string;
  quantity: number;
  minStock: number;
  location: string;
  notes: string;
}

export interface StockMovement {
  id: string;
  stockItemId: string;
  movementType: StockMovementType;
  quantity: number;
  projectId: string | null;
  withdrawnByUserId: string;
  movementDate: string;
  notes: string;
  createdBy: string;
  createdAt: string;
}

export interface StockMovementInput {
  stockItemId: string;
  movementType: StockMovementType;
  quantity: number;
  projectId: string | null;
  withdrawnByUserId: string;
  movementDate: string;
  notes: string;
}

export interface LogisticsPurchase {
  id: string;
  stockItemId: string | null;
  stockMovementId: string | null;
  category: StockCategory;
  description: string;
  amount: number;
  date: string;
  documentRef: string;
  documentType: 'boleta' | 'factura';
  vendor: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  discountPercent: number;
  netAmount: number;
  taxAmount: number;
  receiptPath: string;
  sourceApp: string;
  createdBy: string;
  createdAt: string;
}

export type FinanceTransactionType = 'ingreso' | 'egreso' | 'retiro_socio';

export type FinancePaymentMethod = 'transferencia' | 'efectivo' | 'tarjeta';

export type FinanceDocumentType = 'sin_documento' | 'boleta' | 'factura' | 'boleta_honorarios';

export type FinanceObligationDirection = 'por_cobrar' | 'por_pagar';

export type FinanceObligationStatus = 'pendiente' | 'parcial' | 'pagada' | 'anulada';

export interface FinanceTransaction {
  id: string;
  txType: FinanceTransactionType;
  category: string;
  description: string;
  amount: number;
  txDate: string;
  paymentMethod: FinancePaymentMethod;
  documentType: FinanceDocumentType;
  documentRef: string;
  netAmount: number;
  taxAmount: number;
  counterparty: string;
  projectId: string | null;
  obligationId: string | null;
  recurringId: string | null;
  receiptPath?: string;
  notes: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface FinanceTransactionInput {
  txType: FinanceTransactionType;
  category: string;
  description: string;
  amount: number;
  txDate: string;
  paymentMethod: FinancePaymentMethod;
  documentType: FinanceDocumentType;
  documentRef: string;
  netAmount?: number;
  taxAmount?: number;
  counterparty: string;
  projectId: string | null;
  receiptPath?: string;
  notes: string;
}

export interface FinanceObligation {
  id: string;
  direction: FinanceObligationDirection;
  title: string;
  counterparty: string;
  clientId: string | null;
  projectId: string | null;
  category: string;
  documentType: FinanceDocumentType;
  documentRef: string;
  totalAmount: number;
  paidAmount: number;
  netAmount: number;
  taxAmount: number;
  issueDate: string;
  dueDate: string;
  status: FinanceObligationStatus;
  notes: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface FinanceObligationInput {
  direction: FinanceObligationDirection;
  title: string;
  counterparty: string;
  clientId: string | null;
  projectId: string | null;
  category: string;
  documentType: FinanceDocumentType;
  documentRef: string;
  totalAmount: number;
  issueDate: string;
  dueDate: string;
  notes: string;
}

export interface FinanceObligationPaymentInput {
  amount: number;
  paymentDate: string;
  paymentMethod: FinancePaymentMethod;
  notes: string;
}

export interface FinanceRecurringExpense {
  id: string;
  name: string;
  category: string;
  amount: number;
  dayOfMonth: number;
  paymentMethod: FinancePaymentMethod;
  documentType: FinanceDocumentType;
  counterparty: string;
  active: boolean;
  notes: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface FinanceRecurringExpenseInput {
  name: string;
  category: string;
  amount: number;
  dayOfMonth: number;
  paymentMethod: FinancePaymentMethod;
  documentType: FinanceDocumentType;
  counterparty: string;
  active: boolean;
  notes: string;
}

export interface LaborItem {
  id: string;
  code: string;
  name: string;
  unit: string;
  category: LaborCategory;
  defaultYield: number;
  unitPrice: number;
  notes: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface LaborItemInput {
  name: string;
  unit: string;
  category: LaborCategory;
  defaultYield: number;
  unitPrice: number;
  notes: string;
}

export interface ApuResource {
  id: string;
  category: ApuResourceCategory;
  description: string;
  unit: string;
  quantity: number;
  wastePercent?: number;
  unitPrice: number;
  subtotal: number;
  materialId?: string | null;
  laborItemId?: string | null;
  equipmentItemId?: string | null;
}

export interface ApuResourceInput {
  id?: string;
  category: ApuResourceCategory;
  description: string;
  unit: string;
  quantity: number;
  wastePercent?: number;
  unitPrice: number;
  materialId?: string | null;
  laborItemId?: string | null;
  equipmentItemId?: string | null;
}

export interface Material {
  id: string;
  code: string;
  name: string;
  unit: string;
  defaultYield: number;
  unitPrice: number;
  category: string;
  supplier: string;
  notes: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface MaterialInput {
  name: string;
  unit: string;
  defaultYield: number;
  unitPrice: number;
  category: string;
  supplier: string;
  notes: string;
}

export interface EquipmentItem {
  id: string;
  code: string;
  name: string;
  unit: string;
  defaultYield: number;
  unitPrice: number;
  category: string;
  supplier: string;
  notes: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface EquipmentItemInput {
  name: string;
  unit: string;
  defaultYield: number;
  unitPrice: number;
  category: string;
  supplier: string;
  notes: string;
}

export interface Apu {
  id: string;
  code: string;
  name: string;
  unit: string;
  category: string;
  description: string;
  resources: ApuResource[];
  materialsTotal: number;
  laborTotal: number;
  equipmentTotal: number;
  otherTotal: number;
  unitPrice: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ApuInput {
  code: string;
  name: string;
  unit: string;
  category: string;
  description: string;
  resources: ApuResourceInput[];
}

export interface DocumentAttachment {
  id: string;
  name: string;
  storagePath: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: string;
  uploadedAt: string;
}

export interface Quote {
  id: string;
  quoteNumber: string;
  clientId: string;
  title: string;
  description: string;
  status: QuoteStatus;
  validUntil: string | null;
  currency: 'CLP';
  items: QuoteItem[];
  subtotal: number;
  profitMarginPercent: number;
  profitAmount: number;
  discountPercent: number;
  discountAmount: number;
  netTotal: number;
  taxPercent: number;
  taxAmount: number;
  total: number;
  advancePercent?: number;
  estimatedDuration?: string;
  notes: string;
  createdBy: string;
  approvedBy: string | null;
  convertedProjectId: string | null;
  versionGroupId: string;
  versionNumber: number;
  parentQuoteId: string | null;
  attachments: DocumentAttachment[];
  createdAt: string;
  updatedAt: string;
}

export interface ProjectTask {
  id: string;
  title: string;
  completed: boolean;
  unit?: string;
  plannedQuantity?: number;
  executedQuantity?: number;
  position?: number;
  createdAt: string;
}

export interface ProjectTaskInput {
  title: string;
  unit?: string;
  plannedQuantity?: number;
  executedQuantity?: number;
  position?: number;
  completed?: boolean;
}

export interface UpdateProjectTaskProgressInput {
  executedQuantity: number;
  plannedQuantity?: number;
  unit?: string;
  title?: string;
}

export interface ProjectNote {
  id: string;
  authorId: string;
  authorName: string;
  content: string;
  createdAt: string;
}

export type ProjectEconomyCategory =
  | 'mano_obra'
  | 'materiales'
  | 'maquinarias_herramientas'
  | 'servicios';

export interface ProjectEconomyEstimates {
  mano_obra: number;
  materiales: number;
  maquinarias_herramientas: number;
  servicios: number;
}

export type ProjectAdvanceMethod = 'efectivo' | 'transferencia';

export interface ProjectExpense {
  id: string;
  category: ProjectEconomyCategory;
  description: string;
  amount: number;
  date: string;
  documentRef: string;
  documentType?: 'boleta' | 'factura';
  vendor?: string;
  quantity?: number;
  unit?: string;
  unitPrice?: number;
  discountPercent?: number;
  netAmount?: number;
  taxAmount?: number;
  receiptPath?: string;
  sourceApp?: string;
  createdBy: string;
  createdAt: string;
}

export interface ProjectAdvance {
  id: string;
  amount: number;
  date: string;
  description: string;
  method: ProjectAdvanceMethod;
  bank: string;
  senderName: string;
  operationNumber: string;
  receiptPath: string;
  createdBy: string;
  createdAt: string;
}

export interface ProjectExpenseInput {
  category: ProjectEconomyCategory;
  description: string;
  amount: number;
  date: string;
  documentRef: string;
}

export interface Project {
  id: string;
  projectNumber: string;
  clientId: string;
  quoteId: string | null;
  title: string;
  description: string;
  address: string;
  status: ProjectStatus;
  priority: ProjectPriority;
  startDate: string | null;
  dueDate: string | null;
  budgetAmount: number | null;
  budgetEstimates: ProjectEconomyEstimates;
  expenses: ProjectExpense[];
  advances: ProjectAdvance[];
  progress: number;
  assignedUserIds: string[];
  tasks: ProjectTask[];
  notes: ProjectNote[];
  attachments: DocumentAttachment[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceSnapshot {
  company: CompanySettings;
  profiles: Profile[];
  clients: Client[];
  quotes: Quote[];
  projects: Project[];
  apus: Apu[];
  materials: Material[];
  equipmentItems: EquipmentItem[];
  laborItems: LaborItem[];
  stockItems: StockItem[];
  stockMovements: StockMovement[];
  logisticsPurchases: LogisticsPurchase[];
  financeTransactions: FinanceTransaction[];
  financeObligations: FinanceObligation[];
  financeRecurringExpenses: FinanceRecurringExpense[];
  activeSessions: UserActiveSession[];
}

export type { WorkspaceSyncScope } from './realtimeScopes';

export interface RealtimeNotification {
  type: 'STATE_UPDATED';
  summary: string;
  senderTabId?: string;
  scopes?: import('./realtimeScopes').WorkspaceSyncScope[];
  requiresAuthCheck?: boolean;
  timestamp: string;
}

export interface ClientInput {
  clientType: ClientType;
  name: string;
  company: string;
  rut: string;
  email: string;
  phone: string;
  address: string;
  branchAddress: string;
  contactName: string;
  contactRut: string;
  contactEmail: string;
  contactPhone: string;
  notes: string;
}

export interface QuoteItemInput {
  id?: string;
  description: string;
  quantity: number;
  unitPrice: number;
  apuId?: string | null;
  apuCode?: string | null;
  unit?: string;
  sectionTitle?: string;
}

export interface QuoteInput {
  clientId: string;
  title: string;
  description: string;
  validUntil: string | null;
  items: QuoteItemInput[];
  profitMarginPercent?: number;
  discountPercent: number;
  taxPercent?: number;
  advancePercent?: number;
  estimatedDuration?: string;
  notes: string;
  attachments?: DocumentAttachment[];
}

export interface ProjectInput {
  clientId: string;
  title: string;
  description: string;
  address: string;
  status: ProjectStatus;
  priority: ProjectPriority;
  startDate: string | null;
  dueDate: string | null;
  budgetAmount: number | null;
  budgetEstimates?: Partial<ProjectEconomyEstimates>;
  assignedUserIds: string[];
  tasks?: ProjectTaskInput[];
  attachments?: DocumentAttachment[];
}

export interface ConvertQuoteToProjectInput {
  title: string;
  description: string;
  address: string;
  priority: ProjectPriority;
  startDate: string | null;
  dueDate: string | null;
  assignedUserIds: string[];
  importItemsAsTasks: boolean;
}
