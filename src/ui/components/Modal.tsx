import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  panelClassName?: string;
  bodyClassName?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

let openModalCount = 0;
let previousBodyOverflow = '';

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-2xl',
  panelClassName = '',
  bodyClassName = 'overflow-y-auto px-5 py-4',
  footer,
  children,
}) => {
  useEffect(() => {
    if (!open || typeof document === 'undefined') return;

    if (openModalCount === 0) {
      previousBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    openModalCount += 1;

    return () => {
      openModalCount = Math.max(0, openModalCount - 1);
      if (openModalCount === 0) {
        document.body.style.overflow = previousBodyOverflow;
      }
    };
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="mac-modal-overlay z-50 flex items-center justify-center overflow-hidden bg-black/30 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`flex max-h-full w-full flex-col overflow-hidden rounded-2xl border border-black/10 bg-white shadow-macLg ${maxWidthClass} ${panelClassName}`}
      >
        <div className="flex shrink-0 items-start justify-between border-b border-black/[0.07] bg-[#FAFAFC] px-5 py-4">
          <div className="min-w-0 pr-2">
            <h2 className="text-base font-semibold tracking-tight text-[#1D1D1F]">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-[#6E6E73]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-lg p-1.5 text-[#6E6E73] transition hover:bg-black/5 hover:text-[#1D1D1F]"
            aria-label="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className={`min-h-0 flex-1 mac-modal-scroll ${bodyClassName}`}>{children}</div>
        {footer && (
          <div className="shrink-0 border-t border-black/[0.07] bg-[#FAFAFC] px-5 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};
