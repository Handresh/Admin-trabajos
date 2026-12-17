import React from 'react';
import { AlertCircle, CheckCircle2, Radio, X } from 'lucide-react';
import { useApp } from '@/state/AppContext';

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useApp();
  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex max-w-sm flex-col gap-2">
      {toasts.map((toast) => {
        const Icon =
          toast.tone === 'success'
            ? CheckCircle2
            : toast.tone === 'error'
              ? AlertCircle
              : Radio;

        const iconColor =
          toast.tone === 'success'
            ? 'text-[#34C759]'
            : toast.tone === 'error'
              ? 'text-[#FF3B30]'
              : 'text-[#007AFF]';

        return (
          <div
            key={toast.id}
            className="pointer-events-auto flex items-center gap-2.5 rounded-xl border border-black/10 bg-white/95 px-3.5 py-2.5 shadow-macLg backdrop-blur-md"
          >
            <Icon className={`h-4 w-4 shrink-0 ${iconColor}`} />
            <p className="flex-1 text-xs font-medium text-[#1D1D1F]">{toast.title}</p>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="rounded-md p-1 text-[#8E8E93] hover:bg-black/5 hover:text-[#1D1D1F]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
