import {
  getDocumentExtension,
  isSafeLocalDataUrl,
  isSafeStoragePath,
  validateDocumentFile,
} from '@/domain/documentHelpers';
import { getAppConfig } from '@/infrastructure/config';
import { getSupabaseClient } from './client';

const MAX_LOCAL_DATA_URL_BYTES = 4 * 1024 * 1024; // 4 MB en modo Demo local

function slugifyFilenameBase(filename: string): string {
  const ext = getDocumentExtension(filename);
  const base = ext ? filename.slice(0, -(ext.length + 1)) : filename;
  const cleaned = base
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'documento';
}

export async function uploadDocumentFile(
  file: File,
  folder: 'quotes' | 'projects' = 'quotes',
): Promise<string> {
  const validationError = validateDocumentFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const { mode } = getAppConfig();
  if (mode !== 'supabase') {
    if (file.size > MAX_LOCAL_DATA_URL_BYTES) {
      throw new Error('En modo Demo local el límite por archivo es 4 MB (en Producción es 25 MB).');
    }
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          resolve(reader.result);
        } else {
          reject(new Error('No se pudo leer el archivo seleccionado.'));
        }
      };
      reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
      reader.readAsDataURL(file);
    });
  }

  const client = getSupabaseClient();
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user) {
    throw new Error('Debes iniciar sesión para subir documentos.');
  }

  const ext = getDocumentExtension(file.name);
  const slug = slugifyFilenameBase(file.name);
  const rand = Math.random().toString(36).slice(2, 7);
  const suffix = ext ? `.${ext}` : '';
  const storagePath = `${user.id}/${folder}/${Date.now()}-${rand}-${slug}${suffix}`;

  const { error } = await client.storage.from('documents').upload(storagePath, file, {
    contentType: file.type || 'application/octet-stream',
    upsert: false,
  });

  if (error) {
    throw new Error(`No se pudo subir "${file.name}": ${error.message}`);
  }
  return storagePath;
}

export async function resolveDocumentUrl(
  storagePath: string,
  downloadFilename?: string,
): Promise<string | null> {
  const clean = (storagePath || '').trim();
  if (!clean) return null;

  const { mode, supabaseUrl } = getAppConfig();
  if (mode !== 'supabase') {
    return isSafeLocalDataUrl(clean) ? clean : null;
  }

  if (!isSafeStoragePath(clean)) {
    throw new Error('Ruta de documento no válida.');
  }

  const client = getSupabaseClient();
  const options = downloadFilename ? { download: downloadFilename } : undefined;
  const { data, error } = await client.storage
    .from('documents')
    .createSignedUrl(clean, 3600, options);

  if (error || !data?.signedUrl) {
    throw new Error('No se pudo generar el enlace del documento.');
  }

  const expectedOrigin = supabaseUrl ? new URL(supabaseUrl).origin : '';
  const parsedSigned = new URL(data.signedUrl);
  if (
    parsedSigned.protocol !== 'https:' ||
    (expectedOrigin && parsedSigned.origin !== expectedOrigin)
  ) {
    throw new Error('Enlace de documento no válido.');
  }

  return data.signedUrl;
}

export async function removeDocumentFiles(storagePaths: string[]): Promise<void> {
  const { mode } = getAppConfig();
  if (mode !== 'supabase') return;

  const uniquePaths = Array.from(
    new Set(
      storagePaths
        .map((p) => (p || '').trim())
        .filter((p) => isSafeStoragePath(p)),
    ),
  );
  if (uniquePaths.length === 0) return;

  try {
    await getSupabaseClient().storage.from('documents').remove(uniquePaths);
  } catch {
    // Limpieza best-effort para no bloquear la operación principal
  }
}
