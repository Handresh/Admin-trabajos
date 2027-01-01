import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import type {
  AppEnvironment,
  ApuInput,
  ClientInput,
  CompanySettings,
  ConvertQuoteToProjectInput,
  CreateProfileInput,
  DataMode,
  EquipmentItemInput,
  FinanceObligationInput,
  FinanceObligationPaymentInput,
  FinanceRecurringExpenseInput,
  FinanceTransactionInput,
  LaborItemInput,
  MaterialInput,
  Profile,
  ProjectEconomyEstimates,
  ProjectExpenseInput,
  ProjectInput,
  ProjectStatus,
  ProjectTaskInput,
  QuoteInput,
  QuoteStatus,
  RealtimeStatus,
  SessionAppName,
  StockItemInput,
  StockMovementInput,
  UpdateProjectTaskProgressInput,
  UserRole,
  WorkspaceSnapshot,
  WorkspaceSyncScope,
} from '@/domain/types';
import type {
  ApuImportRow,
  EquipmentImportRow,
  LaborImportRow,
  MaterialImportRow,
} from '@/domain/catalogExcelHelpers';
import { MUTATION_SYNC_SCOPES } from '@/domain/realtimeScopes';
import { SESSION_EXPIRED_MESSAGE } from '@/domain/sessionHelpers';
import type { DataRepository } from '@/application/ports/DataRepository';
import type { AppUseCases } from '@/application/services/AppUseCases';
import {
  getCachedAppDependencies,
  loadAppDependencies,
  type AppDependencies,
} from '@/infrastructure/repositoryFactory';

export type NavTab =
  | 'dashboard'
  | 'clients'
  | 'quotes'
  | 'projects'
  | 'logistics'
  | 'finance'
  | 'team';

export interface ToastMessage {
  id: string;
  title: string;
  tone: 'info' | 'success' | 'error';
}

interface AppContextValue {
  environment: AppEnvironment;
  mode: DataMode;
  loading: boolean;
  realtimeStatus: RealtimeStatus;
  currentUser: Profile | null;
  workspace: WorkspaceSnapshot | null;
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  notify: (title: string, tone?: ToastMessage['tone']) => void;
  refreshWorkspace: (silent?: boolean) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  authNotice: string | null;
  clearAuthNotice: () => void;
  forceReleaseUserSession: (targetUserId: string, appName?: SessionAppName) => Promise<void>;
  switchDemoUser: (userId: string) => Promise<void>;
  resetDemoData: () => Promise<void>;
  createClient: (input: ClientInput) => Promise<void>;
  updateClient: (clientId: string, input: ClientInput) => Promise<void>;
  deleteClient: (clientId: string) => Promise<void>;
  createQuote: (input: QuoteInput, submitForReview?: boolean) => Promise<void>;
  createQuoteVersion: (
    sourceQuoteId: string,
    input: QuoteInput,
    submitForReview?: boolean,
  ) => Promise<void>;
  updateQuote: (quoteId: string, input: QuoteInput) => Promise<void>;
  changeQuoteStatus: (quoteId: string, nextStatus: QuoteStatus) => Promise<void>;
  deleteQuote: (quoteId: string) => Promise<void>;
  convertQuoteToProject: (quoteId: string, input: ConvertQuoteToProjectInput) => Promise<void>;
  createDirectProject: (input: ProjectInput) => Promise<void>;
  updateProjectDetails: (projectId: string, input: Partial<ProjectInput>) => Promise<void>;
  updateProjectStatus: (projectId: string, status: ProjectStatus) => Promise<void>;
  toggleProjectTask: (projectId: string, taskId: string) => Promise<void>;
  addProjectTask: (projectId: string, input: string | ProjectTaskInput) => Promise<void>;
  updateProjectTaskProgress: (
    projectId: string,
    taskId: string,
    input: UpdateProjectTaskProgressInput,
  ) => Promise<void>;
  deleteProjectTask: (projectId: string, taskId: string) => Promise<void>;
  addProjectNote: (projectId: string, content: string) => Promise<void>;
  updateProjectEconomy: (
    projectId: string,
    budgetAmount: number | null,
    estimates: ProjectEconomyEstimates,
  ) => Promise<void>;
  addProjectExpense: (projectId: string, input: ProjectExpenseInput) => Promise<void>;
  deleteProjectExpense: (projectId: string, expenseId: string) => Promise<void>;
  deleteProjectAdvance: (projectId: string, advanceId: string) => Promise<void>;
  deleteProject: (projectId: string) => Promise<void>;
  createTeamMember: (input: CreateProfileInput) => Promise<void>;
  updateTeamMemberRole: (targetUserId: string, role: UserRole) => Promise<void>;
  toggleTeamMemberActive: (targetUserId: string) => Promise<void>;
  updateCompanySettings: (settings: Omit<CompanySettings, 'id' | 'updatedAt'>) => Promise<void>;
  createApu: (input: ApuInput) => Promise<void>;
  updateApu: (apuId: string, input: ApuInput) => Promise<void>;
  deleteApu: (apuId: string) => Promise<void>;
  importApus: (
    rows: ApuImportRow[],
  ) => Promise<{ updated: number; created: number; total: number }>;
  createMaterial: (input: MaterialInput) => Promise<void>;
  updateMaterial: (materialId: string, input: MaterialInput) => Promise<void>;
  deleteMaterial: (materialId: string) => Promise<void>;
  importMaterials: (
    rows: MaterialImportRow[],
  ) => Promise<{ updated: number; created: number; total: number }>;
  createEquipmentItem: (input: EquipmentItemInput) => Promise<void>;
  updateEquipmentItem: (equipmentItemId: string, input: EquipmentItemInput) => Promise<void>;
  deleteEquipmentItem: (equipmentItemId: string) => Promise<void>;
  importEquipmentItems: (
    rows: EquipmentImportRow[],
  ) => Promise<{ updated: number; created: number; total: number }>;
  createLaborItem: (input: LaborItemInput) => Promise<void>;
  updateLaborItem: (laborItemId: string, input: LaborItemInput) => Promise<void>;
  deleteLaborItem: (laborItemId: string) => Promise<void>;
  importLaborItems: (
    rows: LaborImportRow[],
  ) => Promise<{ updated: number; created: number; total: number }>;
  createStockItem: (input: StockItemInput) => Promise<void>;
  updateStockItem: (stockItemId: string, input: StockItemInput) => Promise<void>;
  deleteStockItem: (stockItemId: string) => Promise<void>;
  recordStockMovement: (input: StockMovementInput) => Promise<void>;
  deleteStockMovement: (movementId: string) => Promise<void>;
  createFinanceTransaction: (input: FinanceTransactionInput) => Promise<void>;
  updateFinanceTransaction: (txId: string, input: FinanceTransactionInput) => Promise<void>;
  deleteFinanceTransaction: (txId: string) => Promise<void>;
  createFinanceObligation: (input: FinanceObligationInput) => Promise<void>;
  updateFinanceObligation: (obligationId: string, input: FinanceObligationInput) => Promise<void>;
  registerObligationPayment: (
    obligationId: string,
    input: FinanceObligationPaymentInput,
  ) => Promise<void>;
  deleteFinanceObligation: (obligationId: string) => Promise<void>;
  createFinanceRecurringExpense: (input: FinanceRecurringExpenseInput) => Promise<void>;
  updateFinanceRecurringExpense: (
    itemId: string,
    input: FinanceRecurringExpenseInput,
  ) => Promise<void>;
  deleteFinanceRecurringExpense: (itemId: string) => Promise<void>;
  applyMonthlyRecurringExpenses: (monthKey: string) => Promise<number>;
  paySingleRecurringExpense: (
    recurringId: string,
    monthKey: string,
    receiptPath?: string,
  ) => Promise<void>;
  attachFinanceTransactionReceipt: (txId: string, receiptPath: string) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

const AppProviderInner: React.FC<{
  repo: DataRepository;
  useCases: AppUseCases;
  children: React.ReactNode;
}> = ({ repo, useCases, children }) => {

  const [loading, setLoading] = useState(true);
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'live',
  );
  const [currentUser, setCurrentUser] = useState<Profile | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const currentUserRef = useRef<Profile | null>(null);
  currentUserRef.current = currentUser;
  const syncInFlightRef = useRef(false);
  const pendingFullRef = useRef(false);
  const pendingAuthRef = useRef(false);
  const pendingScopesRef = useRef<Set<WorkspaceSyncScope>>(new Set());
  const lastActionCompletedAtRef = useRef(0);

  const clearAuthNotice = useCallback(() => {
    setAuthNotice(null);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (title: string, tone: ToastMessage['tone'] = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, tone }]);
      setTimeout(() => {
        dismissToast(id);
      }, 4000);
    },
    [dismissToast],
  );

  const loadForUser = useCallback(
    async (user: Profile | null, scopes?: WorkspaceSyncScope[]) => {
      if (!user) {
        setWorkspace(null);
        return;
      }
      const visible =
        scopes && scopes.length > 0
          ? await useCases.getVisibleWorkspaceForScopes(user, scopes)
          : await useCases.getVisibleWorkspace(user);
      setWorkspace(visible);
    },
    [useCases],
  );

  const refreshWorkspace = useCallback(
    async (
      silent = false,
      options?: { scopes?: WorkspaceSyncScope[]; checkAuth?: boolean },
    ) => {
      const requestedScopes = options?.scopes;
      const requestedAuth = options?.checkAuth ?? true;

      if (syncInFlightRef.current) {
        if (requestedAuth) pendingAuthRef.current = true;
        if (!requestedScopes || requestedScopes.length === 0) {
          pendingFullRef.current = true;
        } else {
          for (const s of requestedScopes) {
            pendingScopesRef.current.add(s);
          }
        }
        return;
      }

      syncInFlightRef.current = true;
      let currentScopes = requestedScopes;
      let currentCheckAuth = requestedAuth;

      try {
        while (true) {
          if (!silent) setRealtimeStatus('syncing');

          let user = currentUserRef.current;
          if (currentCheckAuth || !user) {
            user = await repo.getCurrentUser();
            currentUserRef.current = user;
            setCurrentUser(user);
            if (!user) {
              const notice = repo.consumeAuthNotice?.();
              if (notice) {
                setAuthNotice(notice);
                notify(notice, 'info');
              }
            }
          }

          await loadForUser(user, currentScopes);
          setRealtimeStatus('live');

          const hasPending =
            pendingFullRef.current ||
            pendingAuthRef.current ||
            pendingScopesRef.current.size > 0;
          if (!hasPending) break;

          currentCheckAuth = pendingAuthRef.current;
          currentScopes = pendingFullRef.current
            ? undefined
            : Array.from(pendingScopesRef.current);
          pendingFullRef.current = false;
          pendingAuthRef.current = false;
          pendingScopesRef.current.clear();
        }
      } catch (err) {
        setRealtimeStatus('offline');
        if (!silent) {
          notify(err instanceof Error ? err.message : 'Error al sincronizar datos', 'error');
        }
      } finally {
        syncInFlightRef.current = false;
      }
    },
    [loadForUser, notify, repo],
  );

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const user = await repo.getCurrentUser();
        if (!active) return;
        setCurrentUser(user);
        if (!user) {
          const notice = repo.consumeAuthNotice?.();
          if (notice) {
            setAuthNotice(notice);
          }
        }
        await loadForUser(user);
      } catch (err) {
        if (active) {
          if (typeof navigator !== 'undefined' && !navigator.onLine) {
            setRealtimeStatus('offline');
          }
          notify(err instanceof Error ? err.message : 'Error al iniciar la aplicación', 'error');
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [loadForUser, notify, repo]);

  const currentUserId = currentUser?.id;

  useEffect(() => {
    if (!currentUserId) return;

    const unsubscribe = repo.subscribe((event) => {
      void refreshWorkspace(true, {
        scopes: event.scopes,
        checkAuth: Boolean(event.requiresAuthCheck),
      });
      const isEcho = Date.now() - lastActionCompletedAtRef.current < 600;
      if (event.summary && !isEcho) {
        notify(`En vivo: ${event.summary}`, 'info');
      }
    });

    const handleSessionInvalidated = () => {
      if (!currentUserRef.current) return;
      currentUserRef.current = null;
      setCurrentUser(null);
      setWorkspace(null);
      const notice = repo.consumeAuthNotice?.() ?? SESSION_EXPIRED_MESSAGE;
      setAuthNotice(notice);
      notify(notice, 'info');
    };

    const checkInactivity = async (): Promise<boolean> => {
      if (repo.mode !== 'supabase' || !repo.checkSessionInactivity) return true;
      const stillActive = await repo.checkSessionInactivity();
      if (!stillActive) {
        handleSessionInvalidated();
      }
      return stillActive;
    };

    const handleActivity = () => {
      repo.recordUserActivity?.(handleSessionInvalidated);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void (async () => {
          const active = await checkInactivity();
          if (!active) return;
          if (typeof navigator !== 'undefined' && !navigator.onLine) {
            setRealtimeStatus('offline');
            return;
          }
          void refreshWorkspace(true);
        })();
      }
    };
    const handleFocus = () => {
      void checkInactivity();
    };
    const handleOnline = () => {
      void refreshWorkspace(true);
    };
    const handleOffline = () => {
      setRealtimeStatus('offline');
    };

    const activityEvents = ['pointerdown', 'keydown', 'touchstart', 'scroll'] as const;
    if (repo.mode === 'supabase') {
      for (const evt of activityEvents) {
        window.addEventListener(evt, handleActivity, { passive: true });
      }
    }
    const inactivityTimer =
      repo.mode === 'supabase'
        ? window.setInterval(() => {
            void checkInactivity();
          }, 60_000)
        : undefined;

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      unsubscribe();
      if (inactivityTimer !== undefined) {
        window.clearInterval(inactivityTimer);
      }
      if (repo.mode === 'supabase') {
        for (const evt of activityEvents) {
          window.removeEventListener(evt, handleActivity);
        }
      }
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [currentUserId, notify, refreshWorkspace, repo]);

  const runAction = useCallback(
    async (
      action: () => Promise<void>,
      successMessage?: string,
      scopes?: WorkspaceSyncScope[],
    ) => {
      try {
        setRealtimeStatus('syncing');
        await action();
        lastActionCompletedAtRef.current = Date.now();
        if (scopes && scopes.length > 0 && currentUserRef.current) {
          await loadForUser(currentUserRef.current, scopes);
        } else {
          const freshUser = await repo.getCurrentUser();
          currentUserRef.current = freshUser;
          setCurrentUser(freshUser);
          await loadForUser(freshUser);
        }
        setRealtimeStatus('live');
        if (successMessage) {
          notify(successMessage, 'success');
        }
      } catch (err) {
        setRealtimeStatus(
          typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'live',
        );
        const message = err instanceof Error ? err.message : 'No se pudo completar la acción.';
        notify(message, 'error');
        throw err;
      }
    },
    [loadForUser, notify, repo],
  );

  const signIn = async (email: string, password: string) => {
    setAuthNotice(null);
    await runAction(async () => {
      const user = await repo.signIn(email, password);
      setCurrentUser(user);
    }, 'Sesión iniciada');
  };

  const signOut = async () => {
    await repo.signOut();
    setCurrentUser(null);
    setWorkspace(null);
    setActiveTab('dashboard');
  };

  const switchDemoUser = async (userId: string) => {
    if (!repo.switchDemoUser) return;
    await runAction(async () => {
      const nextUser = await repo.switchDemoUser!(userId);
      setCurrentUser(nextUser);
      if (nextUser.role !== 'admin' && (activeTab === 'team' || activeTab === 'finance')) {
        setActiveTab('dashboard');
      }
    }, 'Cuenta de prueba cambiada en esta pestaña');
  };

  const resetDemoData = async () => {
    if (!repo.resetDemoData) return;
    await runAction(async () => {
      await repo.resetDemoData!();
    }, 'Datos de prueba restablecidos');
  };

  const requireUser = () => {
    if (!currentUser) throw new Error('Debes iniciar sesión.');
    return currentUser;
  };

  const value: AppContextValue = {
    environment: repo.environment,
    mode: repo.mode,
    loading,
    realtimeStatus,
    currentUser,
    workspace,
    activeTab,
    setActiveTab,
    toasts,
    dismissToast,
    notify,
    refreshWorkspace,
    signIn,
    signOut,
    authNotice,
    clearAuthNotice,
    forceReleaseUserSession: (targetUserId, appName) =>
      runAction(async () => {
        await useCases.forceReleaseUserSession(requireUser(), targetUserId, appName);
      }, 'Sesión remota cerrada correctamente', ['team']),
    switchDemoUser,
    resetDemoData,
    createClient: (input) =>
      runAction(async () => {
        await useCases.createClient(requireUser(), input);
      }, 'Cliente creado', ['clients']),
    updateClient: (clientId, input) =>
      runAction(async () => {
        await useCases.updateClient(requireUser(), clientId, input);
      }, 'Cliente actualizado', ['clients']),
    deleteClient: (clientId) =>
      runAction(async () => {
        await useCases.deleteClient(requireUser(), clientId);
      }, 'Cliente eliminado', MUTATION_SYNC_SCOPES.deleteClient),
    createQuote: (input, submitForReview = false) =>
      runAction(
        async () => {
          await useCases.createQuote(requireUser(), input, submitForReview);
        },
        submitForReview ? 'Presupuesto enviado a revisión' : 'Borrador de presupuesto guardado',
        ['quotes'],
      ),
    createQuoteVersion: (sourceQuoteId, input, submitForReview = false) =>
      runAction(
        async () => {
          await useCases.createQuoteVersion(
            requireUser(),
            sourceQuoteId,
            input,
            submitForReview,
          );
        },
        submitForReview
          ? 'Nueva versión enviada a revisión'
          : 'Nueva versión de cotización guardada',
        ['quotes'],
      ),
    updateQuote: (quoteId, input) =>
      runAction(async () => {
        await useCases.updateQuote(requireUser(), quoteId, input);
      }, 'Presupuesto actualizado', MUTATION_SYNC_SCOPES.updateQuote),
    changeQuoteStatus: (quoteId, nextStatus) =>
      runAction(async () => {
        await useCases.changeQuoteStatus(requireUser(), quoteId, nextStatus);
      }, 'Estado de presupuesto actualizado', ['quotes']),
    deleteQuote: (quoteId) =>
      runAction(async () => {
        await useCases.deleteQuote(requireUser(), quoteId);
      }, 'Presupuesto eliminado', MUTATION_SYNC_SCOPES.deleteQuote),
    convertQuoteToProject: (quoteId, input) =>
      runAction(async () => {
        await useCases.convertQuoteToProject(requireUser(), quoteId, input);
        setActiveTab('projects');
      }, 'Proyecto creado desde presupuesto', MUTATION_SYNC_SCOPES.convertQuoteToProject),
    createDirectProject: (input) =>
      runAction(async () => {
        await useCases.createDirectProject(requireUser(), input);
      }, 'Proyecto creado', ['projects']),
    updateProjectDetails: (projectId, input) =>
      runAction(async () => {
        await useCases.updateProjectDetails(requireUser(), projectId, input);
      }, 'Proyecto actualizado', ['projects']),
    updateProjectStatus: (projectId, status) =>
      runAction(async () => {
        await useCases.updateProjectStatus(requireUser(), projectId, status);
      }, undefined, ['projects']),
    toggleProjectTask: (projectId, taskId) =>
      runAction(async () => {
        await useCases.toggleProjectTask(requireUser(), projectId, taskId);
      }, undefined, ['projects']),
    addProjectTask: (projectId, input) =>
      runAction(async () => {
        await useCases.addProjectTask(requireUser(), projectId, input);
      }, undefined, ['projects']),
    updateProjectTaskProgress: (projectId, taskId, input) =>
      runAction(async () => {
        await useCases.updateProjectTaskProgress(requireUser(), projectId, taskId, input);
      }, undefined, ['projects']),
    deleteProjectTask: (projectId, taskId) =>
      runAction(async () => {
        await useCases.deleteProjectTask(requireUser(), projectId, taskId);
      }, undefined, ['projects']),
    addProjectNote: (projectId, content) =>
      runAction(async () => {
        await useCases.addProjectNote(requireUser(), projectId, content);
      }, undefined, ['projects']),
    updateProjectEconomy: (projectId, budgetAmount, estimates) =>
      runAction(async () => {
        await useCases.updateProjectEconomy(requireUser(), projectId, budgetAmount, estimates);
      }, 'Economía del proyecto actualizada', ['projects']),
    addProjectExpense: (projectId, input) =>
      runAction(async () => {
        await useCases.addProjectExpense(requireUser(), projectId, input);
      }, 'Gasto registrado en el proyecto', ['projects']),
    deleteProjectExpense: (projectId, expenseId) =>
      runAction(async () => {
        await useCases.deleteProjectExpense(requireUser(), projectId, expenseId);
      }, 'Gasto eliminado', ['projects']),
    deleteProjectAdvance: (projectId, advanceId) =>
      runAction(async () => {
        await useCases.deleteProjectAdvance(requireUser(), projectId, advanceId);
      }, 'Abono eliminado', ['projects']),
    deleteProject: (projectId) =>
      runAction(async () => {
        await useCases.deleteProject(requireUser(), projectId);
      }, 'Proyecto eliminado', MUTATION_SYNC_SCOPES.deleteProject),
    createTeamMember: (input) =>
      runAction(async () => {
        await useCases.createTeamMember(requireUser(), input);
      }, 'Usuario agregado al equipo', ['team']),
    updateTeamMemberRole: (targetUserId, role) =>
      runAction(async () => {
        await useCases.updateTeamMemberRole(requireUser(), targetUserId, role);
      }, 'Rol actualizado', ['team']),
    toggleTeamMemberActive: (targetUserId) =>
      runAction(async () => {
        await useCases.toggleTeamMemberActive(requireUser(), targetUserId);
      }, 'Estado de cuenta actualizado', ['team']),
    updateCompanySettings: (settings) =>
      runAction(async () => {
        await useCases.updateCompanySettings(requireUser(), settings);
      }, 'Datos de la empresa guardados', ['company']),
    createApu: (input) =>
      runAction(async () => {
        await useCases.createApu(requireUser(), input);
      }, 'APU guardado en biblioteca', ['apus']),
    updateApu: (apuId, input) =>
      runAction(async () => {
        await useCases.updateApu(requireUser(), apuId, input);
      }, 'APU actualizado', MUTATION_SYNC_SCOPES.updateApu),
    deleteApu: (apuId) =>
      runAction(async () => {
        await useCases.deleteApu(requireUser(), apuId);
      }, 'APU eliminado', MUTATION_SYNC_SCOPES.deleteApu),
    importApus: async (rows) => {
      let result = { updated: 0, created: 0, total: 0 };
      await runAction(
        async () => {
          result = await useCases.importApus(requireUser(), rows);
          notify(
            `APUs actualizados: ${result.updated} actualizado(s), ${result.created} nuevo(s).`,
            'success',
          );
        },
        undefined,
        MUTATION_SYNC_SCOPES.updateApu,
      );
      return result;
    },
    createMaterial: (input) =>
      runAction(async () => {
        await useCases.createMaterial(requireUser(), input);
      }, 'Material guardado', ['materials']),
    updateMaterial: (materialId, input) =>
      runAction(async () => {
        await useCases.updateMaterial(requireUser(), materialId, input);
      }, 'Material actualizado', ['materials']),
    deleteMaterial: (materialId) =>
      runAction(async () => {
        await useCases.deleteMaterial(requireUser(), materialId);
      }, 'Material eliminado', MUTATION_SYNC_SCOPES.deleteMaterial),
    importMaterials: async (rows) => {
      let result = { updated: 0, created: 0, total: 0 };
      await runAction(
        async () => {
          result = await useCases.importMaterials(requireUser(), rows);
          notify(
            `Materiales actualizados: ${result.updated} actualizado(s), ${result.created} nuevo(s).`,
            'success',
          );
        },
        undefined,
        ['materials'],
      );
      return result;
    },
    createEquipmentItem: (input) =>
      runAction(async () => {
        await useCases.createEquipmentItem(requireUser(), input);
      }, 'Equipo guardado', ['equipment']),
    updateEquipmentItem: (equipmentItemId, input) =>
      runAction(async () => {
        await useCases.updateEquipmentItem(requireUser(), equipmentItemId, input);
      }, 'Equipo actualizado', ['equipment']),
    deleteEquipmentItem: (equipmentItemId) =>
      runAction(async () => {
        await useCases.deleteEquipmentItem(requireUser(), equipmentItemId);
      }, 'Equipo eliminado', MUTATION_SYNC_SCOPES.deleteEquipmentItem),
    importEquipmentItems: async (rows) => {
      let result = { updated: 0, created: 0, total: 0 };
      await runAction(
        async () => {
          result = await useCases.importEquipmentItems(requireUser(), rows);
          notify(
            `Equipos actualizados: ${result.updated} actualizado(s), ${result.created} nuevo(s).`,
            'success',
          );
        },
        undefined,
        ['equipment'],
      );
      return result;
    },
    createLaborItem: (input) =>
      runAction(async () => {
        await useCases.createLaborItem(requireUser(), input);
      }, 'Mano de obra / servicio guardado', ['labor']),
    updateLaborItem: (laborItemId, input) =>
      runAction(async () => {
        await useCases.updateLaborItem(requireUser(), laborItemId, input);
      }, 'Mano de obra / servicio actualizado', ['labor']),
    deleteLaborItem: (laborItemId) =>
      runAction(async () => {
        await useCases.deleteLaborItem(requireUser(), laborItemId);
      }, 'Registro eliminado', MUTATION_SYNC_SCOPES.deleteLaborItem),
    importLaborItems: async (rows) => {
      let result = { updated: 0, created: 0, total: 0 };
      await runAction(
        async () => {
          result = await useCases.importLaborItems(requireUser(), rows);
          notify(
            `Mano de obra actualizada: ${result.updated} actualizado(s), ${result.created} nuevo(s).`,
            'success',
          );
        },
        undefined,
        ['labor'],
      );
      return result;
    },
    createStockItem: (input) =>
      runAction(async () => {
        await useCases.createStockItem(requireUser(), input);
      }, 'Insumo agregado al stock', ['logistics']),
    updateStockItem: (stockItemId, input) =>
      runAction(async () => {
        await useCases.updateStockItem(requireUser(), stockItemId, input);
      }, 'Stock actualizado', ['logistics']),
    deleteStockItem: (stockItemId) =>
      runAction(async () => {
        await useCases.deleteStockItem(requireUser(), stockItemId);
      }, 'Insumo eliminado del stock', ['logistics']),
    recordStockMovement: (input) =>
      runAction(async () => {
        await useCases.recordStockMovement(requireUser(), input);
      }, 'Movimiento de stock registrado', ['logistics']),
    deleteStockMovement: (movementId) =>
      runAction(async () => {
        await useCases.deleteStockMovement(requireUser(), movementId);
      }, 'Movimiento anulado y stock revertido', ['logistics']),
    createFinanceTransaction: (input) =>
      runAction(async () => {
        await useCases.createFinanceTransaction(requireUser(), input);
      }, 'Movimiento financiero registrado', ['finance']),
    updateFinanceTransaction: (txId, input) =>
      runAction(async () => {
        await useCases.updateFinanceTransaction(requireUser(), txId, input);
      }, 'Movimiento financiero actualizado', ['finance']),
    deleteFinanceTransaction: (txId) =>
      runAction(async () => {
        await useCases.deleteFinanceTransaction(requireUser(), txId);
      }, 'Movimiento financiero eliminado', ['finance']),
    createFinanceObligation: (input) =>
      runAction(async () => {
        await useCases.createFinanceObligation(requireUser(), input);
      }, 'Registro de cobro/pago creado', ['finance']),
    updateFinanceObligation: (obligationId, input) =>
      runAction(async () => {
        await useCases.updateFinanceObligation(requireUser(), obligationId, input);
      }, 'Registro actualizado', ['finance']),
    registerObligationPayment: (obligationId, input) =>
      runAction(async () => {
        await useCases.registerObligationPayment(requireUser(), obligationId, input);
      }, 'Pago registrado y reflejado en caja', ['finance']),
    deleteFinanceObligation: (obligationId) =>
      runAction(async () => {
        await useCases.deleteFinanceObligation(requireUser(), obligationId);
      }, 'Registro eliminado', ['finance']),
    createFinanceRecurringExpense: (input) =>
      runAction(async () => {
        await useCases.createFinanceRecurringExpense(requireUser(), input);
      }, 'Gasto fijo guardado', ['finance']),
    updateFinanceRecurringExpense: (itemId, input) =>
      runAction(async () => {
        await useCases.updateFinanceRecurringExpense(requireUser(), itemId, input);
      }, 'Gasto fijo actualizado', ['finance']),
    deleteFinanceRecurringExpense: (itemId) =>
      runAction(async () => {
        await useCases.deleteFinanceRecurringExpense(requireUser(), itemId);
      }, 'Gasto fijo eliminado', ['finance']),
    applyMonthlyRecurringExpenses: async (monthKey) => {
      let count = 0;
      await runAction(
        async () => {
          count = await useCases.applyMonthlyRecurringExpenses(requireUser(), monthKey);
          if (count === 0) {
            notify('Todos los gastos fijos activos ya estaban pagados en este mes.', 'info');
          }
        },
        undefined,
        ['finance'],
      );
      if (count > 0) {
        notify(`${count} gasto(s) fijo(s) pagado(s) en ${monthKey}`, 'success');
      }
      return count;
    },
    paySingleRecurringExpense: (recurringId, monthKey, receiptPath = '') =>
      runAction(async () => {
        await useCases.paySingleRecurringExpense(
          requireUser(),
          recurringId,
          monthKey,
          receiptPath,
        );
      }, 'Gasto fijo marcado como pagado', ['finance']),
    attachFinanceTransactionReceipt: (txId, receiptPath) =>
      runAction(async () => {
        await useCases.attachFinanceTransactionReceipt(requireUser(), txId, receiptPath);
      }, 'Comprobante de pago guardado', ['finance']),
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [deps, setDeps] = useState<AppDependencies | null>(() => getCachedAppDependencies());
  const [initError, setInitError] = useState<string | null>(null);

  useEffect(() => {
    if (deps) return;
    let active = true;
    loadAppDependencies()
      .then((loaded) => {
        if (active) setDeps(loaded);
      })
      .catch((err) => {
        if (active) {
          setInitError(err instanceof Error ? err.message : 'Error inicializando WorkDesk.');
        }
      });
    return () => {
      active = false;
    };
  }, [deps]);

  if (initError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F5F7] p-4">
        <div className="mac-surface px-6 py-4 text-sm font-medium text-[#C92A22]">
          {initError}
        </div>
      </div>
    );
  }

  if (!deps) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F5F7]">
        <div className="mac-surface px-6 py-4 text-sm font-medium text-[#6E6E73]">
          Cargando WorkDesk…
        </div>
      </div>
    );
  }

  return (
    <AppProviderInner repo={deps.repo} useCases={deps.useCases}>
      {children}
    </AppProviderInner>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp debe usarse dentro de AppProvider');
  }
  return ctx;
}
