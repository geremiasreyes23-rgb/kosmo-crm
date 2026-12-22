import { cn } from "@/lib/utils";

/** Orbi: un planeta con ojos y un satélite en órbita. Usa los colores del tema. */
export function OrbiAvatar({ size = 32, busy = false, className }: { size?: number; busy?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden className={cn("shrink-0", className)}>
      <circle cx="24" cy="24" r="24" fill="var(--brand-700)" />
      <circle cx="24" cy="24" r="13" fill="var(--brand-300)" />
      <path d="M11.4 27.2A13 13 0 0 0 36.6 27.2 18 18 0 0 1 11.4 27.2Z" fill="var(--brand-500)" opacity=".55" />
      <g className="orbi-eyes" fill="var(--brand-700)">
        <rect x="18.2" y="19.5" width="3.6" height="7" rx="1.8" />
        <rect x="26.2" y="19.5" width="3.6" height="7" rx="1.8" />
      </g>
      <g transform="rotate(-24 24 24)">
        <path d="M5 24C5 30 43 30 43 24" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" opacity=".85" />
        <circle r="2.6" fill="#fff" className={busy ? "orbi-moon orbi-moon-busy" : "orbi-moon"} />
      </g>
    </svg>
  );
}
