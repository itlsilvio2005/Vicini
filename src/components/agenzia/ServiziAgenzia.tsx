import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { CheckCircle2, Circle, Flower2, LifeBuoy, Loader2, MessageCircle, Send, Sparkles, DoorOpen } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useToast } from '../../lib';
import { TitoloPagina, dataOra } from '../gestionale/ui';

export type ChiaveModulo = 'whatsapp' | 'stanze' | 'fiori' | 'altri_servizi';
export type Moduli = Record<ChiaveModulo, boolean>;
export const MODULI_SPENTI: Moduli = { whatsapp: false, stanze: false, fiori: false, altri_servizi: false };

export const MODULI: { chiave: ChiaveModulo; nome: string; descrizione: string; icona: ReactNode }[] = [
  { chiave: 'whatsapp', nome: 'WhatsApp', descrizione: 'Invio del manifesto e degli aggiornamenti ai contatti della famiglia.', icona: <MessageCircle size={18} /> },
  { chiave: 'stanze', nome: 'Stanze', descrizione: 'Orari e disponibilità delle sale del commiato.', icona: <DoorOpen size={18} /> },
  { chiave: 'fiori', nome: 'Fiori', descrizione: 'Ordini di composizioni floreali collegati al manifesto.', icona: <Flower2 size={18} /> },
  { chiave: 'altri_servizi', nome: 'Altri servizi', descrizione: 'Servizi digitali aggiuntivi concordati con Vicini.', icona: <Sparkles size={18} /> },
];

export interface Richiesta {
  id: number;
  tipo: 'modulo' | 'assistenza';
  modulo: string | null;
  oggetto: string;
  messaggio: string | null;
  stato: 'nuova' | 'in_lavorazione' | 'chiusa';
  nota_admin: string | null;
  creata_il: string;
  aggiornata_il: string;
}

export const STATO_RICHIESTA: Record<Richiesta['stato'], { testo: string; classe: string }> = {
  nuova: { testo: 'Nuova', classe: 'bg-amber-100 text-amber-900' },
  in_lavorazione: { testo: 'In lavorazione', classe: 'bg-sky-100 text-sky-800' },
  chiusa: { testo: 'Chiusa', classe: 'bg-stone-200 text-stone-700' },
};

/** Il database risponde con un oggetto jsonb; nei test o con SQL non applicato può arrivare altro. */
export function leggiModuli(v: unknown): Moduli {
  const m = (v && typeof v === 'object' && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
  return {
    whatsapp: m.whatsapp === true,
    stanze: m.stanze === true,
    fiori: m.fiori === true,
    altri_servizi: m.altri_servizi === true,
  };
}

function useRichieste() {
  const [richieste, setRichieste] = useState<Richiesta[] | null>(null);
  const carica = useCallback(async () => {
    const { data, error } = await supabase.rpc('agenzia_mie_richieste');
    setRichieste(error || !Array.isArray(data) ? [] : (data as Richiesta[]));
  }, []);
  useEffect(() => {
    void carica();
  }, [carica]);
  return { richieste, carica };
}

function ElencoRichieste({ richieste, vuoto }: { richieste: Richiesta[] | null; vuoto: string }) {
  if (richieste === null) return <Loader2 className="h-5 w-5 animate-spin text-ink-faint" />;
  if (richieste.length === 0) return <p className="text-[13px] text-ink-faint">{vuoto}</p>;
  return (
    <ul className="divide-y divide-line-soft rounded-xl border border-line bg-card">
      {richieste.map((r) => (
        <li key={r.id} className="p-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${STATO_RICHIESTA[r.stato].classe}`}>{STATO_RICHIESTA[r.stato].testo}</span>
            <span className="text-[14px] font-semibold text-ink">{r.oggetto}</span>
            <span className="ml-auto text-[12px] text-ink-faint">{dataOra(r.creata_il)}</span>
          </div>
          {r.messaggio && <p className="mt-1 whitespace-pre-line text-[13px] text-ink-soft">{r.messaggio}</p>}
          {r.nota_admin && <p className="mt-2 rounded-md bg-paper-deep px-3 py-2 text-[12.5px] text-ink">Risposta di Vicini: {r.nota_admin}</p>}
        </li>
      ))}
    </ul>
  );
}

/** Moduli attivabili: lo stato lo decide solo il super-admin; l'agenzia può chiederne l'attivazione. */
export function ServiziAgenzia({ moduli }: { moduli: Moduli }) {
  const toast = useToast();
  const { richieste, carica } = useRichieste();
  const [invio, setInvio] = useState<ChiaveModulo | null>(null);
  const aperte = new Set((richieste ?? []).filter((r) => r.tipo === 'modulo' && r.stato !== 'chiusa').map((r) => r.modulo));

  const richiedi = async (m: (typeof MODULI)[number]) => {
    setInvio(m.chiave);
    const { error } = await supabase.rpc('agenzia_invia_richiesta', {
      p_tipo: 'modulo',
      p_oggetto: `Attivazione modulo ${m.nome}`,
      p_messaggio: null,
      p_modulo: m.chiave,
    });
    setInvio(null);
    if (error) {
      toast(error.message.includes('già') ? error.message : 'Richiesta non inviata. Riprova tra poco.');
      return;
    }
    toast(`Richiesta di attivazione di ${m.nome} inviata a Vicini.`);
    void carica();
  };

  return (
    <div>
      <TitoloPagina titolo="Servizi digitali" sottotitolo="Moduli aggiuntivi per la tua impresa. Li attiva Vicini su tua richiesta." />
      <ul className="mb-10 grid gap-3 sm:grid-cols-2">
        {MODULI.map((m) => {
          const attivo = moduli[m.chiave];
          return (
            <li key={m.chiave} className="flex flex-col gap-3 rounded-xl border border-line bg-card p-5" data-testid={`modulo-${m.chiave}`}>
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-lg bg-night-800 text-bronze-300">{m.icona}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold text-ink">{m.nome}</p>
                  <p className={`flex items-center gap-1 text-[12px] font-semibold ${attivo ? 'text-emerald-700' : 'text-ink-faint'}`}>
                    {attivo ? <CheckCircle2 size={13} /> : <Circle size={13} />} {attivo ? 'Attivo' : 'Non attivo'}
                  </p>
                </div>
              </div>
              <p className="text-[13px] text-ink-soft">{m.descrizione}</p>
              {!attivo && (
                <button
                  onClick={() => void richiedi(m)}
                  disabled={invio === m.chiave || aperte.has(m.chiave)}
                  className="mt-auto flex min-h-[40px] items-center justify-center gap-2 rounded-md border border-line px-3 text-[13px] font-semibold text-ink hover:border-bronze-500 disabled:opacity-50"
                >
                  {invio === m.chiave ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                  {aperte.has(m.chiave) ? 'Richiesta inviata' : 'Richiedi attivazione'}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <h2 className="mb-3 text-[12px] font-bold uppercase tracking-[0.16em] text-ink-faint">Le tue richieste di attivazione</h2>
      <ElencoRichieste richieste={(richieste ?? []).filter((r) => r.tipo === 'modulo')} vuoto="Nessuna richiesta inviata." />
    </div>
  );
}

/** Ticket di assistenza verso Vicini. */
export function AssistenzaAgenzia() {
  const toast = useToast();
  const { richieste, carica } = useRichieste();
  const [oggetto, setOggetto] = useState('');
  const [messaggio, setMessaggio] = useState('');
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
    });
    setInvio(false);
    if (error) {
      toast(error.message.includes('10 richieste') ? error.message : 'Richiesta non inviata. Riprova tra poco.');
      return;
    }
    setOggetto('');
    setMessaggio('');
    toast('Richiesta inviata: Vicini ti risponderà qui.');
    void carica();
  };

  return (
    <div>
      <TitoloPagina titolo="Assistenza" sottotitolo="Scrivi a Vicini: la risposta compare in questa pagina." />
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
      <ElencoRichieste richieste={(richieste ?? []).filter((r) => r.tipo === 'assistenza')} vuoto="Nessuna richiesta di assistenza." />
    </div>
  );
}

const NOTE: { data: string; titolo: string; punti: string[] }[] = [
  {
    data: 'Dicembre 2026',
    titolo: 'Nuova area agenzia',
    punti: [
      'Menu laterale con tutte le sezioni e ricerca rapida (Ctrl+K o ⌘K).',
      'Riepilogo con manifesti pubblicati, cordogli, omaggi e visite del periodo.',
      'Generatore di QR code in PNG e SVG per manifesti e pagina dell’agenzia.',
      'Richieste di assistenza e di attivazione dei servizi direttamente da qui.',
    ],
  },
  {
    data: 'Dicembre 2026',
    titolo: 'Famiglia e statistiche',
    punti: [
      'La famiglia può pubblicare un ringraziamento e scaricare il libro dei pensieri.',
      'Numero di aperture di ogni manifesto, anche da QR di carta e da notifica.',
      'Avvisi per comune con notifiche sul telefono.',
      'Pagina «Funerali di oggi», link alla diretta, QR per il manifesto di carta.',
    ],
  },
];

export function NoteRilascio() {
  return (
    <div>
      <TitoloPagina titolo="Note di rilascio" sottotitolo="Le novità di Vicini per le imprese." />
      <ol className="space-y-4">
        {NOTE.map((n) => (
          <li key={n.titolo} className="rounded-xl border border-line bg-card p-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-bronze-700">{n.data}</p>
            <h2 className="mt-1 font-display text-xl font-semibold text-ink">{n.titolo}</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-[13.5px] text-ink-soft">
              {n.punti.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </div>
  );
}
