import React, { useEffect, useState } from 'react';
import { Download, ExternalLink } from 'lucide-react';
import type { Client, CompanySettings, Quote } from '@/domain/types';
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
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!quote) {
      setPdfUrl(null);
      setPdfError(null);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;
    setPdfUrl(null);
    setPdfError(null);

    void (async () => {
      try {
        const { createQuotePdfBlobUrl } = await import(
          '@/infrastructure/pdf/quotePdfGenerator'
        );
        const url = createQuotePdfBlobUrl(quote, client, company, creatorName);
        if (cancelled) {
          URL.revokeObjectURL(url);
          return;
        }
        createdUrl = url;
        setPdfUrl(url);
      } catch (err) {
        if (!cancelled) {
          setPdfError(
            err instanceof Error
              ? err.message
              : 'No se pudo generar la vista previa del PDF.',
          );
        }
      }
    })();

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [quote, client, company, creatorName]);

  const handleDownload = async () => {
    if (!quote) return;
    setDownloading(true);
    try {
      const { downloadQuotePdf } = await import('@/infrastructure/pdf/quotePdfGenerator');
      downloadQuotePdf(quote, client, company, creatorName);
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'No se pudo descargar el PDF.');
    } finally {
      setDownloading(false);
    }
  };

  if (!quote) return null;

  return (
    <Modal
      open={Boolean(quote)}
      onClose={onClose}
      title={`Vista previa PDF — ${quote.quoteNumber}`}
      subtitle="Documento PDF exacto que recibirá el cliente."
      maxWidthClass="max-w-4xl"
      panelClassName="h-full"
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
            disabled={downloading}
            onClick={() => void handleDownload()}
            className="mac-btn-primary"
          >
            <Download className="h-4 w-4" />
            <span>{downloading ? 'Generando PDF…' : 'Descargar PDF'}</span>
          </button>
        </div>
      }
    >
      {pdfError ? (
        <div className="flex h-full flex-1 items-center justify-center rounded-xl border border-[#FF3B30]/25 bg-[#FF3B30]/5 p-6 text-center text-xs text-[#C92A22]">
          {pdfError}
        </div>
      ) : pdfUrl ? (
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
