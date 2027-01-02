import React, { useMemo, useRef, useState } from 'react';
import {
  Calculator,
  CheckCircle2,
  CopyPlus,
  Download,
  Eye,
  FileText,
  FolderPlus,
  HardHat,
  History,
  Layers,
  Package,
  Paperclip,
  Pencil,
  Plus,
  ScrollText,
  Search,
  Send,
  Trash2,
  Upload,
  Wrench,
  XCircle,
} from 'lucide-react';
import { searchApus } from '@/domain/apuCalculator';
import type {
  ApuImportRow,
  CatalogExcelKind,
  EquipmentImportRow,
  LaborImportRow,
  MaterialImportRow,
} from '@/domain/catalogExcelHelpers';
import { getClientDisplayName, getClientPrimaryAddress } from '@/domain/clientHelpers';
import {
  DEFAULT_TAX_PERCENT,
  formatCLP,
  formatDateCL,
  getTodayISO,
  roundCLP,
} from '@/domain/currency';
import { searchEquipmentItems } from '@/domain/equipmentHelpers';
import {
  LABOR_CATEGORY_LABELS,
  searchLaborItems,
} from '@/domain/laborHelpers';
import { searchMaterials } from '@/domain/materialHelpers';
import {
  canApproveOrRejectQuote,
  canConvertQuoteToProject,
  canCreateQuote,
  canCreateQuoteVersion,
  canDeleteQuote,
  canEditQuote,
  canManageApus,
  canManageEquipmentItems,
  canManageLaborItems,
  canManageMaterials,
  canSubmitQuoteForReview,
  isAdmin,
} from '@/domain/permissions';
import { calculateQuoteTotals } from '@/domain/quoteCalculator';
import {
  buildQuoteTableRows,
  DEFAULT_ADVANCE_PERCENT,
  DEFAULT_ESTIMATED_DURATION,
  DEFAULT_QUOTE_TERMS_TEMPLATE,
} from '@/domain/quotePdfHelpers';
import { sortMostRecentFirst } from '@/domain/sorting';
import {
  formatQuoteVersionTag,
  generateNextQuoteVersion,
  getQuoteFamilyKey,
  getQuoteVersions,
  groupQuotesByLatestVersion,
} from '@/domain/quoteVersioning';
import type {
  Apu,
  ApuInput,
  ConvertQuoteToProjectInput,
  DocumentAttachment,
  EquipmentItem,
  EquipmentItemInput,
  LaborCategory,
  LaborItem,
  LaborItemInput,
  Material,
  MaterialInput,
  ProjectPriority,
  Quote,
  QuoteItemInput,
  QuoteStatus,
} from '@/domain/types';
import { QUOTE_STATUS_META } from '@/domain/workflows';
import { useApp } from '@/state/AppContext';
import { removeDocumentFiles } from '@/infrastructure/supabase/documentStorage';
import { ApuEditorModal } from '@/ui/components/ApuEditorModal';
import { ApuPickerModal } from '@/ui/components/ApuPickerModal';
import { CatalogExcelImportModal } from '@/ui/components/CatalogExcelImportModal';
import { CurrencyInput } from '@/ui/components/CurrencyInput';
import { DocumentAttachmentsSection } from '@/ui/components/DocumentAttachmentsSection';
import { EmptyState } from '@/ui/components/EmptyState';
import { EquipmentEditorModal } from '@/ui/components/EquipmentEditorModal';
import { LaborEditorModal } from '@/ui/components/LaborEditorModal';
import { MacSelect } from '@/ui/components/MacSelect';
import { MaterialEditorModal } from '@/ui/components/MaterialEditorModal';
import { Modal } from '@/ui/components/Modal';
import { QuotePreviewModal } from '@/ui/components/QuotePreviewModal';
import { StatusBadge } from '@/ui/components/StatusBadge';

type FilterStatus = 'all' | QuoteStatus;
type SectionTab = 'quotes' | 'apus' | 'materials' | 'equipment' | 'labor';

interface QuoteFormState {
  clientId: string;
  title: string;
  description: string;
  validUntil: string;
  profitMarginPercent: string;
  discountPercent: string;
  taxPercent: number;
  advancePercent: string;
  estimatedDuration: string;
  notes: string;
  items: QuoteItemInput[];
  attachments: DocumentAttachment[];
}

export const QuotesPage: React.FC = () => {
  const {
    environment,
    currentUser,
    workspace,
    createQuote,
    createQuoteVersion,
    updateQuote,
    changeQuoteStatus,
    deleteQuote,
    convertQuoteToProject,
    createApu,
    updateApu,
    deleteApu,
    importApus,
    createMaterial,
    updateMaterial,
    deleteMaterial,
    importMaterials,
    createEquipmentItem,
    updateEquipmentItem,
    deleteEquipmentItem,
    importEquipmentItems,
    createLaborItem,
    updateLaborItem,
    deleteLaborItem,
    importLaborItems,
    notify,
  } = useApp();

  const [sectionTab, setSectionTab] = useState<SectionTab>('quotes');
  const [excelImportKind, setExcelImportKind] = useState<CatalogExcelKind | null>(null);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [apuSearch, setApuSearch] = useState('');
  const [apuEditorOpen, setApuEditorOpen] = useState(false);
  const [editingApu, setEditingApu] = useState<Apu | null>(null);
  const [duplicatingApu, setDuplicatingApu] = useState<Apu | null>(null);
  const [apuPickerOpen, setApuPickerOpen] = useState(false);
  const [materialSearch, setMaterialSearch] = useState('');
  const [materialEditorOpen, setMaterialEditorOpen] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<Material | null>(null);
  const [equipmentSearch, setEquipmentSearch] = useState('');
  const [equipmentEditorOpen, setEquipmentEditorOpen] = useState(false);
  const [editingEquipmentItem, setEditingEquipmentItem] = useState<EquipmentItem | null>(null);
  const [laborSearch, setLaborSearch] = useState('');
  const [laborCategoryFilter, setLaborCategoryFilter] = useState<'all' | LaborCategory>('all');
  const [laborEditorOpen, setLaborEditorOpen] = useState(false);
  const [editingLaborItem, setEditingLaborItem] = useState<LaborItem | null>(null);

  const [filter, setFilter] = useState<FilterStatus>('all');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingQuote, setEditingQuote] = useState<Quote | null>(null);
  const [versionSourceQuote, setVersionSourceQuote] = useState<Quote | null>(null);
  const [previewQuote, setPreviewQuote] = useState<Quote | null>(null);
  const [saving, setSaving] = useState(false);
  const sessionUploadedPathsRef = useRef<string[]>([]);

  const [convertModalQuote, setConvertModalQuote] = useState<Quote | null>(null);
  const [convertForm, setConvertForm] = useState<ConvertQuoteToProjectInput>({
    title: '',
    description: '',
    address: '',
    priority: 'media',
    startDate: getTodayISO(),
    dueDate: '',
    assignedUserIds: [],
    importItemsAsTasks: true,
  });

  const [form, setForm] = useState<QuoteFormState>({
    clientId: '',
    title: '',
    description: '',
    validUntil: '',
    profitMarginPercent: '',
    discountPercent: '',
    taxPercent: DEFAULT_TAX_PERCENT,
    advancePercent: String(DEFAULT_ADVANCE_PERCENT),
    estimatedDuration: DEFAULT_ESTIMATED_DURATION,
    notes: '',
    items: [{ description: '', quantity: 1, unitPrice: 0, unit: 'GL' }],
    attachments: [],
  });

  const quoteFamilies = useMemo(() => {
    if (!workspace) return [];
    return groupQuotesByLatestVersion(workspace.quotes);
  }, [workspace]);

  const familyCountByKey = useMemo(() => {
    const map = new Map<string, number>();
    for (const group of quoteFamilies) {
      map.set(group.familyKey, group.versionCount);
    }
    return map;
  }, [quoteFamilies]);

  const filteredQuotes = useMemo(() => {
    if (!workspace) return [];
    if (filter === 'all') return quoteFamilies.map((g) => g.latest);
    return sortMostRecentFirst(workspace.quotes.filter((q) => q.status === filter));
  }, [filter, quoteFamilies, workspace]);

  const filteredApus = useMemo(() => {
    if (!workspace) return [];
    return searchApus(workspace.apus, apuSearch);
  }, [apuSearch, workspace]);

  const filteredMaterials = useMemo(() => {
    if (!workspace) return [];
    return searchMaterials(workspace.materials, materialSearch);
  }, [materialSearch, workspace]);

  const filteredEquipmentItems = useMemo(() => {
    if (!workspace) return [];
    return searchEquipmentItems(workspace.equipmentItems ?? [], equipmentSearch);
  }, [equipmentSearch, workspace]);

  const handleExportCatalogExcel = async (
    kind: CatalogExcelKind,
    templateOnly = false,
  ) => {
    if (!admin || !workspace) return;
    setExportingExcel(true);
    try {
      const excel = await import('@/infrastructure/excel/catalogExcel');
      if (kind === 'materials') {
        await excel.exportMaterialsToExcel(workspace.materials, { templateOnly });
      } else if (kind === 'equipment') {
        await excel.exportEquipmentToExcel(workspace.equipmentItems ?? [], { templateOnly });
      } else if (kind === 'apus') {
        await excel.exportApusToExcel(
          workspace.apus,
          {
            materials: workspace.materials,
            equipmentItems: workspace.equipmentItems ?? [],
            laborItems: workspace.laborItems,
          },
          { templateOnly },
        );
      } else {
        await excel.exportLaborToExcel(workspace.laborItems, { templateOnly });
      }
      notify(
        templateOnly ? 'Plantilla Excel descargada.' : 'Respaldo Excel descargado.',
        'success',
      );
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'No se pudo generar el archivo Excel.',
        'error',
      );
    } finally {
      setExportingExcel(false);
    }
  };

  if (!currentUser || !workspace) return null;

  const admin = isAdmin(currentUser);
  const manageApus = canManageApus(currentUser);
  const manageMaterials = canManageMaterials(currentUser);
  const manageEquipment = canManageEquipmentItems(currentUser);
  const manageLabor = canManageLaborItems(currentUser);
  const clientById = new Map(workspace.clients.map((c) => [c.id, c]));
  const profileById = new Map(workspace.profiles.map((p) => [p.id, p]));

  const parsedProfit = admin ? Math.max(0, Number(form.profitMarginPercent) || 0) : 0;
  const parsedDiscount = Math.min(100, Math.max(0, Number(form.discountPercent) || 0));
  const parsedAdvance = Math.min(100, Math.max(0, Number(form.advancePercent) || 0));

  const liveTotals = calculateQuoteTotals(
    form.items,
    parsedDiscount,
    form.taxPercent,
    parsedProfit,
  );
  const advanceAmountCLP = roundCLP((liveTotals.total * parsedAdvance) / 100);
  const editorItemRows = buildQuoteTableRows(liveTotals.itemsWithSubtotal);
  const itemDisplayCodeByIndex = (() => {
    const codes: string[] = [];
    let itemIdx = 0;
    for (const row of editorItemRows) {
      if (row.kind === 'item') {
        codes[itemIdx] = row.code;
        itemIdx += 1;
      }
    }
    return codes;
  })();
  const isFormReadOnly = versionSourceQuote
    ? false
    : editingQuote
      ? !canEditQuote(currentUser, editingQuote)
      : false;

  const activeVersionTarget = editingQuote ?? versionSourceQuote;
  const familyVersions = activeVersionTarget
    ? getQuoteVersions(activeVersionTarget, workspace.quotes)
    : [];
  const pendingNextVersion = versionSourceQuote
    ? generateNextQuoteVersion(versionSourceQuote, workspace.quotes)
    : null;

  const openCreate = () => {
    sessionUploadedPathsRef.current = [];
    setEditingQuote(null);
    setVersionSourceQuote(null);
    setForm({
      clientId: workspace.clients[0]?.id ?? '',
      title: '',
      description: '',
      validUntil: getTodayISO(15),
      profitMarginPercent: '',
      discountPercent: '',
      taxPercent: workspace.company.defaultTaxPercent ?? DEFAULT_TAX_PERCENT,
      advancePercent: String(
        workspace.company.defaultAdvancePercent ?? DEFAULT_ADVANCE_PERCENT,
      ),
      estimatedDuration:
        workspace.company.defaultEstimatedDuration ?? DEFAULT_ESTIMATED_DURATION,
      notes: workspace.company.defaultQuoteNotes,
      items: [{ description: '', quantity: 1, unitPrice: 0, unit: 'GL' }],
      attachments: [],
    });
    setEditorOpen(true);
  };

  const openQuote = (quote: Quote) => {
    sessionUploadedPathsRef.current = [];
    setVersionSourceQuote(null);
    setEditingQuote(quote);
    setForm({
      clientId: quote.clientId,
      title: quote.title,
      description: quote.description,
      validUntil: quote.validUntil ?? '',
      profitMarginPercent:
        admin && quote.profitMarginPercent && quote.profitMarginPercent > 0
          ? String(quote.profitMarginPercent)
          : '',
      discountPercent: quote.discountPercent > 0 ? String(quote.discountPercent) : '',
      taxPercent: quote.taxPercent,
      advancePercent: String(
        quote.advancePercent !== undefined
          ? quote.advancePercent
          : workspace.company.defaultAdvancePercent ?? DEFAULT_ADVANCE_PERCENT,
      ),
      estimatedDuration:
        quote.estimatedDuration !== undefined
          ? quote.estimatedDuration
          : workspace.company.defaultEstimatedDuration ?? DEFAULT_ESTIMATED_DURATION,
      notes: quote.notes,
      items:
        quote.items.length > 0
          ? quote.items.map((item) => ({
              id: item.id,
              description: item.description,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              apuId: item.apuId ?? null,
              apuCode: item.apuCode ?? null,
              unit: item.unit ?? '',
              sectionTitle: item.sectionTitle ?? '',
            }))
          : [{ description: '', quantity: 1, unitPrice: 0, unit: 'GL' }],
      attachments: quote.attachments ?? [],
    });
    setEditorOpen(true);
  };

  const openCreateVersion = (sourceQuote: Quote) => {
    if (!canCreateQuoteVersion(currentUser, sourceQuote)) return;
    sessionUploadedPathsRef.current = [];
    setEditingQuote(null);
    setVersionSourceQuote(sourceQuote);
    setForm({
      clientId: sourceQuote.clientId,
      title: sourceQuote.title,
      description: sourceQuote.description,
      validUntil: sourceQuote.validUntil ?? '',
      profitMarginPercent:
        admin && sourceQuote.profitMarginPercent && sourceQuote.profitMarginPercent > 0
          ? String(sourceQuote.profitMarginPercent)
          : '',
      discountPercent: sourceQuote.discountPercent > 0 ? String(sourceQuote.discountPercent) : '',
      taxPercent: sourceQuote.taxPercent,
      advancePercent: String(
        sourceQuote.advancePercent !== undefined
          ? sourceQuote.advancePercent
          : workspace.company.defaultAdvancePercent ?? DEFAULT_ADVANCE_PERCENT,
      ),
      estimatedDuration:
        sourceQuote.estimatedDuration !== undefined
          ? sourceQuote.estimatedDuration
          : workspace.company.defaultEstimatedDuration ?? DEFAULT_ESTIMATED_DURATION,
      notes: sourceQuote.notes,
      items:
        sourceQuote.items.length > 0
          ? sourceQuote.items.map((item) => ({
              description: item.description,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              apuId: item.apuId ?? null,
              apuCode: item.apuCode ?? null,
              unit: item.unit ?? '',
              sectionTitle: item.sectionTitle ?? '',
            }))
          : [{ description: '', quantity: 1, unitPrice: 0, unit: 'GL' }],
      attachments: sourceQuote.attachments ?? [],
    });
    setEditorOpen(true);
  };

  const openConvertModal = (quote: Quote) => {
    const client = clientById.get(quote.clientId);
    setConvertModalQuote(quote);
    setConvertForm({
      title: quote.title,
      description: quote.description,
      address: getClientPrimaryAddress(client),
      priority: 'media',
      startDate: getTodayISO(),
      dueDate: getTodayISO(14),
      assignedUserIds: [],
      importItemsAsTasks: true,
    });
  };

  const updateItem = (index: number, patch: Partial<QuoteItemInput>) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((item, idx) => (idx === index ? { ...item, ...patch } : item)),
    }));
  };

  const addItemRow = () => {
    setForm((prev) => {
      const lastSection = prev.items[prev.items.length - 1]?.sectionTitle?.trim() || '';
      return {
        ...prev,
        items: [
          ...prev.items,
          {
            description: '',
            quantity: 1,
            unitPrice: 0,
            unit: 'GL',
            ...(lastSection ? { sectionTitle: lastSection } : {}),
          },
        ],
      };
    });
  };

  const addSectionBlock = () => {
    setForm((prev) => {
      const existingSections = new Set(
        prev.items.map((i) => i.sectionTitle?.trim()).filter((s): s is string => Boolean(s)),
      );
      const nextNum = existingSections.size + 1;
      const defaultTitle = `Partida ${nextNum}`;
      const hasOnlyBlankRow =
        prev.items.length === 1 &&
        !prev.items[0].description.trim() &&
        prev.items[0].unitPrice === 0 &&
        !prev.items[0].apuId &&
        !prev.items[0].sectionTitle?.trim();

      if (hasOnlyBlankRow) {
        return {
          ...prev,
          items: [{ ...prev.items[0], sectionTitle: defaultTitle, unit: prev.items[0].unit || 'GL' }],
        };
      }
      return {
        ...prev,
        items: [
          ...prev.items,
          {
            description: '',
            quantity: 1,
            unitPrice: 0,
            unit: 'GL',
            sectionTitle: defaultTitle,
          },
        ],
      };
    });
  };

  const addItemInSection = (insertAfterIdx: number, sectionTitle: string) => {
    setForm((prev) => {
      const next = [...prev.items];
      next.splice(insertAfterIdx + 1, 0, {
        description: '',
        quantity: 1,
        unitPrice: 0,
        unit: 'GL',
        sectionTitle,
      });
      return { ...prev, items: next };
    });
  };

  const updateSectionTitleGroup = (startIdx: number, endIdx: number, nextTitle: string) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((item, idx) =>
        idx >= startIdx && idx <= endIdx ? { ...item, sectionTitle: nextTitle } : item,
      ),
    }));
  };

  const removeItemRow = (index: number) => {
    setForm((prev) => {
      if (prev.items.length <= 1) {
        return {
          ...prev,
          items: [{ description: '', quantity: 1, unitPrice: 0, unit: 'GL' }],
        };
      }
      return {
        ...prev,
        items: prev.items.filter((_, idx) => idx !== index),
      };
    });
  };

  const handleAddApuToQuote = (apu: Apu) => {
    setForm((prev) => {
      const hasOnlyBlankRow =
        prev.items.length === 1 &&
        !prev.items[0].description.trim() &&
        prev.items[0].unitPrice === 0 &&
        !prev.items[0].apuId;

      const lastSection = prev.items[prev.items.length - 1]?.sectionTitle?.trim() || '';
      const newItem: QuoteItemInput = {
        description: apu.name,
        quantity: 1,
        unitPrice: apu.unitPrice,
        apuId: apu.id,
        apuCode: apu.code,
        unit: apu.unit,
        ...(lastSection ? { sectionTitle: lastSection } : {}),
      };

      return {
        ...prev,
        items: hasOnlyBlankRow ? [newItem] : [...prev.items, newItem],
      };
    });
  };

  const handleRemoveApuFromQuote = (apuId: string) => {
    setForm((prev) => {
      const remaining = prev.items.filter((item) => item.apuId !== apuId);
      return {
        ...prev,
        items:
          remaining.length > 0
            ? remaining
            : [{ description: '', quantity: 1, unitPrice: 0, unit: 'GL' }],
      };
    });
  };

  const selectedApuIds = form.items
    .map((item) => item.apuId)
    .filter((id): id is string => Boolean(id));

  const openCreateApu = () => {
    setEditingApu(null);
    setDuplicatingApu(null);
    setApuEditorOpen(true);
  };

  const openEditApu = (apu: Apu) => {
    setDuplicatingApu(null);
    setEditingApu(apu);
    setApuEditorOpen(true);
  };

  const openDuplicateApu = (apu: Apu) => {
    setEditingApu(null);
    setDuplicatingApu(apu);
    setApuEditorOpen(true);
  };

  const closeApuEditor = () => {
    setApuEditorOpen(false);
    setEditingApu(null);
    setDuplicatingApu(null);
  };

  const handleSaveApu = async (input: ApuInput, existingId?: string) => {
    if (existingId) {
      await updateApu(existingId, input);
    } else {
      await createApu(input);
    }
  };

  const handleSaveMaterial = async (input: MaterialInput, existingId?: string) => {
    if (existingId) {
      await updateMaterial(existingId, input);
    } else {
      await createMaterial(input);
    }
  };

  const handleSaveEquipmentItem = async (
    input: EquipmentItemInput,
    existingId?: string,
  ) => {
    if (existingId) {
      await updateEquipmentItem(existingId, input);
    } else {
      await createEquipmentItem(input);
    }
  };

  const handleSaveLaborItem = async (input: LaborItemInput, existingId?: string) => {
    if (existingId) {
      await updateLaborItem(existingId, input);
    } else {
      await createLaborItem(input);
    }
  };

  const filteredLaborItems = searchLaborItems(
    workspace.laborItems,
    laborSearch,
    laborCategoryFilter,
  );

  const handleSave = async (submitForReview = false) => {
    setSaving(true);
    try {
      const payload = {
        clientId: form.clientId,
        title: form.title,
        description: form.description,
        validUntil: form.validUntil || null,
        items: form.items.filter((i) => i.description.trim().length > 0),
        profitMarginPercent: parsedProfit,
        discountPercent: parsedDiscount,
        taxPercent: form.taxPercent,
        advancePercent: parsedAdvance,
        estimatedDuration: form.estimatedDuration.trim(),
        notes: form.notes,
        attachments: form.attachments,
      };
      if (versionSourceQuote) {
        await createQuoteVersion(versionSourceQuote.id, payload, submitForReview);
      } else if (editingQuote) {
        await updateQuote(editingQuote.id, payload);
        if (submitForReview && canSubmitQuoteForReview(currentUser, editingQuote)) {
          await changeQuoteStatus(editingQuote.id, 'en_revision');
        }
      } else {
        await createQuote(payload, submitForReview);
      }
      const savedSet = new Set(payload.attachments.map((a) => a.storagePath));
      const abandoned = sessionUploadedPathsRef.current.filter((p) => !savedSet.has(p));
      if (abandoned.length > 0) {
        void removeDocumentFiles(abandoned);
      }
      sessionUploadedPathsRef.current = [];
      setVersionSourceQuote(null);
      setEditorOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const closeQuoteEditor = () => {
    if (sessionUploadedPathsRef.current.length > 0) {
      void removeDocumentFiles(sessionUploadedPathsRef.current);
      sessionUploadedPathsRef.current = [];
    }
    setVersionSourceQuote(null);
    setEditorOpen(false);
  };

  const handleDeleteQuote = (quote: Quote, closeEditorAfter = false) => {
    const linkedProject = workspace.projects.find(
      (p) => p.id === quote.convertedProjectId || p.quoteId === quote.id,
    );
    let confirmMsg = `¿Eliminar la cotización ${quote.quoteNumber}?`;
    if (environment === 'demo' && linkedProject) {
      const projectObligations = workspace.financeObligations.filter(
        (o) => o.projectId === linkedProject.id,
      );
      const obligationIds = new Set(projectObligations.map((o) => o.id));
      const projectTransactions = workspace.financeTransactions.filter(
        (tx) =>
          tx.projectId === linkedProject.id ||
          (tx.obligationId !== null && obligationIds.has(tx.obligationId)),
      );
      const detailParts: string[] = [
        `el proyecto vinculado ${linkedProject.projectNumber} (${linkedProject.title})`,
        'sus gastos y abonos',
      ];
      if (projectTransactions.length > 0) {
        detailParts.push(`${projectTransactions.length} movimiento(s) de Finanzas`);
      }
      if (projectObligations.length > 0) {
        detailParts.push(`${projectObligations.length} cobro(s)/pago(s) de Finanzas`);
      }
      confirmMsg = `MODO PRUEBA: ¿Eliminar la cotización ${quote.quoteNumber}?\n\nTambién se eliminarán: ${detailParts.join(', ')}.`;
    }
    if (window.confirm(confirmMsg)) {
      void deleteQuote(quote.id).then(() => {
        if (closeEditorAfter) setEditorOpen(false);
      });
    }
  };

  const handleConvertSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertModalQuote) return;
    setSaving(true);
    try {
      await convertQuoteToProject(convertModalQuote.id, convertForm);
      setConvertModalQuote(null);
      setEditorOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const toggleAssignee = (userId: string) => {
    setConvertForm((prev) => ({
      ...prev,
      assignedUserIds: prev.assignedUserIds.includes(userId)
        ? prev.assignedUserIds.filter((id) => id !== userId)
        : [...prev.assignedUserIds, userId],
    }));
  };

  const filterOptions = [
    { value: 'all' as const, label: 'Todos', count: quoteFamilies.length },
    {
      value: 'borrador' as const,
      label: 'Borradores',
      count: workspace.quotes.filter((q) => q.status === 'borrador').length,
    },
    {
      value: 'en_revision' as const,
      label: 'En revisión',
      count: workspace.quotes.filter((q) => q.status === 'en_revision').length,
    },
    {
      value: 'enviado' as const,
      label: 'Enviados',
      count: workspace.quotes.filter((q) => q.status === 'enviado').length,
    },
    {
      value: 'aprobado' as const,
      label: 'Aprobados',
      count: workspace.quotes.filter((q) => q.status === 'aprobado').length,
    },
    {
      value: 'rechazado' as const,
      label: 'Rechazados',
      count: workspace.quotes.filter((q) => q.status === 'rechazado').length,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Barra principal de pestañas de Presupuestos */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-[11px] bg-black/[0.055] p-1">
          <button
            type="button"
            onClick={() => setSectionTab('quotes')}
            className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold transition ${
              sectionTab === 'quotes'
                ? 'bg-[#007AFF] text-white shadow-sm'
                : 'bg-[#007AFF]/12 text-[#0066CC] hover:bg-[#007AFF]/20'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Cotizaciones</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                sectionTab === 'quotes'
                  ? 'bg-white/25 text-white'
                  : 'bg-[#007AFF]/15 text-[#0066CC]'
              }`}
            >
              {quoteFamilies.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSectionTab('apus')}
            className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold transition ${
              sectionTab === 'apus'
                ? 'bg-[#5856D6] text-white shadow-sm'
                : 'bg-[#5856D6]/12 text-[#4B49C8] hover:bg-[#5856D6]/20'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>APUs</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                sectionTab === 'apus'
                  ? 'bg-white/25 text-white'
                  : 'bg-[#5856D6]/15 text-[#4B49C8]'
              }`}
            >
              {workspace.apus.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSectionTab('materials')}
            className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold transition ${
              sectionTab === 'materials'
                ? 'bg-[#0D9488] text-white shadow-sm'
                : 'bg-[#0D9488]/12 text-[#0F766E] hover:bg-[#0D9488]/20'
            }`}
          >
            <Package className="h-3.5 w-3.5" />
            <span>Materiales</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                sectionTab === 'materials'
                  ? 'bg-white/25 text-white'
                  : 'bg-[#0D9488]/15 text-[#0F766E]'
              }`}
            >
              {workspace.materials.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSectionTab('equipment')}
            className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold transition ${
              sectionTab === 'equipment'
                ? 'bg-[#0284C7] text-white shadow-sm'
                : 'bg-[#0284C7]/12 text-[#0369A1] hover:bg-[#0284C7]/20'
            }`}
          >
            <Wrench className="h-3.5 w-3.5" />
            <span>Equipos y herramientas</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                sectionTab === 'equipment'
                  ? 'bg-white/25 text-white'
                  : 'bg-[#0284C7]/15 text-[#0369A1]'
              }`}
            >
              {(workspace.equipmentItems ?? []).length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSectionTab('labor')}
            className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold transition ${
              sectionTab === 'labor'
                ? 'bg-[#D97706] text-white shadow-sm'
                : 'bg-[#D97706]/12 text-[#B45309] hover:bg-[#D97706]/20'
            }`}
          >
            <HardHat className="h-3.5 w-3.5" />
            <span>Mano de obra</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                sectionTab === 'labor'
                  ? 'bg-white/25 text-white'
                  : 'bg-[#D97706]/15 text-[#B45309]'
              }`}
            >
              {workspace.laborItems.length}
            </span>
          </button>
        </div>

        {sectionTab === 'quotes' && canCreateQuote(currentUser) && (
          <button type="button" onClick={openCreate} className="mac-btn-primary">
            <Plus className="h-4 w-4" />
            <span>{admin ? 'Nuevo Presupuesto' : 'Nuevo Borrador'}</span>
          </button>
        )}

        {sectionTab === 'apus' && manageApus && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exportingExcel}
              onClick={() => void handleExportCatalogExcel('apus')}
              className="mac-btn-secondary !px-3 !py-1.5 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Respaldo Excel</span>
            </button>
            <button
              type="button"
              onClick={() => setExcelImportKind('apus')}
              className="mac-btn-secondary !px-3 !py-1.5 text-xs"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Subir Excel</span>
            </button>
            <button
              type="button"
              onClick={openCreateApu}
              className="mac-btn-primary !bg-[#5856D6] hover:!bg-[#4745B8]"
            >
              <Plus className="h-4 w-4" />
              <span>Nuevo APU</span>
            </button>
          </div>
        )}

        {sectionTab === 'materials' && manageMaterials && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exportingExcel}
              onClick={() => void handleExportCatalogExcel('materials')}
              className="mac-btn-secondary !px-3 !py-1.5 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Respaldo Excel</span>
            </button>
            <button
              type="button"
              onClick={() => setExcelImportKind('materials')}
              className="mac-btn-secondary !px-3 !py-1.5 text-xs"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Subir Excel</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingMaterial(null);
                setMaterialEditorOpen(true);
              }}
              className="mac-btn-primary !bg-[#0D9488] hover:!bg-[#0F766E]"
            >
              <Plus className="h-4 w-4" />
              <span>Nuevo Material</span>
            </button>
          </div>
        )}

        {sectionTab === 'equipment' && manageEquipment && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exportingExcel}
              onClick={() => void handleExportCatalogExcel('equipment')}
              className="mac-btn-secondary !px-3 !py-1.5 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Respaldo Excel</span>
            </button>
            <button
              type="button"
              onClick={() => setExcelImportKind('equipment')}
              className="mac-btn-secondary !px-3 !py-1.5 text-xs"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Subir Excel</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingEquipmentItem(null);
                setEquipmentEditorOpen(true);
              }}
              className="mac-btn-primary !bg-[#0284C7] hover:!bg-[#0369A1]"
            >
              <Plus className="h-4 w-4" />
              <span>Nuevo Equipo</span>
            </button>
          </div>
        )}

        {sectionTab === 'labor' && manageLabor && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exportingExcel}
              onClick={() => void handleExportCatalogExcel('labor')}
              className="mac-btn-secondary !px-3 !py-1.5 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Respaldo Excel</span>
            </button>
            <button
              type="button"
              onClick={() => setExcelImportKind('labor')}
              className="mac-btn-secondary !px-3 !py-1.5 text-xs"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Subir Excel</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingLaborItem(null);
                setLaborEditorOpen(true);
              }}
              className="mac-btn-primary !bg-[#D97706] hover:!bg-[#B45309]"
            >
              <Plus className="h-4 w-4" />
              <span>Nueva Mano de Obra</span>
            </button>
          </div>
        )}
      </div>

      {sectionTab === 'labor' ? (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative max-w-md flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8E93]" />
              <input
                type="text"
                className="mac-input pl-9"
                placeholder="Buscar por código, especialidad o servicio…"
                value={laborSearch}
                onChange={(e) => setLaborSearch(e.target.value)}
              />
            </div>
            <div className="inline-flex rounded-[10px] bg-black/[0.055] p-1 text-xs">
              {(
                [
                  { id: 'all', label: 'Todos' },
                  { id: 'mano_obra', label: 'Mano de Obra' },
                  { id: 'servicios', label: 'Servicios' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setLaborCategoryFilter(opt.id)}
                  className={`rounded-[8px] px-3 py-1 font-medium transition ${
                    laborCategoryFilter === opt.id
                      ? 'bg-white text-[#1D1D1F] shadow-sm'
                      : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {filteredLaborItems.length === 0 ? (
            <EmptyState
              icon={<HardHat className="h-6 w-6" />}
              title="No hay registros de mano de obra o servicios"
              description={
                manageLabor
                  ? 'Agrega especialidades de Mano de Obra y Servicios con su unidad de medida para usarlos al armar APUs.'
                  : 'Cuando el Administrador agregue especialidades o servicios aparecerán aquí.'
              }
              action={
                manageLabor ? (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingLaborItem(null);
                      setLaborEditorOpen(true);
                    }}
                    className="mac-btn-primary !bg-[#D97706] hover:!bg-[#B45309]"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Agregar primer registro</span>
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="mac-surface overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-black/[0.07] bg-[#FAFAFC] text-[11px] font-semibold uppercase tracking-wider text-[#6E6E73]">
                      <th className="px-4 py-3">Código</th>
                      <th className="px-4 py-3">Nombre / Especialidad</th>
                      <th className="px-4 py-3">Categoría</th>
                      <th className="px-4 py-3">Und.</th>
                      <th className="px-4 py-3 text-right">Precio Ref. CLP</th>
                      <th className="px-4 py-3 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.06]">
                    {filteredLaborItems.map((item) => (
                      <tr
                        key={item.id}
                        onClick={() => {
                          setEditingLaborItem(item);
                          setLaborEditorOpen(true);
                        }}
                        className="cursor-pointer transition hover:bg-[#D97706]/[0.04]"
                      >
                        <td className="px-4 py-3.5 font-semibold text-[#B45309]">{item.code}</td>
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-[#1D1D1F]">{item.name}</p>
                          {item.notes && (
                            <p className="text-[11px] text-[#6E6E73]">{item.notes}</p>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              item.category === 'servicios'
                                ? 'bg-[#5856D6]/12 text-[#4B49C8]'
                                : 'bg-[#D97706]/12 text-[#B45309]'
                            }`}
                          >
                            {LABOR_CATEGORY_LABELS[item.category]}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-[#48484A]">{item.unit}</td>
                        <td className="px-4 py-3.5 text-right font-bold text-[#1D1D1F]">
                          {item.unitPrice > 0 ? formatCLP(item.unitPrice) : '—'}
                        </td>
                        <td
                          className="px-4 py-3.5 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingLaborItem(item);
                                setLaborEditorOpen(true);
                              }}
                              className="mac-btn-secondary !p-2"
                              title={manageLabor ? 'Editar' : 'Ver detalle'}
                              aria-label={manageLabor ? 'Editar' : 'Ver detalle'}
                            >
                              {manageLabor ? (
                                <Pencil className="h-3.5 w-3.5" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" />
                              )}
                            </button>
                            {manageLabor && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (
                                    window.confirm(`¿Eliminar ${item.code} (${item.name})?`)
                                  ) {
                                    void deleteLaborItem(item.id);
                                  }
                                }}
                                className="mac-btn-secondary !p-2 text-[#FF3B30]"
                                title="Eliminar"
                                aria-label="Eliminar"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : sectionTab === 'equipment' ? (
        <div className="space-y-4">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8E93]" />
            <input
              type="text"
              className="mac-input pl-9"
              placeholder="Buscar equipo o herramienta por código, nombre, categoría o proveedor…"
              value={equipmentSearch}
              onChange={(e) => setEquipmentSearch(e.target.value)}
            />
          </div>

          {filteredEquipmentItems.length === 0 ? (
            <EmptyState
              icon={<Wrench className="h-6 w-6" />}
              title="No hay equipos ni herramientas guardados"
              description={
                manageEquipment
                  ? 'Crea tu catálogo de equipos y herramientas con su unidad y precio CLP para autocompletarlos al armar APUs.'
                  : 'Cuando el Administrador agregue equipos o herramientas aparecerán aquí para consultarlos y usarlos en tus APUs.'
              }
              action={
                manageEquipment ? (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingEquipmentItem(null);
                      setEquipmentEditorOpen(true);
                    }}
                    className="mac-btn-primary !bg-[#0284C7] hover:!bg-[#0369A1]"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Agregar primer equipo</span>
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="mac-surface overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[740px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-black/[0.07] bg-[#FAFAFC] text-[11px] font-semibold uppercase tracking-wider text-[#6E6E73]">
                      <th className="px-4 py-3">Código</th>
                      <th className="px-4 py-3">Equipo / Categoría</th>
                      <th className="px-4 py-3">Und.</th>
                      <th className="px-4 py-3 text-right">Rend.</th>
                      <th className="px-4 py-3">Proveedor</th>
                      <th className="px-4 py-3 text-right">Precio Unit. CLP</th>
                      <th className="px-4 py-3 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.06]">
                    {filteredEquipmentItems.map((item) => (
                      <tr
                        key={item.id}
                        onClick={() => {
                          setEditingEquipmentItem(item);
                          setEquipmentEditorOpen(true);
                        }}
                        className="cursor-pointer transition hover:bg-[#0284C7]/[0.04]"
                      >
                        <td className="px-4 py-3.5 font-semibold text-[#0369A1]">
                          {item.code}
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-[#1D1D1F]">{item.name}</p>
                          <p className="text-[11px] text-[#6E6E73]">
                            {item.category}
                            {item.notes ? ` • ${item.notes}` : ''}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 text-[#48484A]">{item.unit}</td>
                        <td className="px-4 py-3.5 text-right text-[#48484A]">
                          {(item.defaultYield ?? 0) > 0
                            ? item.defaultYield.toLocaleString('es-CL', {
                                maximumFractionDigits: 3,
                              })
                            : '—'}
                        </td>
                        <td className="px-4 py-3.5 text-[#48484A]">
                          {item.supplier || '—'}
                        </td>
                        <td className="px-4 py-3.5 text-right font-bold text-[#1D1D1F]">
                          {formatCLP(item.unitPrice)}
                        </td>
                        <td
                          className="px-4 py-3.5 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingEquipmentItem(item);
                                setEquipmentEditorOpen(true);
                              }}
                              className="mac-btn-secondary !p-2"
                              title={manageEquipment ? 'Editar equipo' : 'Ver detalle equipo'}
                              aria-label={manageEquipment ? 'Editar equipo' : 'Ver detalle equipo'}
                            >
                              {manageEquipment ? (
                                <Pencil className="h-3.5 w-3.5" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" />
                              )}
                            </button>
                            {manageEquipment && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (
                                    window.confirm(
                                      `¿Eliminar el equipo ${item.code} (${item.name})?`,
                                    )
                                  ) {
                                    void deleteEquipmentItem(item.id);
                                  }
                                }}
                                className="mac-btn-secondary !p-2 text-[#FF3B30]"
                                title="Eliminar equipo"
                                aria-label="Eliminar equipo"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : sectionTab === 'materials' ? (
        <div className="space-y-4">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8E93]" />
            <input
              type="text"
              className="mac-input pl-9"
              placeholder="Buscar material por código, nombre, categoría o proveedor…"
              value={materialSearch}
              onChange={(e) => setMaterialSearch(e.target.value)}
            />
          </div>

          {filteredMaterials.length === 0 ? (
            <EmptyState
              icon={<Package className="h-6 w-6" />}
              title="No hay materiales guardados"
              description={
                manageMaterials
                  ? 'Crea tu catálogo de materiales con su unidad y precio CLP para autocompletarlos al armar APUs.'
                  : 'Cuando el Administrador agregue materiales aparecerán aquí para consultarlos y usarlos en tus APUs.'
              }
              action={
                manageMaterials ? (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingMaterial(null);
                      setMaterialEditorOpen(true);
                    }}
                    className="mac-btn-primary !bg-[#0D9488] hover:!bg-[#0F766E]"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Agregar primer material</span>
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="mac-surface overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-black/[0.07] bg-[#FAFAFC] text-[11px] font-semibold uppercase tracking-wider text-[#6E6E73]">
                      <th className="min-w-[132px] whitespace-nowrap px-4 py-3">Código</th>
                      <th className="px-4 py-3">Material / Categoría</th>
                      <th className="px-4 py-3">Und.</th>
                      <th className="px-4 py-3 text-right">Rend.</th>
                      <th className="px-4 py-3">Proveedor</th>
                      <th className="px-4 py-3 text-right">Precio Unit. CLP</th>
                      <th className="px-4 py-3 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.06]">
                    {filteredMaterials.map((mat) => (
                      <tr
                        key={mat.id}
                        onClick={() => {
                          setEditingMaterial(mat);
                          setMaterialEditorOpen(true);
                        }}
                        className="cursor-pointer transition hover:bg-[#0D9488]/[0.04]"
                      >
                        <td className="whitespace-nowrap px-4 py-3.5 font-semibold text-[#0F766E]">
                          {mat.code}
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-[#1D1D1F]">{mat.name}</p>
                          <p className="text-[11px] text-[#6E6E73]">
                            {mat.category}
                            {mat.notes ? ` • ${mat.notes}` : ''}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 text-[#48484A]">{mat.unit}</td>
                        <td className="px-4 py-3.5 text-right font-medium text-[#48484A]">
                          {(mat.defaultYield ?? 0) > 0
                            ? mat.defaultYield.toLocaleString('es-CL', {
                                maximumFractionDigits: 3,
                              })
                            : '—'}
                        </td>
                        <td className="px-4 py-3.5 text-[#48484A]">
                          {mat.supplier || '—'}
                        </td>
                        <td className="px-4 py-3.5 text-right font-bold text-[#1D1D1F]">
                          {formatCLP(mat.unitPrice)}
                        </td>
                        <td
                          className="px-4 py-3.5 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMaterial(mat);
                                setMaterialEditorOpen(true);
                              }}
                              className="mac-btn-secondary !p-2"
                              title={manageMaterials ? 'Editar material' : 'Ver detalle material'}
                              aria-label={manageMaterials ? 'Editar material' : 'Ver detalle material'}
                            >
                              {manageMaterials ? (
                                <Pencil className="h-3.5 w-3.5" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" />
                              )}
                            </button>
                            {manageMaterials && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (
                                    window.confirm(`¿Eliminar el material ${mat.code} (${mat.name})?`)
                                  ) {
                                    void deleteMaterial(mat.id);
                                  }
                                }}
                                className="mac-btn-secondary !p-2 text-[#FF3B30]"
                                title="Eliminar material"
                                aria-label="Eliminar material"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : sectionTab === 'apus' ? (
        <div className="space-y-4">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8E93]" />
            <input
              type="text"
              className="mac-input pl-9"
              placeholder="Buscar APU por código, nombre o categoría…"
              value={apuSearch}
              onChange={(e) => setApuSearch(e.target.value)}
            />
          </div>

          {filteredApus.length === 0 ? (
            <EmptyState
              icon={<Layers className="h-6 w-6" />}
              title="No hay APUs guardados"
              description={
                manageApus
                  ? 'Crea tu biblioteca de Análisis de Precios Unitarios (materiales, mano de obra y equipos) para reutilizarlos en presupuestos.'
                  : 'Cuando el Administrador cree APUs aparecerán aquí para que puedas agregarlos a tus presupuestos.'
              }
              action={
                manageApus ? (
                  <button
                    type="button"
                    onClick={openCreateApu}
                    className="mac-btn-primary"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Crear primer APU</span>
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="mac-surface overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[740px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-black/[0.07] bg-[#FAFAFC] text-[11px] font-semibold uppercase tracking-wider text-[#6E6E73]">
                      <th className="px-4 py-3">Código</th>
                      <th className="px-4 py-3">Partida / Categoría</th>
                      <th className="px-4 py-3">Und.</th>
                      <th className="px-4 py-3 text-right">Materiales</th>
                      <th className="px-4 py-3 text-right">Mano de obra</th>
                      <th className="px-4 py-3 text-right">Precio Unit. CLP</th>
                      <th className="px-4 py-3 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.06]">
                    {filteredApus.map((apu) => (
                      <tr
                        key={apu.id}
                        onClick={() => openEditApu(apu)}
                        className="cursor-pointer transition hover:bg-[#007AFF]/[0.03]"
                      >
                        <td className="px-4 py-3.5 font-semibold text-[#5856D6]">
                          {apu.code}
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-[#1D1D1F]">{apu.name}</p>
                          <p className="text-[11px] text-[#6E6E73]">
                            {apu.category} • {apu.resources.length} recurso(s)
                          </p>
                        </td>
                        <td className="px-4 py-3.5 text-[#48484A]">{apu.unit}</td>
                        <td className="px-4 py-3.5 text-right text-[#48484A]">
                          {formatCLP(apu.materialsTotal)}
                        </td>
                        <td className="px-4 py-3.5 text-right text-[#48484A]">
                          {formatCLP(apu.laborTotal)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-bold text-[#1D1D1F]">
                          {formatCLP(apu.unitPrice)}
                        </td>
                        <td
                          className="px-4 py-3.5 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditApu(apu)}
                              className="mac-btn-secondary !p-2"
                              title={manageApus ? 'Editar APU' : 'Ver detalle APU'}
                              aria-label={manageApus ? 'Editar APU' : 'Ver detalle APU'}
                            >
                              {manageApus ? (
                                <Pencil className="h-3.5 w-3.5" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" />
                              )}
                            </button>
                            {manageApus && (
                              <button
                                type="button"
                                onClick={() => openDuplicateApu(apu)}
                                className="mac-btn-secondary !p-2"
                                title="Duplicar APU"
                                aria-label="Duplicar APU"
                              >
                                <CopyPlus className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {manageApus && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (
                                    window.confirm(`¿Eliminar el APU ${apu.code} (${apu.name})?`)
                                  ) {
                                    void deleteApu(apu.id);
                                  }
                                }}
                                className="mac-btn-secondary !p-2 text-[#FF3B30]"
                                title="Eliminar APU"
                                aria-label="Eliminar APU"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="inline-flex flex-wrap items-center gap-0.5 rounded-[11px] bg-black/[0.055] p-1">
            {filterOptions.map((option) => {
              const active = filter === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setFilter(option.value)}
                  className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'bg-white text-[#1D1D1F] shadow-sm'
                      : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                  }`}
                >
                  <span>{option.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                      active ? 'bg-[#007AFF]/10 text-[#007AFF]' : 'bg-black/5 text-[#6E6E73]'
                    }`}
                  >
                    {option.count}
                  </span>
                </button>
              );
            })}
          </div>

          {filteredQuotes.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-6 w-6" />}
          title="No hay presupuestos en esta vista"
          description={
            admin
              ? 'Crea un nuevo presupuesto en CLP con IVA 19% o revisa los borradores enviados por tu equipo.'
              : 'Crea un borrador de presupuesto y envíalo al Administrador para revisión de precios finales.'
          }
          action={
            <button type="button" onClick={openCreate} className="mac-btn-primary">
              <Plus className="h-4 w-4" />
              <span>Crear Presupuesto</span>
            </button>
          }
        />
          ) : (
        <div className="mac-surface overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-black/[0.07] bg-[#FAFAFC] text-[11px] font-semibold uppercase tracking-wider text-[#6E6E73]">
                  <th className="px-4 py-3">Folio</th>
                  <th className="px-4 py-3">Trabajo / Cliente</th>
                  <th className="px-4 py-3">Creado por</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3 text-right">Total CLP</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.06]">
                {filteredQuotes.map((quote) => {
                  const client = clientById.get(quote.clientId);
                  const creator = profileById.get(quote.createdBy);
                  const meta = QUOTE_STATUS_META[quote.status];
                  const convertible = canConvertQuoteToProject(currentUser, quote);
                  const canVersion = canCreateQuoteVersion(currentUser, quote);
                  const versionTitle = canVersion
                    ? 'Crear nueva versión a partir de esta cotización'
                    : 'Solo las cotizaciones rechazadas permiten crear una nueva versión';
                  const convertTitle = quote.convertedProjectId
                    ? 'Presupuesto ya convertido en proyecto'
                    : !admin
                      ? 'Solo el Administrador puede convertir presupuestos'
                      : quote.status !== 'aprobado'
                        ? 'Aprueba el presupuesto para convertirlo en proyecto'
                        : 'Convertir en proyecto';
                  return (
                    <tr
                      key={quote.id}
                      onClick={() => openQuote(quote)}
                      className="cursor-pointer transition hover:bg-[#007AFF]/[0.03]"
                    >
                      <td className="px-4 py-3.5">
                        <span className="font-semibold text-[#007AFF]">{quote.quoteNumber}</span>
                        {(familyCountByKey.get(getQuoteFamilyKey(quote)) ?? 1) > 1 && (
                          <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-[#5856D6]/10 px-2 py-0.5 text-[10px] font-semibold text-[#4B49C8]">
                            <History className="h-2.5 w-2.5" />
                            {familyCountByKey.get(getQuoteFamilyKey(quote))} versiones
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-1.5">
                          <p className="font-semibold text-[#1D1D1F]">{quote.title}</p>
                          {(quote.attachments ?? []).length > 0 && (
                            <span
                              className="inline-flex items-center gap-0.5 rounded-full bg-black/[0.06] px-1.5 py-0.5 text-[10px] font-semibold text-[#48484A]"
                              title={`${quote.attachments.length} documento(s) adjunto(s)`}
                            >
                              <Paperclip className="h-2.5 w-2.5" />
                              {quote.attachments.length}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#6E6E73]">
                          {getClientDisplayName(client)} • Válido:{' '}
                          {formatDateCL(quote.validUntil)}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-[#48484A]">
                        {creator?.fullName || 'Usuario'}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge label={meta.label} tone={meta.tone} />
                          {quote.convertedProjectId && (
                            <span className="rounded-full bg-[#34C759]/10 px-2 py-0.5 text-[10px] font-medium text-[#1E7E34]">
                              Convertido
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-semibold text-[#1D1D1F]">
                        {formatCLP(quote.total)}
                        <span className="block text-[10px] font-normal text-[#8E8E93]">
                          IVA {quote.taxPercent}% incl.
                        </span>
                      </td>
                      <td
                        className="px-4 py-3.5 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPreviewQuote(quote)}
                            className="mac-btn-secondary !p-2"
                            title="Vista previa"
                            aria-label="Vista previa"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          {canCreateQuote(currentUser) && (
                            <button
                              type="button"
                              disabled={!canVersion}
                              onClick={() => openCreateVersion(quote)}
                              className={
                                canVersion
                                  ? 'mac-btn-secondary !p-2 text-[#5856D6] hover:bg-[#5856D6]/10'
                                  : 'mac-btn-secondary !p-2'
                              }
                              title={versionTitle}
                              aria-label={versionTitle}
                            >
                              <CopyPlus className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={!convertible}
                            onClick={() => openConvertModal(quote)}
                            className={convertible ? 'mac-btn-primary !p-2' : 'mac-btn-secondary !p-2'}
                            title={convertTitle}
                            aria-label={convertTitle}
                          >
                            <FolderPlus className="h-3.5 w-3.5" />
                          </button>
                          {canDeleteQuote(currentUser, quote, environment) && (
                            <button
                              type="button"
                              onClick={() => handleDeleteQuote(quote, false)}
                              className="mac-btn-secondary !p-2 text-[#FF3B30] hover:bg-[#FF3B30]/10"
                              title={
                                quote.convertedProjectId
                                  ? 'Eliminar cotización, proyecto y datos de Finanzas asociados (solo Prueba)'
                                  : 'Eliminar cotización (solo Prueba)'
                              }
                              aria-label="Eliminar cotización"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
          )}
        </div>
      )}

      {/* Modal Editor / Detalle de Presupuesto */}
      <Modal
        open={editorOpen}
        onClose={closeQuoteEditor}
        title={
          versionSourceQuote && pendingNextVersion
            ? `Nueva Versión — ${pendingNextVersion.quoteNumber}`
            : editingQuote
              ? `Presupuesto ${editingQuote.quoteNumber}`
              : admin
                ? 'Nuevo Presupuesto'
                : 'Nuevo Borrador de Presupuesto'
        }
        subtitle={
          versionSourceQuote
            ? `Basada en ${versionSourceQuote.quoteNumber} • Al guardar se registrará en el historial de versiones.`
            : isFormReadOnly
              ? 'Modo lectura según el estado actual y permisos de tu rol.'
              : 'Precios en pesos chilenos (CLP) con cálculo automático de IVA.'
        }
        maxWidthClass="max-w-4xl"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-baseline gap-2">
              <span className="text-[11px] font-medium text-[#6E6E73]">Total presupuesto:</span>
              <span className="text-base font-bold tracking-tight text-[#1D1D1F]">
                {formatCLP(liveTotals.total)}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={closeQuoteEditor}
                className="mac-btn-secondary"
              >
                Cerrar
              </button>

              {!isFormReadOnly && (
                <>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSave(false)}
                    className="mac-btn-secondary"
                  >
                    {saving ? 'Guardando…' : 'Guardar borrador'}
                  </button>
                  {(!editingQuote || canSubmitQuoteForReview(currentUser, editingQuote)) && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSave(true)}
                      className="mac-btn-primary"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>Guardar y enviar a revisión</span>
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        }
      >
        <div className="space-y-5">
          {activeVersionTarget && (
            <div className="rounded-xl border border-[#5856D6]/20 bg-[#5856D6]/[0.05] p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#4B49C8]">
                  <History className="h-3.5 w-3.5" />
                  <span>
                    Versiones de la cotización ({familyVersions.length}
                    {pendingNextVersion ? ' + 1 nueva' : ''})
                  </span>
                </div>
                {editingQuote && !versionSourceQuote && canCreateQuoteVersion(currentUser, editingQuote) && (
                  <button
                    type="button"
                    onClick={() => openCreateVersion(editingQuote)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#5856D6] px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-[#4745B8]"
                  >
                    <CopyPlus className="h-3 w-3" />
                    <span>Nueva versión</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {familyVersions.map((ver) => {
                  const isCurrent = Boolean(editingQuote && ver.id === editingQuote.id);
                  const verTag = formatQuoteVersionTag(ver.versionNumber);
                  return (
                    <button
                      key={ver.id}
                      type="button"
                      onClick={() => openQuote(ver)}
                      className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[11px] transition ${
                        isCurrent
                          ? 'border-[#5856D6] bg-white font-semibold text-[#1D1D1F] shadow-sm'
                          : 'border-black/[0.08] bg-white/70 text-[#48484A] hover:bg-white'
                      }`}
                    >
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          isCurrent
                            ? 'bg-[#5856D6] text-white'
                            : 'bg-black/[0.06] text-[#48484A]'
                        }`}
                      >
                        {verTag}
                      </span>
                      <StatusBadge
                        label={QUOTE_STATUS_META[ver.status].label}
                        tone={QUOTE_STATUS_META[ver.status].tone}
                      />
                      <span className="font-semibold text-[#1D1D1F]">{formatCLP(ver.total)}</span>
                      <span className="text-[10px] text-[#8E8E93]">
                        {formatDateCL(ver.createdAt)}
                      </span>
                    </button>
                  );
                })}
                {pendingNextVersion && (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-[#5856D6] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#4B49C8]">
                    <span className="rounded bg-[#5856D6]/15 px-1.5 py-0.5 text-[10px] font-bold">
                      {formatQuoteVersionTag(pendingNextVersion.versionNumber)}
                    </span>
                    <span>Nueva (sin guardar)</span>
                  </span>
                )}
              </div>
            </div>
          )}
          {editingQuote && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F5F5F7] px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-[#6E6E73]">Estado actual:</span>
                <StatusBadge
                  label={QUOTE_STATUS_META[editingQuote.status].label}
                  tone={QUOTE_STATUS_META[editingQuote.status].tone}
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {canApproveOrRejectQuote(currentUser, editingQuote) && (
                  <>
                    {editingQuote.status !== 'enviado' && (
                      <button
                        type="button"
                        onClick={() =>
                          void changeQuoteStatus(editingQuote.id, 'enviado').then(() =>
                            setEditorOpen(false),
                          )
                        }
                        className="mac-btn-secondary !px-3 !py-1.5 text-xs text-[#007AFF]"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>Marcar Enviado</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        void changeQuoteStatus(editingQuote.id, 'aprobado').then(() =>
                          setEditorOpen(false),
                        )
                      }
                      className="mac-btn-secondary !border-[#34C759]/40 !bg-[#34C759]/10 !px-3 !py-1.5 text-xs text-[#1E7E34]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Aprobar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void changeQuoteStatus(editingQuote.id, 'rechazado').then(() =>
                          setEditorOpen(false),
                        )
                      }
                      className="mac-btn-secondary !border-[#FF3B30]/30 !bg-[#FF3B30]/10 !px-3 !py-1.5 text-xs text-[#C92A22]"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>Rechazar</span>
                    </button>
                  </>
                )}

                {canConvertQuoteToProject(currentUser, editingQuote) && (
                  <button
                    type="button"
                    onClick={() => openConvertModal(editingQuote)}
                    className="mac-btn-primary !px-3 !py-1.5 text-xs"
                  >
                    <FolderPlus className="h-3.5 w-3.5" />
                    <span>Convertir en Proyecto</span>
                  </button>
                )}

                {canDeleteQuote(currentUser, editingQuote, environment) && (
                  <button
                    type="button"
                    onClick={() => handleDeleteQuote(editingQuote, true)}
                    className="mac-btn-secondary !px-2.5 !py-1.5 text-xs text-[#FF3B30]"
                    title="Eliminar presupuesto"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* 1. Datos generales */}
          <section className="space-y-3 rounded-2xl border border-black/[0.07] bg-[#FAFAFC] p-4">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#6E6E73]">
              <FileText className="h-3.5 w-3.5 text-[#007AFF]" />
              <span>1. Datos generales</span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div className="sm:col-span-7">
                <label className="mb-1 block text-xs font-medium text-[#48484A]">
                  Título del presupuesto *
                </label>
                <input
                  disabled={isFormReadOnly}
                  className="mac-input"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Ej: Instalación tablero eléctrico general"
                />
              </div>

              <div className="sm:col-span-5">
                <label className="mb-1 block text-xs font-medium text-[#48484A]">Cliente *</label>
                <MacSelect
                  disabled={isFormReadOnly}
                  value={form.clientId}
                  onChange={(val) => setForm({ ...form, clientId: val })}
                  options={[
                    { value: '', label: 'Seleccionar cliente…' },
                    ...workspace.clients.map((client) => ({
                      value: client.id,
                      label: getClientDisplayName(client),
                    })),
                  ]}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div className="sm:col-span-6">
                <label className="mb-1 block text-xs font-medium text-[#48484A]">
                  Descripción / Alcance
                </label>
                <input
                  disabled={isFormReadOnly}
                  className="mac-input"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Resumen técnico del trabajo a realizar"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="mb-1 block text-xs font-medium text-[#48484A]">
                  Válido hasta
                </label>
                <input
                  type="date"
                  disabled={isFormReadOnly}
                  className="mac-input"
                  value={form.validUntil}
                  onChange={(e) => setForm({ ...form, validUntil: e.target.value })}
                />
              </div>
              <div className="sm:col-span-3">
                <label className="mb-1 block text-xs font-medium text-[#48484A]">
                  Plazo estimado
                </label>
                <input
                  disabled={isFormReadOnly}
                  className="mac-input"
                  placeholder="Ej: 5 días hábiles"
                  value={form.estimatedDuration}
                  onChange={(e) =>
                    setForm({ ...form, estimatedDuration: e.target.value })
                  }
                />
              </div>
            </div>
          </section>

          {/* 2. Partidas e ítems (CLP) */}
          <section className="space-y-2.5 rounded-2xl border border-black/[0.07] bg-[#FAFAFC] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#6E6E73]">
                <Layers className="h-3.5 w-3.5 text-[#5856D6]" />
                <span>2. Partidas e ítems (CLP)</span>
              </div>
              {!isFormReadOnly && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setApuPickerOpen(true)}
                    className="inline-flex items-center gap-1 rounded-full bg-[#5856D6] px-3 py-1 text-xs font-semibold text-white shadow-sm transition hover:bg-[#4745B8]"
                  >
                    <Layers className="h-3.5 w-3.5" />
                    <span>Agregar APU</span>
                  </button>
                  <button
                    type="button"
                    onClick={addSectionBlock}
                    className="inline-flex items-center gap-1 rounded-full bg-[#1B365D] px-3 py-1 text-xs font-semibold text-white shadow-sm transition hover:bg-[#142A4A]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Partida</span>
                  </button>
                  <button
                    type="button"
                    onClick={addItemRow}
                    className="inline-flex items-center gap-1 rounded-full bg-[#007AFF] px-3 py-1 text-xs font-semibold text-white shadow-sm transition hover:bg-[#0066D6]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Línea</span>
                  </button>
                </div>
              )}
            </div>

            <div className="hidden grid-cols-12 gap-2 px-2 pb-1 text-[11px] font-semibold text-[#6E6E73] sm:grid">
              <div className="col-span-5">Item / Descripción</div>
              <div className="col-span-1 text-center">Unid.</div>
              <div className="col-span-2 text-right">Cantidad</div>
              <div className="col-span-2 text-right">P. Unit.</div>
              <div className="col-span-2 text-right">Total</div>
            </div>

            <div className="space-y-2">
              {(() => {
                const sectionEndIndexMap = new Map<number, number>();
                let chapterCounter = 0;
                const chapterNumByStart = new Map<number, number>();
                let cursor = 0;
                while (cursor < form.items.length) {
                  const title = form.items[cursor].sectionTitle?.trim() || '';
                  if (title) {
                    let end = cursor;
                    while (
                      end + 1 < form.items.length &&
                      (form.items[end + 1].sectionTitle?.trim() || '') === title
                    ) {
                      end += 1;
                    }
                    chapterCounter += 1;
                    sectionEndIndexMap.set(cursor, end);
                    chapterNumByStart.set(cursor, chapterCounter);
                    cursor = end + 1;
                  } else {
                    chapterCounter += 1;
                    cursor += 1;
                  }
                }

                return form.items.map((item, idx) => {
                  const lineSubtotal = liveTotals.itemsWithSubtotal[idx]?.subtotal ?? 0;
                  const sectionEnd = sectionEndIndexMap.get(idx);
                  const chapterNum = chapterNumByStart.get(idx);
                  const displayCode = itemDisplayCodeByIndex[idx] ?? String(idx + 1);
                  const activeSection = item.sectionTitle?.trim() || '';

                  return (
                    <React.Fragment key={idx}>
                      {sectionEnd !== undefined && chapterNum !== undefined && (
                        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-[#1B365D]/15 bg-[#DDE7F5]/75 px-2.5 py-1.5">
                          <span className="inline-flex h-6 min-w-[26px] items-center justify-center rounded-md bg-[#1B365D] px-1.5 text-[11px] font-bold text-white">
                            {chapterNum}
                          </span>
                          <input
                            disabled={isFormReadOnly}
                            className="mac-input flex-1 !border-transparent !bg-white/80 !py-1 text-xs font-semibold text-[#1B365D]"
                            placeholder="Nombre de partida (ej: Retiro y preparación de base)"
                            value={item.sectionTitle ?? ''}
                            onChange={(e) =>
                              updateSectionTitleGroup(idx, sectionEnd, e.target.value)
                            }
                          />
                          {!isFormReadOnly && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => addItemInSection(sectionEnd, activeSection)}
                                className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-1 text-[11px] font-semibold text-[#1B365D] shadow-sm hover:bg-[#F5F8FC]"
                                title="Agregar subpartida dentro de esta partida"
                              >
                                <Plus className="h-3 w-3" />
                                <span>Subpartida</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => updateSectionTitleGroup(idx, sectionEnd, '')}
                                className="rounded-md p-1 text-[#48484A] hover:bg-black/10 hover:text-[#FF3B30]"
                                title="Quitar encabezado de partida (mantener ítems)"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      <div className="rounded-xl border border-black/[0.07] bg-white p-2">
                        <div className="grid grid-cols-12 items-center gap-2">
                          <div className="col-span-12 flex items-center gap-1.5 sm:col-span-5">
                            <span className="inline-flex min-w-[28px] shrink-0 justify-center rounded-md bg-black/[0.06] px-1.5 py-1 text-[10px] font-bold text-[#48484A]">
                              {displayCode}
                            </span>
                            {item.apuCode && (
                              <span className="shrink-0 rounded-full bg-[#5856D6] px-2 py-0.5 text-[10px] font-bold text-white">
                                {item.apuCode}
                              </span>
                            )}
                            <input
                              disabled={isFormReadOnly}
                              className="mac-input min-w-0 flex-1 !py-1.5 text-xs"
                              placeholder="Descripción de la subpartida o servicio"
                              value={item.description}
                              onChange={(e) => updateItem(idx, { description: e.target.value })}
                            />
                          </div>
                          <div className="col-span-3 sm:col-span-1">
                            <label className="mb-1 block text-[10px] font-semibold text-[#6E6E73] sm:hidden">
                              Unid.
                            </label>
                            <input
                              disabled={isFormReadOnly}
                              className="mac-input !px-1.5 !py-1.5 text-center text-xs"
                              placeholder="GL"
                              value={item.unit ?? ''}
                              onChange={(e) => updateItem(idx, { unit: e.target.value })}
                            />
                          </div>
                          <div className="col-span-3 sm:col-span-2">
                            <label className="mb-1 block text-[10px] font-semibold text-[#6E6E73] sm:hidden">
                              Cantidad
                            </label>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              disabled={isFormReadOnly}
                              className="mac-input !py-1.5 text-right text-xs"
                              placeholder="Cant."
                              value={item.quantity}
                              onChange={(e) =>
                                updateItem(idx, { quantity: Number(e.target.value) || 0 })
                              }
                            />
                          </div>
                          <div className="col-span-3 sm:col-span-2">
                            <label className="mb-1 block text-[10px] font-semibold text-[#6E6E73] sm:hidden">
                              P. Unit.
                            </label>
                            <CurrencyInput
                              emptyWhenZero
                              min={0}
                              disabled={isFormReadOnly}
                              className="mac-input !py-1.5 text-right text-xs"
                              placeholder="Precio CLP"
                              value={item.unitPrice}
                              onValueChange={(num) => updateItem(idx, { unitPrice: num ?? 0 })}
                            />
                          </div>
                          <div className="col-span-3 flex flex-col items-end justify-end sm:col-span-2">
                            <span className="mb-1 text-[10px] font-semibold text-[#6E6E73] sm:hidden">
                              Total
                            </span>
                            <div className="flex items-center justify-end gap-1.5">
                              <span className="text-xs font-semibold text-[#1D1D1F]">
                                {formatCLP(lineSubtotal)}
                              </span>
                              {!isFormReadOnly && (form.items.length > 1 || Boolean(item.apuId)) && (
                                <button
                                  type="button"
                                  onClick={() => removeItemRow(idx)}
                                  className="rounded-md p-1 text-[#8E8E93] hover:bg-black/5 hover:text-[#FF3B30]"
                                  title="Quitar línea"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    </React.Fragment>
                  );
                });
              })()}
            </div>
          </section>

          {/* 3. Condiciones económicas y resumen */}
          <section className="space-y-3 rounded-2xl border border-black/[0.07] bg-[#FAFAFC] p-4">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#6E6E73]">
              <Calculator className="h-3.5 w-3.5 text-[#007AFF]" />
              <span>3. Condiciones económicas y resumen</span>
            </div>

            <div className="grid grid-cols-1 items-stretch gap-4 sm:grid-cols-12">
              <div className="rounded-xl border border-black/[0.07] bg-white p-4 sm:col-span-7">
                <h3 className="mb-3 text-xs font-semibold text-[#1D1D1F]">
                  Parámetros económicos
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {admin && (
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#48484A]">
                        Utilidades (%)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.5"
                        disabled={isFormReadOnly}
                        className="mac-input"
                        placeholder="0"
                        value={form.profitMarginPercent}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            profitMarginPercent: e.target.value,
                          })
                        }
                      />
                    </div>
                  )}
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#48484A]">
                      Descuento (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      disabled={isFormReadOnly}
                      className="mac-input"
                      placeholder="0"
                      value={form.discountPercent}
                      onChange={(e) =>
                        setForm({ ...form, discountPercent: e.target.value })
                      }
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#48484A]">
                      IVA (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      disabled={isFormReadOnly || !admin}
                      className="mac-input"
                      value={form.taxPercent}
                      onChange={(e) =>
                        setForm({ ...form, taxPercent: Number(e.target.value) || 0 })
                      }
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#48484A]">
                      Anticipo (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="any"
                      disabled={isFormReadOnly}
                      className="mac-input"
                      placeholder="40"
                      value={form.advancePercent}
                      onChange={(e) =>
                        setForm({ ...form, advancePercent: e.target.value })
                      }
                    />
                    <p className="mt-1 text-[11px] text-[#6E6E73]">
                      {parsedAdvance > 0
                        ? `Equivalente a ${formatCLP(advanceAmountCLP)}`
                        : 'Sin anticipo configurado'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-xl border border-black/[0.07] bg-[#F5F5F7] p-4 sm:col-span-5">
                <div>
                  <h3 className="mb-2.5 text-xs font-semibold text-[#1D1D1F]">
                    Resumen CLP
                  </h3>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between text-[#48484A]">
                      <span>Subtotal</span>
                      <span>{formatCLP(liveTotals.subtotal)}</span>
                    </div>
                    {admin && (
                      <div className="flex justify-between text-[#1E7E34]">
                        <span>Utilidades ({liveTotals.profitMarginPercent}%)</span>
                        <span>+{formatCLP(liveTotals.profitAmount)}</span>
                      </div>
                    )}
                    {liveTotals.discountPercent > 0 && (
                      <div className="flex justify-between text-[#C92A22]">
                        <span>Descuento ({liveTotals.discountPercent}%)</span>
                        <span>-{formatCLP(liveTotals.discountAmount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-[#48484A]">
                      <span>Neto</span>
                      <span>{formatCLP(liveTotals.netTotal)}</span>
                    </div>
                    <div className="flex justify-between text-[#48484A]">
                      <span>IVA ({liveTotals.taxPercent}%)</span>
                      <span>{formatCLP(liveTotals.taxAmount)}</span>
                    </div>
                  </div>
                </div>
                <div className="mt-3 border-t border-black/10 pt-2.5">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs font-semibold text-[#1D1D1F]">TOTAL CLP</span>
                    <span className="text-lg font-bold tracking-tight text-[#007AFF]">
                      {formatCLP(liveTotals.total)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* 4. Condiciones comerciales y adjuntos */}
          <section className="space-y-3 rounded-2xl border border-black/[0.07] bg-[#FAFAFC] p-4">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#6E6E73]">
              <ScrollText className="h-3.5 w-3.5 text-[#007AFF]" />
              <span>4. Condiciones comerciales y adjuntos</span>
            </div>

            <div>
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <label className="block text-xs font-medium text-[#48484A]">
                  Notas y condiciones comerciales
                </label>
                {!isFormReadOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        form.notes.trim() &&
                        form.notes.trim() !== DEFAULT_QUOTE_TERMS_TEMPLATE.trim() &&
                        !window.confirm(
                          '¿Reemplazar las condiciones actuales por la plantilla estándar numerada (14 cláusulas)?',
                        )
                      ) {
                        return;
                      }
                      setForm({ ...form, notes: DEFAULT_QUOTE_TERMS_TEMPLATE });
                    }}
                    className="text-[11px] font-semibold text-[#007AFF] hover:underline"
                  >
                    Cargar plantilla estándar
                  </button>
                )}
              </div>
              <textarea
                rows={4}
                disabled={isFormReadOnly}
                className="mac-input"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
              <p className="mt-1 text-[10px] text-[#8E8E93]">
                Cada línea con formato &ldquo;Título: texto&rdquo; se numera automáticamente en la página 2 del PDF.
              </p>
            </div>

            <DocumentAttachmentsSection
              attachments={form.attachments}
              folder="quotes"
              editable={!isFormReadOnly}
              uploadedBy={currentUser.id}
              title="Documentos adjuntos (opcional)"
              subtitle="Planos DWG, especificaciones Word, PDF, Excel o imágenes asociadas a la cotización."
              emptyText="Aún no has adjuntado documentos. Si esta cotización se aprueba y se convierte en proyecto, los archivos estarán disponibles allí."
              onChange={(next) => setForm((prev) => ({ ...prev, attachments: next }))}
              onUploaded={(added) => {
                sessionUploadedPathsRef.current.push(...added.map((a) => a.storagePath));
              }}
              onError={(msg) => notify(msg, 'error')}
            />
          </section>
        </div>
      </Modal>

      {/* Modal Convertir Presupuesto en Proyecto */}
      <Modal
        open={Boolean(convertModalQuote)}
        onClose={() => setConvertModalQuote(null)}
        title="Convertir Presupuesto en Proyecto"
        subtitle={
          convertModalQuote
            ? `${convertModalQuote.quoteNumber} • Monto acordado: ${formatCLP(convertModalQuote.total)}`
            : undefined
        }
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={(e) => void handleConvertSubmit(e)} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">
              Nombre del proyecto *
            </label>
            <input
              required
              className="mac-input"
              value={convertForm.title}
              onChange={(e) => setConvertForm({ ...convertForm, title: e.target.value })}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">
              Dirección / Ubicación del trabajo
            </label>
            <input
              className="mac-input"
              value={convertForm.address}
              onChange={(e) => setConvertForm({ ...convertForm, address: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">Prioridad</label>
              <MacSelect
                value={convertForm.priority}
                onChange={(val) =>
                  setConvertForm({
                    ...convertForm,
                    priority: val as ProjectPriority,
                  })
                }
                options={[
                  { value: 'baja', label: 'Baja' },
                  { value: 'media', label: 'Media' },
                  { value: 'alta', label: 'Alta' },
                  { value: 'urgente', label: 'Urgente' },
                ]}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">Inicio</label>
              <input
                type="date"
                className="mac-input"
                value={convertForm.startDate ?? ''}
                onChange={(e) =>
                  setConvertForm({ ...convertForm, startDate: e.target.value || null })
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">
                Fecha límite
              </label>
              <input
                type="date"
                className="mac-input"
                value={convertForm.dueDate ?? ''}
                onChange={(e) =>
                  setConvertForm({ ...convertForm, dueDate: e.target.value || null })
                }
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#48484A]">
              Asignar equipo al proyecto (verán el trabajo al instante)
            </label>
            <div className="flex flex-wrap gap-2">
              {workspace.profiles
                .filter((p) => p.active)
                .map((member) => {
                  const selected = convertForm.assignedUserIds.includes(member.id);
                  return (
                    <button
                      key={member.id}
                      type="button"
                      onClick={() => toggleAssignee(member.id)}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                        selected
                          ? 'border-[#007AFF] bg-[#007AFF]/10 text-[#007AFF]'
                          : 'border-black/10 bg-white text-[#48484A] hover:bg-black/5'
                      }`}
                    >
                      {member.fullName}
                    </button>
                  );
                })}
            </div>
          </div>

          <label className="flex items-center gap-2 rounded-xl bg-[#F5F5F7] px-3 py-2.5 text-xs text-[#1D1D1F]">
            <input
              type="checkbox"
              checked={convertForm.importItemsAsTasks}
              onChange={(e) =>
                setConvertForm({ ...convertForm, importItemsAsTasks: e.target.checked })
              }
              className="h-4 w-4 rounded accent-[#007AFF]"
            />
            <span>Importar las partidas y cubicaciones del presupuesto para el avance de obra</span>
          </label>

          {convertModalQuote && (convertModalQuote.attachments ?? []).length > 0 && (
            <div className="flex items-center gap-2 rounded-xl border border-[#007AFF]/20 bg-[#007AFF]/[0.06] px-3 py-2 text-xs text-[#0055B3]">
              <Paperclip className="h-3.5 w-3.5 shrink-0" />
              <span>
                Se copiarán automáticamente <strong>{convertModalQuote.attachments.length}</strong>{' '}
                documento(s) adjunto(s) al nuevo proyecto.
              </span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setConvertModalQuote(null)}
              className="mac-btn-secondary"
            >
              Cancelar
            </button>
            <button type="submit" disabled={saving} className="mac-btn-primary">
              {saving ? 'Creando proyecto…' : 'Crear Proyecto'}
            </button>
          </div>
        </form>
      </Modal>

      <QuotePreviewModal
        quote={previewQuote}
        client={previewQuote ? clientById.get(previewQuote.clientId) : undefined}
        company={workspace.company}
        creatorName={
          previewQuote ? profileById.get(previewQuote.createdBy)?.fullName : undefined
        }
        onClose={() => setPreviewQuote(null)}
      />

      <ApuEditorModal
        open={apuEditorOpen}
        apu={editingApu}
        duplicateFrom={duplicatingApu}
        existingApus={workspace.apus}
        materials={workspace.materials}
        equipmentItems={workspace.equipmentItems ?? []}
        laborItems={workspace.laborItems}
        readOnly={!manageApus}
        onClose={closeApuEditor}
        onSave={handleSaveApu}
        onDuplicate={manageApus ? openDuplicateApu : undefined}
        onDelete={async (apu) => {
          await deleteApu(apu.id);
        }}
      />

      <MaterialEditorModal
        open={materialEditorOpen}
        material={editingMaterial}
        existingMaterials={workspace.materials}
        readOnly={!manageMaterials}
        onClose={() => setMaterialEditorOpen(false)}
        onSave={handleSaveMaterial}
        onDelete={async (mat) => {
          await deleteMaterial(mat.id);
        }}
      />

      <EquipmentEditorModal
        open={equipmentEditorOpen}
        equipmentItem={editingEquipmentItem}
        existingItems={workspace.equipmentItems ?? []}
        readOnly={!manageEquipment}
        onClose={() => setEquipmentEditorOpen(false)}
        onSave={handleSaveEquipmentItem}
        onDelete={async (item) => {
          await deleteEquipmentItem(item.id);
        }}
      />

      <LaborEditorModal
        open={laborEditorOpen}
        laborItem={editingLaborItem}
        existingItems={workspace.laborItems}
        readOnly={!manageLabor}
        onClose={() => setLaborEditorOpen(false)}
        onSave={handleSaveLaborItem}
        onDelete={async (item) => {
          await deleteLaborItem(item.id);
        }}
      />

      <ApuPickerModal
        open={apuPickerOpen}
        apus={workspace.apus}
        selectedApuIds={selectedApuIds}
        onAddApu={handleAddApuToQuote}
        onRemoveApu={handleRemoveApuFromQuote}
        onClose={() => setApuPickerOpen(false)}
      />

      {admin && (
        <CatalogExcelImportModal
          open={excelImportKind !== null}
          kind={excelImportKind ?? 'materials'}
          existingApus={workspace.apus}
          existingMaterials={workspace.materials}
          existingEquipment={workspace.equipmentItems ?? []}
          existingLabor={workspace.laborItems}
          currentUserId={currentUser.id}
          onClose={() => setExcelImportKind(null)}
          onDownloadBackup={() =>
            handleExportCatalogExcel(excelImportKind ?? 'materials', false)
          }
          onDownloadTemplate={() =>
            handleExportCatalogExcel(excelImportKind ?? 'materials', true)
          }
          onConfirmImport={async (rows) => {
            if (excelImportKind === 'materials') {
              await importMaterials(rows as MaterialImportRow[]);
            } else if (excelImportKind === 'equipment') {
              await importEquipmentItems(rows as EquipmentImportRow[]);
            } else if (excelImportKind === 'labor') {
              await importLaborItems(rows as LaborImportRow[]);
            } else if (excelImportKind === 'apus') {
              await importApus(rows as ApuImportRow[]);
            }
          }}
        />
      )}
    </div>
  );
};
