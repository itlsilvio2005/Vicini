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
      className={className}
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
