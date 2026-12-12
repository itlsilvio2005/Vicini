import { useEffect, useState, type ReactNode } from 'react';
import { MapPin } from 'lucide-react';
import { CHIAVE_MAPPA, EVENTO_MAPPA, consentiMappa, mappaConsentita } from '../lib/consensoMappa';

function sessione(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/**
 * Riquadro segnaposto: la mappa (e ogni richiesta a OpenFreeMap) parte solo dopo il clic.
 * Un clic sblocca tutte le mappe del sito per la scheda corrente.
 */
export function MappaSuRichiesta({
  altezza,
  children,
  scuro = false,
}: {
  altezza: number | string;
  children: () => ReactNode;
  scuro?: boolean;
}) {
  const [ok, setOk] = useState(() => mappaConsentita(sessione()));

  useEffect(() => {
    if (ok) return;
    const sblocca = () => setOk(true);
    const daAltraScheda = (e: StorageEvent) => {
      if (e.key === CHIAVE_MAPPA && e.newValue === '1') setOk(true);
    };
    window.addEventListener(EVENTO_MAPPA, sblocca);
    window.addEventListener('storage', daAltraScheda);
    return () => {
      window.removeEventListener(EVENTO_MAPPA, sblocca);
      window.removeEventListener('storage', daAltraScheda);
    };
  }, [ok]);

  if (ok) return <>{children()}</>;

  return (
    <div
      data-testid="mappa-segnaposto"
      className={`flex w-full flex-col items-center justify-center gap-3 rounded-lg border px-4 py-6 text-center ${
        scuro ? 'border-night-700 bg-night-900 text-paper' : 'border-line bg-paper text-ink-soft'
      }`}
      style={{ minHeight: altezza }}
    >
      <MapPin className="h-6 w-6 text-bronze-600" aria-hidden="true" />
      <button
        type="button"
        onClick={() => {
          consentiMappa(sessione());
          setOk(true);
          window.dispatchEvent(new Event(EVENTO_MAPPA));
        }}
        className="min-h-[44px] whitespace-nowrap rounded-md border border-bronze-500 bg-card px-4 text-[13.5px] font-semibold text-ink transition hover:bg-bronze-500/10"
      >
        Mostra la mappa
      </button>
      <p className="max-w-sm text-[11.5px] leading-relaxed text-ink-faint">
        La mappa è fornita da un servizio esterno (OpenFreeMap) che riceve il tuo indirizzo IP. Finché non la apri non viene caricato
        nulla.{' '}
        <a href="/privacy#cookie" className="underline">
          Dettagli
        </a>
      </p>
    </div>
  );
}
