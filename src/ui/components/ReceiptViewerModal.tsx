import React, { useEffect, useState } from 'react';
import { Download, ZoomIn, ZoomOut } from 'lucide-react';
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
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    if (!open || !receiptPath) {
      setImageUrl(null);
      setError(null);
      setZoom(1);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setZoom(1);

    resolveReceiptImageUrl(receiptPath)
      .then((url) => {
        if (!cancelled) setImageUrl(url);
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
    };
  }, [open, receiptPath]);

  const isPdf =
    receiptPath.toLowerCase().endsWith('.pdf') ||
    Boolean(imageUrl && imageUrl.startsWith('data:application/pdf'));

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
            {imageUrl && (
              <a
                href={imageUrl}
                target="_blank"
                rel="noopener noreferrer"
                download={isPdf ? 'comprobante.pdf' : 'comprobante.jpg'}
                className="mac-btn-secondary !px-3 !py-1.5 text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{isPdf ? 'Abrir / Descargar' : 'Descargar'}</span>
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
            <iframe
              src={imageUrl}
              title={title}
              sandbox="allow-scripts allow-same-origin allow-downloads"
              referrerPolicy="no-referrer"
              className="h-full w-full flex-1 rounded-lg border-0 bg-white"
            />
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
