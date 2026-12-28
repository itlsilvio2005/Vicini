import type { ReactNode } from 'react';

/** Due icone nello stesso posto: al cambio una sfuma nell'altra invece di scattare. */
export function CambioIcona({ cambiata, prima, dopo }: { cambiata: boolean; prima: ReactNode; dopo: ReactNode }) {
  return (
    <span className="cambio-icona" aria-hidden="true">
      <span data-visibile={!cambiata}>{prima}</span>
      <span data-visibile={cambiata}>{dopo}</span>
    </span>
  );
}
