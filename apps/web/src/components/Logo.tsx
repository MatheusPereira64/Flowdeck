/**
 * Marca do Flowdeck: três cards empilhados em degraus (um "F" e um fluxo de etapas)
 * e um ponto indicando o próximo passo. Usa a cor de destaque atual.
 */
export function LogoMark({ size = 28, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} role="img" aria-label="Flowdeck">
      <rect width="32" height="32" rx="8" fill="var(--accent)" />
      <rect x="7" y="7" width="18" height="5" rx="2.5" fill="#fff" />
      <rect x="7" y="13.5" width="12.5" height="5" rx="2.5" fill="#fff" fillOpacity=".82" />
      <rect x="7" y="20" width="7" height="5" rx="2.5" fill="#fff" fillOpacity=".64" />
      <circle cx="22.5" cy="22.5" r="2.5" fill="#fff" fillOpacity=".9" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="flex items-center gap-2">
      <LogoMark />
      <span className="text-[15px] font-semibold tracking-tight">
        flow<span className="text-accent-500">deck</span>
      </span>
    </span>
  );
}
