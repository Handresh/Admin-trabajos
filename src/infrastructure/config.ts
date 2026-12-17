import type { DataMode } from '@/domain/types';

export interface AppConfig {
  mode: DataMode;
  supabaseUrl: string;
  supabaseAnonKey: string;
}

export function getAppConfig(): AppConfig {
  const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
  const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

  const mode: DataMode =
    supabaseUrl.length > 0 && supabaseAnonKey.length > 0 ? 'supabase' : 'local';

  return {
    mode,
    supabaseUrl,
    supabaseAnonKey,
  };
}
