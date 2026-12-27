import React, { useRef, useState } from 'react';
import { Download, Eye, Paperclip, Trash2, Upload } from 'lucide-react';
import {
  DOCUMENT_ACCEPT_ATTR,
  formatFileSize,
  getDocumentKind,
  getDocumentKindMeta,
} from '@/domain/documentHelpers';
import type { DocumentAttachment } from '@/domain/types';
import {
  resolveDocumentUrl,
  uploadDocumentFile,
} from '@/infrastructure/supabase/documentStorage';
import { DocumentViewerModal } from './DocumentViewerModal';

interface DocumentAttachmentsSectionProps {
  attachments: DocumentAttachment[];
  folder: 'quotes' | 'projects';
  editable: boolean;
  uploadedBy: string;
  title?: string;
  subtitle?: string;
  emptyText?: string;
  onChange?: (next: DocumentAttachment[]) => void | Promise<void>;
  onUploaded?: (added: DocumentAttachment[]) => void;
  onError?: (message: string) => void;
}

function createAttachmentId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `doc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export const DocumentAttachmentsSection: React.FC<DocumentAttachmentsSectionProps> = ({
  attachments,
  folder,
  editable,
  uploadedBy,
  title = 'Documentos adjuntos',
  subtitle = 'Planos DWG, documentos Word, PDF, planillas Excel o imágenes (máx. 25 MB c/u).',
  emptyText = 'No hay documentos adjuntos.',
  onChange,
  onUploaded,
  onError,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [viewingDoc, setViewingDoc] = useState<DocumentAttachment | null>(null);

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0 || !onChange) return;

    setUploading(true);
    try {
      const added: DocumentAttachment[] = [];
      for (const file of files) {
        const storagePath = await uploadDocumentFile(file, folder);
        added.push({
          id: createAttachmentId(),
          name: file.name,
          storagePath,
          mimeType: file.type || 'application/octet-stream',
          sizeBytes: file.size,
          uploadedBy,
          uploadedAt: new Date().toISOString(),
        });
      }
      if (added.length > 0) {
        onUploaded?.(added);
        await onChange([...attachments, ...added]);
      }
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'No se pudo subir el documento.');
    } finally {
      setUploading(false);
      if (inputRef.current) {
        inputRef.current.value = '';
      }
    }
  };

  const handleDownload = async (doc: DocumentAttachment) => {
    setDownloadingId(doc.id);
    try {
      const url = await resolveDocumentUrl(doc.storagePath, doc.name);
      if (!url) throw new Error('No se pudo obtener el enlace de descarga.');
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.name;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'No se pudo descargar el documento.');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleRemove = async (docId: string) => {
    if (!onChange) return;
    await onChange(attachments.filter((d) => d.id !== docId));
  };

  return (
    <div className="rounded-xl border border-black/[0.07] bg-[#FAFAFC] p-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <Paperclip className="mt-0.5 h-4 w-4 shrink-0 text-[#007AFF]" />
          <div>
            <h4 className="text-xs font-semibold text-[#1D1D1F]">
              {title} {attachments.length > 0 ? `(${attachments.length})` : ''}
            </h4>
            <p className="text-[11px] text-[#6E6E73]">{subtitle}</p>
          </div>
        </div>

        {editable && onChange && (
          <>
            <input
              ref={inputRef}
              type="file"
              multiple
              accept={DOCUMENT_ACCEPT_ATTR}
              className="hidden"
              onChange={(e) => void handleFilesSelected(e)}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
              className="mac-btn-secondary !px-3 !py-1.5 text-xs"
            >
              <Upload className={`h-3.5 w-3.5 ${uploading ? 'animate-pulse' : ''}`} />
              <span>{uploading ? 'Subiendo…' : 'Adjuntar documentos'}</span>
            </button>
          </>
        )}
      </div>

      {attachments.length === 0 ? (
        <p className="mt-3 rounded-lg border border-dashed border-black/10 bg-white py-3 text-center text-[11px] text-[#8E8E93]">
          {emptyText}
        </p>
      ) : (
        <div className="mt-3 space-y-1.5">
          {attachments.map((doc) => {
            const kind = getDocumentKind(doc.name, doc.mimeType);
            const meta = getDocumentKindMeta(kind, doc.name);
            return (
              <div
                key={doc.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-black/[0.06] bg-white px-3 py-2 text-xs"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <span
                    className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase ${meta.badgeClass}`}
                  >
                    {meta.label}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-medium text-[#1D1D1F]" title={doc.name}>
                      {doc.name}
                    </p>
                    <p className="text-[10px] text-[#8E8E93]">{formatFileSize(doc.sizeBytes)}</p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setViewingDoc(doc)}
                    className="rounded-lg p-1.5 text-[#007AFF] hover:bg-[#007AFF]/10"
                    title="Ver documento"
                    aria-label={`Ver ${doc.name}`}
                  >
                    <Eye className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={downloadingId === doc.id}
                    onClick={() => void handleDownload(doc)}
                    className="rounded-lg p-1.5 text-[#48484A] hover:bg-black/[0.06] disabled:opacity-50"
                    title="Descargar"
                    aria-label={`Descargar ${doc.name}`}
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                  {editable && onChange && (
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`¿Quitar el documento "${doc.name}"?`)) {
                          void handleRemove(doc.id);
                        }
                      }}
                      className="rounded-lg p-1.5 text-[#8E8E93] hover:bg-[#FF3B30]/10 hover:text-[#FF3B30]"
                      title="Quitar documento"
                      aria-label={`Quitar ${doc.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <DocumentViewerModal document={viewingDoc} onClose={() => setViewingDoc(null)} />
    </div>
  );
};
