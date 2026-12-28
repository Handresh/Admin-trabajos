import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Eraser, PenLine } from 'lucide-react';

interface SignaturePadProps {
  disabled?: boolean;
  onChange: (dataUrl: string | null) => void;
  height?: number;
}

export const SignaturePad: React.FC<SignaturePadProps> = ({
  disabled = false,
  onChange,
  height = 150,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const hasStrokeRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const [hasSignature, setHasSignature] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const resizeCanvas = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(240, Math.floor(rect.width));
      const dpr = Math.max(1, window.devicePixelRatio || 1);

      // Preservar imagen existente si ya hay trazo
      let snapshot: string | null = null;
      if (hasStrokeRef.current) {
        try {
          snapshot = canvas.toDataURL('image/png');
        } catch {
          snapshot = null;
        }
      }

      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.strokeStyle = '#1B365D';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (snapshot) {
        const img = new Image();
        img.onload = () => {
          ctx.drawImage(img, 0, 0, width, height);
        };
        img.src = snapshot;
      }
    };

    resizeCanvas();
    const observer = new ResizeObserver(resizeCanvas);
    observer.observe(container);
    return () => observer.disconnect();
  }, [height]);

  const getLocalPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    const point = getLocalPoint(e);
    drawingRef.current = true;
    lastPointRef.current = point;

    ctx.strokeStyle = '#1B365D';
    ctx.fillStyle = '#1B365D';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.arc(point.x, point.y, 1.1, 0, Math.PI * 2);
    ctx.fill();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || disabled) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !lastPointRef.current) return;

    e.preventDefault();
    const point = getLocalPoint(e);
    ctx.beginPath();
    ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
    lastPointRef.current = point;
    if (!hasStrokeRef.current) {
      hasStrokeRef.current = true;
      setHasSignature(true);
    }
  };

  const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    lastPointRef.current = null;
    const canvas = canvasRef.current;
    if (canvas) {
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        // Ignorar si el pointer capture ya se liberó
      }
      hasStrokeRef.current = true;
      setHasSignature(true);
      onChange(canvas.toDataURL('image/png'));
    }
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !container || !ctx) return;

    const width = Math.max(240, Math.floor(container.getBoundingClientRect().width));
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    hasStrokeRef.current = false;
    setHasSignature(false);
    onChange(null);
  };

  return (
    <div className="space-y-1.5">
      <div
        ref={containerRef}
        className={`relative overflow-hidden rounded-xl border border-black/15 !bg-white ${
          disabled ? 'opacity-60' : ''
        }`}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          style={{ touchAction: 'none', height: `${height}px` }}
          className="block w-full cursor-crosshair select-none !bg-white"
        />
        {!hasSignature && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-end px-6 pb-5">
            <div className="mb-2 w-full border-b border-dashed border-[#9CA3AF]" />
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#6B7280]">
              <PenLine className="h-3.5 w-3.5" />
              <span>Firma digital aquí (mouse, dedo o lápiz)</span>
            </span>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between text-[11px]">
        <span
          className={`inline-flex items-center gap-1 font-medium ${
            hasSignature ? 'text-[#1E7E34]' : 'text-[#8E8E93]'
          }`}
        >
          {hasSignature ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Firma registrada</span>
            </>
          ) : (
            <span>Pendiente de firma</span>
          )}
        </span>

        <button
          type="button"
          disabled={disabled || !hasSignature}
          onClick={handleClear}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold text-[#6E6E73] transition hover:bg-black/[0.06] hover:text-[#1D1D1F] disabled:opacity-40"
        >
          <Eraser className="h-3.5 w-3.5" />
          <span>Limpiar firma</span>
        </button>
      </div>
    </div>
  );
};
