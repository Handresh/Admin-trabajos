import type { AppEnvironment, DataMode } from '@/domain/types';

export interface AppConfig {
  environment: AppEnvironment;
  mode: DataMode;
  supabaseUrl: string;
  supabaseAnonKey: string;
}

export function getAppConfig(): AppConfig {
  const rawEnv = (import.meta.env.VITE_APP_ENV ?? '').trim().toLowerCase();
  const environment: AppEnvironment = rawEnv === 'demo' ? 'demo' : 'production';

  const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
  const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

  const mode: DataMode =
    environment === 'production' && supabaseUrl.length > 0 && supabaseAnonKey.length > 0
      ? 'supabase'
      : 'local';

  return {
    environment,
    mode,
    supabaseUrl,
    supabaseAnonKey,
  };
}
