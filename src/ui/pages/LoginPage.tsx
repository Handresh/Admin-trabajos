import React, { useState } from 'react';
import { AlertTriangle, Briefcase, CheckCircle2, Lock, UserPlus } from 'lucide-react';
import { isSessionConflictMessage } from '@/domain/sessionHelpers';
import { useApp } from '@/state/AppContext';

type AuthMode = 'login' | 'register';

export const LoginPage: React.FC = () => {
  const { signIn, signUp, environment, authNotice, clearAuthNotice } = useApp();
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null);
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
    setConfirmationEmail(null);
    clearAlerts();
    try {
      if (authMode === 'login') {
        await signIn(email, password);
      } else {
        const res = await signUp(fullName, email, password);
        if (res.needsEmailConfirmation) {
          setConfirmationEmail(email.trim().toLowerCase());
          setAuthMode('login');
          setPassword('');
        }
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'No se pudo iniciar sesión. Intenta nuevamente.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F5F5F7] p-4">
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

        <div className="mb-4 grid grid-cols-2 gap-1 rounded-[10px] bg-black/[0.055] p-1">
          <button
            type="button"
            onClick={() => {
              setAuthMode('login');
              setConfirmationEmail(null);
              clearAlerts();
            }}
            className={`rounded-[8px] py-1.5 text-xs font-medium transition ${
              authMode === 'login'
                ? 'bg-white text-[#1D1D1F] shadow-sm'
                : 'text-[#6E6E73] hover:text-[#1D1D1F]'
            }`}
          >
            Iniciar sesión
          </button>
          <button
            type="button"
            onClick={() => {
              setAuthMode('register');
              setConfirmationEmail(null);
              clearAlerts();
            }}
            className={`rounded-[8px] py-1.5 text-xs font-medium transition ${
              authMode === 'register'
                ? 'bg-white text-[#1D1D1F] shadow-sm'
                : 'text-[#6E6E73] hover:text-[#1D1D1F]'
            }`}
          >
            Crear cuenta
          </button>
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
                    : 'Sesión activa en otro dispositivo'}
                </p>
              )}
              <p>{displayAlert}</p>
            </div>
          </div>
        )}

        {confirmationEmail && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-[#34C759]/30 bg-[#34C759]/10 p-3 text-xs text-[#1E7E34]">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Cuenta creada. Revisa tu correo <strong>{confirmationEmail}</strong> para confirmar tu
              registro y luego inicia sesión.
            </span>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          {authMode === 'register' && (
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">
                Nombre completo
              </label>
              <input
                type="text"
                required
                className="mac-input"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ej: Andrés Abascal"
              />
            </div>
          )}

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
            <label className="mb-1 block text-xs font-medium text-[#48484A]">
              Contraseña {authMode === 'register' ? '(mín. 6 caracteres)' : ''}
            </label>
            <input
              type="password"
              required
              minLength={authMode === 'register' ? 6 : undefined}
              className="mac-input"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                clearAlerts();
              }}
              placeholder="••••••••"
            />
          </div>

          {authMode === 'register' && (
            <p className="rounded-lg bg-[#F5F5F7] px-3 py-2 text-[11px] text-[#6E6E73]">
              La primera cuenta creada queda automáticamente como <strong>Administrador</strong>.
            </p>
          )}

          <button type="submit" disabled={submitting} className="mac-btn-primary w-full">
            {authMode === 'login' ? (
              <Lock className="h-4 w-4" />
            ) : (
              <UserPlus className="h-4 w-4" />
            )}
            <span>
              {submitting
                ? authMode === 'login'
                  ? 'Ingresando…'
                  : 'Creando cuenta…'
                : authMode === 'login'
                  ? 'Iniciar sesión'
                  : 'Crear cuenta'}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
};
