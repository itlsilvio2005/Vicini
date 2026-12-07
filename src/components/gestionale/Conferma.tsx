import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface Richiesta {
  titolo: string;
  testo: ReactNode;
  conferma: string;
  pericolosa?: boolean;
  risolvi: (ok: boolean) => void;
}

/**
 * Conferma dentro la pagina al posto di window.confirm: leggibile su telefono,
 * con il fuoco sul pulsante sicuro (Annulla) ed Esc per chiudere.
 * Uso: const [chiedi, finestra] = useConferma(); if (await chiedi({...})) ...; e {finestra} nel JSX.
 */
export function useConferma(): [(r: Omit<Richiesta, 'risolvi'>) => Promise<boolean>, ReactNode] {
  const [aperta, setAperta] = useState<Richiesta | null>(null);
  const annullaRef = useRef<HTMLButtonElement>(null);

  const chiedi = useCallback(
    (r: Omit<Richiesta, 'risolvi'>) => new Promise<boolean>((risolvi) => setAperta({ ...r, risolvi })),
    [],
  );
  const chiudi = useCallback(
    (ok: boolean) => {
      aperta?.risolvi(ok);
      setAperta(null);
    },
    [aperta],
  );

  useEffect(() => {
    if (!aperta) return;
    annullaRef.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && chiudi(false);
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [aperta, chiudi]);

  const finestra = aperta
    ? createPortal(
        <div className="fixed inset-0 z-[96] grid place-items-end bg-night-950/60 sm:place-items-center sm:p-4" onClick={() => chiudi(false)}>
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="conferma-titolo"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-2xl bg-card p-5 shadow-2xl sm:rounded-2xl"
          >
            <h2 id="conferma-titolo" className="font-display text-xl font-semibold text-ink">{aperta.titolo}</h2>
            <div className="mt-2 text-[13.5px] text-ink-soft">{aperta.testo}</div>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                ref={annullaRef}
                onClick={() => chiudi(false)}
                className="min-h-[44px] rounded-md border border-line px-4 text-[13.5px] font-semibold text-ink hover:bg-paper-deep"
              >
                Annulla
              </button>
              <button
                onClick={() => chiudi(true)}
                className={`min-h-[44px] rounded-md px-5 text-[13.5px] font-semibold text-white ${
                  aperta.pericolosa ? 'bg-red-700 hover:bg-red-800' : 'bg-night-800 hover:bg-night-700'
                }`}
              >
                {aperta.conferma}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )
    : null;

  return [chiedi, finestra];
}
