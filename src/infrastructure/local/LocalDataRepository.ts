import type { DataRepository } from '@/application/ports/DataRepository';
import { migrateLegacyClient } from '@/domain/clientHelpers';
import { normalizeAttachments } from '@/domain/documentHelpers';
import { normalizeProjectEstimates } from '@/domain/projectEconomy';
import {
  normalizeQuoteNumberWithVersion,
  parseQuoteNumber,
} from '@/domain/quoteVersioning';
import type {
  AppEnvironment,
  Apu,
  Client,
  CompanySettings,
  EquipmentItem,
  FinanceObligation,
  FinanceRecurringExpense,
  FinanceTransaction,
  LaborItem,
  Material,
  Profile,
  Project,
  Quote,
  RealtimeNotification,
  StockItem,
  StockMovement,
  WorkspaceSnapshot,
} from '@/domain/types';
import { createCleanProductionSnapshot } from './cleanData';
import { createSeedSnapshot } from './seedData';

export class LocalDataRepository implements DataRepository {
  readonly environment: AppEnvironment;
  readonly mode = 'local' as const;
  private readonly storageKey: string;
  private readonly sessionUserKey: string;
  private readonly channelName: string;
  private readonly tabId = `tab-${Math.random().toString(36).slice(2, 10)}`;
  private readonly channel: BroadcastChannel | null;
  private listeners = new Set<(event: RealtimeNotification) => void>();

  constructor(environment: AppEnvironment = 'production') {
    this.environment = environment;
    this.storageKey =
      environment === 'demo' ? 'workdesk_demo_state_v1' : 'workdesk_prod_state_v1';
    this.sessionUserKey =
      environment === 'demo' ? 'workdesk_demo_session_v1' : 'workdesk_prod_session_v1';
    this.channelName =
      environment === 'demo' ? 'workdesk_demo_realtime_v1' : 'workdesk_prod_realtime_v1';

    this.channel =
      typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(this.channelName) : null;

    if (this.channel) {
      this.channel.onmessage = (msg: MessageEvent<RealtimeNotification>) => {
        if (msg.data?.senderTabId === this.tabId) return;
        this.notifyListeners(msg.data);
      };
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (event: StorageEvent) => {
        if (event.key === this.storageKey) {
          this.notifyListeners({
            type: 'STATE_UPDATED',
            summary: 'Datos actualizados desde otra ventana',
            timestamp: new Date().toISOString(),
          });
        }
      });
    }
  }

  private createInitialSnapshot(): WorkspaceSnapshot {
    return this.environment === 'demo'
      ? createSeedSnapshot()
      : createCleanProductionSnapshot();
  }

  private readSnapshot(): WorkspaceSnapshot {
    const raw = localStorage.getItem(this.storageKey);
    if (!raw) {
      const initial = this.createInitialSnapshot();
      localStorage.setItem(this.storageKey, JSON.stringify(initial));
      return initial;
    }
    try {
      const parsed = JSON.parse(raw) as WorkspaceSnapshot;
      return {
        ...parsed,
        clients: (parsed.clients ?? []).map((c) => migrateLegacyClient(c)),
        quotes: (parsed.quotes ?? []).map((q) => {
          const parsedNum = parseQuoteNumber(q.quoteNumber);
          const versionNumber = q.versionNumber >= 1 ? q.versionNumber : parsedNum.version;
          return {
            ...q,
            quoteNumber: normalizeQuoteNumberWithVersion(q.quoteNumber, versionNumber),
            profitMarginPercent: q.profitMarginPercent ?? 0,
            profitAmount: q.profitAmount ?? 0,
            versionGroupId: q.versionGroupId || q.id,
            versionNumber,
            parentQuoteId: q.parentQuoteId ?? null,
            attachments: normalizeAttachments(q.attachments),
          };
        }),
        projects: (parsed.projects ?? []).map((p) => ({
          ...p,
          budgetEstimates: normalizeProjectEstimates(p.budgetEstimates),
          expenses: Array.isArray(p.expenses) ? p.expenses : [],
          advances: Array.isArray(p.advances) ? p.advances : [],
          attachments: normalizeAttachments(p.attachments),
        })),
        apus: Array.isArray(parsed.apus)
          ? parsed.apus
          : this.environment === 'demo'
            ? createSeedSnapshot().apus
            : [],
        materials: (Array.isArray(parsed.materials)
          ? parsed.materials
          : this.environment === 'demo'
            ? createSeedSnapshot().materials
            : []
        ).map((m) => ({
          ...m,
          defaultYield:
            typeof m.defaultYield === 'number' && Number.isFinite(m.defaultYield)
              ? m.defaultYield
              : 1,
        })),
        equipmentItems: (Array.isArray(parsed.equipmentItems)
          ? parsed.equipmentItems
          : this.environment === 'demo'
            ? createSeedSnapshot().equipmentItems
            : []
        ).map((item) => ({
          ...item,
          defaultYield:
            typeof item.defaultYield === 'number' && Number.isFinite(item.defaultYield)
              ? item.defaultYield
              : 1,
        })),
        laborItems: Array.isArray(parsed.laborItems)
          ? parsed.laborItems.map((item) => ({
              ...item,
              category: item.category === 'servicios' ? 'servicios' : 'mano_obra',
              defaultYield:
                typeof item.defaultYield === 'number' && Number.isFinite(item.defaultYield)
                  ? item.defaultYield
                  : 1,
              unitPrice: Number.isFinite(item.unitPrice) ? item.unitPrice : 0,
            }))
          : this.environment === 'demo'
            ? createSeedSnapshot().laborItems
            : [],
        stockItems: Array.isArray(parsed.stockItems)
          ? parsed.stockItems.map((item) => ({
              ...item,
              category:
                item.category === 'epp' || item.category === 'herramientas'
                  ? item.category
                  : 'materiales',
              quantity: Number.isFinite(item.quantity) ? Math.max(0, item.quantity) : 0,
              minStock: Number.isFinite(item.minStock) ? Math.max(0, item.minStock) : 0,
            }))
          : this.environment === 'demo'
            ? createSeedSnapshot().stockItems
            : [],
        stockMovements: Array.isArray(parsed.stockMovements)
          ? parsed.stockMovements
          : this.environment === 'demo'
            ? createSeedSnapshot().stockMovements
            : [],
        logisticsPurchases: Array.isArray(parsed.logisticsPurchases)
          ? parsed.logisticsPurchases
          : this.environment === 'demo'
            ? createSeedSnapshot().logisticsPurchases
            : [],
        financeTransactions: Array.isArray(parsed.financeTransactions)
          ? parsed.financeTransactions
          : this.environment === 'demo'
            ? createSeedSnapshot().financeTransactions
            : [],
        financeObligations: Array.isArray(parsed.financeObligations)
          ? parsed.financeObligations
          : this.environment === 'demo'
            ? createSeedSnapshot().financeObligations
            : [],
        financeRecurringExpenses: Array.isArray(parsed.financeRecurringExpenses)
          ? parsed.financeRecurringExpenses
          : this.environment === 'demo'
            ? createSeedSnapshot().financeRecurringExpenses
            : [],
        activeSessions: Array.isArray(parsed.activeSessions) ? parsed.activeSessions : [],
      };
    } catch {
      const initial = this.createInitialSnapshot();
      localStorage.setItem(this.storageKey, JSON.stringify(initial));
      return initial;
    }
  }

  private writeSnapshot(snapshot: WorkspaceSnapshot, summary: string): void {
    localStorage.setItem(this.storageKey, JSON.stringify(snapshot));
    const event: RealtimeNotification = {
      type: 'STATE_UPDATED',
      summary,
      senderTabId: this.tabId,
      timestamp: new Date().toISOString(),
    };
    this.channel?.postMessage(event);
    this.notifyListeners(event);
  }

  private notifyListeners(event: RealtimeNotification): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  async getSnapshot(): Promise<WorkspaceSnapshot> {
    return this.readSnapshot();
  }

  async getCurrentUser(): Promise<Profile | null> {
    const snapshot = this.readSnapshot();
    const sessionUserId = sessionStorage.getItem(this.sessionUserKey);
    if (sessionUserId) {
      const found = snapshot.profiles.find((p) => p.id === sessionUserId && p.active);
      if (found) return found;
    }
    const defaultUser =
      snapshot.profiles.find((p) => p.role === 'admin' && p.active) ?? snapshot.profiles[0] ?? null;
    if (defaultUser) {
      sessionStorage.setItem(this.sessionUserKey, defaultUser.id);
    }
    return defaultUser;
  }

  async signIn(email: string, _password: string): Promise<Profile> {
    const snapshot = this.readSnapshot();
    const found = snapshot.profiles.find(
      (p) => p.email.toLowerCase() === email.trim().toLowerCase() && p.active,
    );
    if (!found) {
      throw new Error('Usuario no encontrado o inactivo.');
    }
    sessionStorage.setItem(this.sessionUserKey, found.id);
    return found;
  }

  async signOut(): Promise<void> {
    sessionStorage.removeItem(this.sessionUserKey);
  }

  async switchDemoUser(userId: string): Promise<Profile> {
    const snapshot = this.readSnapshot();
    const found = snapshot.profiles.find((p) => p.id === userId && p.active);
    if (!found) {
      throw new Error('La cuenta seleccionada no está activa.');
    }
    sessionStorage.setItem(this.sessionUserKey, found.id);
    return found;
  }

  async resetDemoData(): Promise<WorkspaceSnapshot> {
    if (this.environment !== 'demo') {
      throw new Error('El reinicio de datos demo solo está permitido en el entorno de prueba.');
    }
    const seed = createSeedSnapshot();
    this.writeSnapshot(seed, 'Datos de demostración restablecidos');
    return seed;
  }

  async saveClient(client: Client, summary = 'Cliente guardado'): Promise<Client> {
    const snapshot = this.readSnapshot();
    const idx = snapshot.clients.findIndex((c) => c.id === client.id);
    const clients =
      idx >= 0
        ? snapshot.clients.map((c) => (c.id === client.id ? client : c))
        : [client, ...snapshot.clients];

    this.writeSnapshot({ ...snapshot, clients }, summary);
    return client;
  }

  async deleteClient(clientId: string, summary = 'Cliente eliminado'): Promise<void> {
    const snapshot = this.readSnapshot();
    const clients = snapshot.clients.filter((c) => c.id !== clientId);
    this.writeSnapshot({ ...snapshot, clients }, summary);
  }

  async saveQuote(quote: Quote, summary = 'Presupuesto guardado'): Promise<Quote> {
    const snapshot = this.readSnapshot();
    const idx = snapshot.quotes.findIndex((q) => q.id === quote.id);
    const quotes =
      idx >= 0
        ? snapshot.quotes.map((q) => (q.id === quote.id ? quote : q))
        : [quote, ...snapshot.quotes];

    this.writeSnapshot({ ...snapshot, quotes }, summary);
    return quote;
  }

  async deleteQuote(quoteId: string, summary = 'Presupuesto eliminado'): Promise<void> {
    const snapshot = this.readSnapshot();
    const quotes = snapshot.quotes.filter((q) => q.id !== quoteId);
    this.writeSnapshot({ ...snapshot, quotes }, summary);
  }

  async saveProject(project: Project, summary = 'Proyecto guardado'): Promise<Project> {
    const snapshot = this.readSnapshot();
    const idx = snapshot.projects.findIndex((p) => p.id === project.id);
    const projects =
      idx >= 0
        ? snapshot.projects.map((p) => (p.id === project.id ? project : p))
        : [project, ...snapshot.projects];

    this.writeSnapshot({ ...snapshot, projects }, summary);
    return project;
  }

  async deleteProject(projectId: string, summary = 'Proyecto eliminado'): Promise<void> {
    const snapshot = this.readSnapshot();
    const projects = snapshot.projects.filter((p) => p.id !== projectId);
    this.writeSnapshot({ ...snapshot, projects }, summary);
  }

  async saveApu(apu: Apu, summary = 'APU guardado'): Promise<Apu> {
    const snapshot = this.readSnapshot();
    const currentApus = snapshot.apus ?? [];
    const idx = currentApus.findIndex((a) => a.id === apu.id);
    const apus =
      idx >= 0 ? currentApus.map((a) => (a.id === apu.id ? apu : a)) : [apu, ...currentApus];
    this.writeSnapshot({ ...snapshot, apus }, summary);
    return apu;
  }

  async deleteApu(apuId: string, summary = 'APU eliminado'): Promise<void> {
    const snapshot = this.readSnapshot();
    const apus = (snapshot.apus ?? []).filter((a) => a.id !== apuId);
    this.writeSnapshot({ ...snapshot, apus }, summary);
  }

  async saveMaterial(material: Material, summary = 'Material guardado'): Promise<Material> {
    const snapshot = this.readSnapshot();
    const currentMaterials = snapshot.materials ?? [];
    const idx = currentMaterials.findIndex((m) => m.id === material.id);
    const materials =
      idx >= 0
        ? currentMaterials.map((m) => (m.id === material.id ? material : m))
        : [material, ...currentMaterials];
    this.writeSnapshot({ ...snapshot, materials }, summary);
    return material;
  }

  async saveMaterialsBatch(
    materials: Material[],
    summary = 'Materiales importados',
  ): Promise<Material[]> {
    if (materials.length === 0) return [];
    const snapshot = this.readSnapshot();
    const map = new Map((snapshot.materials ?? []).map((m) => [m.id, m]));
    for (const item of materials) {
      map.set(item.id, item);
    }
    this.writeSnapshot({ ...snapshot, materials: Array.from(map.values()) }, summary);
    return materials;
  }

  async deleteMaterial(materialId: string, summary = 'Material eliminado'): Promise<void> {
    const snapshot = this.readSnapshot();
    const materials = (snapshot.materials ?? []).filter((m) => m.id !== materialId);
    this.writeSnapshot({ ...snapshot, materials }, summary);
  }

  async saveEquipmentItem(
    item: EquipmentItem,
    summary = 'Equipo guardado',
  ): Promise<EquipmentItem> {
    const snapshot = this.readSnapshot();
    const currentItems = snapshot.equipmentItems ?? [];
    const idx = currentItems.findIndex((entry) => entry.id === item.id);
    const equipmentItems =
      idx >= 0
        ? currentItems.map((entry) => (entry.id === item.id ? item : entry))
        : [item, ...currentItems];
    this.writeSnapshot({ ...snapshot, equipmentItems }, summary);
    return item;
  }

  async saveEquipmentItemsBatch(
    items: EquipmentItem[],
    summary = 'Equipos importados',
  ): Promise<EquipmentItem[]> {
    if (items.length === 0) return [];
    const snapshot = this.readSnapshot();
    const map = new Map((snapshot.equipmentItems ?? []).map((entry) => [entry.id, entry]));
    for (const item of items) {
      map.set(item.id, item);
    }
    this.writeSnapshot({ ...snapshot, equipmentItems: Array.from(map.values()) }, summary);
    return items;
  }

  async deleteEquipmentItem(
    equipmentItemId: string,
    summary = 'Equipo eliminado',
  ): Promise<void> {
    const snapshot = this.readSnapshot();
    const equipmentItems = (snapshot.equipmentItems ?? []).filter(
      (entry) => entry.id !== equipmentItemId,
    );
    this.writeSnapshot({ ...snapshot, equipmentItems }, summary);
  }

  async saveLaborItem(item: LaborItem, summary = 'Mano de obra guardada'): Promise<LaborItem> {
    const snapshot = this.readSnapshot();
    const currentItems = snapshot.laborItems ?? [];
    const idx = currentItems.findIndex((entry) => entry.id === item.id);
    const laborItems =
      idx >= 0
        ? currentItems.map((entry) => (entry.id === item.id ? item : entry))
        : [item, ...currentItems];
    this.writeSnapshot({ ...snapshot, laborItems }, summary);
    return item;
  }

  async saveLaborItemsBatch(
    items: LaborItem[],
    summary = 'Mano de obra importada',
  ): Promise<LaborItem[]> {
    if (items.length === 0) return [];
    const snapshot = this.readSnapshot();
    const map = new Map((snapshot.laborItems ?? []).map((entry) => [entry.id, entry]));
    for (const item of items) {
      map.set(item.id, item);
    }
    this.writeSnapshot({ ...snapshot, laborItems: Array.from(map.values()) }, summary);
    return items;
  }

  async deleteLaborItem(laborItemId: string, summary = 'Registro eliminado'): Promise<void> {
    const snapshot = this.readSnapshot();
    const laborItems = (snapshot.laborItems ?? []).filter((entry) => entry.id !== laborItemId);
    this.writeSnapshot({ ...snapshot, laborItems }, summary);
  }

  async saveStockItem(item: StockItem, summary = 'Stock guardado'): Promise<StockItem> {
    const snapshot = this.readSnapshot();
    const currentItems = snapshot.stockItems ?? [];
    const idx = currentItems.findIndex((entry) => entry.id === item.id);
    const stockItems =
      idx >= 0
        ? currentItems.map((entry) => (entry.id === item.id ? item : entry))
        : [item, ...currentItems];
    this.writeSnapshot({ ...snapshot, stockItems }, summary);
    return item;
  }

  async deleteStockItem(stockItemId: string, summary = 'Ítem eliminado del stock'): Promise<void> {
    const snapshot = this.readSnapshot();
    const stockItems = (snapshot.stockItems ?? []).filter((entry) => entry.id !== stockItemId);
    this.writeSnapshot({ ...snapshot, stockItems }, summary);
  }

  async recordStockMovement(
    movement: StockMovement,
    updatedItem: StockItem,
    summary = 'Movimiento de stock registrado',
  ): Promise<StockMovement> {
    const snapshot = this.readSnapshot();
    const stockItems = (snapshot.stockItems ?? []).map((entry) =>
      entry.id === updatedItem.id ? updatedItem : entry,
    );
    const stockMovements = [movement, ...(snapshot.stockMovements ?? [])];
    this.writeSnapshot({ ...snapshot, stockItems, stockMovements }, summary);
    return movement;
  }

  async deleteStockMovement(
    movementId: string,
    revertedItem: StockItem,
    summary = 'Movimiento anulado',
  ): Promise<void> {
    const snapshot = this.readSnapshot();
    const stockItems = (snapshot.stockItems ?? []).map((entry) =>
      entry.id === revertedItem.id ? revertedItem : entry,
    );
    const stockMovements = (snapshot.stockMovements ?? []).filter(
      (entry) => entry.id !== movementId,
    );
    this.writeSnapshot({ ...snapshot, stockItems, stockMovements }, summary);
  }

  async saveFinanceTransaction(
    tx: FinanceTransaction,
    summary = 'Movimiento financiero guardado',
  ): Promise<FinanceTransaction> {
    const snapshot = this.readSnapshot();
    const list = snapshot.financeTransactions ?? [];
    const idx = list.findIndex((item) => item.id === tx.id);
    const financeTransactions =
      idx >= 0 ? list.map((item) => (item.id === tx.id ? tx : item)) : [tx, ...list];
    this.writeSnapshot({ ...snapshot, financeTransactions }, summary);
    return tx;
  }

  async deleteFinanceTransaction(
    txId: string,
    summary = 'Movimiento financiero eliminado',
  ): Promise<void> {
    const snapshot = this.readSnapshot();
    const financeTransactions = (snapshot.financeTransactions ?? []).filter(
      (item) => item.id !== txId,
    );
    this.writeSnapshot({ ...snapshot, financeTransactions }, summary);
  }

  async saveFinanceObligation(
    obligation: FinanceObligation,
    summary = 'Registro de cobro/pago guardado',
  ): Promise<FinanceObligation> {
    const snapshot = this.readSnapshot();
    const list = snapshot.financeObligations ?? [];
    const idx = list.findIndex((item) => item.id === obligation.id);
    const financeObligations =
      idx >= 0
        ? list.map((item) => (item.id === obligation.id ? obligation : item))
        : [obligation, ...list];
    this.writeSnapshot({ ...snapshot, financeObligations }, summary);
    return obligation;
  }

  async deleteFinanceObligation(
    obligationId: string,
    summary = 'Registro eliminado',
  ): Promise<void> {
    const snapshot = this.readSnapshot();
    const financeObligations = (snapshot.financeObligations ?? []).filter(
      (item) => item.id !== obligationId,
    );
    this.writeSnapshot({ ...snapshot, financeObligations }, summary);
  }

  async saveFinanceRecurringExpense(
    item: FinanceRecurringExpense,
    summary = 'Gasto fijo guardado',
  ): Promise<FinanceRecurringExpense> {
    const snapshot = this.readSnapshot();
    const list = snapshot.financeRecurringExpenses ?? [];
    const idx = list.findIndex((entry) => entry.id === item.id);
    const financeRecurringExpenses =
      idx >= 0 ? list.map((entry) => (entry.id === item.id ? item : entry)) : [item, ...list];
    this.writeSnapshot({ ...snapshot, financeRecurringExpenses }, summary);
    return item;
  }

  async deleteFinanceRecurringExpense(
    itemId: string,
    summary = 'Gasto fijo eliminado',
  ): Promise<void> {
    const snapshot = this.readSnapshot();
    const financeRecurringExpenses = (snapshot.financeRecurringExpenses ?? []).filter(
      (entry) => entry.id !== itemId,
    );
    this.writeSnapshot({ ...snapshot, financeRecurringExpenses }, summary);
  }

  async createProfile(profile: Profile, summary = 'Nuevo usuario agregado'): Promise<Profile> {
    const snapshot = this.readSnapshot();
    const exists = snapshot.profiles.some(
      (p) => p.email.toLowerCase() === profile.email.toLowerCase(),
    );
    if (exists) {
      throw new Error('Ya existe un usuario con ese correo electrónico.');
    }
    const profiles = [...snapshot.profiles, profile];
    this.writeSnapshot({ ...snapshot, profiles }, summary);
    return profile;
  }

  async updateProfile(profile: Profile, summary = 'Perfil actualizado'): Promise<Profile> {
    const snapshot = this.readSnapshot();
    const profiles = snapshot.profiles.map((p) => (p.id === profile.id ? profile : p));
    this.writeSnapshot({ ...snapshot, profiles }, summary);
    return profile;
  }

  async saveCompanySettings(
    settings: CompanySettings,
    summary = 'Datos de empresa actualizados',
  ): Promise<CompanySettings> {
    const snapshot = this.readSnapshot();
    this.writeSnapshot({ ...snapshot, company: settings }, summary);
    return settings;
  }

  subscribe(listener: (event: RealtimeNotification) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
