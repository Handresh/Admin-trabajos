import React, { useEffect, useState } from 'react';
import {
  Download,
  ExternalLink,
  FileArchive,
  FileCode2,
  FileSpreadsheet,
  FileText,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { formatDateTimeCL } from '@/domain/currency';
import {
  formatFileSize,
  getDocumentKind,
  getDocumentKindMeta,
} from '@/domain/documentHelpers';
import type { DocumentAttachment } from '@/domain/types';
import { resolveDocumentUrl } from '@/infrastructure/supabase/documentStorage';
import { Modal } from './Modal';

interface DocumentViewerModalProps {
  document: DocumentAttachment | null;
  onClose: () => void;
}

export const DocumentViewerModal: React.FC<DocumentViewerModalProps> = ({
  document: doc,
  onClose,
}) => {
  const [url, setUrl] = useState<string | null>(null);
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);

  const kind = doc ? getDocumentKind(doc.name, doc.mimeType) : 'other';
  const meta = doc ? getDocumentKindMeta(kind, doc.name) : null;

  useEffect(() => {
    if (!doc) {
      setUrl(null);
      setPdfBlobUrl(null);
      setDownloadUrl(null);
      setTextContent(null);
      setError(null);
      setZoom(1);
      return;
    }

    let cancelled = false;
    let createdBlobUrl: string | null = null;
    setLoading(true);
    setError(null);
    setPdfBlobUrl(null);
    setTextContent(null);
    setZoom(1);

    Promise.all([
      resolveDocumentUrl(doc.storagePath),
      resolveDocumentUrl(doc.storagePath, doc.name),
    ])
      .then(async ([viewUrl, dlUrl]) => {
        if (cancelled) return;
        setUrl(viewUrl);
        setDownloadUrl(dlUrl ?? viewUrl);

        if (
          kind === 'pdf' &&
          viewUrl &&
          (viewUrl.startsWith('https://') || viewUrl.startsWith('data:application/pdf;base64,'))
        ) {
          try {
            const response = await fetch(viewUrl);
            if (!response.ok) {
              throw new Error('No se pudo descargar el PDF.');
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

        if (
          kind === 'text' &&
          viewUrl &&
          (viewUrl.startsWith('https://') || viewUrl.startsWith('data:text/'))
        ) {
          try {
            const response = await fetch(viewUrl);
            const rawText = await response.text();
            if (!cancelled) {
              setTextContent(rawText.slice(0, 120000));
            }
          } catch {
            if (!cancelled) setTextContent(null);
          }
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'No se pudo abrir el documento.');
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
  }, [doc, kind]);

  if (!doc) return null;

  const renderFallbackIcon = () => {
    switch (kind) {
      case 'cad':
        return <FileCode2 className="h-10 w-10 text-[#5856D6]" />;
      case 'spreadsheet':
        return <FileSpreadsheet className="h-10 w-10 text-[#1E7E34]" />;
      case 'archive':
        return <FileArchive className="h-10 w-10 text-[#B45309]" />;
      default:
        return <FileText className="h-10 w-10 text-[#007AFF]" />;
    }
  };

  return (
    <Modal
      open={Boolean(doc)}
      onClose={onClose}
      title={doc.name}
      subtitle={`${meta?.label ?? 'DOC'} · ${formatFileSize(doc.sizeBytes)}${
        doc.uploadedAt ? ` · ${formatDateTimeCL(doc.uploadedAt)}` : ''
      }`}
      maxWidthClass="max-w-4xl"
      panelClassName={kind === 'pdf' ? 'h-full' : ''}
      bodyClassName={
        kind === 'pdf'
          ? 'flex min-h-0 flex-1 flex-col overflow-hidden p-4'
          : 'overflow-y-auto px-5 py-4'
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {kind === 'image' && (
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
          <div className="flex flex-wrap items-center gap-2">
            {url && (
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="mac-btn-secondary !px-3 !py-1.5 text-xs"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Abrir en pestaña</span>
              </a>
            )}
            {downloadUrl && (
              <a
                href={downloadUrl}
                download={doc.name}
                className="mac-btn-secondary !px-3 !py-1.5 text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Descargar archivo</span>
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
          kind === 'pdf' ? 'min-h-0 flex-1 p-2 sm:p-3' : 'min-h-[220px] p-4'
        }`}
      >
        {loading && <p className="text-xs text-[#6E6E73]">Cargando documento…</p>}
        {error && <p className="text-xs text-[#FF3B30]">{error}</p>}

        {!loading &&
          !error &&
          url &&
          kind === 'pdf' &&
          (pdfBlobUrl ? (
            <iframe
              src={pdfBlobUrl}
              title={doc.name}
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
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mac-btn-primary !px-3 !py-1.5 text-xs"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Abrir en pestaña</span>
                </a>
                {downloadUrl && (
                  <a
                    href={downloadUrl}
                    download={doc.name}
                    className="mac-btn-secondary !px-3 !py-1.5 text-xs"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Descargar archivo</span>
                  </a>
                )}
              </div>
            </div>
          ))}

        {!loading && !error && url && kind === 'image' && (
          <img
            src={url}
            alt={doc.name}
            style={{ transform: `scale(${zoom})`, transformOrigin: 'top center' }}
            className="max-h-[60dvh] rounded-lg object-contain shadow-sm transition-transform"
          />
        )}

        {!loading && !error && url && kind === 'text' && textContent !== null && (
          <pre className="max-h-[60dvh] w-full overflow-auto whitespace-pre-wrap break-words rounded-lg border border-black/[0.06] bg-white p-4 font-mono text-xs text-[#1D1D1F]">
            {textContent}
          </pre>
        )}

        {!loading &&
          !error &&
          url &&
          kind !== 'pdf' &&
          kind !== 'image' &&
          !(kind === 'text' && textContent !== null) && (
            <div className="flex max-w-md flex-col items-center rounded-2xl border border-black/[0.07] bg-white p-8 text-center shadow-sm">
              <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-[#F5F5F7]">
                {renderFallbackIcon()}
              </div>
              <span
                className={`mt-4 inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase ${meta?.badgeClass ?? ''}`}
              >
                {meta?.label}
              </span>
              <h3 className="mt-2 break-all text-sm font-semibold text-[#1D1D1F]">{doc.name}</h3>
              <p className="mt-1 text-xs text-[#6E6E73]">
                Este tipo de archivo se abre con su aplicación correspondiente (por ejemplo, Word,
                AutoCAD o Excel). Descárgalo para revisarlo en detalle.
              </p>
              {downloadUrl && (
                <a
                  href={downloadUrl}
                  download={doc.name}
                  className="mac-btn-primary mt-5 !px-4 !py-2 text-xs"
                >
                  <Download className="h-4 w-4" />
                  <span>Descargar archivo</span>
                </a>
              )}
            </div>
          )}
      </div>
    </Modal>
  );
};
