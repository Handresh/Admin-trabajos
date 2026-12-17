import React from 'react';
import { Download } from 'lucide-react';
import { getClientDisplayName } from '@/domain/clientHelpers';
import { formatCLP, formatDateCL } from '@/domain/currency';
import { getClientFacingQuoteItems } from '@/domain/quoteCalculator';
import type { Client, CompanySettings, Quote } from '@/domain/types';
import { QUOTE_STATUS_META } from '@/domain/workflows';
import { downloadQuotePdf } from '@/infrastructure/pdf/quotePdfGenerator';
import { Modal } from './Modal';
import { StatusBadge } from './StatusBadge';

interface QuotePreviewModalProps {
  quote: Quote | null;
  client: Client | undefined;
  company: CompanySettings;
  creatorName?: string;
  onClose: () => void;
}

export const QuotePreviewModal: React.FC<QuotePreviewModalProps> = ({
  quote,
  client,
  company,
  creatorName,
  onClose,
}) => {
  if (!quote) return null;

  const displayItems = getClientFacingQuoteItems(
    quote.items,
    quote.profitMarginPercent ?? 0,
  );
  const displaySubtotal = displayItems.reduce((acc, item) => acc + item.subtotal, 0);
  const statusMeta = QUOTE_STATUS_META[quote.status];
  const notesText = quote.notes || company.defaultQuoteNotes;
  const isCompanyClient = client?.clientType === 'empresa';

  return (
    <Modal
      open={Boolean(quote)}
      onClose={onClose}
      title={`Vista previa — ${quote.quoteNumber}`}
      subtitle="Así verá el documento el cliente al descargar el PDF."
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        {/* Hoja del documento */}
        <div className="overflow-hidden rounded-xl border border-black/10 bg-white shadow-sm">
          <div className="h-1.5 w-full bg-[#007AFF]" />

          <div className="space-y-5 p-5 sm:p-6">
            {/* Cabecera empresa + folio */}
            <div className="flex flex-col justify-between gap-4 sm:flex-row">
              <div className="space-y-0.5 text-xs text-[#6E6E73]">
                <h3 className="text-base font-bold text-[#1D1D1F]">
                  {company.companyName || 'Mi Empresa'}
                </h3>
                {company.rut && <p>RUT: {company.rut}</p>}
                {company.address && <p>{company.address}</p>}
                {(company.phone || company.email) && (
                  <p>{[company.phone, company.email].filter(Boolean).join('  •  ')}</p>
                )}
              </div>

              <div className="min-w-[205px] rounded-xl border border-black/[0.08] bg-[#F5F5F7] p-3 text-xs">
                <p className="text-[10px] font-bold tracking-wider text-[#007AFF]">
                  PRESUPUESTO
                </p>
                <p className="mt-0.5 text-sm font-bold text-[#1D1D1F]">{quote.quoteNumber}</p>
                <p className="mt-1 text-[11px] text-[#6E6E73]">
                  Emisión: {formatDateCL(quote.createdAt)}
                </p>
                <p className="text-[11px] text-[#6E6E73]">
                  Válido hasta:{' '}
                  {quote.validUntil ? formatDateCL(quote.validUntil) : 'A convenir'}
                </p>
              </div>
            </div>

            {/* Datos del cliente */}
            <div className="rounded-xl border border-black/[0.07] bg-[#FAFAFC] p-3.5 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#8E8E93]">
                    {isCompanyClient ? 'Cliente Empresa' : 'Cliente'}
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-[#1D1D1F]">
                    {getClientDisplayName(client)}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <StatusBadge label={statusMeta.label} tone={statusMeta.tone} />
                  {creatorName && (
                    <span className="text-[11px] text-[#8E8E93]">
                      Preparado por: {creatorName}
                    </span>
                  )}
                </div>
              </div>

              {isCompanyClient && client ? (
                <div className="mt-2 space-y-1 text-[11px] text-[#48484A]">
                  <p>
                    {[
                      client.rut ? `RUT: ${client.rut}` : null,
                      client.phone ? `Tel: ${client.phone}` : null,
                      client.email,
                    ]
                      .filter(Boolean)
                      .join('   •   ')}
                  </p>
                  {(client.address || client.branchAddress) && (
                    <p>
                      {[
                        client.address ? `Matriz: ${client.address}` : null,
                        client.branchAddress ? `Local: ${client.branchAddress}` : null,
                      ]
                        .filter(Boolean)
                        .join('   •   ')}
                    </p>
                  )}
                  {(client.contactName ||
                    client.contactRut ||
                    client.contactPhone ||
                    client.contactEmail) && (
                    <p>
                      {[
                        client.contactName ? `Contacto: ${client.contactName}` : null,
                        client.contactRut ? `RUT: ${client.contactRut}` : null,
                        client.contactPhone,
                        client.contactEmail,
                      ]
                        .filter(Boolean)
                        .join('   •   ')}
                    </p>
                  )}
                </div>
              ) : (
                client && (
                  <div className="mt-2 space-y-1 text-[11px] text-[#48484A]">
                    <p>
                      {[
                        client.rut ? `RUT: ${client.rut}` : null,
                        client.phone ? `Tel: ${client.phone}` : null,
                        client.email,
                      ]
                        .filter(Boolean)
                        .join('   •   ')}
                    </p>
                    {client.address && <p>{client.address}</p>}
                  </div>
                )
              )}
            </div>

            {/* Título y alcance */}
            <div>
              <h4 className="text-sm font-bold text-[#1D1D1F]">{quote.title}</h4>
              {quote.description && (
                <p className="mt-1 text-xs leading-relaxed text-[#48484A]">
                  {quote.description}
                </p>
              )}
            </div>

            {/* Tabla de ítems */}
            <div className="overflow-x-auto rounded-xl border border-black/[0.08]">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-black/[0.07] bg-[#F2F2F7] text-[11px] font-semibold text-[#3C3C43]">
                    <th className="w-10 px-3 py-2 text-center">#</th>
                    <th className="px-3 py-2">Descripción</th>
                    <th className="w-16 px-3 py-2 text-right">Cant.</th>
                    <th className="w-32 px-3 py-2 text-right">Precio Unit.</th>
                    <th className="w-32 px-3 py-2 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.06]">
                  {displayItems.map((item, idx) => (
                    <tr key={item.id}>
                      <td className="px-3 py-2 text-center text-[#6E6E73]">{idx + 1}</td>
                      <td className="px-3 py-2 text-[#1D1D1F]">{item.description}</td>
                      <td className="px-3 py-2 text-right text-[#48484A]">{item.quantity}</td>
                      <td className="px-3 py-2 text-right text-[#48484A]">
                        {formatCLP(item.unitPrice)}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-[#1D1D1F]">
                        {formatCLP(item.subtotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Resumen de totales */}
            <div className="flex justify-end">
              <div className="w-full max-w-xs space-y-1.5 rounded-xl border border-black/[0.08] bg-[#F8F8FA] p-3.5 text-xs">
                <div className="flex justify-between text-[#48484A]">
                  <span>Subtotal:</span>
                  <span>{formatCLP(displaySubtotal)}</span>
                </div>
                {quote.discountPercent > 0 && (
                  <div className="flex justify-between text-[#C92A22]">
                    <span>Descuento ({quote.discountPercent}%):</span>
                    <span>-{formatCLP(quote.discountAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-[#48484A]">
                  <span>Neto:</span>
                  <span>{formatCLP(quote.netTotal)}</span>
                </div>
                <div className="flex justify-between text-[#48484A]">
                  <span>IVA ({quote.taxPercent}%):</span>
                  <span>{formatCLP(quote.taxAmount)}</span>
                </div>
                <div className="border-t border-black/10 pt-2">
                  <div className="flex items-baseline justify-between">
                    <span className="font-bold text-[#007AFF]">TOTAL CLP:</span>
                    <span className="text-base font-bold text-[#007AFF]">
                      {formatCLP(quote.total)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Condiciones */}
            {notesText && (
              <div className="border-t border-black/[0.06] pt-3 text-xs">
                <p className="font-semibold text-[#6E6E73]">Condiciones y Observaciones</p>
                <p className="mt-1 text-[11px] leading-relaxed text-[#6E6E73]">{notesText}</p>
              </div>
            )}
          </div>
        </div>

        {/* Botones inferiores */}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="mac-btn-secondary">
            Cerrar
          </button>
          <button
            type="button"
            onClick={() => downloadQuotePdf(quote, client, company, creatorName)}
            className="mac-btn-primary"
          >
            <Download className="h-4 w-4" />
            <span>Descargar PDF</span>
          </button>
        </div>
      </div>
    </Modal>
  );
};
