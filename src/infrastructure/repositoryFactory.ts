import type { DataRepository } from '@/application/ports/DataRepository';
import { AppUseCases } from '@/application/services/AppUseCases';
import { getAppConfig } from './config';
import { SupabaseDataRepository } from './supabase/SupabaseDataRepository';

export interface AppDependencies {
  repo: DataRepository;
  useCases: AppUseCases;
}

let cachedRepository: DataRepository | null = null;
let cachedUseCases: AppUseCases | null = null;
let pendingLoad: Promise<AppDependencies> | null = null;

export function getCachedAppDependencies(): AppDependencies | null {
  if (cachedRepository && cachedUseCases) {
    return { repo: cachedRepository, useCases: cachedUseCases };
  }

  const config = getAppConfig();
  if (config.mode === 'supabase') {
    cachedRepository = new SupabaseDataRepository(config.environment);
    cachedUseCases = new AppUseCases(cachedRepository);
    return { repo: cachedRepository, useCases: cachedUseCases };
  }

  return null;
}

export async function loadAppDependencies(): Promise<AppDependencies> {
  const existing = getCachedAppDependencies();
  if (existing) return existing;

  if (!pendingLoad) {
    const config = getAppConfig();
    pendingLoad = import('./local/LocalDataRepository')
      .then(({ LocalDataRepository }) => {
        cachedRepository = new LocalDataRepository(config.environment);
        cachedUseCases = new AppUseCases(cachedRepository);
        return { repo: cachedRepository, useCases: cachedUseCases };
      })
      .finally(() => {
        pendingLoad = null;
      });
  }

  return pendingLoad;
}
