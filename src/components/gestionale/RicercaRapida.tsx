import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CornerDownLeft, Loader2, Search } from 'lucide-react';

export interface RisultatoRicerca {
  id: string;
  gruppo: string;
  titolo: string;
  dettaglio?: string;
  icona?: ReactNode;
  azione: () => void;
}

/** Normalizza per cercare senza accenti né maiuscole. */
export function normalizza(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/**
 * Ricerca rapida (Ctrl/Cmd+K): comandi sempre disponibili + risultati caricati
 * una volta all'apertura (defunti, manifesti, cordogli, agenzie...). Filtra in locale.
 */
export function RicercaRapida({
  aperta,
  onChiudi,
  comandi,
  carica,
  segnaposto,
}: {
  aperta: boolean;
  onChiudi: () => void;
  comandi: RisultatoRicerca[];
  carica?: () => Promise<RisultatoRicerca[]>;
  segnaposto: string;
}) {
  const [testo, setTesto] = useState('');
  const [dati, setDati] = useState<RisultatoRicerca[] | null>(null);
  const [indice, setIndice] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listaRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (!aperta) return;
    setTesto('');
    setIndice(0);
    setDati(null);
    const t = setTimeout(() => inputRef.current?.focus(), 10);
    let annullato = false;
    if (carica) {
      carica()
        .then((r) => !annullato && setDati(r))
        .catch(() => !annullato && setDati([]));
    } else {
      setDati([]);
    }
    return () => {
      annullato = true;
      clearTimeout(t);
    };
  }, [aperta, carica]);

  const risultati = useMemo(() => {
    const q = normalizza(testo);
    const tutti = [...comandi, ...(dati ?? [])];
    if (!q) return [...comandi, ...(dati ?? []).slice(0, 6)];
    return tutti.filter((r) => normalizza(`${r.titolo} ${r.dettaglio ?? ''} ${r.gruppo}`).includes(q)).slice(0, 40);
  }, [testo, comandi, dati]);

  useEffect(() => setIndice(0), [testo]);
  useEffect(() => {
    listaRef.current?.querySelector<HTMLElement>(`[data-indice="${indice}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [indice]);

  if (!aperta) return null;

  const esegui = (r: RisultatoRicerca | undefined) => {
    if (!r) return;
    onChiudi();
    r.azione();
  };

  const tasto = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setIndice((i) => Math.min(i + 1, risultati.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setIndice((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      esegui(risultati[indice]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onChiudi();
    }
  };

  let gruppoPrecedente = '';
  return createPortal(
    <div className="fixed inset-0 z-[95] flex items-start justify-center p-3 pt-[10vh]" role="dialog" aria-modal="true" aria-label="Ricerca rapida">
      <div className="absolute inset-0 bg-night-950/60 backdrop-blur-[2px]" onClick={onChiudi} />
      <div className="relative w-full max-w-xl overflow-hidden rounded-xl border border-line bg-card shadow-2xl">
        <div className="flex items-center gap-2 border-b border-line-soft px-4">
          <Search className="h-4 w-4 shrink-0 text-ink-faint" />
          <input
            ref={inputRef}
            value={testo}
            onChange={(e) => setTesto(e.target.value)}
            onKeyDown={tasto}
            placeholder={segnaposto}
            aria-label="Cerca"
            className="min-h-[52px] w-full bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-faint"
          />
          {dati === null && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-ink-faint" />}
          <kbd className="hidden rounded border border-line px-1.5 py-0.5 text-[10px] font-semibold text-ink-faint sm:block">Esc</kbd>
        </div>
        <ul ref={listaRef} className="nice-scroll max-h-[55vh] overflow-y-auto py-2" role="listbox">
          {risultati.length === 0 && (
            <li className="px-4 py-6 text-center text-[13px] text-ink-faint">Nessun risultato per «{testo}».</li>
          )}
          {risultati.map((r, i) => {
            const intestazione = r.gruppo !== gruppoPrecedente ? r.gruppo : null;
            gruppoPrecedente = r.gruppo;
            return (
              <li key={`${r.gruppo}-${r.id}`} role="option" aria-selected={i === indice}>
                {intestazione && (
                  <p className="px-4 pb-1 pt-2 text-[10.5px] font-bold uppercase tracking-[0.16em] text-ink-faint">{intestazione}</p>
                )}
                <button
                  data-indice={i}
                  onMouseMove={() => setIndice(i)}
                  onClick={() => esegui(r)}
                  className={`flex w-full items-center gap-3 px-4 py-2 text-left ${i === indice ? 'bg-paper-deep' : ''}`}
                >
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-line bg-paper text-bronze-600">{r.icona}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-semibold text-ink">{r.titolo}</span>
                    {r.dettaglio && <span className="block truncate text-[12px] text-ink-faint">{r.dettaglio}</span>}
                  </span>
                  {i === indice && <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-ink-faint" />}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>,
    document.body,
  );
}
