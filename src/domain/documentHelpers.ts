import type { DocumentAttachment } from './types';

export const MAX_DOCUMENT_BYTES = 25 * 1024 * 1024; // 25 MB

export const DOCUMENT_ACCEPT_ATTR =
  '.pdf,.doc,.docx,.odt,.rtf,.txt,.md,.xls,.xlsx,.ods,.csv,.ppt,.pptx,.dwg,.dxf,.jpg,.jpeg,.png,.webp,.gif,.zip,.rar,.7z';

export const ALLOWED_DOCUMENT_EXTENSIONS = new Set([
  'pdf',
  'doc',
  'docx',
  'odt',
  'rtf',
  'txt',
  'md',
  'xls',
  'xlsx',
  'ods',
  'csv',
  'ppt',
  'pptx',
  'dwg',
  'dxf',
  'jpg',
  'jpeg',
  'png',
  'webp',
  'gif',
  'zip',
  'rar',
  '7z',
]);

const BLOCKED_EXTENSIONS = new Set([
  'exe',
  'bat',
  'cmd',
  'sh',
  'msi',
  'ps1',
  'js',
  'mjs',
  'cjs',
  'vbs',
  'com',
  'scr',
  'html',
  'htm',
  'xhtml',
  'svg',
  'svgz',
  'xml',
  'xsl',
  'mht',
  'mhtml',
]);

export const BLOCKED_MIME_TYPES = new Set([
  'text/html',
  'application/xhtml+xml',
  'image/svg+xml',
  'text/javascript',
  'application/javascript',
  'application/x-javascript',
  'text/xml',
  'application/xml',
]);

const SAFE_STORAGE_PATH_RE = /^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9._-]+)+$/;
const DATA_URL_BASE64_RE = /^data:([a-z0-9.+-]+\/[a-z0-9.+-]+);base64,[a-z0-9+/=]+$/i;

export function isSafeStoragePath(path: string): boolean {
  const clean = (path || '').trim();
  if (!clean) return false;
  if (/^[a-z][a-z0-9+.-]*:/i.test(clean)) return false;
  if (clean.startsWith('/') || clean.includes('//') || clean.includes('\\') || clean.includes('..')) {
    return false;
  }
  return SAFE_STORAGE_PATH_RE.test(clean);
}

export function isSafeLocalDataUrl(url: string, allowedMimes?: ReadonlySet<string>): boolean {
  const clean = (url || '').trim();
  const match = DATA_URL_BASE64_RE.exec(clean);
  if (!match) return false;
  const mime = match[1].toLowerCase();
  if (BLOCKED_MIME_TYPES.has(mime)) return false;
  if (allowedMimes && !allowedMimes.has(mime)) return false;
  return true;
}

export type DocumentKind =
  | 'pdf'
  | 'word'
  | 'cad'
  | 'spreadsheet'
  | 'image'
  | 'text'
  | 'archive'
  | 'other';

export interface DocumentKindMeta {
  label: string;
  badgeClass: string;
}

export function getDocumentExtension(filename: string): string {
  const clean = (filename || '').trim().toLowerCase();
  const idx = clean.lastIndexOf('.');
  if (idx < 0 || idx === clean.length - 1) return '';
  return clean.slice(idx + 1);
}

export function getDocumentKind(filename: string, mimeType = ''): DocumentKind {
  const ext = getDocumentExtension(filename);
  const mime = (mimeType || '').toLowerCase().trim();

  if (BLOCKED_MIME_TYPES.has(mime) || (ext && BLOCKED_EXTENSIONS.has(ext))) {
    return 'other';
  }

  if (ext === 'pdf' || mime === 'application/pdf') return 'pdf';
  if (
    ['doc', 'docx', 'odt', 'rtf'].includes(ext) ||
    mime.includes('wordprocessingml') ||
    mime === 'application/msword'
  ) {
    return 'word';
  }
  if (['dwg', 'dxf'].includes(ext)) return 'cad';
  if (
    ['xls', 'xlsx', 'ods'].includes(ext) ||
    mime.includes('spreadsheetml') ||
    mime === 'application/vnd.ms-excel'
  ) {
    return 'spreadsheet';
  }
  if (
    ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext) ||
    mime.startsWith('image/')
  ) {
    return 'image';
  }
  if (['txt', 'csv', 'md'].includes(ext) || mime.startsWith('text/')) return 'text';
  if (['zip', 'rar', '7z'].includes(ext)) return 'archive';
  return 'other';
}

export function getDocumentKindMeta(kind: DocumentKind, filename = ''): DocumentKindMeta {
  const ext = getDocumentExtension(filename).toUpperCase();
  switch (kind) {
    case 'pdf':
      return {
        label: 'PDF',
        badgeClass: 'bg-[#FF3B30]/12 text-[#C1121F] border-[#FF3B30]/20',
      };
    case 'word':
      return {
        label: ext === 'DOC' || ext === 'DOCX' || ext === 'ODT' || ext === 'RTF' ? ext : 'WORD',
        badgeClass: 'bg-[#007AFF]/12 text-[#0055B3] border-[#007AFF]/20',
      };
    case 'cad':
      return {
        label: ext || 'CAD',
        badgeClass: 'bg-[#5856D6]/12 text-[#4B49C8] border-[#5856D6]/20',
      };
    case 'spreadsheet':
      return {
        label: ext || 'EXCEL',
        badgeClass: 'bg-[#34C759]/12 text-[#1E7E34] border-[#34C759]/25',
      };
    case 'image':
      return {
        label: 'IMG',
        badgeClass: 'bg-[#0D9488]/12 text-[#0F766E] border-[#0D9488]/25',
      };
    case 'text':
      return {
        label: ext || 'TXT',
        badgeClass: 'bg-[#6E6E73]/12 text-[#48484A] border-black/10',
      };
    case 'archive':
      return {
        label: ext || 'ZIP',
        badgeClass: 'bg-[#D97706]/12 text-[#B45309] border-[#D97706]/25',
      };
    default:
      return {
        label: ext || 'DOC',
        badgeClass: 'bg-black/[0.06] text-[#48484A] border-black/10',
      };
  }
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(mb >= 10 ? 1 : 2)} MB`;
}

export function validateDocumentFile(file: {
  name: string;
  size: number;
  type?: string;
}): string | null {
  const ext = getDocumentExtension(file.name);
  const mime = (file.type || '').toLowerCase().trim();
  if (ext && BLOCKED_EXTENSIONS.has(ext)) {
    return `Por seguridad no se permite subir archivos .${ext}.`;
  }
  if (mime && BLOCKED_MIME_TYPES.has(mime)) {
    return 'Por seguridad no se permite subir este tipo de archivo.';
  }
  if (!ext || !ALLOWED_DOCUMENT_EXTENSIONS.has(ext)) {
    return 'Tipo de archivo no permitido. Usa PDF, Word, Excel, PowerPoint, CAD (DWG/DXF), texto, imagen o comprimidos (ZIP/RAR/7z).';
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return 'El archivo está vacío.';
  }
  if (file.size > MAX_DOCUMENT_BYTES) {
    return 'El archivo supera el tamaño máximo permitido (25 MB).';
  }
  return null;
}

export function normalizeAttachments(raw: unknown): DocumentAttachment[] {
  if (!Array.isArray(raw)) return [];
  const result: DocumentAttachment[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<DocumentAttachment>;
    const storagePath = typeof obj.storagePath === 'string' ? obj.storagePath.trim() : '';
    const name = typeof obj.name === 'string' ? obj.name.trim() : '';
    if (!storagePath || !name) continue;
    result.push({
      id: typeof obj.id === 'string' && obj.id ? obj.id : `doc-${storagePath}`,
      name,
      storagePath,
      mimeType: typeof obj.mimeType === 'string' ? obj.mimeType : 'application/octet-stream',
      sizeBytes: typeof obj.sizeBytes === 'number' && Number.isFinite(obj.sizeBytes) ? obj.sizeBytes : 0,
      uploadedBy: typeof obj.uploadedBy === 'string' ? obj.uploadedBy : '',
      uploadedAt: typeof obj.uploadedAt === 'string' ? obj.uploadedAt : '',
    });
  }
  return result;
}

export function mergeUniqueAttachments(
  primary: DocumentAttachment[],
  secondary: DocumentAttachment[],
): DocumentAttachment[] {
  const seen = new Set<string>();
  const merged: DocumentAttachment[] = [];
  for (const doc of [...primary, ...secondary]) {
    if (!doc.storagePath || seen.has(doc.storagePath)) continue;
    seen.add(doc.storagePath);
    merged.push(doc);
  }
  return merged;
}

export function collectUnreferencedPaths(
  candidatePaths: Iterable<string>,
  remainingReferencePaths: Iterable<string>,
): string[] {
  const remaining = new Set<string>();
  for (const raw of remainingReferencePaths) {
    const clean = (raw || '').trim();
    if (clean) remaining.add(clean);
  }

  const seen = new Set<string>();
  const toRemove: string[] = [];
  for (const raw of candidatePaths) {
    const clean = (raw || '').trim();
    if (!clean || !isSafeStoragePath(clean) || remaining.has(clean) || seen.has(clean)) {
      continue;
    }
    seen.add(clean);
    toRemove.push(clean);
  }

  return toRemove;
}
