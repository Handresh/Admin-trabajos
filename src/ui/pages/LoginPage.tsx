import React, { useState } from 'react';
import { AlertTriangle, Briefcase, Lock, Moon, Sun } from 'lucide-react';
import { isSessionConflictMessage } from '@/domain/sessionHelpers';
import { useApp } from '@/state/AppContext';
import { useTheme } from '@/state/ThemeContext';

export const LoginPage: React.FC = () => {
  const { signIn, environment, authNotice, clearAuthNotice } = useApp();
  const { isDark, toggleTheme } = useTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const displayAlert = errorMessage || authNotice;
  const isConflict = displayAlert ? isSessionConflictMessage(displayAlert) : false;

  const clearAlerts = () => {
    if (errorMessage) setErrorMessage(null);
    if (authNotice) clearAuthNotice();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    clearAlerts();
    try {
      await signIn(email, password);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'No se pudo iniciar sesión. Intenta nuevamente.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-[#F5F5F7] p-4">
      <button
        type="button"
        onClick={toggleTheme}
        className="mac-btn-secondary fixed right-4 top-4 !px-2.5 !py-2"
        title={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
        aria-label={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
      >
        {isDark ? (
          <Sun className="h-4 w-4 text-[#FFB340]" />
        ) : (
          <Moon className="h-4 w-4" />
        )}
      </button>
      <div className="mac-surface w-full max-w-sm p-6">
        <div className="mb-5 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#007AFF] text-white shadow-sm">
            <Briefcase className="h-6 w-6" />
          </div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold text-[#1D1D1F]">WorkDesk</h1>
            {environment === 'demo' && (
              <span className="rounded-full border border-[#FF9500]/30 bg-[#FF9500]/15 px-2 py-0.5 text-[10px] font-semibold text-[#B25E00]">
                PRUEBA (DEMO)
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-[#6E6E73]">
            {environment === 'demo'
              ? 'Entorno de prueba conectado en tiempo real (separado de Producción)'
              : 'Ingresa con tu cuenta de empresa para sincronizar en tiempo real'}
          </p>
        </div>

        {displayAlert && (
          <div
            role="alert"
            className={`mb-4 flex items-start gap-2.5 rounded-xl border p-3 text-xs ${
              isConflict
                ? 'border-[#FF9500]/40 bg-[#FF9500]/12 text-[#8A4800]'
                : 'border-[#FF3B30]/35 bg-[#FF3B30]/10 text-[#B42318]'
            }`}
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="space-y-0.5">
              {isConflict && (
                <p className="font-semibold">
                  {displayAlert.toLowerCase().includes('cerrada remotamente')
                    ? 'Sesión cerrada'
                    : displayAlert.toLowerCase().includes('inactividad')
                      ? 'Sesión expirada por inactividad'
                      : 'Sesión activa en otro dispositivo'}
                </p>
              )}
              <p>{displayAlert}</p>
            </div>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">Correo</label>
            <input
              type="email"
              required
              className="mac-input"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                clearAlerts();
              }}
              placeholder="tu@empresa.cl"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">Contraseña</label>
            <input
              type="password"
              required
              className="mac-input"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                clearAlerts();
              }}
              placeholder="••••••••"
            />
          </div>

          <button type="submit" disabled={submitting} className="mac-btn-primary w-full">
            <Lock className="h-4 w-4" />
            <span>{submitting ? 'Ingresando…' : 'Iniciar sesión'}</span>
          </button>
        </form>

        <p className="mt-4 rounded-lg bg-[#F5F5F7] px-3 py-2 text-center text-[11px] text-[#6E6E73]">
          El acceso es exclusivo para cuentas autorizadas. Solicita tu usuario al Administrador
          desde el módulo <strong>Equipo</strong>.
        </p>
      </div>
    </div>
  );
};
