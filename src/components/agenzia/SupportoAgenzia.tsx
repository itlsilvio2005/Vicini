import { useMemo, useState } from 'react';
import { Mail, LifeBuoy, Loader2, Phone, Search } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useToast } from '../../lib';
import { EMAIL_CONTATTO, REPERIBILITA } from '../../data';
import { NOTE_RILASCIO, VERSIONE_CORRENTE, filtraNote, type TagRilascio } from '../../lib/noteRilascio';
import { TitoloPagina } from '../gestionale/ui';
import { ElencoRichieste, URGENZA, useRichieste, type Richiesta } from './ServiziAgenzia';

const URGENZE = ['bassa', 'normale', 'alta'] as const;

/** Ticket di assistenza verso Vicini, con storico sincronizzato con l'area Super-Admin e contatti diretti. */
export function AssistenzaAgenzia() {
  const toast = useToast();
  const { richieste, carica } = useRichieste();
  const [oggetto, setOggetto] = useState('');
  const [messaggio, setMessaggio] = useState('');
  const [urgenza, setUrgenza] = useState<NonNullable<Richiesta['urgenza']>>('normale');
  const [invio, setInvio] = useState(false);

  const invia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (oggetto.trim().length < 3) {
      toast('Scrivi un oggetto di almeno 3 caratteri.');
      return;
    }
    setInvio(true);
    const { error } = await supabase.rpc('agenzia_invia_richiesta', {
      p_tipo: 'assistenza',
      p_oggetto: oggetto.trim().slice(0, 150),
      p_messaggio: messaggio.trim().slice(0, 3000) || null,
      p_modulo: null,
      p_urgenza: urgenza,
    });
    setInvio(false);
    if (error) {
      toast(error.message.includes('10 richieste') ? error.message : 'Richiesta non inviata. Riprova tra poco.');
      return;
    }
    setOggetto('');
    setMessaggio('');
    setUrgenza('normale');
    toast('Richiesta inviata: Vicini ti risponderà qui.');
    void carica();
  };

  return (
    <div>
      <TitoloPagina titolo="Assistenza" sottotitolo="Scrivi a Vicini: la risposta compare in questa pagina." />
      <div className="mb-8 grid gap-3 sm:grid-cols-2" data-testid="contatti-assistenza">
        <a href={`mailto:${EMAIL_CONTATTO}`} className="flex min-h-[56px] items-center gap-3 rounded-xl border border-line bg-card p-4 hover:border-bronze-500">
          <Mail size={18} className="flex-none text-bronze-600" />
          <span className="min-w-0">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-ink-faint">Email</span>
            <span className="block break-all text-[14px] font-semibold text-ink">{EMAIL_CONTATTO}</span>
          </span>
        </a>
        {REPERIBILITA ? (
          <a href={`tel:${REPERIBILITA.replace(/[^\d+]/g, '')}`} className="flex min-h-[56px] items-center gap-3 rounded-xl border border-line bg-card p-4 hover:border-bronze-500">
            <Phone size={18} className="flex-none text-bronze-600" />
            <span className="min-w-0">
              <span className="block text-[11px] font-bold uppercase tracking-wider text-ink-faint">Telefono</span>
              <span className="block text-[14px] font-semibold text-ink">{REPERIBILITA}</span>
            </span>
          </a>
        ) : null}
      </div>
      <form onSubmit={invia} className="mb-10 space-y-3 rounded-xl border border-line bg-card p-5">
        <label className="block">
          <span className="mb-1 block text-[12.5px] font-semibold text-ink-soft">Oggetto</span>
          <input
            value={oggetto}
            onChange={(e) => setOggetto(e.target.value)}
            maxLength={150}
            required
            className="min-h-[44px] w-full rounded-md border border-line bg-white px-3 text-[14px]"
          />
        </label>
        <fieldset>
          <legend className="mb-1 text-[12.5px] font-semibold text-ink-soft">Urgenza</legend>
          <div className="flex flex-wrap gap-2">
            {URGENZE.map((u) => (
              <label
                key={u}
                className={`flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md border px-3 text-[13px] font-semibold ${
                  urgenza === u ? 'border-bronze-500 bg-bronze-50 text-ink' : 'border-line text-ink-soft'
                }`}
              >
                <input type="radio" name="urgenza" value={u} checked={urgenza === u} onChange={() => setUrgenza(u)} className="sr-only" />
                {URGENZA[u].testo}
              </label>
            ))}
          </div>
          {urgenza === 'alta' && <p className="mt-1 text-[11.5px] text-ink-faint">Usa «Alta» solo per problemi che bloccano un manifesto in corso.</p>}
        </fieldset>
        <label className="block">
          <span className="mb-1 block text-[12.5px] font-semibold text-ink-soft">Messaggio</span>
          <textarea
            value={messaggio}
            onChange={(e) => setMessaggio(e.target.value)}
            maxLength={3000}
            rows={5}
            className="w-full rounded-md border border-line bg-white px-3 py-2 text-[14px]"
            placeholder="Descrivi il problema: cosa stavi facendo, cosa ti aspettavi, cosa è successo."
          />
        </label>
        <p className="text-[11.5px] text-ink-faint">Non inserire dati sanitari o documenti dei defunti: per quelli usa i canali concordati.</p>
        <button
          type="submit"
          disabled={invio}
          className="flex min-h-[44px] items-center gap-2 rounded-md bg-night-800 px-5 text-[13.5px] font-semibold text-paper hover:bg-night-700 disabled:opacity-50"
        >
          {invio ? <Loader2 size={15} className="animate-spin" /> : <LifeBuoy size={15} />} Invia richiesta
        </button>
      </form>
      <h2 className="mb-3 text-[12px] font-bold uppercase tracking-[0.16em] text-ink-faint">Le tue richieste</h2>
      <ElencoRichieste richieste={richieste === null ? null : richieste.filter((r) => r.tipo === 'assistenza')} vuoto="Nessuna richiesta di assistenza." />
    </div>
  );
}

const TAG: TagRilascio[] = ['Novità', 'Miglioramento', 'Sicurezza', 'Correzione'];
const CLASSE_TAG: Record<TagRilascio, string> = {
  Novità: 'bg-emerald-100 text-emerald-800',
  Miglioramento: 'bg-sky-100 text-sky-800',
  Sicurezza: 'bg-violet-100 text-violet-800',
  Correzione: 'bg-amber-100 text-amber-900',
};

const dataLunga = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Note di rilascio: elenco versionato nel repository (src/lib/noteRilascio.ts), con ricerca e tag. */
export function NoteRilascio() {
  const [cerca, setCerca] = useState('');
  const [tag, setTag] = useState<TagRilascio | null>(null);
  const note = useMemo(() => filtraNote(NOTE_RILASCIO, cerca, tag), [cerca, tag]);

  return (
    <div>
      <TitoloPagina titolo="Note di rilascio" sottotitolo={`Le novità di Vicini per le imprese. Versione attuale: ${VERSIONE_CORRENTE}.`} />
      <div className="mb-4 space-y-3">
        <label className="relative block">
          <span className="sr-only">Cerca nelle note di rilascio</span>
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" />
          <input
            type="search"
            value={cerca}
            onChange={(e) => setCerca(e.target.value)}
            placeholder="Cerca una novità…"
            className="min-h-[44px] w-full rounded-md border border-line bg-white pl-9 pr-3 text-[14px]"
          />
        </label>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtra per tipo">
          {[null, ...TAG].map((t) => (
            <button
              key={t ?? 'tutte'}
              onClick={() => setTag(t)}
              aria-pressed={tag === t}
              className={`min-h-[36px] rounded-full border px-3 text-[12.5px] font-semibold ${tag === t ? 'border-night-800 bg-night-800 text-paper' : 'border-line text-ink-soft'}`}
            >
              {t ?? 'Tutte'}
            </button>
          ))}
        </div>
      </div>
      {note.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line bg-card p-6 text-center text-[13.5px] text-ink-faint" data-testid="note-vuote">
          Nessuna nota trovata. Prova con un’altra parola.
        </p>
      ) : (
        <ol className="space-y-4">
          {note.map((n) => (
            <li key={n.versione} className="rounded-xl border border-line bg-card p-5" data-testid="nota-rilascio">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-night-800 px-2 py-0.5 text-[11.5px] font-bold text-bronze-300">{n.versione}</span>
                {n.tag.map((t) => (
                  <span key={t} className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${CLASSE_TAG[t]}`}>
                    {t}
                  </span>
                ))}
                <span className="text-[12px] text-ink-faint sm:ml-auto">{dataLunga(n.data)}</span>
              </div>
              <h2 className="mt-2 font-display text-xl font-semibold text-ink">{n.titolo}</h2>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-[13.5px] text-ink-soft">
                {n.punti.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
