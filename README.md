# WorkDesk — Administrador de Trabajos en Tiempo Real

Aplicación web responsiva / PWA con estética inspirada en **macOS** para gestionar **Clientes**, **Presupuestos** (en pesos chilenos **CLP** + **IVA 19%**, con descarga en **PDF**) y **Proyectos** con sincronización en tiempo real entre cuentas.

🌐 **Producción (limpia):** https://handresh.github.io/Admin-trabajos/  
🧪 **Entorno de Prueba (con datos demo):** https://handresh.github.io/Admin-trabajos/demo/

## Características principales
- **Roles diferenciados (`Administrador` y `Empleado / Técnico`)**:
  - Empleados pueden ver/crear clientes, crear borradores de presupuestos y enviarlos a revisión, y trabajar únicamente en los proyectos donde están asignados (sin ver montos ni aprobar presupuestos).
  - Administradores gestionan precios finales, aprueban/rechazan presupuestos, convierten presupuestos aprobados en proyectos con 1 clic, asignan equipo y configuran los datos de la empresa.
- **Tiempo real**:
  - **Modo Local (por defecto)**: funciona sin configurar servidores. Permite abrir dos pestañas simultáneas (una como Administrador y otra como Empleado) y ver los cambios al instante gracias a `BroadcastChannel` y `sessionStorage` independiente por pestaña.
  - **Modo Supabase**: listo para conectar PostgreSQL + Auth + RLS + Realtime.
- **Exportación PDF**: descarga directa del presupuesto con datos de empresa, RUT, ítems, descuento, neto, IVA 19% y total CLP.

## Cómo ejecutar en local

```bash
npm install
npm run dev        # Seguro: conecta al entorno Demo (igual que dev:demo)
npm run dev:local  # Modo local sin Supabase (sin cargar .env.demo ni .env.production)
npm run dev:demo   # Entorno de prueba conectado a Supabase Demo
npm run dev:prod   # Precaución: conecta el servidor local contra Supabase Producción
```

> **Importante:** usa `npm run dev:prod` únicamente cuando necesites verificar un problema real en Producción; para desarrollo y pruebas diarias utiliza `npm run dev` o `npm run dev:local`.

Para probar la sincronización en tiempo real en local:
1. Abre `http://localhost:5173` en una pestaña (por defecto entra como **Camila Rojas — Administrador**).
2. Abre otra pestaña con `http://localhost:5173` y cambia el usuario en el selector superior a **Matías Silva (Empleado)**.
3. Asigna o actualiza un proyecto, tarea, nota o presupuesto en una pestaña y verás la actualización al instante en la otra.

## Tests y compilación

```bash
npm run test
npm run build
```

## Cómo conectar Supabase (Producción)
1. Crea un proyecto en [Supabase](https://supabase.com).
2. Abre el **SQL Editor** de Supabase y ejecuta el contenido completo de `supabase/schema.sql`.
3. Crea los usuarios en **Authentication → Users** (puedes asignar `"role": "admin"` en `raw_user_meta_data` o cambiarlo luego en la tabla `profiles`).
4. Copia `.env.example` a `.env` y completa `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.
5. Reinicia el servidor (`npm run dev`) o realiza el build de producción (`npm run build`).
