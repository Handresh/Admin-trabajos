import { getAppConfig } from '@/infrastructure/config';
import { getSupabaseClient } from './client';

export async function resolveReceiptImageUrl(receiptPath: string): Promise<string | null> {
  const clean = (receiptPath || '').trim();
  if (!clean) return null;
  if (clean.startsWith('data:') || clean.startsWith('http://') || clean.startsWith('https://')) {
    return clean;
  }

  const { mode } = getAppConfig();
  if (mode !== 'supabase') return null;

  const client = getSupabaseClient();
  const { data, error } = await client.storage
    .from('receipts')
    .createSignedUrl(clean, 3600);

  if (error || !data?.signedUrl) {
    throw new Error('No se pudo cargar la imagen del comprobante.');
  }
  return data.signedUrl;
}
