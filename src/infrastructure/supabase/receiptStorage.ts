import { isSafeLocalDataUrl, isSafeStoragePath } from '@/domain/documentHelpers';
import { getAppConfig } from '@/infrastructure/config';
import { getSupabaseClient } from './client';

const ALLOWED_RECEIPT_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);
const MAX_RECEIPT_BYTES = 8 * 1024 * 1024;

function getExtensionForMime(mimeType: string): string {
  switch (mimeType) {
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'application/pdf':
      return 'pdf';
    default:
      return 'jpg';
  }
}

export async function uploadReceiptFile(file: File, prefix = 'fin'): Promise<string> {
  if (!ALLOWED_RECEIPT_TYPES.has(file.type)) {
    throw new Error('Formato no compatible. Sube una imagen (JPG, PNG, WEBP) o un PDF.');
  }
  if (file.size > MAX_RECEIPT_BYTES) {
    throw new Error('El comprobante supera el tamaño máximo de 8 MB.');
  }

  const { mode } = getAppConfig();
  if (mode !== 'supabase') {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          resolve(reader.result);
        } else {
          reject(new Error('No se pudo leer el archivo del comprobante.'));
        }
      };
      reader.onerror = () => reject(new Error('No se pudo leer el archivo del comprobante.'));
      reader.readAsDataURL(file);
    });
  }

  const client = getSupabaseClient();
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user) {
    throw new Error('Debes iniciar sesión para subir comprobantes.');
  }

  const ext = getExtensionForMime(file.type);
  const filePath = `${user.id}/${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
  const { error } = await client.storage.from('receipts').upload(filePath, file, {
    contentType: file.type,
    upsert: false,
  });

  if (error) {
    throw new Error(`No se pudo subir el comprobante: ${error.message}`);
  }
  return filePath;
}

export async function resolveReceiptImageUrl(receiptPath: string): Promise<string | null> {
  const clean = (receiptPath || '').trim();
  if (!clean) return null;

  const { mode, supabaseUrl } = getAppConfig();
  if (mode !== 'supabase') {
    return isSafeLocalDataUrl(clean, ALLOWED_RECEIPT_TYPES) ? clean : null;
  }

  if (!isSafeStoragePath(clean)) {
    throw new Error('Ruta de comprobante no válida.');
  }

  const client = getSupabaseClient();
  const { data, error } = await client.storage
    .from('receipts')
    .createSignedUrl(clean, 3600);

  if (error || !data?.signedUrl) {
    throw new Error('No se pudo cargar el comprobante.');
  }

  const expectedOrigin = supabaseUrl ? new URL(supabaseUrl).origin : '';
  const parsedSigned = new URL(data.signedUrl);
  if (
    parsedSigned.protocol !== 'https:' ||
    (expectedOrigin && parsedSigned.origin !== expectedOrigin)
  ) {
    throw new Error('Enlace de comprobante no válido.');
  }

  return data.signedUrl;
}

export async function removeReceiptFiles(receiptPaths: string[]): Promise<void> {
  const { mode } = getAppConfig();
  if (mode !== 'supabase') return;

  const uniquePaths = Array.from(
    new Set(
      receiptPaths
        .map((p) => (p || '').trim())
        .filter((p) => isSafeStoragePath(p)),
    ),
  );
  if (uniquePaths.length === 0) return;

  try {
    await getSupabaseClient().storage.from('receipts').remove(uniquePaths);
  } catch {
    // Limpieza best-effort para no bloquear la operación principal
  }
}
