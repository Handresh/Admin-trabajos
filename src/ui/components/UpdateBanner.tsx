import React, { useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { applyPwaUpdate, initPwaUpdater } from '@/infrastructure/pwa/updateManager';
import { Modal } from './Modal';

export const UpdateBanner: React.FC = () => {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    return initPwaUpdater(() => {
      setUpdateAvailable(true);
    });
  }, []);

  if (!updateAvailable) return null;

  const handleConfirmUpdate = async () => {
    setUpdating(true);
    try {
      await applyPwaUpdate();
    } catch {
      window.location.reload();
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setConfirmOpen(true)}
        className="fixed bottom-20 right-3 z-[65] flex items-center gap-3 rounded-2xl border border-white/25 bg-gradient-to-r from-[#FF9500] to-[#FF6B00] px-4 py-3 text-left text-white shadow-macLg transition hover:brightness-105 active:scale-[0.985] md:bottom-5 md:right-5"
      >
        <span className="relative flex h-2.5 w-2.5 shrink-0">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-white" />
        </span>
        <RefreshCw className="h-4 w-4 shrink-0" />
        <div>
          <p className="text-xs font-bold leading-tight">Nueva actualización disponible</p>
          <p className="mt-0.5 text-[11px] text-white/90">
            Haz clic para refrescar y actualizar
          </p>
        </div>
      </button>

      <Modal
        open={confirmOpen}
        onClose={() => !updating && setConfirmOpen(false)}
        title="Actualizar aplicación"
        subtitle="Hay una nueva versión lista para instalarse."
        maxWidthClass="max-w-md"
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={updating}
              onClick={() => setConfirmOpen(false)}
              className="mac-btn-secondary"
            >
              Volver y guardar
            </button>
            <button
              type="button"
              disabled={updating}
              onClick={() => void handleConfirmUpdate()}
              className="mac-btn-primary"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${updating ? 'animate-spin' : ''}`} />
              <span>{updating ? 'Actualizando…' : 'Refrescar y actualizar'}</span>
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <div className="flex items-start gap-3 rounded-xl border border-[#FF9500]/30 bg-[#FF9500]/10 p-3.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#B25E00]" />
            <p className="text-xs font-semibold leading-relaxed text-[#7A4100]">
              Antes de actualizar, asegúrate de guardar los cambios que estés realizando.
            </p>
          </div>
          <p className="text-xs leading-relaxed text-[#48484A]">
            Al continuar, la aplicación se refrescará automáticamente para cargar la nueva
            versión. Si estabas editando un cliente, presupuesto o proyecto sin guardar, vuelve
            primero y guarda tu trabajo.
          </p>
        </div>
      </Modal>
    </>
  );
};
