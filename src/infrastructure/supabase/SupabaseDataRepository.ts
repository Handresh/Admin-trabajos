import type { RealtimeChannel } from '@supabase/supabase-js';
import type { DataRepository } from '@/application/ports/DataRepository';
import { normalizeAttachments } from '@/domain/documentHelpers';
import {
  calculateQuoteTotals,
  getTaskExecutedQuantity,
  getTaskPlannedQuantity,
  getTaskUnit,
} from '@/domain/quoteCalculator';
import { removeDocumentFiles } from './documentStorage';
import { removeReceiptFiles } from './receiptStorage';
import {
  normalizeQuoteNumberWithVersion,
  parseQuoteNumber,
} from '@/domain/quoteVersioning';
import {
  doesTableChangeRequireAuthCheck,
  tablesToWorkspaceScopes,
} from '@/domain/realtimeScopes';
import {
  formatActiveSessionConflictMessage,
  getCurrentDeviceLabel,
  isSessionInactiveExpired,
  SESSION_EXPIRED_MESSAGE,
  SESSION_REVOKED_MESSAGE,
  SESSION_TOUCH_INTERVAL_MS,
} from '@/domain/sessionHelpers';
import type {
  AppEnvironment,
  Apu,
  ApuResource,
  ApuResourceCategory,
  Client,
  CompanySettings,
  EquipmentItem,
  FinanceDocumentType,
  FinanceObligation,
  FinanceObligationDirection,
  FinanceObligationStatus,
  FinancePaymentMethod,
  FinanceRecurringExpense,
  FinanceTransaction,
  FinanceTransactionType,
  LaborItem,
  LogisticsPurchase,
  Material,
  Profile,
  Project,
  ProjectAdvance,
  ProjectAdvanceMethod,
  ProjectEconomyCategory,
  ProjectExpense,
  ProjectNote,
  ProjectStatus,
  ProjectTask,
  Quote,
  QuoteItem,
  RealtimeNotification,
  SessionAppName,
  StockCategory,
  StockItem,
  StockMovement,
  StockMovementType,
  UserActiveSession,
  WorkspaceSnapshot,
  WorkspaceSyncScope,
} from '@/domain/types';
import { getSupabaseClient } from './client';

function createSessionToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ses-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export class SupabaseDataRepository implements DataRepository {
  readonly environment: AppEnvironment;
  readonly mode = 'supabase' as const;
  private readonly appName: SessionAppName = 'workdesk';
  private readonly deviceIdKey: string;
  private readonly sessionTokenKey: string;
  private readonly lastActivityKey: string;
  private readonly authNoticeKey: string;
  private pendingAuthNotice: string | null = null;
  private lastLocalWriteAtMs = 0;
  private lastServerTouchAtMs = 0;
  private lastServerCheckAtMs = 0;
  private cachedProfile: Profile | null = null;
  private cachedSnapshot: WorkspaceSnapshot | null = null;

  constructor(environment: AppEnvironment = 'production') {
    this.environment = environment;
    this.deviceIdKey = `workdesk_${environment}_device_id_v1`;
    this.sessionTokenKey = `workdesk_${environment}_session_token_v1`;
    this.lastActivityKey = `workdesk_${environment}_last_activity_v1`;
    this.authNoticeKey = `workdesk_${environment}_auth_notice_v1`;
  }

  private get client() {
    return getSupabaseClient();
  }

  private getOrCreateDeviceId(): string {
    if (typeof localStorage === 'undefined') {
      return createSessionToken();
    }
    let existing = localStorage.getItem(this.deviceIdKey);
    if (!existing) {
      existing = createSessionToken();
      localStorage.setItem(this.deviceIdKey, existing);
    }
    return existing;
  }

  private getStoredSessionToken(): string | null {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(this.sessionTokenKey);
  }

  private setStoredSessionToken(token: string): void {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(this.sessionTokenKey, token);
  }

  private clearStoredSessionToken(): void {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(this.sessionTokenKey);
  }

  private getStoredLastActivityAt(): number | null {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(this.lastActivityKey);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }

  private setStoredLastActivityAt(ts: number): void {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(this.lastActivityKey, String(ts));
  }

  private clearStoredLastActivityAt(): void {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(this.lastActivityKey);
  }

  private resolveInvalidSessionMessage(result: {
    reason?: string;
    device_label?: string;
  }): string {
    return result.reason === 'expired'
      ? SESSION_EXPIRED_MESSAGE
      : result.reason === 'replaced'
        ? formatActiveSessionConflictMessage(this.appName, result.device_label)
        : SESSION_REVOKED_MESSAGE;
  }

  private async invalidateLocalSession(notice: string): Promise<void> {
    this.clearStoredSessionToken();
    this.clearStoredLastActivityAt();
    this.cachedProfile = null;
    this.cachedSnapshot = null;
    await this.client.auth.signOut({ scope: 'local' });
    this.setAuthNotice(notice);
  }

  recordUserActivity(onSessionInvalid?: () => void): void {
    const token = this.getStoredSessionToken();
    if (!token) return;
    const now = Date.now();
    if (now - this.lastLocalWriteAtMs >= 30_000) {
      this.setStoredLastActivityAt(now);
      this.lastLocalWriteAtMs = now;
    }
    if (now - this.lastServerTouchAtMs >= SESSION_TOUCH_INTERVAL_MS) {
      this.lastServerTouchAtMs = now;
      void (async () => {
        try {
          const { data, error } = await this.client.rpc('verify_active_session', {
            p_app_name: this.appName,
            p_device_id: this.getOrCreateDeviceId(),
            p_session_token: token,
            p_touch: true,
          });
          if (error) return;
          if (this.getStoredSessionToken() !== token) return;
          const result = data as {
            valid?: boolean;
            reason?: string;
            device_label?: string;
          } | null;
          if (result && result.valid === false) {
            await this.invalidateLocalSession(this.resolveInvalidSessionMessage(result));
            onSessionInvalid?.();
            return;
          }
          if (result?.valid === true) {
            this.lastServerCheckAtMs = Date.now();
          }
        } catch {
          // Ignorar error de red temporal; el siguiente chequeo periódico reintentará
        }
      })();
    }
  }

  async checkSessionInactivity(): Promise<boolean> {
    const token = this.getStoredSessionToken();
    if (!token) return true;

    const deviceId = this.getOrCreateDeviceId();
    const lastActivity = this.getStoredLastActivityAt();
    if (isSessionInactiveExpired(lastActivity)) {
      try {
        await this.client.rpc('release_active_session', {
          p_app_name: this.appName,
          p_device_id: deviceId,
        });
      } catch {
        // Ignorar errores de red al expirar localmente
      }
      await this.invalidateLocalSession(SESSION_EXPIRED_MESSAGE);
      return false;
    }

    const now = Date.now();
    if (now - this.lastServerCheckAtMs < SESSION_TOUCH_INTERVAL_MS) {
      return true;
    }

    const verifyRes = await this.client.rpc('verify_active_session', {
      p_app_name: this.appName,
      p_device_id: deviceId,
      p_session_token: token,
      p_touch: false,
    });
    if (verifyRes.error) {
      return true;
    }
    const result = verifyRes.data as {
      valid?: boolean;
      reason?: string;
      device_label?: string;
    } | null;
    if (result && result.valid === false) {
      if (this.getStoredSessionToken() !== token) return false;
      await this.invalidateLocalSession(this.resolveInvalidSessionMessage(result));
      return false;
    }
    this.lastServerCheckAtMs = Date.now();
    return true;
  }

  private setAuthNotice(message: string | null): void {
    this.pendingAuthNotice = message;
    if (typeof sessionStorage === 'undefined') return;
    if (message) {
      sessionStorage.setItem(this.authNoticeKey, message);
    } else {
      sessionStorage.removeItem(this.authNoticeKey);
    }
  }

  consumeAuthNotice(): string | null {
    const notice =
      this.pendingAuthNotice ??
      (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(this.authNoticeKey) : null);
    this.setAuthNotice(null);
    return notice;
  }

  private async fetchProfileById(userId: string): Promise<Profile | null> {
    const { data, error } = await this.client
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();

    if (error || !data) return null;
    return mapProfile(data);
  }

  private async resolveIsAdmin(): Promise<boolean> {
    const user = this.cachedProfile ?? (await this.getCurrentUser());
    return Boolean(user && user.role === 'admin' && user.active);
  }

  async getCurrentUser(): Promise<Profile | null> {
    const {
      data: { session },
    } = await this.client.auth.getSession();
    const userId = session?.user?.id;
    if (!userId) {
      this.cachedProfile = null;
      this.cachedSnapshot = null;
      return null;
    }

    const deviceId = this.getOrCreateDeviceId();
    const storedToken = this.getStoredSessionToken();

    if (storedToken) {
      const storedLastActivity = this.getStoredLastActivityAt();
      if (isSessionInactiveExpired(storedLastActivity)) {
        try {
          await this.client.rpc('release_active_session', {
            p_app_name: this.appName,
            p_device_id: deviceId,
          });
        } catch {
          // Ignorar error de red al liberar sesión expirada
        }
        this.clearStoredSessionToken();
        this.clearStoredLastActivityAt();
        this.cachedProfile = null;
        this.cachedSnapshot = null;
        await this.client.auth.signOut({ scope: 'local' });
        this.setAuthNotice(SESSION_EXPIRED_MESSAGE);
        return null;
      }

      const shouldTouch =
        storedLastActivity === null ||
        Date.now() - storedLastActivity < SESSION_TOUCH_INTERVAL_MS * 2;

      const [profile, verifyRes] = await Promise.all([
        this.fetchProfileById(userId),
        this.client.rpc('verify_active_session', {
          p_app_name: this.appName,
          p_device_id: deviceId,
          p_session_token: storedToken,
          p_touch: shouldTouch,
        }),
      ]);

      if (!profile) {
        this.cachedProfile = null;
        this.cachedSnapshot = null;
        return null;
      }

      if (!profile.active) {
        try {
          await this.client.rpc('release_active_session', {
            p_app_name: this.appName,
            p_device_id: deviceId,
          });
        } catch {
          // Ignorar error de red al liberar sesión de cuenta desactivada
        }
        this.clearStoredSessionToken();
        this.clearStoredLastActivityAt();
        this.cachedProfile = null;
        this.cachedSnapshot = null;
        await this.client.auth.signOut({ scope: 'local' });
        this.setAuthNotice('Tu cuenta se encuentra desactivada.');
        return null;
      }

      if (verifyRes.error) {
        // No cerrar sesión ante cortes temporales de red
        this.cachedProfile = profile;
        return profile;
      }

      const result = verifyRes.data as {
        valid?: boolean;
        reason?: string;
        device_label?: string;
      } | null;
      if (result && result.valid === false) {
        this.clearStoredSessionToken();
        this.clearStoredLastActivityAt();
        this.cachedProfile = null;
        this.cachedSnapshot = null;
        await this.client.auth.signOut({ scope: 'local' });
        this.setAuthNotice(
          result.reason === 'expired'
            ? SESSION_EXPIRED_MESSAGE
            : result.reason === 'replaced'
              ? formatActiveSessionConflictMessage(this.appName, result.device_label)
              : SESSION_REVOKED_MESSAGE,
        );
        return null;
      }

      const now = Date.now();
      this.lastServerCheckAtMs = now;
      if (storedLastActivity === null) {
        this.setStoredLastActivityAt(now);
        this.lastLocalWriteAtMs = now;
      }
      if (shouldTouch) {
        this.lastServerTouchAtMs = now;
      }

      this.cachedProfile = profile;
      return profile;
    }

    const profile = await this.fetchProfileById(userId);
    if (!profile) {
      this.cachedProfile = null;
      this.cachedSnapshot = null;
      return null;
    }

    if (!profile.active) {
      try {
        await this.client.rpc('release_active_session', {
          p_app_name: this.appName,
          p_device_id: deviceId,
        });
      } catch {
        // Ignorar error de red al liberar sesión de cuenta desactivada
      }
      this.clearStoredSessionToken();
      this.cachedProfile = null;
      this.cachedSnapshot = null;
      await this.client.auth.signOut({ scope: 'local' });
      this.setAuthNotice('Tu cuenta se encuentra desactivada.');
      return null;
    }

    // Sesión previa al despliegue del control de sesión única
    const newToken = createSessionToken();
    const { data, error } = await this.client.rpc('claim_active_session', {
      p_app_name: this.appName,
      p_device_id: deviceId,
      p_session_token: newToken,
      p_device_label: getCurrentDeviceLabel(),
    });
    if (error) {
      this.cachedProfile = profile;
      return profile;
    }
    const result = data as { allowed?: boolean; device_label?: string } | null;
    if (result && result.allowed === false) {
      this.cachedProfile = null;
      this.cachedSnapshot = null;
      await this.client.auth.signOut({ scope: 'local' });
      this.setAuthNotice(
        formatActiveSessionConflictMessage(this.appName, result.device_label),
      );
      return null;
    }
    if (result && result.allowed === true) {
      const now = Date.now();
      this.setStoredSessionToken(newToken);
      this.setStoredLastActivityAt(now);
      this.lastLocalWriteAtMs = now;
      this.lastServerTouchAtMs = now;
      this.lastServerCheckAtMs = now;
    }

    this.cachedProfile = profile;
    return profile;
  }

  async signIn(email: string, password: string): Promise<Profile> {
    this.cachedSnapshot = null;
    const cleanEmail = email.trim().toLowerCase();
    const { data, error } = await this.client.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });
    if (error) {
      throw new Error(error.message);
    }
    const userId = data.user?.id;
    const profile = userId ? await this.fetchProfileById(userId) : null;
    if (!profile) {
      await this.client.auth.signOut({ scope: 'local' });
      throw new Error('Tu perfil aún no está habilitado.');
    }
    if (!profile.active) {
      await this.client.auth.signOut({ scope: 'local' });
      throw new Error('Tu cuenta se encuentra desactivada.');
    }

    const deviceId = this.getOrCreateDeviceId();
    const sessionToken = createSessionToken();
    const { data: claimData, error: claimError } = await this.client.rpc('claim_active_session', {
      p_app_name: this.appName,
      p_device_id: deviceId,
      p_session_token: sessionToken,
      p_device_label: getCurrentDeviceLabel(),
    });

    if (claimError) {
      await this.client.auth.signOut({ scope: 'local' });
      throw new Error(claimError.message);
    }

    const claimResult = claimData as { allowed?: boolean; device_label?: string } | null;
    if (!claimResult?.allowed) {
      this.clearStoredSessionToken();
      this.clearStoredLastActivityAt();
      await this.client.auth.signOut({ scope: 'local' });
      throw new Error(
        formatActiveSessionConflictMessage(this.appName, claimResult?.device_label),
      );
    }

    const now = Date.now();
    this.setStoredSessionToken(sessionToken);
    this.setStoredLastActivityAt(now);
    this.lastLocalWriteAtMs = now;
    this.lastServerTouchAtMs = now;
    this.lastServerCheckAtMs = now;
    this.cachedProfile = profile;
    this.setAuthNotice(null);
    return profile;
  }

  async createProfile(
    profile: Profile,
    _summary?: string,
    password?: string,
  ): Promise<Profile> {
    if (!password || password.length < 6) {
      throw new Error('La contraseña inicial debe tener al menos 6 caracteres.');
    }

    const { data, error } = await this.client.functions.invoke('admin-create-user', {
      body: {
        fullName: profile.fullName,
        email: profile.email,
        password,
        role: profile.role,
        jobTitle: profile.jobTitle,
      },
    });

    if (error) {
      let detailedMessage = error.message;
      const context = (error as { context?: Response }).context;
      if (context && typeof context.json === 'function') {
        try {
          const payload = (await context.json()) as { error?: string } | null;
          if (payload?.error) detailedMessage = payload.error;
        } catch {
          // Mantener mensaje original si el cuerpo no es JSON
        }
      }
      throw new Error(detailedMessage || 'No se pudo crear el usuario.');
    }

    const result = data as { ok?: boolean; error?: string; profile?: Profile } | null;
    if (!result?.ok || !result.profile) {
      throw new Error(result?.error || 'No se pudo crear el usuario.');
    }

    return result.profile;
  }

  async signOut(): Promise<void> {
    this.cachedProfile = null;
    try {
      await this.client.rpc('release_active_session', {
        p_app_name: this.appName,
        p_device_id: this.getOrCreateDeviceId(),
      });
    } catch {
      // Garantizar cierre de sesión local incluso sin conexión
    }
    this.clearStoredSessionToken();
    this.clearStoredLastActivityAt();
    this.cachedSnapshot = null;
    await this.client.auth.signOut({ scope: 'local' });
  }

  async forceReleaseUserSession(targetUserId: string, appName?: SessionAppName): Promise<void> {
    const { error } = await this.client.rpc('admin_release_user_session', {
      p_target_user_id: targetUserId,
      p_app_name: appName ?? null,
    });
    if (error) {
      throw new Error(error.message);
    }
  }

  private async fetchCompanySlice(): Promise<Pick<WorkspaceSnapshot, 'company'>> {
    const companyRes = await this.client
      .from('company_settings')
      .select('*')
      .limit(1)
      .maybeSingle();
    if (companyRes.error) throw new Error(companyRes.error.message);
    const company: CompanySettings = companyRes.data
      ? {
          id: companyRes.data.id,
          companyName: companyRes.data.company_name,
          rut: companyRes.data.rut ?? '',
          address: companyRes.data.address ?? '',
          phone: companyRes.data.phone ?? '',
          email: companyRes.data.email ?? '',
          logoDataUrl: companyRes.data.logo_data_url ?? '',
          transferHolder: companyRes.data.transfer_holder ?? '',
          transferRut: companyRes.data.transfer_rut ?? '',
          transferBank: companyRes.data.transfer_bank ?? '',
          transferAccountType: companyRes.data.transfer_account_type ?? '',
          transferAccountNumber: companyRes.data.transfer_account_number ?? '',
          transferEmail: companyRes.data.transfer_email ?? '',
          defaultAdvancePercent:
            companyRes.data.default_advance_percent !== undefined &&
            companyRes.data.default_advance_percent !== null
              ? Number(companyRes.data.default_advance_percent)
              : 40,
          defaultEstimatedDuration:
            companyRes.data.default_estimated_duration ?? '2 días hábiles',
          defaultTaxPercent: Number(companyRes.data.default_tax_percent ?? 19),
          defaultQuoteNotes: companyRes.data.default_quote_notes ?? '',
          updatedAt: companyRes.data.updated_at,
        }
      : {
          id: 'default-company',
          companyName: 'Mi Empresa SpA',
          rut: '',
          address: '',
          phone: '',
          email: '',
          logoDataUrl: '',
          transferHolder: '',
          transferRut: '',
          transferBank: '',
          transferAccountType: '',
          transferAccountNumber: '',
          transferEmail: '',
          defaultAdvancePercent: 40,
          defaultEstimatedDuration: '2 días hábiles',
          defaultTaxPercent: 19,
          defaultQuoteNotes: '',
          updatedAt: new Date().toISOString(),
        };
    return { company };
  }

  private async fetchTeamSlice(): Promise<Pick<WorkspaceSnapshot, 'profiles' | 'activeSessions'>> {
    const [profilesRes, activeSessionsRes] = await Promise.all([
      this.client.from('profiles').select('*').order('created_at', { ascending: false }),
      this.client
        .from('user_active_sessions')
        .select('*')
        .order('started_at', { ascending: false }),
    ]);
    if (profilesRes.error) throw new Error(profilesRes.error.message);
    const profiles = (profilesRes.data ?? []).map(mapProfile);
    const activeSessions: UserActiveSession[] = activeSessionsRes.error
      ? []
      : (activeSessionsRes.data ?? []).map((row) => ({
          userId: String(row.user_id),
          appName: row.app_name === 'workdesk_gastos' ? 'workdesk_gastos' : 'workdesk',
          deviceId: String(row.device_id ?? ''),
          deviceLabel: String(row.device_label ?? 'Otro dispositivo'),
          startedAt: String(row.started_at ?? ''),
          lastSeenAt: String(row.last_seen_at ?? ''),
        }));
    return { profiles, activeSessions };
  }

  private async fetchClientsSlice(): Promise<Pick<WorkspaceSnapshot, 'clients'>> {
    const clientsRes = await this.client
      .from('clients')
      .select('*')
      .order('created_at', { ascending: false });
    if (clientsRes.error) throw new Error(clientsRes.error.message);
    const clients: Client[] = (clientsRes.data ?? []).map((row) => ({
      id: row.id,
      clientType: row.client_type === 'persona_natural' ? 'persona_natural' : 'empresa',
      name: row.name,
      company: row.company ?? '',
      rut: row.rut ?? '',
      email: row.email ?? '',
      phone: row.phone ?? '',
      address: row.address ?? '',
      branchAddress: row.branch_address ?? '',
      contactName: row.contact_name ?? '',
      contactRut: row.contact_rut ?? '',
      contactEmail: row.contact_email ?? '',
      contactPhone: row.contact_phone ?? '',
      notes: row.notes ?? '',
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
    return { clients };
  }

  private async fetchQuotesSlice(isAdmin: boolean): Promise<Pick<WorkspaceSnapshot, 'quotes'>> {
    const [quotesRes, quoteItemsRes] = await Promise.all([
      isAdmin
        ? this.client.from('quotes').select('*').order('created_at', { ascending: false })
        : this.client
            .from('quotes')
            .select(
              'id, quote_number, client_id, title, description, status, valid_until, currency, subtotal, discount_percent, tax_percent, advance_percent, estimated_duration, notes, created_by, approved_by, converted_project_id, version_group_id, version_number, parent_quote_id, attachments, created_at, updated_at',
            )
            .order('created_at', { ascending: false }),
      this.client.from('quote_items').select('*').order('position'),
    ]);
    if (quotesRes.error) throw new Error(quotesRes.error.message);
    const itemsByQuote = new Map<string, QuoteItem[]>();
    for (const row of quoteItemsRes.data ?? []) {
      const list = itemsByQuote.get(row.quote_id) ?? [];
      list.push({
        id: row.id,
        description: row.description,
        quantity: Number(row.quantity),
        unitPrice: Number(row.unit_price),
        subtotal: Number(row.subtotal),
        apuId: row.apu_id ?? null,
        apuCode: row.apu_code ?? null,
        unit: row.unit ?? undefined,
        sectionTitle: row.section_title ?? undefined,
      });
      itemsByQuote.set(row.quote_id, list);
    }
    const quotes: Quote[] = (quotesRes.data ?? []).map((rawRow) => {
      const row = rawRow as Record<string, any>;
      const items = itemsByQuote.get(row.id) ?? [];
      const cleanTotals = isAdmin
        ? null
        : calculateQuoteTotals(
            items,
            Number(row.discount_percent ?? 0),
            Number(row.tax_percent ?? 19),
            0,
          );
      return {
        id: row.id,
        quoteNumber: normalizeQuoteNumberWithVersion(
          row.quote_number,
          row.version_number !== undefined && row.version_number !== null
            ? Number(row.version_number)
            : undefined,
        ),
        clientId: row.client_id,
        title: row.title,
        description: row.description ?? '',
        status: row.status,
        validUntil: row.valid_until,
        currency: 'CLP',
        items,
        subtotal: cleanTotals ? cleanTotals.subtotal : Number(row.subtotal),
        profitMarginPercent: isAdmin ? Number(row.profit_margin_percent ?? 0) : 0,
        profitAmount: isAdmin ? Number(row.profit_amount ?? 0) : 0,
        discountPercent: cleanTotals
          ? cleanTotals.discountPercent
          : Number(row.discount_percent),
        discountAmount: cleanTotals
          ? cleanTotals.discountAmount
          : Number(row.discount_amount),
        netTotal: cleanTotals ? cleanTotals.netTotal : Number(row.net_total),
        taxPercent: cleanTotals ? cleanTotals.taxPercent : Number(row.tax_percent),
        taxAmount: cleanTotals ? cleanTotals.taxAmount : Number(row.tax_amount),
        total: cleanTotals ? cleanTotals.total : Number(row.total),
        advancePercent:
          row.advance_percent !== undefined && row.advance_percent !== null
            ? Number(row.advance_percent)
            : 40,
        estimatedDuration: row.estimated_duration ?? '',
        notes: row.notes ?? '',
        createdBy: row.created_by,
        approvedBy: row.approved_by,
        convertedProjectId: row.converted_project_id,
        versionGroupId: row.version_group_id ?? row.id,
        versionNumber:
          row.version_number !== undefined && row.version_number !== null
            ? Number(row.version_number)
            : parseQuoteNumber(row.quote_number).version,
        parentQuoteId: row.parent_quote_id ?? null,
        attachments: normalizeAttachments(row.attachments),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      };
    });
    return { quotes };
  }

  private async fetchProjectsSlice(isAdmin: boolean): Promise<Pick<WorkspaceSnapshot, 'projects'>> {
    const projectsPromise = isAdmin
      ? this.client.from('projects').select('*').order('created_at', { ascending: false })
      : this.client
          .from('projects')
          .select(
            'id, project_number, client_id, quote_id, title, description, address, status, priority, start_date, due_date, progress, attachments, created_by, created_at, updated_at',
          )
          .order('created_at', { ascending: false });

    const [projectsRes, assignmentsRes, tasksRes, notesRes, expensesRes, advancesRes] =
      await Promise.all([
        projectsPromise,
        this.client.from('project_assignments').select('*'),
        this.client
          .from('project_tasks')
          .select('*')
          .order('position', { ascending: true })
          .order('created_at', { ascending: true })
          .order('id', { ascending: true }),
        this.client.from('project_notes').select('*').order('created_at', { ascending: false }),
        isAdmin
          ? this.client
              .from('project_expenses')
              .select('*')
              .order('expense_date', { ascending: false })
              .order('created_at', { ascending: false })
          : Promise.resolve({ data: [] as Record<string, any>[], error: null }),
        isAdmin
          ? this.client
              .from('project_advances')
              .select('*')
              .order('advance_date', { ascending: false })
              .order('created_at', { ascending: false })
          : Promise.resolve({ data: [] as Record<string, any>[], error: null }),
      ]);
    if (projectsRes.error) throw new Error(projectsRes.error.message);
    const assignmentsByProject = new Map<string, string[]>();
    for (const row of assignmentsRes.data ?? []) {
      const list = assignmentsByProject.get(row.project_id) ?? [];
      list.push(row.user_id);
      assignmentsByProject.set(row.project_id, list);
    }
    const tasksByProject = new Map<string, ProjectTask[]>();
    for (const row of tasksRes.data ?? []) {
      const list = tasksByProject.get(row.project_id) ?? [];
      const plannedQuantity =
        row.planned_quantity !== null &&
        row.planned_quantity !== undefined &&
        Number(row.planned_quantity) > 0
          ? Number(row.planned_quantity)
          : 1;
      const completed = Boolean(row.completed);
      const rawExecuted =
        row.executed_quantity !== null && row.executed_quantity !== undefined
          ? Number(row.executed_quantity)
          : completed
            ? plannedQuantity
            : 0;
      const executedQuantity = Math.max(0, Math.min(plannedQuantity, rawExecuted));
      list.push({
        id: row.id,
        title: row.title,
        unit: typeof row.unit === 'string' && row.unit.trim() ? row.unit.trim() : 'Unid',
        plannedQuantity,
        executedQuantity,
        position: Number.isFinite(Number(row.position)) ? Number(row.position) : list.length,
        completed,
        createdAt: row.created_at,
      });
      tasksByProject.set(row.project_id, list);
    }
    const notesByProject = new Map<string, ProjectNote[]>();
    for (const row of notesRes.data ?? []) {
      const list = notesByProject.get(row.project_id) ?? [];
      list.push({
        id: row.id,
        authorId: row.author_id,
        authorName: row.author_name,
        content: row.content,
        createdAt: row.created_at,
      });
      notesByProject.set(row.project_id, list);
    }
    const expensesByProject = new Map<string, ProjectExpense[]>();
    for (const row of expensesRes.data ?? []) {
      const list = expensesByProject.get(row.project_id) ?? [];
      list.push({
        id: row.id,
        category: (row.category as ProjectEconomyCategory) ?? 'servicios',
        description: row.description,
        amount: Number(row.amount ?? 0),
        date: row.expense_date ?? '',
        documentRef: row.document_ref ?? '',
        documentType: row.document_type === 'factura' ? 'factura' : 'boleta',
        vendor: row.vendor ?? '',
        quantity: Number(row.quantity ?? 1),
        unit: row.unit ?? 'Unid',
        unitPrice: Number(row.unit_price ?? 0),
        discountPercent: Number(row.discount_percent ?? 0),
        netAmount: Number(row.net_amount ?? 0),
        taxAmount: Number(row.tax_amount ?? 0),
        receiptPath: row.receipt_path ?? '',
        sourceApp: row.source_app ?? 'workdesk',
        createdBy: row.created_by,
        createdAt: row.created_at,
      });
      expensesByProject.set(row.project_id, list);
    }
    const advancesByProject = new Map<string, ProjectAdvance[]>();
    for (const row of advancesRes.data ?? []) {
      const list = advancesByProject.get(row.project_id) ?? [];
      list.push({
        id: row.id,
        amount: Number(row.amount ?? 0),
        date: row.advance_date ?? '',
        description: row.description ?? 'Abono',
        method: (row.method as ProjectAdvanceMethod) === 'transferencia' ? 'transferencia' : 'efectivo',
        bank: row.bank ?? '',
        senderName: row.sender_name ?? '',
        operationNumber: row.operation_number ?? '',
        receiptPath: row.receipt_path ?? '',
        createdBy: row.created_by,
        createdAt: row.created_at,
      });
      advancesByProject.set(row.project_id, list);
    }
    const projects: Project[] = (projectsRes.data ?? []).map((rawRow) => {
      const row = rawRow as Record<string, any>;
      return {
        id: row.id,
        projectNumber: row.project_number,
        clientId: row.client_id,
        quoteId: row.quote_id,
        title: row.title,
        description: row.description ?? '',
        address: row.address ?? '',
        status: row.status,
        priority: row.priority,
        startDate: row.start_date,
        dueDate: row.due_date,
        budgetAmount:
          isAdmin && row.budget_amount !== null && row.budget_amount !== undefined
            ? Number(row.budget_amount)
            : null,
        budgetEstimates: isAdmin
          ? {
              mano_obra: Number(row.est_mano_obra ?? 0),
              materiales: Number(row.est_materiales ?? 0),
              maquinarias_herramientas: Number(row.est_maquinarias_herramientas ?? 0),
              servicios: Number(row.est_servicios ?? 0),
            }
          : {
              mano_obra: 0,
              materiales: 0,
              maquinarias_herramientas: 0,
              servicios: 0,
            },
        expenses: isAdmin ? expensesByProject.get(row.id) ?? [] : [],
        advances: isAdmin ? advancesByProject.get(row.id) ?? [] : [],
        progress: Number(row.progress ?? 0),
        assignedUserIds: assignmentsByProject.get(row.id) ?? [],
        tasks: tasksByProject.get(row.id) ?? [],
        notes: notesByProject.get(row.id) ?? [],
        attachments: normalizeAttachments(row.attachments),
        createdBy: row.created_by,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      };
    });
    return { projects };
  }

  private async fetchApusSlice(): Promise<Pick<WorkspaceSnapshot, 'apus'>> {
    const [apusRes, apuResourcesRes] = await Promise.all([
      this.client.from('apus').select('*').order('created_at', { ascending: false }),
      this.client.from('apu_resources').select('*').order('position'),
    ]);
    if (apusRes.error) throw new Error(apusRes.error.message);
    const resourcesByApu = new Map<string, ApuResource[]>();
    for (const row of apuResourcesRes.data ?? []) {
      const list = resourcesByApu.get(row.apu_id) ?? [];
      list.push({
        id: row.id,
        category: (row.category as ApuResourceCategory) ?? 'otros',
        description: row.description,
        unit: row.unit ?? 'Unid',
        quantity: Number(row.quantity),
        wastePercent: Number(row.waste_percent ?? 0),
        unitPrice: Number(row.unit_price),
        subtotal: Number(row.subtotal),
        materialId: row.material_id ?? null,
        laborItemId: row.labor_item_id ?? null,
        equipmentItemId: row.equipment_item_id ?? null,
      });
      resourcesByApu.set(row.apu_id, list);
    }
    const apus: Apu[] = (apusRes.data ?? []).map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      unit: row.unit,
      category: row.category ?? 'General',
      description: row.description ?? '',
      resources: resourcesByApu.get(row.id) ?? [],
      materialsTotal: Number(row.materials_total ?? 0),
      laborTotal: Number(row.labor_total ?? 0),
      equipmentTotal: Number(row.equipment_total ?? 0),
      otherTotal: Number(row.other_total ?? 0),
      unitPrice: Number(row.unit_price ?? 0),
      createdBy: row.created_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
    return { apus };
  }

  private async fetchMaterialsSlice(): Promise<Pick<WorkspaceSnapshot, 'materials'>> {
    const materialsRes = await this.client
      .from('materials')
      .select('*')
      .order('created_at', { ascending: false });
    if (materialsRes.error) throw new Error(materialsRes.error.message);
    const materials: Material[] = (materialsRes.data ?? []).map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      unit: row.unit ?? 'Unid',
      defaultYield: Number(row.default_yield ?? 1),
      unitPrice: Number(row.unit_price ?? 0),
      category: row.category ?? 'General',
      supplier: row.supplier ?? '',
      notes: row.notes ?? '',
      createdBy: row.created_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
    return { materials };
  }

  private async fetchEquipmentSlice(): Promise<Pick<WorkspaceSnapshot, 'equipmentItems'>> {
    const equipmentRes = await this.client
      .from('equipment_items')
      .select('*')
      .order('created_at', { ascending: false });
    if (equipmentRes.error) throw new Error(equipmentRes.error.message);
    const equipmentItems: EquipmentItem[] = (equipmentRes.data ?? []).map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      unit: row.unit ?? 'Unid',
      defaultYield: Number(row.default_yield ?? 1),
      unitPrice: Number(row.unit_price ?? 0),
      category: row.category ?? 'General',
      supplier: row.supplier ?? '',
      notes: row.notes ?? '',
      createdBy: row.created_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
    return { equipmentItems };
  }

  private async fetchLaborSlice(): Promise<Pick<WorkspaceSnapshot, 'laborItems'>> {
    const laborItemsRes = await this.client
      .from('labor_items')
      .select('*')
      .order('created_at', { ascending: false });
    if (laborItemsRes.error) throw new Error(laborItemsRes.error.message);
    const laborItems: LaborItem[] = (laborItemsRes.data ?? []).map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      unit: row.unit ?? 'hr',
      category: row.category === 'servicios' ? 'servicios' : 'mano_obra',
      defaultYield: Number(row.default_yield ?? 1),
      unitPrice: Number(row.unit_price ?? 0),
      notes: row.notes ?? '',
      createdBy: row.created_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
    return { laborItems };
  }

  private async fetchLogisticsSlice(): Promise<
    Pick<WorkspaceSnapshot, 'stockItems' | 'stockMovements' | 'logisticsPurchases'>
  > {
    const [stockItemsRes, stockMovementsRes, logisticsPurchasesRes] = await Promise.all([
      this.client.from('stock_items').select('*').order('created_at', { ascending: false }),
      this.client
        .from('stock_movements')
        .select('*')
        .order('movement_date', { ascending: false })
        .order('created_at', { ascending: false }),
      this.client
        .from('logistics_purchases')
        .select('*')
        .order('purchase_date', { ascending: false })
        .order('created_at', { ascending: false }),
    ]);
    if (stockItemsRes.error) throw new Error(stockItemsRes.error.message);
    if (stockMovementsRes.error) throw new Error(stockMovementsRes.error.message);
    if (logisticsPurchasesRes.error) throw new Error(logisticsPurchasesRes.error.message);
    const stockItems: StockItem[] = (stockItemsRes.data ?? []).map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      category: (row.category === 'epp' || row.category === 'herramientas'
        ? row.category
        : 'materiales') as StockCategory,
      unit: row.unit ?? 'Unid',
      quantity: Number(row.quantity ?? 0),
      minStock: Number(row.min_stock ?? 0),
      location: row.location ?? '',
      notes: row.notes ?? '',
      createdBy: row.created_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
    const stockMovements: StockMovement[] = (stockMovementsRes.data ?? []).map((row) => ({
      id: row.id,
      stockItemId: row.stock_item_id,
      movementType: (row.movement_type === 'devolucion' || row.movement_type === 'ingreso'
        ? row.movement_type
        : 'retiro') as StockMovementType,
      quantity: Number(row.quantity ?? 0),
      projectId: row.project_id ?? null,
      withdrawnByUserId: row.withdrawn_by_user_id,
      movementDate: row.movement_date ?? '',
      notes: row.notes ?? '',
      createdBy: row.created_by,
      createdAt: row.created_at,
    }));
    const logisticsPurchases: LogisticsPurchase[] = (logisticsPurchasesRes.data ?? []).map(
      (row) => ({
        id: row.id,
        stockItemId: row.stock_item_id ?? null,
        stockMovementId: row.stock_movement_id ?? null,
        category: (row.category === 'epp' || row.category === 'herramientas'
          ? row.category
          : 'materiales') as StockCategory,
        description: row.description ?? '',
        amount: Number(row.amount ?? 0),
        date: row.purchase_date ?? '',
        documentRef: row.document_ref ?? '',
        documentType: row.document_type === 'factura' ? 'factura' : 'boleta',
        vendor: row.vendor ?? '',
        quantity: Number(row.quantity ?? 1),
        unit: row.unit ?? 'Unid',
        unitPrice: Number(row.unit_price ?? 0),
        discountPercent: Number(row.discount_percent ?? 0),
        netAmount: Number(row.net_amount ?? 0),
        taxAmount: Number(row.tax_amount ?? 0),
        receiptPath: row.receipt_path ?? '',
        sourceApp: row.source_app ?? 'workdesk_gastos',
        createdBy: row.created_by,
        createdAt: row.created_at,
      }),
    );
    return { stockItems, stockMovements, logisticsPurchases };
  }

  private async fetchFinanceSlice(isAdmin: boolean): Promise<
    Pick<
      WorkspaceSnapshot,
      'financeTransactions' | 'financeObligations' | 'financeRecurringExpenses'
    >
  > {
    if (!isAdmin) {
      return {
        financeTransactions: [],
        financeObligations: [],
        financeRecurringExpenses: [],
      };
    }
    const [financeTxRes, financeOblRes, financeRecRes] = await Promise.all([
      this.client
        .from('finance_transactions')
        .select('*')
        .order('tx_date', { ascending: false })
        .order('created_at', { ascending: false }),
      this.client
        .from('finance_obligations')
        .select('*')
        .order('issue_date', { ascending: false })
        .order('created_at', { ascending: false }),
      this.client
        .from('finance_recurring_expenses')
        .select('*')
        .order('created_at', { ascending: false }),
    ]);
    if (financeTxRes.error) throw new Error(financeTxRes.error.message);
    if (financeOblRes.error) throw new Error(financeOblRes.error.message);
    if (financeRecRes.error) throw new Error(financeRecRes.error.message);
    const financeTransactions: FinanceTransaction[] = (financeTxRes.data ?? []).map((row) => ({
      id: row.id,
      txType: (row.tx_type as FinanceTransactionType) ?? 'egreso',
      category: row.category ?? 'otros_gastos',
      description: row.description ?? '',
      amount: Number(row.amount ?? 0),
      txDate: row.tx_date ?? '',
      paymentMethod: (row.payment_method as FinancePaymentMethod) ?? 'transferencia',
      documentType: (row.document_type as FinanceDocumentType) ?? 'sin_documento',
      documentRef: row.document_ref ?? '',
      netAmount: Number(row.net_amount ?? 0),
      taxAmount: Number(row.tax_amount ?? 0),
      counterparty: row.counterparty ?? '',
      projectId: row.project_id ?? null,
      obligationId: row.obligation_id ?? null,
      recurringId: row.recurring_id ?? null,
      receiptPath: row.receipt_path ?? '',
      notes: row.notes ?? '',
      createdBy: row.created_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
    const financeObligations: FinanceObligation[] = (financeOblRes.data ?? []).map((row) => ({
      id: row.id,
      direction: (row.direction as FinanceObligationDirection) ?? 'por_cobrar',
      title: row.title ?? '',
      counterparty: row.counterparty ?? '',
      clientId: row.client_id ?? null,
      projectId: row.project_id ?? null,
      category: row.category ?? 'pago_cliente',
      documentType: (row.document_type as FinanceDocumentType) ?? 'factura',
      documentRef: row.document_ref ?? '',
      totalAmount: Number(row.total_amount ?? 0),
      paidAmount: Number(row.paid_amount ?? 0),
      netAmount: Number(row.net_amount ?? 0),
      taxAmount: Number(row.tax_amount ?? 0),
      issueDate: row.issue_date ?? '',
      dueDate: row.due_date ?? '',
      status: (row.status as FinanceObligationStatus) ?? 'pendiente',
      notes: row.notes ?? '',
      createdBy: row.created_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
    const financeRecurringExpenses: FinanceRecurringExpense[] = (financeRecRes.data ?? []).map(
      (row) => ({
        id: row.id,
        name: row.name ?? '',
        category: row.category ?? 'arriendo',
        amount: Number(row.amount ?? 0),
        dayOfMonth: Number(row.day_of_month ?? 5),
        paymentMethod: (row.payment_method as FinancePaymentMethod) ?? 'transferencia',
        documentType: (row.document_type as FinanceDocumentType) ?? 'factura',
        counterparty: row.counterparty ?? '',
        active: Boolean(row.active ?? true),
        notes: row.notes ?? '',
        createdBy: row.created_by,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }),
    );
    return { financeTransactions, financeObligations, financeRecurringExpenses };
  }

  private fetchScopeSlice(
    scope: WorkspaceSyncScope,
    isAdmin: boolean,
  ): Promise<Partial<WorkspaceSnapshot>> {
    switch (scope) {
      case 'company':
        return this.fetchCompanySlice();
      case 'team':
        return this.fetchTeamSlice();
      case 'clients':
        return this.fetchClientsSlice();
      case 'quotes':
        return this.fetchQuotesSlice(isAdmin);
      case 'projects':
        return this.fetchProjectsSlice(isAdmin);
      case 'apus':
        return this.fetchApusSlice();
      case 'materials':
        return this.fetchMaterialsSlice();
      case 'equipment':
        return this.fetchEquipmentSlice();
      case 'labor':
        return this.fetchLaborSlice();
      case 'logistics':
        return this.fetchLogisticsSlice();
      case 'finance':
        return this.fetchFinanceSlice(isAdmin);
    }
  }

  async getSnapshot(): Promise<WorkspaceSnapshot> {
    const isAdmin = await this.resolveIsAdmin();
    const [
      companySlice,
      teamSlice,
      clientsSlice,
      quotesSlice,
      projectsSlice,
      apusSlice,
      materialsSlice,
      equipmentSlice,
      laborSlice,
      logisticsSlice,
      financeSlice,
    ] = await Promise.all([
      this.fetchCompanySlice(),
      this.fetchTeamSlice(),
      this.fetchClientsSlice(),
      this.fetchQuotesSlice(isAdmin),
      this.fetchProjectsSlice(isAdmin),
      this.fetchApusSlice(),
      this.fetchMaterialsSlice(),
      this.fetchEquipmentSlice(),
      this.fetchLaborSlice(),
      this.fetchLogisticsSlice(),
      this.fetchFinanceSlice(isAdmin),
    ]);

    const snapshot: WorkspaceSnapshot = {
      ...companySlice,
      ...teamSlice,
      ...clientsSlice,
      ...quotesSlice,
      ...projectsSlice,
      ...apusSlice,
      ...materialsSlice,
      ...equipmentSlice,
      ...laborSlice,
      ...logisticsSlice,
      ...financeSlice,
    };
    this.cachedSnapshot = snapshot;
    return snapshot;
  }

  async getPartialSnapshot(scopes: WorkspaceSyncScope[]): Promise<WorkspaceSnapshot> {
    if (!this.cachedSnapshot || scopes.length === 0) {
      return this.getSnapshot();
    }
    const isAdmin = await this.resolveIsAdmin();
    const uniqueScopes = Array.from(new Set(scopes));
    const slices = await Promise.all(
      uniqueScopes.map((scope) => this.fetchScopeSlice(scope, isAdmin)),
    );
    const merged: WorkspaceSnapshot = Object.assign({}, this.cachedSnapshot, ...slices);
    this.cachedSnapshot = merged;
    return merged;
  }

  async saveClient(client: Client): Promise<Client> {
    const { error } = await this.client.from('clients').upsert({
      id: client.id,
      client_type: client.clientType,
      name: client.name,
      company: client.company,
      rut: client.rut,
      email: client.email,
      phone: client.phone,
      address: client.address,
      branch_address: client.branchAddress,
      contact_name: client.contactName,
      contact_rut: client.contactRut,
      contact_email: client.contactEmail,
      contact_phone: client.contactPhone,
      notes: client.notes,
      updated_at: client.updatedAt,
    });
    if (error) throw new Error(error.message);
    return client;
  }

  async deleteStorageFiles(bucket: 'documents' | 'receipts', paths: string[]): Promise<void> {
    if (bucket === 'documents') {
      await removeDocumentFiles(paths);
      return;
    }
    await removeReceiptFiles(paths);
  }

  async deleteClient(clientId: string): Promise<void> {
    const { error } = await this.client.from('clients').delete().eq('id', clientId);
    if (error) throw new Error(error.message);
  }

  async saveQuote(quote: Quote): Promise<Quote> {
    const { data, error } = await this.client.rpc('save_quote_with_items', {
      p_quote: {
        id: quote.id,
        quote_number: quote.quoteNumber,
        client_id: quote.clientId,
        title: quote.title,
        description: quote.description,
        status: quote.status,
        valid_until: quote.validUntil,
        currency: quote.currency,
        subtotal: quote.subtotal,
        profit_margin_percent: quote.profitMarginPercent,
        profit_amount: quote.profitAmount,
        discount_percent: quote.discountPercent,
        discount_amount: quote.discountAmount,
        net_total: quote.netTotal,
        tax_percent: quote.taxPercent,
        tax_amount: quote.taxAmount,
        total: quote.total,
        advance_percent: quote.advancePercent ?? 40,
        estimated_duration: quote.estimatedDuration ?? '',
        notes: quote.notes,
        created_by: quote.createdBy,
        approved_by: quote.approvedBy,
        converted_project_id: quote.convertedProjectId,
        version_group_id: quote.versionGroupId,
        version_number: quote.versionNumber,
        parent_quote_id: quote.parentQuoteId,
        attachments: quote.attachments ?? [],
        updated_at: quote.updatedAt,
      },
      p_items: quote.items.map((item, idx) => ({
        id: item.id,
        description: item.description,
        quantity: item.quantity,
        unit_price: item.unitPrice,
        subtotal: item.subtotal,
        apu_id: item.apuId ?? null,
        apu_code: item.apuCode ?? null,
        unit: item.unit ?? null,
        section_title: item.sectionTitle ?? '',
        position: idx,
      })),
    });
    if (error) throw new Error(error.message);

    const savedRow = data as
      | {
          quote_number?: string;
          version_group_id?: string | null;
          version_number?: number;
        }
      | null;

    return {
      ...quote,
      quoteNumber: savedRow?.quote_number ?? quote.quoteNumber,
      versionGroupId: savedRow?.version_group_id ?? quote.versionGroupId,
      versionNumber: Number(savedRow?.version_number ?? quote.versionNumber),
    };
  }

  async deleteQuote(quoteId: string): Promise<void> {
    const { error } = await this.client.from('quotes').delete().eq('id', quoteId);
    if (error) throw new Error(error.message);
  }

  async saveProject(project: Project): Promise<Project> {
    const current = await this.getCurrentUser();
    const isAdminUser = current?.role === 'admin';

    let savedProjectNumber = project.projectNumber;
    let isNewProject = false;

    if (isAdminUser) {
      const { data: existingRow, error: lookupError } = await this.client
        .from('projects')
        .select('id')
        .eq('id', project.id)
        .maybeSingle();
      if (lookupError) throw new Error(lookupError.message);
      isNewProject = !existingRow;

      const { data: savedRow, error } = await this.client
        .from('projects')
        .upsert({
          id: project.id,
          project_number: project.projectNumber,
          client_id: project.clientId,
          quote_id: project.quoteId,
          title: project.title,
          description: project.description,
          address: project.address,
          status: project.status,
          priority: project.priority,
          start_date: project.startDate,
          due_date: project.dueDate,
          budget_amount: project.budgetAmount,
          est_mano_obra: project.budgetEstimates.mano_obra,
          est_materiales: project.budgetEstimates.materiales,
          est_maquinarias_herramientas: project.budgetEstimates.maquinarias_herramientas,
          est_servicios: project.budgetEstimates.servicios,
          progress: project.progress,
          attachments: project.attachments ?? [],
          created_by: project.createdBy,
          updated_at: project.updatedAt,
        })
        .select('project_number')
        .single();
      if (error) throw new Error(error.message);
      savedProjectNumber = savedRow?.project_number ?? savedProjectNumber;

      if (project.assignedUserIds.length > 0) {
        const { error: assignUpsertError } = await this.client
          .from('project_assignments')
          .upsert(
            project.assignedUserIds.map((userId) => ({
              project_id: project.id,
              user_id: userId,
            })),
            { onConflict: 'project_id,user_id', ignoreDuplicates: true },
          );
        if (assignUpsertError) throw new Error(assignUpsertError.message);
      }
      const assignDeleteQuery = this.client
        .from('project_assignments')
        .delete()
        .eq('project_id', project.id);
      const { error: assignDeleteError } =
        project.assignedUserIds.length > 0
          ? await assignDeleteQuery.not(
              'user_id',
              'in',
              `(${project.assignedUserIds.join(',')})`,
            )
          : await assignDeleteQuery;
      if (assignDeleteError) throw new Error(assignDeleteError.message);
    } else {
      const { error } = await this.client
        .from('projects')
        .update({
          status: project.status,
          progress: project.progress,
          updated_at: project.updatedAt,
        })
        .eq('id', project.id);
      if (error) throw new Error(error.message);
    }

    if (isAdminUser && isNewProject && project.tasks.length > 0) {
      const { error: tasksUpsertError } = await this.client.from('project_tasks').upsert(
        project.tasks.map((task, idx) => ({
          id: task.id,
          project_id: project.id,
          title: task.title,
          unit: getTaskUnit(task),
          planned_quantity: getTaskPlannedQuantity(task),
          executed_quantity: getTaskExecutedQuantity(task),
          position: task.position ?? idx,
          completed: task.completed,
          created_at: task.createdAt,
        })),
        { onConflict: 'id', ignoreDuplicates: true },
      );
      if (tasksUpsertError) throw new Error(tasksUpsertError.message);
    }

    if (isAdminUser && isNewProject && project.notes.length > 0) {
      const { error: notesError } = await this.client.from('project_notes').upsert(
        project.notes.map((note) => ({
          id: note.id,
          project_id: project.id,
          author_id: note.authorId,
          author_name: note.authorName,
          content: note.content,
          created_at: note.createdAt,
        })),
        { onConflict: 'id', ignoreDuplicates: true },
      );
      if (notesError) throw new Error(notesError.message);
    }

    return {
      ...project,
      projectNumber: savedProjectNumber,
    };
  }

  async updateProjectStatus(
    projectId: string,
    status: ProjectStatus,
    progress: number,
    updatedAt: string,
  ): Promise<void> {
    const { error } = await this.client
      .from('projects')
      .update({
        status,
        progress,
        updated_at: updatedAt,
      })
      .eq('id', projectId);
    if (error) throw new Error(error.message);
  }

  async addProjectExpense(
    projectId: string,
    exp: ProjectExpense,
    updatedAt: string,
  ): Promise<void> {
    const { error } = await this.client.from('project_expenses').insert({
      id: exp.id,
      project_id: projectId,
      category: exp.category,
      description: exp.description,
      amount: exp.amount,
      expense_date: exp.date,
      document_ref: exp.documentRef,
      document_type: exp.documentType ?? 'boleta',
      vendor: exp.vendor ?? '',
      quantity: exp.quantity ?? 1,
      unit: exp.unit ?? 'Unid',
      unit_price: exp.unitPrice ?? exp.amount,
      discount_percent: exp.discountPercent ?? 0,
      net_amount: exp.netAmount ?? 0,
      tax_amount: exp.taxAmount ?? 0,
      receipt_path: exp.receiptPath ?? '',
      source_app: exp.sourceApp ?? 'workdesk',
      created_by: exp.createdBy,
      created_at: exp.createdAt,
    });
    if (error) throw new Error(error.message);

    const { error: projectError } = await this.client
      .from('projects')
      .update({ updated_at: updatedAt })
      .eq('id', projectId);
    if (projectError) throw new Error(projectError.message);
  }

  async deleteProjectExpense(
    projectId: string,
    expenseId: string,
    updatedAt: string,
  ): Promise<void> {
    const { error } = await this.client
      .from('project_expenses')
      .delete()
      .eq('id', expenseId)
      .eq('project_id', projectId);
    if (error) throw new Error(error.message);

    const { error: projectError } = await this.client
      .from('projects')
      .update({ updated_at: updatedAt })
      .eq('id', projectId);
    if (projectError) throw new Error(projectError.message);
  }

  async deleteProjectAdvance(
    projectId: string,
    advanceId: string,
    updatedAt: string,
  ): Promise<void> {
    const { error } = await this.client
      .from('project_advances')
      .delete()
      .eq('id', advanceId)
      .eq('project_id', projectId);
    if (error) throw new Error(error.message);

    const { error: projectError } = await this.client
      .from('projects')
      .update({ updated_at: updatedAt })
      .eq('id', projectId);
    if (projectError) throw new Error(projectError.message);
  }

  async addProjectTask(
    projectId: string,
    task: ProjectTask,
    progress: number,
    updatedAt: string,
  ): Promise<void> {
    const { error } = await this.client.from('project_tasks').insert({
      id: task.id,
      project_id: projectId,
      title: task.title,
      unit: getTaskUnit(task),
      planned_quantity: getTaskPlannedQuantity(task),
      executed_quantity: getTaskExecutedQuantity(task),
      position: task.position ?? 0,
      completed: task.completed,
      created_at: task.createdAt,
    });
    if (error) throw new Error(error.message);

    const { error: projectError } = await this.client
      .from('projects')
      .update({ progress, updated_at: updatedAt })
      .eq('id', projectId);
    if (projectError) throw new Error(projectError.message);
  }

  async toggleProjectTask(
    projectId: string,
    taskId: string,
    completed: boolean,
    progress: number,
    updatedAt: string,
  ): Promise<void> {
    const { error } = await this.client
      .from('project_tasks')
      .update({ completed })
      .eq('id', taskId)
      .eq('project_id', projectId);
    if (error) throw new Error(error.message);

    const { error: projectError } = await this.client
      .from('projects')
      .update({ progress, updated_at: updatedAt })
      .eq('id', projectId);
    if (projectError) throw new Error(projectError.message);
  }

  async updateProjectTaskProgress(
    projectId: string,
    task: ProjectTask,
    progress: number,
    updatedAt: string,
  ): Promise<void> {
    const { error } = await this.client
      .from('project_tasks')
      .update({
        title: task.title,
        unit: getTaskUnit(task),
        planned_quantity: getTaskPlannedQuantity(task),
        executed_quantity: getTaskExecutedQuantity(task),
        completed: task.completed,
      })
      .eq('id', task.id)
      .eq('project_id', projectId);
    if (error) throw new Error(error.message);

    const { error: projectError } = await this.client
      .from('projects')
      .update({ progress, updated_at: updatedAt })
      .eq('id', projectId);
    if (projectError) throw new Error(projectError.message);
  }

  async deleteProjectTask(
    projectId: string,
    taskId: string,
    progress: number,
    updatedAt: string,
  ): Promise<void> {
    const { error } = await this.client
      .from('project_tasks')
      .delete()
      .eq('id', taskId)
      .eq('project_id', projectId);
    if (error) throw new Error(error.message);

    const { error: projectError } = await this.client
      .from('projects')
      .update({ progress, updated_at: updatedAt })
      .eq('id', projectId);
    if (projectError) throw new Error(projectError.message);
  }

  async addProjectNote(
    projectId: string,
    note: ProjectNote,
    updatedAt: string,
  ): Promise<void> {
    const { error } = await this.client.from('project_notes').insert({
      id: note.id,
      project_id: projectId,
      author_id: note.authorId,
      author_name: note.authorName,
      content: note.content,
      created_at: note.createdAt,
    });
    if (error) throw new Error(error.message);

    const { error: projectError } = await this.client
      .from('projects')
      .update({ updated_at: updatedAt })
      .eq('id', projectId);
    if (projectError) throw new Error(projectError.message);
  }

  async deleteProject(projectId: string): Promise<void> {
    const { error } = await this.client.from('projects').delete().eq('id', projectId);
    if (error) throw new Error(error.message);
  }

  async saveApu(apu: Apu): Promise<Apu> {
    const { error } = await this.client.rpc('save_apu_with_resources', {
      p_apu: {
        id: apu.id,
        code: apu.code,
        name: apu.name,
        unit: apu.unit,
        category: apu.category,
        description: apu.description,
        materials_total: apu.materialsTotal,
        labor_total: apu.laborTotal,
        equipment_total: apu.equipmentTotal,
        other_total: apu.otherTotal,
        unit_price: apu.unitPrice,
        created_by: apu.createdBy,
        updated_at: apu.updatedAt,
      },
      p_resources: apu.resources.map((res, idx) => ({
        id: res.id,
        category: res.category,
        description: res.description,
        unit: res.unit,
        quantity: res.quantity,
        waste_percent: res.wastePercent ?? 0,
        unit_price: res.unitPrice,
        subtotal: res.subtotal,
        material_id: res.materialId ?? null,
        labor_item_id: res.laborItemId ?? null,
        equipment_item_id: res.equipmentItemId ?? null,
        position: idx,
      })),
    });
    if (error) throw new Error(error.message);
    return apu;
  }

  async deleteApu(apuId: string): Promise<void> {
    const { error } = await this.client.from('apus').delete().eq('id', apuId);
    if (error) throw new Error(error.message);
  }

  async saveMaterial(material: Material): Promise<Material> {
    const { error } = await this.client.from('materials').upsert({
      id: material.id,
      code: material.code,
      name: material.name,
      unit: material.unit,
      default_yield: material.defaultYield,
      unit_price: material.unitPrice,
      category: material.category,
      supplier: material.supplier,
      notes: material.notes,
      created_by: material.createdBy,
      updated_at: material.updatedAt,
    });
    if (error) throw new Error(error.message);
    return material;
  }

  async saveMaterialsBatch(materials: Material[]): Promise<Material[]> {
    if (materials.length === 0) return [];
    const rows = materials.map((material) => ({
      id: material.id,
      code: material.code,
      name: material.name,
      unit: material.unit,
      default_yield: material.defaultYield,
      unit_price: material.unitPrice,
      category: material.category,
      supplier: material.supplier,
      notes: material.notes,
      created_by: material.createdBy,
      updated_at: material.updatedAt,
    }));
    const { error } = await this.client.from('materials').upsert(rows);
    if (error) throw new Error(error.message);
    return materials;
  }

  async deleteMaterial(materialId: string): Promise<void> {
    const { error } = await this.client.from('materials').delete().eq('id', materialId);
    if (error) throw new Error(error.message);
  }

  async saveEquipmentItem(item: EquipmentItem): Promise<EquipmentItem> {
    const { error } = await this.client.from('equipment_items').upsert({
      id: item.id,
      code: item.code,
      name: item.name,
      unit: item.unit,
      default_yield: item.defaultYield,
      unit_price: item.unitPrice,
      category: item.category,
      supplier: item.supplier,
      notes: item.notes,
      created_by: item.createdBy,
      updated_at: item.updatedAt,
    });
    if (error) throw new Error(error.message);
    return item;
  }

  async saveEquipmentItemsBatch(items: EquipmentItem[]): Promise<EquipmentItem[]> {
    if (items.length === 0) return [];
    const rows = items.map((item) => ({
      id: item.id,
      code: item.code,
      name: item.name,
      unit: item.unit,
      default_yield: item.defaultYield,
      unit_price: item.unitPrice,
      category: item.category,
      supplier: item.supplier,
      notes: item.notes,
      created_by: item.createdBy,
      updated_at: item.updatedAt,
    }));
    const { error } = await this.client.from('equipment_items').upsert(rows);
    if (error) throw new Error(error.message);
    return items;
  }

  async deleteEquipmentItem(equipmentItemId: string): Promise<void> {
    const { error } = await this.client
      .from('equipment_items')
      .delete()
      .eq('id', equipmentItemId);
    if (error) throw new Error(error.message);
  }

  async saveLaborItem(item: LaborItem): Promise<LaborItem> {
    const { error } = await this.client.from('labor_items').upsert({
      id: item.id,
      code: item.code,
      name: item.name,
      unit: item.unit,
      category: item.category,
      default_yield: item.defaultYield,
      unit_price: item.unitPrice,
      notes: item.notes,
      created_by: item.createdBy,
      updated_at: item.updatedAt,
    });
    if (error) throw new Error(error.message);
    return item;
  }

  async saveLaborItemsBatch(items: LaborItem[]): Promise<LaborItem[]> {
    if (items.length === 0) return [];
    const rows = items.map((item) => ({
      id: item.id,
      code: item.code,
      name: item.name,
      unit: item.unit,
      category: item.category,
      default_yield: item.defaultYield,
      unit_price: item.unitPrice,
      notes: item.notes,
      created_by: item.createdBy,
      updated_at: item.updatedAt,
    }));
    const { error } = await this.client.from('labor_items').upsert(rows);
    if (error) throw new Error(error.message);
    return items;
  }

  async deleteLaborItem(laborItemId: string): Promise<void> {
    const { error } = await this.client.from('labor_items').delete().eq('id', laborItemId);
    if (error) throw new Error(error.message);
  }

  async saveStockItem(item: StockItem): Promise<StockItem> {
    const { error } = await this.client.from('stock_items').upsert({
      id: item.id,
      code: item.code,
      name: item.name,
      category: item.category,
      unit: item.unit,
      quantity: item.quantity,
      min_stock: item.minStock,
      location: item.location,
      notes: item.notes,
      created_by: item.createdBy,
      updated_at: item.updatedAt,
    });
    if (error) throw new Error(error.message);
    return item;
  }

  async deleteStockItem(stockItemId: string): Promise<void> {
    const { error } = await this.client.from('stock_items').delete().eq('id', stockItemId);
    if (error) throw new Error(error.message);
  }

  async recordStockMovement(movement: StockMovement): Promise<StockMovement> {
    const { data, error } = await this.client.rpc('record_stock_movement', {
      p_id: movement.id,
      p_stock_item_id: movement.stockItemId,
      p_movement_type: movement.movementType,
      p_quantity: movement.quantity,
      p_project_id: movement.projectId,
      p_withdrawn_by_user_id: movement.withdrawnByUserId,
      p_movement_date: movement.movementDate,
      p_notes: movement.notes,
    });
    if (error) throw new Error(error.message);
    if (!data) return movement;
    return {
      id: data.id,
      stockItemId: data.stock_item_id,
      movementType: data.movement_type as StockMovementType,
      quantity: Number(data.quantity ?? movement.quantity),
      projectId: data.project_id ?? null,
      withdrawnByUserId: data.withdrawn_by_user_id,
      movementDate: data.movement_date ?? movement.movementDate,
      notes: data.notes ?? '',
      createdBy: data.created_by,
      createdAt: data.created_at,
    };
  }

  async deleteStockMovement(movementId: string): Promise<void> {
    const { error } = await this.client.rpc('delete_stock_movement', {
      p_movement_id: movementId,
    });
    if (error) throw new Error(error.message);
  }

  async saveFinanceTransaction(tx: FinanceTransaction): Promise<FinanceTransaction> {
    const { error } = await this.client.from('finance_transactions').upsert({
      id: tx.id,
      tx_type: tx.txType,
      category: tx.category,
      description: tx.description,
      amount: tx.amount,
      tx_date: tx.txDate,
      payment_method: tx.paymentMethod,
      document_type: tx.documentType,
      document_ref: tx.documentRef,
      net_amount: tx.netAmount,
      tax_amount: tx.taxAmount,
      counterparty: tx.counterparty,
      project_id: tx.projectId,
      obligation_id: tx.obligationId,
      recurring_id: tx.recurringId,
      receipt_path: tx.receiptPath ?? '',
      notes: tx.notes,
      created_by: tx.createdBy,
      updated_at: tx.updatedAt,
    });
    if (error) throw new Error(error.message);
    return tx;
  }

  async deleteFinanceTransaction(txId: string): Promise<void> {
    const { error } = await this.client.from('finance_transactions').delete().eq('id', txId);
    if (error) throw new Error(error.message);
  }

  async saveFinanceObligation(obligation: FinanceObligation): Promise<FinanceObligation> {
    const { error } = await this.client.from('finance_obligations').upsert({
      id: obligation.id,
      direction: obligation.direction,
      title: obligation.title,
      counterparty: obligation.counterparty,
      client_id: obligation.clientId,
      project_id: obligation.projectId,
      category: obligation.category,
      document_type: obligation.documentType,
      document_ref: obligation.documentRef,
      total_amount: obligation.totalAmount,
      paid_amount: obligation.paidAmount,
      net_amount: obligation.netAmount,
      tax_amount: obligation.taxAmount,
      issue_date: obligation.issueDate,
      due_date: obligation.dueDate,
      status: obligation.status,
      notes: obligation.notes,
      created_by: obligation.createdBy,
      updated_at: obligation.updatedAt,
    });
    if (error) throw new Error(error.message);
    return obligation;
  }

  async deleteFinanceObligation(obligationId: string): Promise<void> {
    const { error } = await this.client
      .from('finance_obligations')
      .delete()
      .eq('id', obligationId);
    if (error) throw new Error(error.message);
  }

  async saveFinanceRecurringExpense(
    item: FinanceRecurringExpense,
  ): Promise<FinanceRecurringExpense> {
    const { error } = await this.client.from('finance_recurring_expenses').upsert({
      id: item.id,
      name: item.name,
      category: item.category,
      amount: item.amount,
      day_of_month: item.dayOfMonth,
      payment_method: item.paymentMethod,
      document_type: item.documentType,
      counterparty: item.counterparty,
      active: item.active,
      notes: item.notes,
      created_by: item.createdBy,
      updated_at: item.updatedAt,
    });
    if (error) throw new Error(error.message);
    return item;
  }

  async deleteFinanceRecurringExpense(itemId: string): Promise<void> {
    const { error } = await this.client
      .from('finance_recurring_expenses')
      .delete()
      .eq('id', itemId);
    if (error) throw new Error(error.message);
  }

  async updateProfile(profile: Profile): Promise<Profile> {
    const { error } = await this.client
      .from('profiles')
      .update({
        role: profile.role,
        active: profile.active,
        full_name: profile.fullName,
        job_title: profile.jobTitle,
      })
      .eq('id', profile.id);
    if (error) throw new Error(error.message);
    return profile;
  }

  async saveCompanySettings(settings: CompanySettings): Promise<CompanySettings> {
    const { error } = await this.client.from('company_settings').upsert({
      id: settings.id,
      company_name: settings.companyName,
      rut: settings.rut,
      address: settings.address,
      phone: settings.phone,
      email: settings.email,
      logo_data_url: settings.logoDataUrl ?? '',
      transfer_holder: settings.transferHolder ?? '',
      transfer_rut: settings.transferRut ?? '',
      transfer_bank: settings.transferBank ?? '',
      transfer_account_type: settings.transferAccountType ?? '',
      transfer_account_number: settings.transferAccountNumber ?? '',
      transfer_email: settings.transferEmail ?? '',
      default_advance_percent: settings.defaultAdvancePercent ?? 40,
      default_estimated_duration: settings.defaultEstimatedDuration ?? '2 días hábiles',
      default_tax_percent: settings.defaultTaxPercent,
      default_quote_notes: settings.defaultQuoteNotes,
      updated_at: settings.updatedAt,
    });
    if (error) throw new Error(error.message);
    return settings;
  }

  subscribe(listener: (event: RealtimeNotification) => void): () => void {
    const tables = [
      'clients',
      'quotes',
      'quote_items',
      'projects',
      'project_assignments',
      'project_tasks',
      'project_notes',
      'project_expenses',
      'project_advances',
      'profiles',
      'company_settings',
      'apus',
      'apu_resources',
      'materials',
      'equipment_items',
      'labor_items',
      'stock_items',
      'stock_movements',
      'logistics_purchases',
      'finance_transactions',
      'finance_obligations',
      'finance_recurring_expenses',
    ];

    let disposed = false;
    let channel: RealtimeChannel | null = null;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    let pendingTables = new Set<string>();
    let pendingNotify = false;

    const flush = () => {
      if (disposed) return;
      debounceTimer = null;
      const changed = pendingTables;
      const shouldNotify = pendingNotify;
      pendingTables = new Set<string>();
      pendingNotify = false;
      if (changed.size === 0) return;
      const scopes = tablesToWorkspaceScopes(changed);
      const requiresAuthCheck = doesTableChangeRequireAuthCheck(changed);
      listener({
        type: 'STATE_UPDATED',
        summary: shouldNotify ? 'Actualización en tiempo real recibida' : '',
        scopes,
        requiresAuthCheck,
        timestamp: new Date().toISOString(),
      });
    };

    const scheduleTableChange = (table: string, shouldNotify: boolean) => {
      if (disposed) return;
      pendingTables.add(table);
      if (shouldNotify) pendingNotify = true;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(flush, 60);
    };

    const connect = async () => {
      const {
        data: { session },
      } = await this.client.auth.getSession();
      if (disposed || !session?.access_token) return;

      await this.client.realtime.setAuth(session.access_token);
      if (disposed) return;

      channel = this.client.channel(`workdesk-realtime-sync-${Date.now()}`);
      for (const table of tables) {
        channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => {
          scheduleTableChange(table, true);
        });
      }
      // Escuchar solo INSERT/DELETE para no crear bucles con last_seen_at (UPDATE)
      channel.on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'user_active_sessions' },
        () => {
          scheduleTableChange('user_active_sessions', false);
        },
      );
      channel.on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'user_active_sessions' },
        () => {
          scheduleTableChange('user_active_sessions', false);
        },
      );
      channel.subscribe();
    };

    void connect();

    const {
      data: { subscription: authSubscription },
    } = this.client.auth.onAuthStateChange((_event, session) => {
      if (disposed) return;
      if (session?.access_token) {
        void this.client.realtime.setAuth(session.access_token);
      }
    });

    return () => {
      disposed = true;
      if (debounceTimer) clearTimeout(debounceTimer);
      authSubscription.unsubscribe();
      if (channel) {
        void this.client.removeChannel(channel);
      }
    };
  }
}

function mapProfile(row: Record<string, unknown>): Profile {
  return {
    id: String(row.id),
    fullName: String(row.full_name ?? ''),
    email: String(row.email ?? ''),
    role: row.role === 'admin' ? 'admin' : 'employee',
    jobTitle: String(row.job_title ?? ''),
    active: Boolean(row.active ?? true),
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}
