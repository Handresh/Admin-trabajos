import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';

function versionFilePlugin(buildId: string): Plugin {
  return {
    name: 'workdesk-version-file',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify(
          {
            buildId,
            builtAt: new Date().toISOString(),
          },
          null,
          2,
        ),
      });
    },
  };
}

function normalizeBasePath(raw?: string): string {
  if (!raw || raw === '/') return '/';
  const withLeading = raw.startsWith('/') ? raw : `/${raw}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

export default defineConfig(({ command, mode }) => {
  const isDemo = mode === 'demo' || process.env.VITE_APP_ENV === 'demo';
  const defaultBase =
    command === 'build' ? (isDemo ? '/Admin-trabajos/demo/' : '/Admin-trabajos/') : '/';
  const base = normalizeBasePath(process.env.VITE_BASE_PATH || defaultBase);
  const buildId = String(Date.now());
  const cacheId = isDemo ? 'workdesk-demo' : 'workdesk-prod';

  return {
    base,
    define: {
      __APP_BUILD_ID__: JSON.stringify(buildId),
      __APP_CACHE_ID__: JSON.stringify(cacheId),
    },
    plugins: [
      react(),
      versionFilePlugin(buildId),
      VitePWA({
        registerType: 'prompt',
        includeAssets: ['icon.svg', 'icon-maskable.svg'],
        workbox: {
          cacheId,
          cleanupOutdatedCaches: true,
          globIgnores: ['**/version.json', '**/LocalDataRepository-*.js'],
          ...(isDemo
            ? {}
            : {
                navigateFallbackDenylist: [/^\/Admin-trabajos\/demo/, /^\/demo/],
              }),
        },
        manifest: {
          name: isDemo ? 'WorkDesk — Entorno de Prueba' : 'WorkDesk — Gestión de Trabajos',
          short_name: isDemo ? 'WorkDesk Demo' : 'WorkDesk',
          description: 'Administración de clientes, presupuestos y proyectos en tiempo real.',
          theme_color: '#F5F5F7',
          background_color: '#F5F5F7',
          display: 'standalone',
          lang: 'es-CL',
          start_url: base,
          scope: base,
          icons: [
            {
              src: 'icon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'any',
            },
            {
              src: 'icon-maskable.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'maskable',
            },
          ],
        },
      }),
    ],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            const normalized = id.replace(/\\/g, '/');
            if (!normalized.includes('/node_modules/')) return undefined;
            if (
              normalized.includes('/node_modules/jspdf/') ||
              normalized.includes('/node_modules/jspdf-autotable/')
            ) {
              return 'vendor-pdf';
            }
            if (normalized.includes('/node_modules/@supabase/')) {
              return 'vendor-supabase';
            }
            if (normalized.includes('/node_modules/lucide-react/')) {
              return 'vendor-icons';
            }
            if (
              normalized.includes('/node_modules/react/') ||
              normalized.includes('/node_modules/react-dom/') ||
              normalized.includes('/node_modules/scheduler/')
            ) {
              return 'vendor-react';
            }
            return undefined;
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src'),
      },
    },
  };
});
