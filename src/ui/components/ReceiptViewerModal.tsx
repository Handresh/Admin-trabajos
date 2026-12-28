import React, { useEffect, useState } from 'react';
import { Download, ExternalLink, ZoomIn, ZoomOut } from 'lucide-react';
import { resolveReceiptImageUrl } from '@/infrastructure/supabase/receiptStorage';
import { Modal } from './Modal';

interface ReceiptViewerModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  receiptPath: string;
  onClose: () => void;
}

export const ReceiptViewerModal: React.FC<ReceiptViewerModalProps> = ({
  open,
  title,
  subtitle,
  receiptPath,
  onClose,
}) => {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    if (!open || !receiptPath) {
      setImageUrl(null);
      setPdfBlobUrl(null);
      setError(null);
      setZoom(1);
      return;
    }

    let cancelled = false;
    let createdBlobUrl: string | null = null;
    setLoading(true);
    setError(null);
    setImageUrl(null);
    setPdfBlobUrl(null);
    setZoom(1);

    resolveReceiptImageUrl(receiptPath)
      .then(async (url) => {
        if (cancelled) return;
        setImageUrl(url);

        const detectedPdf =
          receiptPath.toLowerCase().endsWith('.pdf') ||
          Boolean(url && url.startsWith('data:application/pdf'));
        if (detectedPdf && url) {
          try {
            const response = await fetch(url);
            if (!response.ok) {
              throw new Error('No se pudo descargar el PDF del comprobante.');
            }
            const rawBlob = await response.blob();
            const pdfBlob = new Blob([rawBlob], { type: 'application/pdf' });
            createdBlobUrl = URL.createObjectURL(pdfBlob);
            if (!cancelled) {
              setPdfBlobUrl(createdBlobUrl);
            } else {
              URL.revokeObjectURL(createdBlobUrl);
            }
          } catch {
            if (!cancelled) setPdfBlobUrl(null);
          }
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'No se pudo abrir la imagen.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      if (createdBlobUrl) {
        URL.revokeObjectURL(createdBlobUrl);
      }
    };
  }, [open, receiptPath]);

  const isPdf =
    receiptPath.toLowerCase().endsWith('.pdf') ||
    Boolean(imageUrl && imageUrl.startsWith('data:application/pdf'));
  const activePdfUrl = pdfBlobUrl || imageUrl;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      maxWidthClass="max-w-3xl"
      panelClassName={isPdf ? 'h-full' : ''}
      bodyClassName={
        isPdf
          ? 'flex min-h-0 flex-1 flex-col overflow-hidden p-4'
          : 'overflow-y-auto px-5 py-4'
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {!isPdf && (
              <>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                  className="mac-btn-secondary !px-2.5 !py-1.5 text-xs"
                  title="Alejar"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <span className="min-w-[48px] text-center text-xs font-medium text-[#48484A]">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                  className="mac-btn-secondary !px-2.5 !py-1.5 text-xs"
                  title="Acercar"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            {isPdf && activePdfUrl && (
              <button
                type="button"
                onClick={() => window.open(activePdfUrl, '_blank', 'noopener')}
                className="mac-btn-secondary !px-3 !py-1.5 text-xs"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Abrir en pestaña</span>
              </button>
            )}
            {(isPdf ? activePdfUrl : imageUrl) && (
              <a
                href={(isPdf ? activePdfUrl : imageUrl) ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                download={isPdf ? 'comprobante.pdf' : 'comprobante.jpg'}
                className="mac-btn-secondary !px-3 !py-1.5 text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{isPdf ? 'Descargar PDF' : 'Descargar'}</span>
              </a>
            )}
            <button type="button" onClick={onClose} className="mac-btn-primary !px-4 !py-1.5 text-xs">
              Cerrar
            </button>
          </div>
        </div>
      }
    >
      <div
        className={`flex items-center justify-center overflow-auto rounded-xl bg-[#1D1D1F]/5 ${
          isPdf ? 'min-h-0 flex-1 p-2 sm:p-3' : 'min-h-[220px] p-4'
        }`}
      >
        {loading && <p className="text-xs text-[#6E6E73]">Cargando comprobante…</p>}
        {error && <p className="text-xs text-[#FF3B30]">{error}</p>}
        {!loading && !error && imageUrl &&
          (isPdf ? (
            pdfBlobUrl ? (
              <iframe
                src={pdfBlobUrl}
                title={title}
                className="h-full w-full flex-1 rounded-lg border-0 bg-white"
              />
            ) : (
              <div className="flex max-w-md flex-col items-center rounded-2xl border border-black/[0.07] bg-white p-6 text-center shadow-sm">
                <p className="text-xs font-medium text-[#1D1D1F]">
                  No se pudo incrustar la vista previa del PDF en este navegador.
                </p>
                <p className="mt-1 text-[11px] text-[#6E6E73]">
                  Puedes abrirlo en una pestaña nueva o descargarlo para revisarlo.
                </p>
                {activePdfUrl && (
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => window.open(activePdfUrl, '_blank', 'noopener')}
                      className="mac-btn-primary !px-3 !py-1.5 text-xs"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Abrir en pestaña</span>
                    </button>
                    <a
                      href={activePdfUrl}
                      download="comprobante.pdf"
                      className="mac-btn-secondary !px-3 !py-1.5 text-xs"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Descargar PDF</span>
                    </a>
                  </div>
                )}
              </div>
            )
          ) : (
            <img
              src={imageUrl}
              alt={title}
              style={{ transform: `scale(${zoom})`, transformOrigin: 'top center' }}
              className="max-h-[60dvh] rounded-lg object-contain shadow-sm transition-transform"
            />
          ))}
      </div>
    </Modal>
  );
};
