import React, { useState } from 'react';
import { Briefcase, Lock } from 'lucide-react';
import { useApp } from '@/state/AppContext';

export const LoginPage: React.FC = () => {
  const { signIn } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await signIn(email, password);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F5F5F7] p-4">
      <div className="mac-surface w-full max-w-sm p-6">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#007AFF] text-white shadow-sm">
            <Briefcase className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-semibold text-[#1D1D1F]">WorkDesk</h1>
          <p className="mt-1 text-xs text-[#6E6E73]">
            Ingresa con tu cuenta de empresa para sincronizar en tiempo real
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">Correo</label>
            <input
              type="email"
              required
              className="mac-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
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
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
          </div>

          <button type="submit" disabled={submitting} className="mac-btn-primary w-full">
            <Lock className="h-4 w-4" />
            <span>{submitting ? 'Ingresando…' : 'Iniciar sesión'}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
