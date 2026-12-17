import { useState, type ReactNode } from 'react';
import { Plus, X, MapPin } from 'lucide-react';
import { linkMaps, linkMapsValido, type DatiEditor } from '../../lib/editorManifesto';

/** Ciò che ogni scheda riceve dall'editor. */
export interface PropsScheda {
  d: DatiEditor;
  set: <K extends keyof DatiEditor>(campo: K, valore: DatiEditor[K]) => void;
  /** Classi del bordo: rosso = obbligatorio vuoto, ambra = letto dall'OCR / non letto. */
  bordo: (campo: keyof DatiEditor) => string;
  /** Nota sotto al campo (obbligatorio / letto dall'OCR). */
  nota: (campo: keyof DatiEditor) => ReactNode;
}

export const inputBase =
  'w-full rounded-lg border px-3 py-2 text-sm text-gray-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-bronze-500';

export function Etichetta({ id, children, aiuto }: { id?: string; children: ReactNode; aiuto?: string }) {
  return (
    <label htmlFor={id} className="mb-1 block text-sm font-semibold text-gray-800">
      {children}
      {aiuto && <span className="ml-1.5 text-[11px] font-normal text-gray-500">{aiuto}</span>}
    </label>
  );
}

export function TitoloSezione({ children, numero }: { children: ReactNode; numero?: number }) {
  return (
    <h4 className="mb-3 mt-1 flex items-center gap-2 text-[12px] font-bold uppercase tracking-widest text-bronze-700">
      {numero !== undefined ? (
        <span className="grid h-5 w-5 place-items-center rounded-full bg-night-800 text-[11px] text-bronze-300">{numero}</span>
      ) : (
        <span className="h-px w-6 bg-bronze-300" />
      )}
      {children}
    </h4>
  );
}

/** Scorciatoie di data o orario: piccoli pulsanti sotto al campo. */
export function Chip({ children, onClick, attivo }: { children: ReactNode; onClick: () => void; attivo?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={attivo}
      className={`rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold transition ${
        attivo ? 'border-bronze-600 bg-bronze-300/30 text-bronze-800' : 'border-gray-300 bg-white text-gray-600 hover:border-bronze-500 hover:text-bronze-700'
      }`}
    >
      {children}
    </button>
  );
}

/** Interruttore (toggle) accessibile. */
export function Interruttore({
  id, acceso, onCambia, titolo, descrizione, disabilitato,
}: {
  id: string; acceso: boolean; onCambia: (v: boolean) => void; titolo: string; descrizione?: string; disabilitato?: boolean;
}) {
  return (
    <div className={`flex items-start justify-between gap-4 rounded-xl border border-gray-200 bg-white p-4 ${disabilitato ? 'opacity-60' : ''}`}>
      <div>
        <label htmlFor={id} className="text-sm font-semibold text-gray-900">{titolo}</label>
        {descrizione && <p className="mt-0.5 text-xs leading-snug text-gray-600">{descrizione}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={acceso}
        disabled={disabilitato}
        onClick={() => onCambia(!acceso)}
        className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition ${acceso ? 'bg-night-800' : 'bg-gray-300'} disabled:cursor-not-allowed`}
      >
        <span className={`absolute top-0.5 h-5 w-5 left-0.5 rounded-full bg-white shadow transition-transform ${acceso ? 'translate-x-5' : 'translate-x-0'}`} />
      </button>
    </div>
  );
}

/** Elenco di valori da aggiungere uno a uno (comuni collegati, email, telefoni). */
export function ListaMulti({
  id, valori, onCambia, segnaposto, max, valida, tipo = 'text', etichettaAggiungi = 'Aggiungi',
}: {
  id: string; valori: string[]; onCambia: (v: string[]) => void; segnaposto: string; max: number;
  valida?: (v: string) => boolean; tipo?: 'text' | 'email' | 'tel'; etichettaAggiungi?: string;
}) {
  const [bozza, setBozza] = useState('');
  const [errore, setErrore] = useState('');
  const aggiungi = () => {
    const v = bozza.trim();
    if (!v) return;
    if (valida && !valida(v)) {
      setErrore('Formato non valido.');
      return;
    }
    if (valori.some((x) => x.toLowerCase() === v.toLowerCase())) {
      setBozza('');
      return;
    }
    if (valori.length >= max) {
      setErrore(`Massimo ${max}.`);
      return;
    }
    onCambia([...valori, v]);
    setBozza('');
    setErrore('');
  };
  return (
    <div>
      {valori.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5">
          {valori.map((v) => (
            <li key={v} className="flex items-center gap-1 rounded-full border border-gray-300 bg-gray-50 py-0.5 pl-3 pr-1 text-[13px] text-gray-800">
              {v}
              <button type="button" aria-label={`Rimuovi ${v}`} onClick={() => onCambia(valori.filter((x) => x !== v))} className="grid h-5 w-5 place-items-center rounded-full text-gray-500 hover:bg-gray-200">
                <X className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <input
          id={id}
          type={tipo}
          value={bozza}
          onChange={(e) => { setBozza(e.target.value); setErrore(''); }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); aggiungi(); } }}
          placeholder={segnaposto}
          className={`${inputBase} border-gray-300 bg-white`}
        />
        <button type="button" onClick={aggiungi} className="flex shrink-0 items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold text-gray-700 hover:border-bronze-500">
          <Plus className="h-4 w-4" /> {etichettaAggiungi}
        </button>
      </div>
      {errore && <p className="mt-1 text-[11px] font-semibold text-red-700">{errore}</p>}
    </div>
  );
}

/** Campo link Google Maps con pulsante «Genera link Maps» dal luogo scritto. */
export function CampoMaps({
  id, valore, onCambia, luogo, indirizzo,
}: { id: string; valore: string; onCambia: (v: string) => void; luogo: string; indirizzo?: string }) {
  const valido = linkMapsValido(valore);
  const generato = linkMaps(luogo, indirizzo);
  return (
    <div>
      <Etichetta id={id} aiuto="(facoltativo)">Link Google Maps</Etichetta>
      <div className="flex gap-2">
        <input
          id={id}
          type="url"
          inputMode="url"
          value={valore}
          onChange={(e) => onCambia(e.target.value)}
          placeholder="https://maps.google.com/…"
          className={`${inputBase} ${valido ? 'border-gray-300' : 'border-red-400 bg-red-50/60'} bg-white`}
        />
        <button
          type="button"
          disabled={!generato}
          onClick={() => onCambia(generato)}
          title={generato ? 'Crea un link di ricerca Google Maps dal luogo scritto' : 'Scrivi prima il luogo'}
          className="flex shrink-0 items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 text-[12.5px] font-semibold text-gray-700 hover:border-bronze-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <MapPin className="h-4 w-4" /> Genera link Maps
        </button>
        {valore && valido && (
          <a href={valore} target="_blank" rel="noopener noreferrer" className="flex shrink-0 items-center rounded-lg border border-gray-300 bg-white px-3 text-[12.5px] font-semibold text-bronze-700 hover:border-bronze-500">
            Prova
          </a>
        )}
      </div>
      {!valido && <p className="mt-1 text-[11px] font-semibold text-red-700">Il link deve iniziare con https:// e non contenere spazi.</p>}
    </div>
  );
}
