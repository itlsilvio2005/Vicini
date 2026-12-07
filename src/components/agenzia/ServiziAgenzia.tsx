import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Camera, CheckCircle2, Circle, Clock, DoorOpen, Flower2, Loader2, MessageCircle, Printer, Send, Sparkles, Tv, Video, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useToast } from '../../lib';
import { TitoloPagina, dataOra } from '../gestionale/ui';

export type ChiaveModulo = 'whatsapp' | 'foto_cordogli' | 'stanze' | 'fiori' | 'monitor' | 'streaming' | 'santini' | 'altri_servizi';
export type Moduli = Record<ChiaveModulo, boolean>;
export const MODULI_SPENTI: Moduli = {
  whatsapp: false, foto_cordogli: false, stanze: false, fiori: false, monitor: false, streaming: false, santini: false, altri_servizi: false,
};

export interface DefinizioneModulo {
  chiave: ChiaveModulo;
  nome: string;
  descrizione: string;
  /** «Cosa include»: tre vantaggi concreti. */
  include: [string, string, string];
  icona: ReactNode;
}

/** Catalogo dei servizi digitali. Nessun prezzo e nessuna data: li comunica Vicini quando il servizio è configurato. */
export const MODULI: DefinizioneModulo[] = [
  {
    chiave: 'whatsapp', nome: 'WhatsApp', icona: <MessageCircle size={18} />,
    descrizione: 'Invio del manifesto e degli aggiornamenti ai contatti indicati dalla famiglia.',
    include: [
      'Il link del manifesto arriva ai contatti della famiglia con un solo invio.',
      'Variazioni di orario o di luogo comunicate a tutti, senza telefonate una per una.',
      'Il messaggio riporta il nome della tua impresa.',
    ],
  },
  {
    chiave: 'foto_cordogli', nome: 'Foto cordogli', icona: <Camera size={18} />,
    descrizione: 'Chi scrive un cordoglio può allegare una foto o un ricordo, che tu approvi prima della pubblicazione.',
    include: [
      'Le foto restano in attesa finché non le approvi tu.',
      'Puoi rifiutare una foto senza cancellare il cordoglio che la accompagna.',
      'Le foto approvate compaiono con il cordoglio sul manifesto e nel libro dei pensieri.',
    ],
  },
  {
    chiave: 'stanze', nome: 'Stanze / Sale del commiato', icona: <DoorOpen size={18} />,
    descrizione: 'Gestione delle sale del commiato con orari e occupazione.',
    include: [
      'Elenco delle tue sale con indirizzo e capienza.',
      'Occupazione per giorno e ora, per evitare sovrapposizioni.',
      'La sala scelta si collega al manifesto e ai suoi orari.',
    ],
  },
  {
    chiave: 'fiori', nome: 'Fiori', icona: <Flower2 size={18} />,
    descrizione: 'Ordini di composizioni floreali collegati al manifesto.',
    include: [
      'Chi vuole inviare fiori parte dalla pagina del manifesto.',
      'Gli ordini arrivano a te, con il nome del defunto già indicato.',
      'Un unico elenco degli ordini ricevuti, con il loro stato.',
    ],
  },
  {
    chiave: 'monitor', nome: 'Monitor', icona: <Tv size={18} />,
    descrizione: 'Schermo per la sala d’attesa o la sede, che mostra i tuoi manifesti del giorno.',
    include: [
      'Si aggiorna da solo quando pubblichi o ritiri un manifesto.',
      'Mostra nome, foto e orari della cerimonia in una schermata leggibile da lontano.',
      'Funziona da qualsiasi schermo con un browser, senza installare programmi.',
    ],
  },
  {
    chiave: 'streaming', nome: 'Streaming', icona: <Video size={18} />,
    descrizione: 'Diretta della cerimonia per chi non può essere presente.',
    include: [
      'La diretta si guarda dalla pagina del manifesto, senza uscire da Vicini.',
      'Il pulsante «Segui la diretta» compare solo quando c’è un collegamento valido.',
      'Resta disponibile il link alla diretta già presente nell’editor del manifesto.',
    ],
  },
  {
    chiave: 'santini', nome: 'Santini', icona: <Printer size={18} />,
    descrizione: 'Immagine commemorativa da stampare, pronta dal manifesto.',
    include: [
      'Foto, nome e date si prendono dal manifesto, senza riscrivere nulla.',
      'File pronto per la stampa, anche dalla tua tipografia di fiducia.',
      'Puoi aggiungere una preghiera o una frase scelta dalla famiglia.',
    ],
  },
  {
    chiave: 'altri_servizi', nome: 'Altri servizi', icona: <Sparkles size={18} />,
    descrizione: 'Servizi digitali aggiuntivi concordati con Vicini.',
    include: [
      'Si parte da un’esigenza concreta della tua impresa.',
      'Vicini ti dice cosa è possibile prima di attivare qualsiasi cosa.',
      'Nessun impegno: la richiesta serve solo ad aprire il dialogo.',
    ],
  },
];

export const OPZIONI_WHATSAPP = [
  { valore: 'nessuno', nome: 'Nessuno', testo: 'Non invii nulla da Vicini: continui come oggi, condividendo il link o il QR.' },
  { valore: 'vicini', nome: 'Numero di servizio Vicini', testo: 'I messaggi partirebbero da un numero WhatsApp gestito da Vicini.' },
  { valore: 'impresa', nome: 'Numero WhatsApp dell’impresa', testo: 'I messaggi partirebbero dal numero della tua impresa; serve un account WhatsApp Business.' },
] as const;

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
  /** Assente se il database non ha ancora il blocco 16. */
  urgenza?: 'bassa' | 'normale' | 'alta';
}

export const STATO_RICHIESTA: Record<Richiesta['stato'], { testo: string; classe: string }> = {
  nuova: { testo: 'Nuova', classe: 'bg-amber-100 text-amber-900' },
  in_lavorazione: { testo: 'In lavorazione', classe: 'bg-sky-100 text-sky-800' },
  chiusa: { testo: 'Chiusa', classe: 'bg-stone-200 text-stone-700' },
};

export const URGENZA: Record<NonNullable<Richiesta['urgenza']>, { testo: string; classe: string }> = {
  bassa: { testo: 'Bassa', classe: 'bg-stone-100 text-stone-700' },
  normale: { testo: 'Normale', classe: 'bg-stone-100 text-stone-700' },
  alta: { testo: 'Alta', classe: 'bg-red-100 text-red-800' },
};

/** Il database risponde con un oggetto jsonb; nei test o con SQL non applicato può arrivare altro. */
export function leggiModuli(v: unknown): Moduli {
  const m = (v && typeof v === 'object' && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
  const fuori = { ...MODULI_SPENTI };
  for (const k of Object.keys(fuori) as ChiaveModulo[]) fuori[k] = m[k] === true;
  return fuori;
}

export function useRichieste() {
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

export function ElencoRichieste({ richieste, vuoto }: { richieste: Richiesta[] | null; vuoto: string }) {
  if (richieste === null) return <Loader2 className="h-5 w-5 animate-spin text-ink-faint" />;
  if (richieste.length === 0) return <p className="text-[13px] text-ink-faint">{vuoto}</p>;
  return (
    <ul className="divide-y divide-line-soft rounded-xl border border-line bg-card" data-testid="elenco-richieste">
      {richieste.map((r) => (
        <li key={r.id} className="p-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${STATO_RICHIESTA[r.stato].classe}`}>{STATO_RICHIESTA[r.stato].testo}</span>
            {r.tipo === 'assistenza' && r.urgenza === 'alta' && (
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${URGENZA.alta.classe}`}>Urgente</span>
            )}
            <span className="min-w-0 break-words text-[14px] font-semibold text-ink">{r.oggetto}</span>
            <span className="text-[12px] text-ink-faint sm:ml-auto">{dataOra(r.creata_il)}</span>
          </div>
          {r.messaggio && <p className="mt-1 whitespace-pre-line break-words text-[13px] text-ink-soft">{r.messaggio}</p>}
          {r.nota_admin && <p className="mt-2 rounded-md bg-paper-deep px-3 py-2 text-[12.5px] text-ink">Risposta di Vicini: {r.nota_admin}</p>}
        </li>
      ))}
    </ul>
  );
}

/** Scheda riutilizzabile di un servizio: badge, descrizione, «Cosa include» e richiesta di attivazione. */
export function ServizioAttivabile({
  def,
  attivo,
  richiesta,
  onRichiedi,
  esteso = false,
}: {
  def: DefinizioneModulo;
  attivo: boolean;
  /** Richiesta di attivazione ancora aperta, se c'è. */
  richiesta?: Richiesta;
  onRichiedi: (def: DefinizioneModulo) => void;
  /** Mostra anche le opzioni (WhatsApp). */
  esteso?: boolean;
}) {
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-line bg-card p-5" data-testid={`modulo-${def.chiave}`} aria-label={def.nome}>
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 flex-none place-items-center rounded-lg bg-night-800 text-bronze-300">{def.icona}</span>
        <div className="min-w-0 flex-1">
          <h3 className="break-words text-[15px] font-semibold text-ink">{def.nome}</h3>
          <p
            className={`mt-0.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-bold ${
              attivo ? 'bg-emerald-100 text-emerald-800' : 'bg-bronze-100 text-bronze-800'
            }`}
            data-testid={`badge-${def.chiave}`}
          >
            {attivo ? <CheckCircle2 size={12} /> : <Circle size={12} />} {attivo ? 'Attivo' : 'Servizio attivabile'}
          </p>
        </div>
      </div>
      <p className="text-[13px] text-ink-soft">{def.descrizione}</p>
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wider text-ink-faint">Cosa include</p>
        <ul className="mt-1.5 space-y-1.5 text-[13px] text-ink-soft">
          {def.include.map((x) => (
            <li key={x} className="flex gap-2">
              <CheckCircle2 size={14} className="mt-0.5 flex-none text-bronze-600" /> <span>{x}</span>
            </li>
          ))}
        </ul>
      </div>
      {def.chiave === 'whatsapp' && (
        <div className="rounded-lg bg-paper-deep p-3 text-[12.5px] text-ink-soft" data-testid="opzioni-whatsapp">
          <p className="font-semibold text-ink">Le 3 opzioni previste</p>
          <ul className="mt-1.5 space-y-1.5">
            {OPZIONI_WHATSAPP.map((o) => (
              <li key={o.valore}>
                <strong className="text-ink">{o.nome}.</strong> {o.testo}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-ink-faint">Condizioni, costi e tempi non sono ancora definiti: Vicini li comunica solo quando le opzioni saranno configurate. Nessun impegno.</p>
        </div>
      )}
      {attivo ? (
        <p className="mt-auto rounded-md bg-emerald-50 px-3 py-2 text-[12.5px] text-emerald-900">
          Attivato da Vicini sul tuo account.{esteso ? ' Se ti serve una mano a configurarlo, scrivi dall’Assistenza.' : ''}
        </p>
      ) : richiesta ? (
        <p className="mt-auto flex items-center gap-2 rounded-md bg-sky-50 px-3 py-2 text-[12.5px] text-sky-900" data-testid={`richiesta-aperta-${def.chiave}`}>
          <Clock size={14} /> Richiesta inviata · {STATO_RICHIESTA[richiesta.stato].testo.toLowerCase()}
        </p>
      ) : (
        <button
          onClick={() => onRichiedi(def)}
          className="mt-auto flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-line px-3 text-[13px] font-semibold text-ink hover:border-bronze-500"
        >
          <Send size={14} /> Richiedi attivazione
        </button>
      )}
    </section>
  );
}

/** Finestra con la richiesta di attivazione: una nota facoltativa (e, per WhatsApp, l'opzione preferita). */
function DialogoAttivazione({ def, onChiudi, onInviata }: { def: DefinizioneModulo; onChiudi: () => void; onInviata: () => void }) {
  const toast = useToast();
  const [nota, setNota] = useState('');
  const [opzione, setOpzione] = useState<string>('');
  const [invio, setInvio] = useState(false);

  const invia = async (e: React.FormEvent) => {
    e.preventDefault();
    setInvio(true);
    const righe: string[] = [];
    if (def.chiave === 'whatsapp' && opzione) {
      righe.push(`Opzione preferita: ${OPZIONI_WHATSAPP.find((o) => o.valore === opzione)?.nome ?? opzione}`);
    }
    if (nota.trim()) righe.push(nota.trim().slice(0, 2500));
    const { error } = await supabase.rpc('agenzia_invia_richiesta', {
      p_tipo: 'modulo',
      p_oggetto: `Attivazione modulo ${def.nome}`,
      p_messaggio: righe.join('\n\n') || null,
      p_modulo: def.chiave,
    });
    setInvio(false);
    if (error) {
      toast(error.message.includes('già') || error.message.includes('10 richieste') ? error.message : 'Richiesta non inviata. Riprova tra poco.');
      return;
    }
    toast(`Richiesta di attivazione di ${def.nome} inviata a Vicini.`);
    onInviata();
  };

  return (
    <div className="fixed inset-0 z-[70] grid place-items-end bg-black/50 sm:place-items-center sm:p-4" onClick={onChiudi}>
      <form
        role="dialog"
        aria-modal="true"
        aria-label={`Richiedi attivazione ${def.nome}`}
        onSubmit={invia}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-semibold text-ink">Richiedi attivazione</h2>
            <p className="text-[13px] text-ink-soft">{def.nome}</p>
          </div>
          <button type="button" onClick={onChiudi} aria-label="Chiudi" className="grid h-10 w-10 place-items-center rounded-md text-ink-soft hover:bg-paper-deep">
            <X size={18} />
          </button>
        </div>
        <p className="text-[13px] text-ink-soft">
          La richiesta arriva a Vicini, che ti risponde nella pagina Assistenza. Non comporta alcun impegno né costi.
        </p>
        {def.chiave === 'whatsapp' && (
          <fieldset>
            <legend className="mb-1 text-[12.5px] font-semibold text-ink-soft">Opzione che ti interessa (facoltativa)</legend>
            <div className="space-y-1.5">
              {OPZIONI_WHATSAPP.map((o) => (
                <label key={o.valore} className="flex min-h-[44px] items-center gap-2 rounded-md border border-line px-3 text-[13px] text-ink">
                  <input type="radio" name="opzione-whatsapp" value={o.valore} checked={opzione === o.valore} onChange={() => setOpzione(o.valore)} />
                  {o.nome}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <label className="block">
          <span className="mb-1 block text-[12.5px] font-semibold text-ink-soft">Note per Vicini (facoltative)</span>
          <textarea
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            maxLength={2500}
            rows={3}
            className="w-full rounded-md border border-line bg-white px-3 py-2 text-[14px]"
            placeholder="Cosa ti serve, in quanti siete, eventuali dubbi."
          />
        </label>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onChiudi} className="min-h-[44px] rounded-md border border-line px-4 text-[13.5px] font-semibold text-ink">
            Annulla
          </button>
          <button
            type="submit"
            disabled={invio}
            className="flex min-h-[44px] items-center gap-2 rounded-md bg-night-800 px-5 text-[13.5px] font-semibold text-paper hover:bg-night-700 disabled:opacity-50"
          >
            {invio ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} Invia richiesta
          </button>
        </div>
      </form>
    </div>
  );
}

/** Richieste di attivazione + finestra di invio, condivise dalla vetrina e dalle pagine dei singoli moduli. */
function useAttivazione() {
  const { richieste, carica } = useRichieste();
  const [aperta, setAperta] = useState<DefinizioneModulo | null>(null);
  const perModulo = (chiave: string) => (richieste ?? []).find((r) => r.tipo === 'modulo' && r.modulo === chiave && r.stato !== 'chiusa');
  const dialogo = aperta ? (
    <DialogoAttivazione
      def={aperta}
      onChiudi={() => setAperta(null)}
      onInviata={() => {
        setAperta(null);
        void carica();
      }}
    />
  ) : null;
  return { richieste, perModulo, apri: setAperta, dialogo };
}

/** Vetrina dei servizi digitali: lo stato lo decide solo il super-admin; l'agenzia può chiederne l'attivazione. */
export function ServiziAgenzia({ moduli }: { moduli: Moduli }) {
  const { richieste, perModulo, apri, dialogo } = useAttivazione();
  return (
    <div>
      <TitoloPagina titolo="Servizi digitali" sottotitolo="Servizi aggiuntivi per la tua impresa. Li attiva Vicini su tua richiesta, senza impegno." />
      <ul className="mb-10 grid gap-3 lg:grid-cols-2">
        {MODULI.map((m) => (
          <li key={m.chiave} className="flex">
            <div className="w-full">
              <ServizioAttivabile def={m} attivo={moduli[m.chiave]} richiesta={perModulo(m.chiave)} onRichiedi={apri} />
            </div>
          </li>
        ))}
      </ul>
      <h2 className="mb-3 text-[12px] font-bold uppercase tracking-[0.16em] text-ink-faint">Le tue richieste di attivazione</h2>
      <ElencoRichieste richieste={richieste === null ? null : richieste.filter((r) => r.tipo === 'modulo')} vuoto="Nessuna richiesta inviata." />
      {dialogo}
    </div>
  );
}

/** Pagina di un singolo servizio (WhatsApp, Stanze, Fiori, Foto cordogli…): la stessa scheda, a tutta larghezza. */
export function PaginaModulo({ chiave, moduli, children }: { chiave: ChiaveModulo; moduli: Moduli; children?: ReactNode }) {
  const def = MODULI.find((m) => m.chiave === chiave)!;
  const { perModulo, apri, dialogo } = useAttivazione();
  return (
    <div>
      <TitoloPagina titolo={def.nome} sottotitolo="Servizio digitale: lo attiva Vicini su tua richiesta." />
      <div className="max-w-2xl">
        <ServizioAttivabile def={def} attivo={moduli[chiave]} richiesta={perModulo(chiave)} onRichiedi={apri} esteso />
      </div>
      {children}
      {dialogo}
    </div>
  );
}
