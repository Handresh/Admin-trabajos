import { describe, expect, it, vi } from 'vitest';

vi.mock('virtual:pwa-register', () => ({
  registerSW: vi.fn(),
}));

import { isNewerBuild } from '../updateManager';

describe('Detector de actualizaciones PWA (version.json)', () => {
  it('detecta cuando hay un buildId remoto distinto al actual', () => {
    expect(isNewerBuild('1700000000000', '1700000050000')).toBe(true);
    expect(isNewerBuild('1700000000000', '1700000000000')).toBe(false);
    expect(isNewerBuild('1700000000000', '')).toBe(false);
    expect(isNewerBuild('1700000000000', null)).toBe(false);
  });
});
