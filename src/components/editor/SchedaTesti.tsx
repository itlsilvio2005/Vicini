import { useRef, useState } from 'react';
import { Bold, Italic, Loader2, Sparkles, Check, X } from 'lucide-react';
import type { DatiEditor } from '../../lib/editorManifesto';
import { miglioraTesto } from '../../lib/miglioraTesto';
import { TestoFormattato } from '../TestoManifesto';
import { Etichetta, TitoloSezione, inputBase, type PropsScheda } from './campi';

type CampoTesto = 'citazione' | 'apertura' | 'corpo_testo';

/** Racchiude la selezione tra due segni (**grassetto**, *corsivo*). */
function avvolgi(el: HTMLTextAreaElement | null, segno: string, testo: string, applica: (t: string) => void) {
  if (!el) return;
  const { selectionStart: a, selectionEnd: b } = el;
  const scelto = testo.slice(a, b) || 'testo';
  applica(`${testo.slice(0, a)}${segno}${scelto}${segno}${testo.slice(b)}`);
  requestAnimationFrame(() => {
    el.focus();
    el.setSelectionRange(a + segno.length, a + segno.length + scelto.length);
  });
}

export function SchedaTesti({ d, set, firmaPredefinita }: PropsScheda & { firmaPredefinita: string }) {
  const corpoRef = useRef<HTMLTextAreaElement | null>(null);
  const [lavoro, setLavoro] = useState<CampoTesto | null>(null);
  const [proposta, setProposta] = useState<{ campo: CampoTesto; testo: string } | null>(null);
  const [errore, setErrore] = useState('');

  const migliora = async (campo: CampoTesto) => {
    setLavoro(campo);
    setErrore('');
    setProposta(null);
    const r = await miglioraTesto(d[campo]);
    setLavoro(null);
    if (r.ok) setProposta({ campo, testo: r.testo });
    else setErrore(r.errore);
  };

  const BottoneAi = ({ campo }: { campo: CampoTesto }) => (
    <button
      type="button"
      onClick={() => void migliora(campo)}
      disabled={lavoro !== null || d[campo].trim().length < 10}
      title="Corregge solo grammatica, maiuscole e punteggiatura. Non aggiunge date, luoghi o parenti."
      className="flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-2.5 py-1 text-[12px] font-semibold text-gray-700 hover:border-bronze-500 disabled:cursor-not-allowed disabled:opacity-50"
    >
      {lavoro === campo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5 text-bronze-600" />}
      Migliora forma con AI
    </button>
  );

  const Proposta = ({ campo }: { campo: CampoTesto }) =>
    proposta?.campo === campo ? (
      <div className="mt-2 rounded-lg border border-bronze-300 bg-amber-50/60 p-3" role="status">
        <p className="text-[11px] font-bold uppercase tracking-wider text-bronze-800">Proposta di correzione (solo forma)</p>
        <p className="mt-1.5 whitespace-pre-wrap text-sm text-gray-900">{proposta.testo}</p>
        <div className="mt-2 flex gap-2">
          <button type="button" onClick={() => { set(campo, proposta.testo as DatiEditor[CampoTesto]); setProposta(null); }} className="flex items-center gap-1 rounded-md bg-night-800 px-3 py-1 text-[12.5px] font-bold text-paper hover:bg-night-700">
            <Check className="h-3.5 w-3.5" /> Usa la correzione
          </button>
          <button type="button" onClick={() => setProposta(null)} className="flex items-center gap-1 rounded-md border border-gray-300 bg-white px-3 py-1 text-[12.5px] font-semibold text-gray-700">
            <X className="h-3.5 w-3.5" /> Tieni il mio testo
          </button>
        </div>
        <p className="mt-1.5 text-[11px] text-gray-600">Confronta con il tuo testo: nessuna data, luogo o nome è stato aggiunto.</p>
      </div>
    ) : null;

  return (
    <div className="space-y-6">
      {errore && <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="alert">{errore}</p>}

      <section>
        <TitoloSezione>Testo del manifesto</TitoloSezione>
        <div className="space-y-5">
          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <Etichetta id="ed-citazione" aiuto="(facoltativa)">Citazione</Etichetta>
              <BottoneAi campo="citazione" />
            </div>
            <textarea id="ed-citazione" rows={2} maxLength={400} value={d.citazione} onChange={(e) => set('citazione', e.target.value)} className={`${inputBase} border-gray-300 bg-white`} />
            <Proposta campo="citazione" />
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <Etichetta id="ed-apertura" aiuto="(es. «È mancato all'affetto dei suoi cari…»)">Apertura</Etichetta>
              <BottoneAi campo="apertura" />
            </div>
            <textarea id="ed-apertura" rows={2} maxLength={300} value={d.apertura} onChange={(e) => set('apertura', e.target.value)} className={`${inputBase} border-gray-300 bg-white`} />
            <Proposta campo="apertura" />
          </div>
          <div>
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <Etichetta id="ed-corpo">Corpo del testo</Etichetta>
              <div className="flex flex-wrap items-center gap-1.5">
                <button type="button" aria-label="Grassetto" title="Grassetto" onClick={() => avvolgi(corpoRef.current, '**', d.corpo_testo, (t) => set('corpo_testo', t))} className="grid h-7 w-7 place-items-center rounded border border-gray-300 bg-white text-gray-700 hover:border-bronze-500">
                  <Bold className="h-3.5 w-3.5" />
                </button>
                <button type="button" aria-label="Corsivo" title="Corsivo" onClick={() => avvolgi(corpoRef.current, '*', d.corpo_testo, (t) => set('corpo_testo', t))} className="grid h-7 w-7 place-items-center rounded border border-gray-300 bg-white text-gray-700 hover:border-bronze-500">
                  <Italic className="h-3.5 w-3.5" />
                </button>
                <BottoneAi campo="corpo_testo" />
              </div>
            </div>
            <textarea ref={corpoRef} id="ed-corpo" rows={9} maxLength={4000} value={d.corpo_testo} onChange={(e) => set('corpo_testo', e.target.value)} className={`${inputBase} border-gray-300 bg-white leading-relaxed`} />
            <p className="mt-1 text-[11.5px] leading-snug text-gray-600">
              Guida veloce: <code>**grassetto**</code> · <code>*corsivo*</code> · un <em>invio</em> va a capo · una <em>riga vuota</em> apre un nuovo paragrafo. Nessun altro formato è ammesso.
              <span className="float-right text-gray-500">{d.corpo_testo.length}/4000</span>
            </p>
            <Proposta campo="corpo_testo" />
            {d.corpo_testo.trim() && (
              <details className="mt-2 rounded-lg border border-gray-200 bg-gray-50 p-3">
                <summary className="cursor-pointer text-[12px] font-semibold text-gray-700">Come verrà mostrato</summary>
                <TestoFormattato testo={d.corpo_testo} className="mt-2 text-sm leading-relaxed text-gray-900" />
              </details>
            )}
          </div>
          <div>
            <Etichetta id="ed-firma" aiuto="(precompilata dal profilo dell'impresa)">Firma impresa</Etichetta>
            <div className="flex gap-2">
              <input id="ed-firma" value={d.firma_impresa} maxLength={200} onChange={(e) => set('firma_impresa', e.target.value)} className={`${inputBase} border-gray-300 bg-white`} />
              {firmaPredefinita && d.firma_impresa !== firmaPredefinita && (
                <button type="button" onClick={() => set('firma_impresa', firmaPredefinita)} className="shrink-0 rounded-lg border border-gray-300 bg-white px-3 text-[12.5px] font-semibold text-gray-700 hover:border-bronze-500">
                  Usa «{firmaPredefinita.length > 22 ? `${firmaPredefinita.slice(0, 22)}…` : firmaPredefinita}»
                </button>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
