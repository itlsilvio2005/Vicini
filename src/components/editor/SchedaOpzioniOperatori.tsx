import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Interruttore, TitoloSezione, inputBase, type PropsScheda } from './campi';

export interface Operatore {
  id: string;
  nome: string;
}

export function SchedaOpzioni({ d, set }: PropsScheda) {
  return (
    <div className="space-y-4">
      <TitoloSezione>Partecipazione dei cittadini</TitoloSezione>
      <Interruttore
        id="ed-nascondi-cordogli"
        acceso={d.cordogli_nascosti}
        onCambia={(v) => set('cordogli_nascosti', v)}
        titolo="Nascondi i cordogli su questo manifesto"
        descrizione="Niente «Lascia un pensiero» e nessun pensiero mostrato. Vale anche nel database: nessuno potrà scriverne."
      />
      <Interruttore
        id="ed-nascondi-omaggi"
        acceso={d.omaggi_nascosti}
        onCambia={(v) => set('omaggi_nascosti', v)}
        titolo="Nascondi gli omaggi virtuali su questo manifesto"
        descrizione="Niente fiori, rose e candele virtuali. Vale anche nel database."
      />
    </div>
  );
}

export function SchedaOperatori({
  d, set, operatori, onNuovo,
}: PropsScheda & { operatori: Operatore[]; onNuovo: (nome: string) => Promise<{ id?: string; errore?: string }> }) {
  const [nome, setNome] = useState('');
  const [errore, setErrore] = useState('');
  const scelti = new Set(d.operatori);
  const alterna = (id: string) => set('operatori', scelti.has(id) ? d.operatori.filter((x) => x !== id) : [...d.operatori, id]);
  return (
    <div className="space-y-4">
      <TitoloSezione>Operatori associati</TitoloSezione>
      <p className="max-w-xl text-xs leading-snug text-gray-600">
        Chi della vostra impresa segue questo manifesto. È un dato <strong>interno</strong>: non compare mai sul sito. In futuro servirà per avvisi via WhatsApp o email.
      </p>
      {operatori.length === 0 ? (
        <p className="rounded-lg border border-dashed border-gray-300 bg-gray-50 p-4 text-sm text-gray-600">Non ci sono ancora operatori. Aggiungine uno qui sotto.</p>
      ) : (
        <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
          {operatori.map((o) => (
            <li key={o.id}>
              <label className="flex cursor-pointer items-center gap-3 px-4 py-2.5 text-sm text-gray-900 hover:bg-stone-50">
                <input type="checkbox" checked={scelti.has(o.id)} onChange={() => alterna(o.id)} className="h-4 w-4" />
                {o.nome}
              </label>
            </li>
          ))}
        </ul>
      )}
      <div className="flex max-w-md gap-2">
        <input aria-label="Nome del nuovo operatore" value={nome} maxLength={80} onChange={(e) => { setNome(e.target.value); setErrore(''); }} placeholder="Nuovo operatore (nome e cognome)" className={`${inputBase} border-gray-300 bg-white`} />
        <button
          type="button"
          disabled={!nome.trim()}
          onClick={async () => {
            const r = await onNuovo(nome.trim());
            if (r.errore) setErrore(r.errore);
            else { if (r.id) set('operatori', [...d.operatori, r.id]); setNome(''); }
          }}
          className="flex shrink-0 items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold text-gray-700 hover:border-bronze-500 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" /> Aggiungi
        </button>
      </div>
      {errore && <p className="text-[11px] font-semibold text-red-700">{errore}</p>}
    </div>
  );
}
