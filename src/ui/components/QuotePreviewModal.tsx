import React, { useEffect, useState } from 'react';
import { Download, ExternalLink } from 'lucide-react';
import type { Client, CompanySettings, Quote } from '@/domain/types';
import {
  createQuotePdfBlobUrl,
  downloadQuotePdf,
} from '@/infrastructure/pdf/quotePdfGenerator';
import { Modal } from './Modal';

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
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!quote) {
      setPdfUrl(null);
      return;
    }

    const url = createQuotePdfBlobUrl(quote, client, company, creatorName);
    setPdfUrl(url);

    return () => {
      URL.revokeObjectURL(url);
    };
  }, [quote, client, company, creatorName]);

  if (!quote) return null;

  return (
    <Modal
      open={Boolean(quote)}
      onClose={onClose}
      title={`Vista previa PDF — ${quote.quoteNumber}`}
      subtitle="Documento PDF exacto que recibirá el cliente."
      maxWidthClass="max-w-4xl"
      panelClassName="h-[88vh]"
      bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden p-4"
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          {pdfUrl && (
            <button
              type="button"
              onClick={() => window.open(pdfUrl, '_blank', 'noopener')}
              className="mac-btn-secondary"
            >
              <ExternalLink className="h-4 w-4" />
              <span>Abrir en pestaña nueva</span>
            </button>
          )}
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
      }
    >
      {pdfUrl ? (
        <iframe
          src={pdfUrl}
          title={`Vista previa PDF ${quote.quoteNumber}`}
          className="h-full w-full flex-1 rounded-xl border border-black/10 bg-[#F5F5F7]"
        />
      ) : (
        <div className="flex h-full flex-1 items-center justify-center rounded-xl border border-black/10 bg-[#F5F5F7] text-xs text-[#6E6E73]">
          Generando vista previa del PDF…
        </div>
      )}
    </Modal>
  );
};
