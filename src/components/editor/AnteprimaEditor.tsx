import { useEffect, useMemo, useRef, useState } from 'react';
import { Monitor, Smartphone, X } from 'lucide-react';
import { CHIAVE_ANTEPRIMA } from '../../AnteprimaManifesto';
import { daRiga } from '../../lib/manifesti';
import { dataInLettere } from '../../lib/dataFunerale';
import { rigaDaDati, type DatiEditor } from '../../lib/editorManifesto';

export interface AgenziaAnteprima {
  id: string;
  nome: string;
  indirizzo?: string | null;
  telefono?: string | null;
  email?: string | null;
  logo_url?: string | null;
}

/** I dati dell'editor nella forma in cui li usa la pagina pubblica. Niente recapiti della famiglia. */
export function manifestoPerAnteprima(d: DatiEditor, agenzia: AgenziaAnteprima | null) {
  const riga = rigaDaDati(d) as Record<string, unknown>;
  return daRiga({
    ...riga,
    id: 'anteprima',
    agenzia_id: agenzia?.id ?? '',
    agenzie: agenzia,
    funerale_giorno: dataInLettere(d.funerale_data),
    diretta_url: d.diretta_url.trim() || null,
    pubblicato: true,
    pubblicato_il: new Date().toISOString(),
    nome_defunto: (riga.nome_defunto as string) || 'Nome del defunto',
  });
}

const LARGHEZZA = { desktop: 1280, mobile: 390 } as const;

/** Anteprima fedele: la pagina pubblica vera, dentro un riquadro largo come un computer o un telefono. */
export function AnteprimaEditor({ dati, agenzia, onChiudi }: { dati: DatiEditor; agenzia: AgenziaAnteprima | null; onChiudi: () => void }) {
  const [modo, setModo] = useState<'desktop' | 'mobile'>('desktop');
  const [larghezzaBox, setLarghezzaBox] = useState(900);
  const box = useRef<HTMLDivElement | null>(null);
  const [pronto, setPronto] = useState(false);

  // L'anteprima passa dalla sessione del browser: il riquadro la legge all'apertura.
  useEffect(() => {
    try {
      sessionStorage.setItem(CHIAVE_ANTEPRIMA, JSON.stringify(manifestoPerAnteprima(dati, agenzia)));
    } catch {
      /* sessione non disponibile: l'anteprima mostrerà l'avviso */
    }
    setPronto(true);
    return () => {
      try {
        sessionStorage.removeItem(CHIAVE_ANTEPRIMA);
      } catch {
        /* nulla */
      }
    };
    // una sola volta: i dati vengono fotografati all'apertura
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const misura = () => setLarghezzaBox(box.current?.clientWidth ?? 900);
    misura();
    window.addEventListener('resize', misura);
    return () => window.removeEventListener('resize', misura);
  }, []);

  const w = LARGHEZZA[modo];
  const scala = Math.min(1, (larghezzaBox - 8) / w);
  const altezza = 760;
  const m = useMemo(() => manifestoPerAnteprima(dati, agenzia), [dati, agenzia]);

  return (
    <div className="fixed inset-0 z-[65] flex flex-col bg-stone-900/80 p-3 sm:p-6" role="dialog" aria-modal="true" aria-labelledby="anteprima-titolo">
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col overflow-hidden rounded-2xl bg-stone-100 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 bg-white px-5 py-3">
          <div>
            <h3 id="anteprima-titolo" className="text-lg font-bold text-gray-900">Anteprima pubblicazione</h3>
            <p className="text-xs text-gray-600">Così lo vedranno i cittadini. Non è ancora pubblicato{m.nome ? `: ${m.nome}` : ''}.</p>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex angoli-annidati [--raggio:9px] [--spazio:3px] border border-gray-300 bg-white p-0.5" role="group" aria-label="Dispositivo">
              <button type="button" aria-pressed={modo === 'desktop'} onClick={() => setModo('desktop')} className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] font-semibold ${modo === 'desktop' ? 'bg-night-800 text-paper' : 'text-gray-700'}`}>
                <Monitor className="h-4 w-4" /> Computer
              </button>
              <button type="button" aria-pressed={modo === 'mobile'} onClick={() => setModo('mobile')} className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] font-semibold ${modo === 'mobile' ? 'bg-night-800 text-paper' : 'text-gray-700'}`}>
                <Smartphone className="h-4 w-4" /> Telefono
              </button>
            </div>
            <button type="button" onClick={onChiudi} aria-label="Chiudi anteprima" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-gray-800">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
        <div ref={box} className="flex flex-1 justify-center overflow-auto p-3">
          {pronto && (
            <div style={{ width: w * scala, height: altezza * scala }} className={`shrink-0 overflow-hidden bg-white shadow-xl ${modo === 'mobile' ? 'rounded-[28px] border-[6px] border-night-900' : 'rounded-lg border border-gray-300'}`}>
              <iframe
                title={`Anteprima ${modo === 'mobile' ? 'telefono' : 'computer'}`}
                src="/anteprima-manifesto"
                style={{ width: w, height: altezza, transform: `scale(${scala})`, transformOrigin: 'top left', border: 0 }}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
