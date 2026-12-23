import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type {
  AppEnvironment,
  ApuInput,
  ClientInput,
  CompanySettings,
  ConvertQuoteToProjectInput,
  CreateProfileInput,
  DataMode,
  FinanceObligationInput,
  FinanceObligationPaymentInput,
  FinanceRecurringExpenseInput,
  FinanceTransactionInput,
  LaborItemInput,
  MaterialInput,
  Profile,
  ProjectAdvanceInput,
  ProjectEconomyEstimates,
  ProjectExpenseInput,
  ProjectInput,
  ProjectStatus,
  QuoteInput,
  QuoteStatus,
  RealtimeStatus,
  SessionAppName,
  StockItemInput,
  StockMovementInput,
  UserRole,
  WorkspaceSnapshot,
} from '@/domain/types';
import { getAppUseCases, getDataRepository } from '@/infrastructure/repositoryFactory';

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
  signUp: (
    fullName: string,
    email: string,
    password: string,
  ) => Promise<{ needsEmailConfirmation: boolean }>;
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
  addProjectTask: (projectId: string, title: string) => Promise<void>;
  deleteProjectTask: (projectId: string, taskId: string) => Promise<void>;
  addProjectNote: (projectId: string, content: string) => Promise<void>;
  updateProjectEconomy: (
    projectId: string,
    budgetAmount: number | null,
    estimates: ProjectEconomyEstimates,
  ) => Promise<void>;
  addProjectExpense: (projectId: string, input: ProjectExpenseInput) => Promise<void>;
  deleteProjectExpense: (projectId: string, expenseId: string) => Promise<void>;
  addProjectAdvance: (projectId: string, input: ProjectAdvanceInput) => Promise<void>;
  deleteProjectAdvance: (projectId: string, advanceId: string) => Promise<void>;
  deleteProject: (projectId: string) => Promise<void>;
  createTeamMember: (input: CreateProfileInput) => Promise<void>;
  updateTeamMemberRole: (targetUserId: string, role: UserRole) => Promise<void>;
  toggleTeamMemberActive: (targetUserId: string) => Promise<void>;
  updateCompanySettings: (settings: Omit<CompanySettings, 'id' | 'updatedAt'>) => Promise<void>;
  createApu: (input: ApuInput) => Promise<void>;
  updateApu: (apuId: string, input: ApuInput) => Promise<void>;
  deleteApu: (apuId: string) => Promise<void>;
  createMaterial: (input: MaterialInput) => Promise<void>;
  updateMaterial: (materialId: string, input: MaterialInput) => Promise<void>;
  deleteMaterial: (materialId: string) => Promise<void>;
  createLaborItem: (input: LaborItemInput) => Promise<void>;
  updateLaborItem: (laborItemId: string, input: LaborItemInput) => Promise<void>;
  deleteLaborItem: (laborItemId: string) => Promise<void>;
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

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const repo = useMemo(() => getDataRepository(), []);
  const useCases = useMemo(() => getAppUseCases(), []);

  const [loading, setLoading] = useState(true);
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>('live');
  const [currentUser, setCurrentUser] = useState<Profile | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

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
    async (user: Profile | null) => {
      if (!user) {
        setWorkspace(null);
        return;
      }
      const visible = await useCases.getVisibleWorkspace(user);
      setWorkspace(visible);
    },
    [useCases],
  );

  const refreshWorkspace = useCallback(
    async (silent = false) => {
      try {
        if (!silent) setRealtimeStatus('syncing');
        const user = await repo.getCurrentUser();
        setCurrentUser(user);
        if (!user) {
          const notice = repo.consumeAuthNotice?.();
          if (notice) {
            setAuthNotice(notice);
            notify(notice, 'info');
          }
        }
        await loadForUser(user);
        setRealtimeStatus('live');
      } catch (err) {
        setRealtimeStatus('offline');
        if (!silent) {
          notify(err instanceof Error ? err.message : 'Error al sincronizar datos', 'error');
        }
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
      void refreshWorkspace(true);
      if (event.summary) {
        notify(`En vivo: ${event.summary}`, 'info');
      }
    });

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refreshWorkspace(true);
      }
    };
    const handleOnline = () => {
      void refreshWorkspace(true);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);

    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
    };
  }, [currentUserId, notify, refreshWorkspace, repo]);

  const runAction = useCallback(
    async (action: () => Promise<void>, successMessage?: string) => {
      try {
        setRealtimeStatus('syncing');
        await action();
        const freshUser = await repo.getCurrentUser();
        setCurrentUser(freshUser);
        await loadForUser(freshUser);
        setRealtimeStatus('live');
        if (successMessage) {
          notify(successMessage, 'success');
        }
      } catch (err) {
        setRealtimeStatus('live');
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

  const signUp = async (
    fullName: string,
    email: string,
    password: string,
  ): Promise<{ needsEmailConfirmation: boolean }> => {
    if (!repo.signUp) {
      throw new Error('El registro solo está disponible en modo Supabase.');
    }
    let needsEmailConfirmation = false;
    await runAction(async () => {
      const result = await repo.signUp!(fullName, email, password);
      needsEmailConfirmation = result.needsEmailConfirmation;
      if (result.profile) {
        setCurrentUser(result.profile);
      }
    }, 'Cuenta creada correctamente');
    return { needsEmailConfirmation };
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
    signUp,
    signOut,
    authNotice,
    clearAuthNotice,
    forceReleaseUserSession: (targetUserId, appName) =>
      runAction(async () => {
        await useCases.forceReleaseUserSession(requireUser(), targetUserId, appName);
      }, 'Sesión remota cerrada correctamente'),
    switchDemoUser,
    resetDemoData,
    createClient: (input) =>
      runAction(async () => {
        await useCases.createClient(requireUser(), input);
      }, 'Cliente creado'),
    updateClient: (clientId, input) =>
      runAction(async () => {
        await useCases.updateClient(requireUser(), clientId, input);
      }, 'Cliente actualizado'),
    deleteClient: (clientId) =>
      runAction(async () => {
        await useCases.deleteClient(requireUser(), clientId);
      }, 'Cliente eliminado'),
    createQuote: (input, submitForReview = false) =>
      runAction(
        async () => {
          await useCases.createQuote(requireUser(), input, submitForReview);
        },
        submitForReview ? 'Presupuesto enviado a revisión' : 'Borrador de presupuesto guardado',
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
      ),
    updateQuote: (quoteId, input) =>
      runAction(async () => {
        await useCases.updateQuote(requireUser(), quoteId, input);
      }, 'Presupuesto actualizado'),
    changeQuoteStatus: (quoteId, nextStatus) =>
      runAction(async () => {
        await useCases.changeQuoteStatus(requireUser(), quoteId, nextStatus);
      }, 'Estado de presupuesto actualizado'),
    deleteQuote: (quoteId) =>
      runAction(async () => {
        await useCases.deleteQuote(requireUser(), quoteId);
      }, 'Presupuesto eliminado'),
    convertQuoteToProject: (quoteId, input) =>
      runAction(async () => {
        await useCases.convertQuoteToProject(requireUser(), quoteId, input);
        setActiveTab('projects');
      }, 'Proyecto creado desde presupuesto'),
    createDirectProject: (input) =>
      runAction(async () => {
        await useCases.createDirectProject(requireUser(), input);
      }, 'Proyecto creado'),
    updateProjectDetails: (projectId, input) =>
      runAction(async () => {
        await useCases.updateProjectDetails(requireUser(), projectId, input);
      }, 'Proyecto actualizado'),
    updateProjectStatus: (projectId, status) =>
      runAction(async () => {
        await useCases.updateProjectStatus(requireUser(), projectId, status);
      }),
    toggleProjectTask: (projectId, taskId) =>
      runAction(async () => {
        await useCases.toggleProjectTask(requireUser(), projectId, taskId);
      }),
    addProjectTask: (projectId, title) =>
      runAction(async () => {
        await useCases.addProjectTask(requireUser(), projectId, title);
      }),
    deleteProjectTask: (projectId, taskId) =>
      runAction(async () => {
        await useCases.deleteProjectTask(requireUser(), projectId, taskId);
      }),
    addProjectNote: (projectId, content) =>
      runAction(async () => {
        await useCases.addProjectNote(requireUser(), projectId, content);
      }),
    updateProjectEconomy: (projectId, budgetAmount, estimates) =>
      runAction(async () => {
        await useCases.updateProjectEconomy(requireUser(), projectId, budgetAmount, estimates);
      }, 'Economía del proyecto actualizada'),
    addProjectExpense: (projectId, input) =>
      runAction(async () => {
        await useCases.addProjectExpense(requireUser(), projectId, input);
      }, 'Gasto registrado en el proyecto'),
    deleteProjectExpense: (projectId, expenseId) =>
      runAction(async () => {
        await useCases.deleteProjectExpense(requireUser(), projectId, expenseId);
      }, 'Gasto eliminado'),
    addProjectAdvance: (projectId, input) =>
      runAction(async () => {
        await useCases.addProjectAdvance(requireUser(), projectId, input);
      }, 'Abono registrado en el proyecto'),
    deleteProjectAdvance: (projectId, advanceId) =>
      runAction(async () => {
        await useCases.deleteProjectAdvance(requireUser(), projectId, advanceId);
      }, 'Abono eliminado'),
    deleteProject: (projectId) =>
      runAction(async () => {
        await useCases.deleteProject(requireUser(), projectId);
      }, 'Proyecto eliminado'),
    createTeamMember: (input) =>
      runAction(async () => {
        await useCases.createTeamMember(requireUser(), input);
      }, 'Usuario agregado al equipo'),
    updateTeamMemberRole: (targetUserId, role) =>
      runAction(async () => {
        await useCases.updateTeamMemberRole(requireUser(), targetUserId, role);
      }, 'Rol actualizado'),
    toggleTeamMemberActive: (targetUserId) =>
      runAction(async () => {
        await useCases.toggleTeamMemberActive(requireUser(), targetUserId);
      }, 'Estado de cuenta actualizado'),
    updateCompanySettings: (settings) =>
      runAction(async () => {
        await useCases.updateCompanySettings(requireUser(), settings);
      }, 'Datos de la empresa guardados'),
    createApu: (input) =>
      runAction(async () => {
        await useCases.createApu(requireUser(), input);
      }, 'APU guardado en biblioteca'),
    updateApu: (apuId, input) =>
      runAction(async () => {
        await useCases.updateApu(requireUser(), apuId, input);
      }, 'APU actualizado'),
    deleteApu: (apuId) =>
      runAction(async () => {
        await useCases.deleteApu(requireUser(), apuId);
      }, 'APU eliminado'),
    createMaterial: (input) =>
      runAction(async () => {
        await useCases.createMaterial(requireUser(), input);
      }, 'Material guardado'),
    updateMaterial: (materialId, input) =>
      runAction(async () => {
        await useCases.updateMaterial(requireUser(), materialId, input);
      }, 'Material actualizado'),
    deleteMaterial: (materialId) =>
      runAction(async () => {
        await useCases.deleteMaterial(requireUser(), materialId);
      }, 'Material eliminado'),
    createLaborItem: (input) =>
      runAction(async () => {
        await useCases.createLaborItem(requireUser(), input);
      }, 'Mano de obra / servicio guardado'),
    updateLaborItem: (laborItemId, input) =>
      runAction(async () => {
        await useCases.updateLaborItem(requireUser(), laborItemId, input);
      }, 'Mano de obra / servicio actualizado'),
    deleteLaborItem: (laborItemId) =>
      runAction(async () => {
        await useCases.deleteLaborItem(requireUser(), laborItemId);
      }, 'Registro eliminado'),
    createStockItem: (input) =>
      runAction(async () => {
        await useCases.createStockItem(requireUser(), input);
      }, 'Insumo agregado al stock'),
    updateStockItem: (stockItemId, input) =>
      runAction(async () => {
        await useCases.updateStockItem(requireUser(), stockItemId, input);
      }, 'Stock actualizado'),
    deleteStockItem: (stockItemId) =>
      runAction(async () => {
        await useCases.deleteStockItem(requireUser(), stockItemId);
      }, 'Insumo eliminado del stock'),
    recordStockMovement: (input) =>
      runAction(async () => {
        await useCases.recordStockMovement(requireUser(), input);
      }, 'Movimiento de stock registrado'),
    deleteStockMovement: (movementId) =>
      runAction(async () => {
        await useCases.deleteStockMovement(requireUser(), movementId);
      }, 'Movimiento anulado y stock revertido'),
    createFinanceTransaction: (input) =>
      runAction(async () => {
        await useCases.createFinanceTransaction(requireUser(), input);
      }, 'Movimiento financiero registrado'),
    updateFinanceTransaction: (txId, input) =>
      runAction(async () => {
        await useCases.updateFinanceTransaction(requireUser(), txId, input);
      }, 'Movimiento financiero actualizado'),
    deleteFinanceTransaction: (txId) =>
      runAction(async () => {
        await useCases.deleteFinanceTransaction(requireUser(), txId);
      }, 'Movimiento financiero eliminado'),
    createFinanceObligation: (input) =>
      runAction(async () => {
        await useCases.createFinanceObligation(requireUser(), input);
      }, 'Registro de cobro/pago creado'),
    updateFinanceObligation: (obligationId, input) =>
      runAction(async () => {
        await useCases.updateFinanceObligation(requireUser(), obligationId, input);
      }, 'Registro actualizado'),
    registerObligationPayment: (obligationId, input) =>
      runAction(async () => {
        await useCases.registerObligationPayment(requireUser(), obligationId, input);
      }, 'Pago registrado y reflejado en caja'),
    deleteFinanceObligation: (obligationId) =>
      runAction(async () => {
        await useCases.deleteFinanceObligation(requireUser(), obligationId);
      }, 'Registro eliminado'),
    createFinanceRecurringExpense: (input) =>
      runAction(async () => {
        await useCases.createFinanceRecurringExpense(requireUser(), input);
      }, 'Gasto fijo guardado'),
    updateFinanceRecurringExpense: (itemId, input) =>
      runAction(async () => {
        await useCases.updateFinanceRecurringExpense(requireUser(), itemId, input);
      }, 'Gasto fijo actualizado'),
    deleteFinanceRecurringExpense: (itemId) =>
      runAction(async () => {
        await useCases.deleteFinanceRecurringExpense(requireUser(), itemId);
      }, 'Gasto fijo eliminado'),
    applyMonthlyRecurringExpenses: async (monthKey) => {
      let count = 0;
      await runAction(async () => {
        count = await useCases.applyMonthlyRecurringExpenses(requireUser(), monthKey);
        if (count === 0) {
          notify('Todos los gastos fijos activos ya estaban pagados en este mes.', 'info');
        }
      });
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
      }, 'Gasto fijo marcado como pagado'),
    attachFinanceTransactionReceipt: (txId, receiptPath) =>
      runAction(async () => {
        await useCases.attachFinanceTransactionReceipt(requireUser(), txId, receiptPath);
      }, 'Comprobante de pago guardado'),
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp debe usarse dentro de AppProvider');
  }
  return ctx;
}
