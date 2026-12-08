/**
 * Icone a linea sottile che lucide-react non ha (lapide, candela, tulipano, scansione epigrafe).
 * Stessa griglia 24×24, stroke 2, estremi arrotondati: si usano come le icone lucide
 * (size, className, strokeWidth) e restano coerenti per stile e spessore.
 */
import type { ReactNode, SVGProps } from 'react';

type PropsIcona = Omit<SVGProps<SVGSVGElement>, 'ref'> & { size?: number | string; strokeWidth?: number | string };

function Base({ size = 24, strokeWidth = 2, className, children, ...resto }: PropsIcona & { children: ReactNode }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={resto['aria-label'] ? undefined : true}
      className={`lucide ${className ?? ''}`}
      {...resto}
    >
      {children}
    </svg>
  );
}

/** Lapide: tumulazione, sepoltura, cimitero. */
export function IconaLapide(props: PropsIcona) {
  return (
    <Base {...props}>
      <path d="M6 20V9a6 6 0 0 1 12 0v11" />
      <path d="M4 20h16" />
      <path d="M10 10h4" />
      <path d="M10 13.5h4" />
    </Base>
  );
}

/** Candela / lume votivo. */
export function IconaCandela(props: PropsIcona) {
  return (
    <Base {...props}>
      <path d="M12 2.5c1.3 1.5 1.7 2.5 1.7 3.3a1.7 1.7 0 0 1-3.4 0c0-.8.4-1.8 1.7-3.3Z" />
      <path d="M12 7.5V10" />
      <path d="M9 10h6v10H9z" />
      <path d="M6 21h12" />
    </Base>
  );
}

/** Tulipano tra due foglie: «Deponi un fiore». */
export function IconaFiore(props: PropsIcona) {
  return (
    <Base {...props}>
      <path d="M8 4.5 10 6l2-2.5L14 6l2-1.5V9a4 4 0 0 1-8 0Z" />
      <path d="M12 13v8" />
      <path d="M12 21c0-3-2.5-5-6-5 0 3 2.5 5 6 5Z" />
      <path d="M12 21c0-3 2.5-5 6-5 0 3-2.5 5-6 5Z" />
    </Base>
  );
}

/** Cornice di scansione con fotocamera: crea il manifesto da una foto dell'epigrafe. */
export function IconaScansione(props: PropsIcona) {
  return (
    <Base {...props}>
      <path d="M3 7V5a2 2 0 0 1 2-2h2" />
      <path d="M17 3h2a2 2 0 0 1 2 2v2" />
      <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
      <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
      <path d="M7.5 10a1 1 0 0 1 1-1h1.2l1-1.5h2.6l1 1.5h1.2a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1Z" />
      <circle cx="12" cy="12.3" r="1.6" />
    </Base>
  );
}

/**
 * Logo «Due persone a V» di Vicini: tracciati forniti da Silvio, da non ridisegnare.
 * Sfondo chiaro: primaryColor="#0F1B2D", accento "#B89548".
 * Sfondo blu notte: primaryColor="#FFFFFF", accento "#D4AF5A".
 */
export function ViciniLogoPeople({
  className = "w-7 h-7",
  primaryColor = "currentColor",
  accentColor = "#B89548",
}: {
  className?: string;
  primaryColor?: string;
  accentColor?: string;
}) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <circle cx="11.5" cy="9.5" r="4.6" fill={primaryColor} />
      <circle cx="28.5" cy="9.5" r="4.6" fill={accentColor} />
      <path
        d="M4.0 21.6 C7.4 16.2 14.4 16.4 18.2 20.8 C23.2 26.4 25.4 29.4 28.6 29.5 C26.2 32.0 23.2 34.8 21.2 36.6 C20.4 37.3 19.2 37.3 18.4 36.5 C13.6 31.8 8.2 26.5 4.4 22.8 C3.8 22.2 3.8 21.9 4.0 21.6 Z"
        fill={primaryColor}
      />
      <path
        d="M21.4 22.2 C25.2 16.6 32.4 16.5 36.0 21.6 C36.3 22.0 36.2 22.6 35.7 23.1 C33.2 25.5 30.8 27.4 28.8 28.1 C27.0 28.7 25.4 27.4 23.6 25.3 C22.6 24.1 21.9 23.1 21.4 22.2 Z"
        fill={accentColor}
      />
    </svg>
  );
}

/** Colori del logo per sfondo chiaro e per sfondo blu notte. */
export const LOGO_CHIARO = { primaryColor: '#0F1B2D', accentColor: '#B89548' } as const;
export const LOGO_SCURO = { primaryColor: '#FFFFFF', accentColor: '#D4AF5A' } as const;
