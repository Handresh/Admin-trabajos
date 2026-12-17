import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';

export default defineConfig(({ mode }) => {
  const base = process.env.VITE_BASE_PATH || '/';
  const isDemo = mode === 'demo' || process.env.VITE_APP_ENV === 'demo';

  return {
    base,
    plugins: [
      react(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icon.svg', 'icon-maskable.svg'],
        workbox: isDemo
          ? undefined
          : {
              navigateFallbackDenylist: [/^\/Admin-trabajos\/demo/, /^\/demo/],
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
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src'),
      },
    },
  };
});
