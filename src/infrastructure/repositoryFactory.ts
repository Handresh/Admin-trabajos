import type { DataRepository } from '@/application/ports/DataRepository';
import { AppUseCases } from '@/application/services/AppUseCases';
import { getAppConfig } from './config';
import { LocalDataRepository } from './local/LocalDataRepository';
import { SupabaseDataRepository } from './supabase/SupabaseDataRepository';

let cachedRepository: DataRepository | null = null;
let cachedUseCases: AppUseCases | null = null;

export function getDataRepository(): DataRepository {
  if (cachedRepository) return cachedRepository;

  const config = getAppConfig();
  cachedRepository =
    config.mode === 'supabase'
      ? new SupabaseDataRepository(config.environment)
      : new LocalDataRepository(config.environment);

  return cachedRepository;
}

export function getAppUseCases(): AppUseCases {
  if (cachedUseCases) return cachedUseCases;
  cachedUseCases = new AppUseCases(getDataRepository());
  return cachedUseCases;
}
