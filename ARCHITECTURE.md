# Arquitectura de WorkDesk

Este proyecto sigue una **arquitectura limpia por capas** diseñada para que sea fácil de auditar, probar y extender sin acumular parches en la interfaz.

## Capas y Reglas de Dependencia

```text
src/ui/              --> Solo presentación (React + Tailwind). Nunca calcula totales ni valida roles por su cuenta.
src/state/           --> Estado global React y suscripción en tiempo real (AppContext).
src/application/     --> Casos de uso (AppUseCases) y puertos (DataRepository).
src/infrastructure/  --> Implementaciones concretas (LocalDataRepository, SupabaseDataRepository, PDF).
src/domain/          --> Reglas de negocio puras (CLP, IVA 19%, permisos, flujos). CERO dependencias externas.
```

### Reglas estrictas
1. **`src/domain/` no importa nada externo**: ni React, ni Supabase, ni `window`/`localStorage`. Todo cálculo de CLP, IVA 19%, transición de estados o permiso vive aquí y tiene tests unitarios en `src/domain/__tests__/domain.test.ts`.
2. **Una sola fuente de verdad para permisos**: `src/domain/permissions.ts` define qué puede ver o hacer un `admin` o `employee`. Tanto `AppUseCases` (validación) como la UI (visibilidad de botones) consultan estas funciones.
3. **Persistencia intercambiable**: `DataRepository` (`src/application/ports/DataRepository.ts`) desacopla el negocio del almacenamiento.
   - Sin variables de entorno Supabase: usa `LocalDataRepository` (`localStorage` + `BroadcastChannel` para tiempo real entre pestañas + `sessionStorage` para mantener usuarios independientes por pestaña).
   - Con `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`: usa `SupabaseDataRepository` con PostgreSQL, Auth, RLS y Realtime.

## Cómo extender sin generar parches
- **Nueva regla de cálculo o estado**: modificar `src/domain/` y agregar el caso de prueba en `domain.test.ts`.
- **Nueva acción de negocio**: agregar el método en `AppUseCases` (`src/application/services/AppUseCases.ts`) con su validación de permiso antes de invocar al repositorio.
- **Nuevo campo en PDF**: actualizar únicamente `src/infrastructure/pdf/quotePdfGenerator.ts`.
