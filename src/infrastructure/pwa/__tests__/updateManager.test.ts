import { describe, expect, it, vi } from 'vitest';

vi.mock('virtual:pwa-register', () => ({
  registerSW: vi.fn(),
}));

import {
  isNewerBuild,
  resolveAppScopeUrl,
  shouldDeleteCacheKey,
  shouldUnregisterRegistration,
} from '../updateManager';

describe('Detector de actualizaciones PWA (version.json)', () => {
  it('detecta cuando hay un buildId remoto distinto al actual', () => {
    expect(isNewerBuild('1700000000000', '1700000050000')).toBe(true);
    expect(isNewerBuild('1700000000000', '1700000000000')).toBe(false);
    expect(isNewerBuild('1700000000000', '')).toBe(false);
    expect(isNewerBuild('1700000000000', null)).toBe(false);
  });

  it('aísla limpieza de caché y desregistro de SW al scope de WorkDesk Prod vs Demo y Gastos', () => {
    const prodScope = resolveAppScopeUrl('https://handresh.github.io', '/Admin-trabajos/');
    const demoScope = resolveAppScopeUrl('https://handresh.github.io', '/Admin-trabajos/demo/');
    expect(prodScope).toBe('https://handresh.github.io/Admin-trabajos/');
    expect(demoScope).toBe('https://handresh.github.io/Admin-trabajos/demo/');

    expect(
      shouldDeleteCacheKey(
        'workdesk-prod-precache-v2-https://handresh.github.io/Admin-trabajos/',
        prodScope,
        'workdesk-prod',
      ),
    ).toBe(true);
    expect(
      shouldDeleteCacheKey(
        'workbox-precache-v2-https://handresh.github.io/Admin-trabajos/',
        prodScope,
        'workdesk-prod',
      ),
    ).toBe(true);
    expect(
      shouldDeleteCacheKey(
        'workdesk-demo-precache-v2-https://handresh.github.io/Admin-trabajos/demo/',
        prodScope,
        'workdesk-prod',
      ),
    ).toBe(false);
    expect(
      shouldDeleteCacheKey(
        'workdesk-gastos-prod-precache-v2-https://handresh.github.io/WorkDesk-Gastos/',
        prodScope,
        'workdesk-prod',
      ),
    ).toBe(false);
    expect(
      shouldDeleteCacheKey(
        'workdesk-gastos-demo-precache-v2-https://handresh.github.io/WorkDesk-Gastos/demo/',
        demoScope,
        'workdesk-demo',
      ),
    ).toBe(false);

    expect(
      shouldUnregisterRegistration('https://handresh.github.io/Admin-trabajos/', prodScope),
    ).toBe(true);
    expect(
      shouldUnregisterRegistration('https://handresh.github.io/Admin-trabajos/demo/', prodScope),
    ).toBe(false);
    expect(
      shouldUnregisterRegistration('https://handresh.github.io/WorkDesk-Gastos/', prodScope),
    ).toBe(false);
    expect(
      shouldUnregisterRegistration('https://handresh.github.io/Admin-trabajos/demo/', demoScope),
    ).toBe(true);
  });
});
