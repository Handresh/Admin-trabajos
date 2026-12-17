import type { DataRepository } from '@/application/ports/DataRepository';
import type {
  Client,
  CompanySettings,
  Profile,
  Project,
  Quote,
  RealtimeNotification,
  WorkspaceSnapshot,
} from '@/domain/types';
import { createSeedSnapshot } from './seedData';

const STORAGE_KEY = 'workdesk_state_v1';
const SESSION_USER_KEY = 'workdesk_session_user_v1';
const CHANNEL_NAME = 'workdesk_realtime_v1';

export class LocalDataRepository implements DataRepository {
  readonly mode = 'local' as const;
  private readonly tabId = `tab-${Math.random().toString(36).slice(2, 10)}`;
  private readonly channel: BroadcastChannel | null;
  private listeners = new Set<(event: RealtimeNotification) => void>();

  constructor() {
    this.channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL_NAME) : null;

    if (this.channel) {
      this.channel.onmessage = (msg: MessageEvent<RealtimeNotification>) => {
        if (msg.data?.senderTabId === this.tabId) return;
        this.notifyListeners(msg.data);
      };
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (event: StorageEvent) => {
        if (event.key === STORAGE_KEY) {
          this.notifyListeners({
            type: 'STATE_UPDATED',
            summary: 'Datos actualizados desde otra ventana',
            timestamp: new Date().toISOString(),
          });
        }
      });
    }
  }

  private readSnapshot(): WorkspaceSnapshot {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = createSeedSnapshot();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    try {
      return JSON.parse(raw) as WorkspaceSnapshot;
    } catch {
      const seed = createSeedSnapshot();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
  }

  private writeSnapshot(snapshot: WorkspaceSnapshot, summary: string): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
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
    const sessionUserId = sessionStorage.getItem(SESSION_USER_KEY);
    if (sessionUserId) {
      const found = snapshot.profiles.find((p) => p.id === sessionUserId && p.active);
      if (found) return found;
    }
    const defaultUser =
      snapshot.profiles.find((p) => p.role === 'admin' && p.active) ?? snapshot.profiles[0] ?? null;
    if (defaultUser) {
      sessionStorage.setItem(SESSION_USER_KEY, defaultUser.id);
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
    sessionStorage.setItem(SESSION_USER_KEY, found.id);
    return found;
  }

  async signOut(): Promise<void> {
    sessionStorage.removeItem(SESSION_USER_KEY);
  }

  async switchDemoUser(userId: string): Promise<Profile> {
    const snapshot = this.readSnapshot();
    const found = snapshot.profiles.find((p) => p.id === userId && p.active);
    if (!found) {
      throw new Error('La cuenta seleccionada no está activa.');
    }
    sessionStorage.setItem(SESSION_USER_KEY, found.id);
    return found;
  }

  async resetDemoData(): Promise<WorkspaceSnapshot> {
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
