import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

/** Popover ancorado (fecha com clique fora ou Esc). */
export function Popover({
  open,
  onClose,
  title,
  children,
  align = 'left',
  width = 'w-72',
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  align?: 'left' | 'right';
  width?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    // adia para não capturar o próprio clique que abriu
    const t = setTimeout(() => window.addEventListener('mousedown', onDown), 0);
    window.addEventListener('keydown', onKey, true);
    return () => {
      clearTimeout(t);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div
      ref={ref}
      className={`absolute top-full z-40 mt-1 ${align === 'right' ? 'right-0' : 'left-0'} ${width} max-w-[calc(100vw-2rem)] rounded-xl border border-zinc-200 bg-white p-3 text-sm shadow-2xl dark:border-zinc-700 dark:bg-zinc-900`}
    >
      {title && (
        <div className="mb-2 flex items-center justify-between">
          <span className="w-full text-center text-xs font-semibold text-zinc-500">{title}</span>
          <button onClick={onClose} className="rounded p-0.5 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800" aria-label="Fechar">
            <X className="size-3.5" />
          </button>
        </div>
      )}
      {children}
    </div>
  );
}
