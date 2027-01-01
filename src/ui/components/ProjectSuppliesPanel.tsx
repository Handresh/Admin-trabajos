import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  Eye,
  FileText,
  Package,
  Search,
  Wrench,
} from 'lucide-react';
import { formatCLP } from '@/domain/currency';
import {
  formatProjectSuppliesPlainText,
  type ProjectSuppliesResult,
  type ProjectSupplyCategory,
} from '@/domain/projectSupplies';
import { scoreMultiTokenMatch } from '@/domain/searchHelpers';
import type { Client, CompanySettings, Project } from '@/domain/types';

interface ProjectSuppliesPanelProps {
  project: Project;
  result: ProjectSuppliesResult;
  client?: Client;
  company: CompanySettings;
  onPreviewQuote?: (quoteId: string) => void;
  onNotify?: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

type SupplyFilter = 'all' | ProjectSupplyCategory;

export const ProjectSuppliesPanel: React.FC<ProjectSuppliesPanelProps> = ({
  project,
  result,
  client,
  company,
  onPreviewQuote,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<SupplyFilter>('all');
  const [copied, setCopied] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const filteredItems = useMemo(() => {
    const byCategory =
      categoryFilter === 'all'
        ? result.items
        : result.items.filter((item) => item.category === categoryFilter);

    const trimmed = search.trim();
    if (!trimmed) return byCategory;

    const scored = byCategory
      .map((item) => ({
        item,
        rank: scoreMultiTokenMatch(trimmed, item.name, [
          item.catalogCode,
          item.catalogCategory,
          item.supplier,
          item.unit,
        ]),
      }))
      .filter((entry): entry is { item: typeof entry.item; rank: number } => entry.rank !== null);

    scored.sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      if (a.item.category !== b.item.category) {
        return a.item.category === 'materiales' ? -1 : 1;
      }
      return a.item.name.localeCompare(b.item.name, 'es');
    });

    return scored.map((entry) => entry.item);
  }, [categoryFilter, result.items, search]);

  const filteredTotal = useMemo(
    () => filteredItems.reduce((acc, item) => acc + item.estimatedTotal, 0),
    [filteredItems],
  );

  const handleCopyList = async () => {
    try {
      const text = formatProjectSuppliesPlainText(project, result);
      await navigator.clipboard.writeText(text);
      setCopied(true);
      onNotify?.('Lista de insumos copiada al portapapeles.', 'success');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify?.('No se pudo copiar la lista al portapapeles.', 'error');
    }
  };

  const handleDownloadPdf = async () => {
    if (result.items.length === 0) return;
    setDownloadingPdf(true);
    try {
      const { downloadProjectSuppliesPdf } = await import(
        '@/infrastructure/pdf/projectSuppliesPdfGenerator'
      );
      downloadProjectSuppliesPdf({ project, result, client, company });
      onNotify?.('PDF de insumos descargado.', 'success');
    } catch {
      onNotify?.('No se pudo generar el PDF de insumos.', 'error');
    } finally {
      setDownloadingPdf(false);
    }
  };

  if (!result.quote) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-black/[0.07] bg-[#FAFAFC] px-6 py-12 text-center">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0D9488]/10 text-[#0D9488]">
          <Package className="h-6 w-6" />
        </div>
        <h4 className="text-sm font-semibold text-[#1D1D1F]">
          Sin cotización aprobada vinculada
        </h4>
        <p className="mt-1 max-w-md text-xs text-[#6E6E73]">
          El detalle de insumos a comprar se calcula automáticamente a partir de la última
          cotización aprobada vinculada a este proyecto.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Encabezado de cotización origen */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#0D9488]/20 bg-[#0D9488]/[0.06] px-4 py-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[#0D9488]" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#0F766E]">
                Última cotización aprobada
              </span>
              <span className="rounded-md bg-white/80 px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#1D1D1F]">
                {result.quote.quoteNumber}
              </span>
            </div>
            <p className="mt-0.5 truncate text-xs text-[#48484A]">
              {result.quote.title} · Cantidades aproximadas siempre al entero superior
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {result.items.length > 0 && (
            <>
              <button
                type="button"
                disabled={downloadingPdf}
                onClick={() => void handleDownloadPdf()}
                className="mac-btn-secondary !px-3 !py-1.5 text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{downloadingPdf ? 'Generando PDF…' : 'Descargar PDF'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopyList()}
                className="mac-btn-secondary !px-3 !py-1.5 text-xs"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#1E7E34]" />
                    <span>Copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copiar lista</span>
                  </>
                )}
              </button>
            </>
          )}
          {onPreviewQuote && (
            <button
              type="button"
              onClick={() => onPreviewQuote(result.quote!.id)}
              className="mac-btn-primary !px-3 !py-1.5 text-xs"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Revisar cotización</span>
            </button>
          )}
        </div>
      </div>

      {/* KPIs de resumen */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-black/[0.07] bg-[#FAFAFC] p-3.5">
          <span className="block text-[11px] font-medium text-[#6E6E73]">
            Insumos a comprar
          </span>
          <p className="mt-1 text-xl font-bold text-[#1D1D1F]">{result.items.length}</p>
          <p className="mt-0.5 text-[11px] text-[#6E6E73]">
            {result.materialsCount} material(es) · {result.equipmentCount} equipo(s)
          </p>
        </div>

        <div className="rounded-xl border border-black/[0.07] bg-[#FAFAFC] p-3.5">
          <span className="block text-[11px] font-medium text-[#6E6E73]">
            Unidades totales
          </span>
          <p className="mt-1 text-xl font-bold text-[#1D1D1F]">
            {result.totalUnitsToBuy.toLocaleString('es-CL')}
          </p>
          <p className="mt-0.5 text-[11px] text-[#6E6E73]">
            Cantidades enteras redondeadas al alza
          </p>
        </div>

        <div className="rounded-xl border border-black/[0.07] bg-[#FAFAFC] p-3.5">
          <span className="block text-[11px] font-medium text-[#6E6E73]">
            Costo ref. estimado
          </span>
          <p className="mt-1 text-xl font-bold text-[#0D9488]">
            {formatCLP(result.totalEstimatedCost)}
          </p>
          <p className="mt-0.5 text-[11px] text-[#6E6E73]">
            Calculado con cantidades enteras
          </p>
        </div>
      </div>

      {result.items.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-black/[0.07] bg-[#FAFAFC] px-6 py-10 text-center">
          <Package className="mb-2 h-6 w-6 text-[#8E8E93]" />
          <p className="text-xs font-semibold text-[#1D1D1F]">
            La cotización aprobada no tiene insumos de APU
          </p>
          <p className="mt-1 max-w-md text-[11px] text-[#6E6E73]">
            Para generar la lista automática de compras, los ítems de la cotización deben estar
            vinculados a APUs con materiales o equipos/herramientas.
          </p>
        </div>
      ) : (
        <>
          {/* Barra de búsqueda y filtro por tipo */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8E8E93]" />
              <input
                type="search"
                className="mac-input !pl-8 text-xs"
                placeholder="Buscar insumo, código o proveedor…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            {result.materialsCount > 0 && result.equipmentCount > 0 && (
              <div className="inline-flex items-center gap-1 rounded-lg bg-black/[0.05] p-1 text-xs">
                {[
                  { id: 'all' as const, label: `Todos (${result.items.length})` },
                  { id: 'materiales' as const, label: `Materiales (${result.materialsCount})` },
                  { id: 'equipos' as const, label: `Equipos (${result.equipmentCount})` },
                ].map((opt) => {
                  const active = categoryFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCategoryFilter(opt.id)}
                      className={`rounded-md px-2.5 py-1 font-medium transition ${
                        active
                          ? 'bg-white text-[#1D1D1F] shadow-sm'
                          : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Tabla detallada de insumos */}
          {filteredItems.length === 0 ? (
            <div className="rounded-xl border border-black/[0.07] bg-[#FAFAFC] px-4 py-8 text-center text-xs text-[#6E6E73]">
              No se encontraron insumos que coincidan con la búsqueda.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-black/[0.07] bg-white">
              <table className="w-full min-w-[720px] border-collapse text-left text-xs">
                <thead className="border-b border-black/[0.06] bg-black/[0.02] text-[11px] font-semibold uppercase tracking-wider text-[#6E6E73]">
                  <tr>
                    <th className="px-4 py-3">Insumo</th>
                    <th className="px-3 py-3">Tipo</th>
                    <th className="px-3 py-3 text-center">Unidad</th>
                    <th className="px-3 py-3 text-right">Cantidad a comprar</th>
                    <th className="px-3 py-3 text-right">P. Unit. ref.</th>
                    <th className="px-4 py-3 text-right">Subtotal est.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05]">
                  {filteredItems.map((item) => {
                    const isMaterial = item.category === 'materiales';
                    return (
                      <tr key={item.key} className="hover:bg-black/[0.015]">
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {item.catalogCode && (
                              <span
                                className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                                  isMaterial
                                    ? 'bg-[#0D9488]/12 text-[#0F766E]'
                                    : 'bg-[#0284C7]/12 text-[#0369A1]'
                                }`}
                              >
                                {item.catalogCode}
                              </span>
                            )}
                            <span className="font-semibold text-[#1D1D1F]">{item.name}</span>
                          </div>
                          {(item.catalogCategory || item.supplier) && (
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-[#6E6E73]">
                              {item.catalogCategory && <span>{item.catalogCategory}</span>}
                              {item.catalogCategory && item.supplier && <span>•</span>}
                              {item.supplier && <span>{item.supplier}</span>}
                            </div>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              isMaterial
                                ? 'bg-[#0D9488]/12 text-[#0F766E]'
                                : 'bg-[#0284C7]/12 text-[#0369A1]'
                            }`}
                          >
                            {isMaterial ? (
                              <Package className="h-3 w-3" />
                            ) : (
                              <Wrench className="h-3 w-3" />
                            )}
                            <span>{isMaterial ? 'Material' : 'Equipo'}</span>
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-center text-[#48484A]">
                          {item.unit}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-right">
                          <span className="block text-sm font-bold text-[#1D1D1F]">
                            {item.quantityToBuy.toLocaleString('es-CL')}
                          </span>
                          {(item.wasRoundedUp || item.hasWaste) && (
                            <span className="block text-[10px] text-[#6E6E73]">
                              Calc.{' '}
                              {item.rawQuantity.toLocaleString('es-CL', {
                                maximumFractionDigits: 3,
                              })}
                              {item.wasRoundedUp ? ` → ${item.quantityToBuy}` : ''}
                              {item.hasWaste ? ' · incl. desp.' : ''}
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-right text-[#48484A]">
                          {item.unitPrice > 0 ? formatCLP(item.unitPrice) : '—'}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-[#1D1D1F]">
                          {item.estimatedTotal > 0 ? formatCLP(item.estimatedTotal) : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="border-t border-black/[0.08] bg-black/[0.02]">
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-3 text-right text-xs font-semibold text-[#48484A]"
                    >
                      Total estimado ({filteredItems.length} insumo(s)):
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right text-sm font-bold text-[#0D9488]">
                      {formatCLP(filteredTotal)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </>
      )}

      {result.unlinkedQuoteItemsCount > 0 && (
        <div className="flex items-start gap-2 rounded-xl border border-[#FF9500]/25 bg-[#FF9500]/[0.07] px-3.5 py-2.5 text-[11px] text-[#9A4E00]">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            {result.unlinkedQuoteItemsCount} ítem(s) de la cotización fueron ingresados
            manualmente sin APU asociado y no generan desglose automático de insumos.
          </span>
        </div>
      )}
    </div>
  );
};
