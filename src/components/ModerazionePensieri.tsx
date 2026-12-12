import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Copy, EyeOff, Link2, Loader2, Pencil, Printer, Search, Trash2, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useToast } from '../lib';
import { apriLibro } from '../lib/libroPensieri';
import {
  ETICHETTA_STATO,
  FILTRI_VUOTI,
  contaStati,
  filtraCordogli,
  perLibro,
  statoDi,
  type Cordoglio,
  type FiltroStato,
  type Filtri,
  type StatoCordoglio,
} from '../lib/cordogli';

export interface PensieroDaModerare {
  pensiero_id: string;
  nome_defunto: string;
  nome: string;
  relazione: string | null;
  testo: string;
  approvato: boolean;
  creato_il: string;
}

const dataBreve = (iso: string) =>
  new Date(iso).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Elenco con Approva / Elimina: usato da agenzia, amministratore e famiglia. */
export function ListaModerazione({
  items,
  occupato,
  onApprova,
  onElimina,
}: {
  items: PensieroDaModerare[];
  occupato: string | null;
  onApprova: (id: string) => void;
  onElimina: (id: string) => void;
}) {
  if (items.length === 0) {
    return <p className="rounded-lg border border-dashed border-line bg-card p-6 text-center text-[13px] italic text-ink-faint">Nessun pensiero.</p>;
  }
  return (
    <ul className="space-y-3">
      {items.map((p) => (
        <li key={p.pensiero_id} className="rounded-lg border border-line bg-card p-4">
          <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-ink-faint">
            <span
              className={`rounded-full px-2 py-0.5 font-bold ${
                p.approvato ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'
              }`}
            >
              {p.approvato ? 'Pubblicato' : 'In attesa'}
            </span>
            <span>per {p.nome_defunto}</span>
            <span>· {dataBreve(p.creato_il)}</span>
          </div>
          <p className="mt-2 text-[14px] italic leading-relaxed text-ink-soft"><span className="virgoletta-aperta">«</span>{p.testo}»</p>
          <p className="mt-1 text-[12.5px] text-ink-faint">
            — {p.nome}
            {p.relazione ? `, ${p.relazione}` : ''}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {!p.approvato && (
              <button
                onClick={() => onApprova(p.pensiero_id)}
                disabled={occupato === p.pensiero_id}
                className="flex min-h-[40px] items-center gap-1.5 rounded-md bg-emerald-700 px-3.5 py-2 text-[13px] font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                <Check size={15} /> Approva
              </button>
            )}
            <button
              onClick={() => onElimina(p.pensiero_id)}
              disabled={occupato === p.pensiero_id}
              className="flex min-h-[40px] items-center gap-1.5 rounded-md border border-red-300 px-3.5 py-2 text-[13px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
            >
              <Trash2 size={15} /> {p.approvato ? 'Elimina' : 'Rifiuta'}
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}

const STILE_STATO: Record<StatoCordoglio, string> = {
  attesa: 'bg-amber-100 text-amber-900',
  approvato: 'bg-emerald-100 text-emerald-800',
  respinto: 'bg-red-100 text-red-800',
};

const dataCompleta = (iso: string) =>
  new Date(iso).toLocaleString('it-IT', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const SCHEDE: { id: FiltroStato; etichetta: string }[] = [
  { id: 'tutti', etichetta: 'Tutti' },
  { id: 'attesa', etichetta: 'Da approvare' },
  { id: 'approvato', etichetta: 'Approvati' },
  { id: 'respinto', etichetta: 'Respinti' },
];

function Miniatura({ url, nome }: { url?: string | null; nome: string }) {
  const iniziali = nome.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]?.toUpperCase()).join('');
  return url ? (
    <img src={url} alt="" loading="lazy" className="h-11 w-11 shrink-0 rounded-full border border-line object-cover" />
  ) : (
    <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-night-800 text-[13px] font-bold text-paper">
      {iniziali || '·'}
    </span>
  );
}

function SchedaCordoglio({
  c,
  occupato,
  onAzione,
  onModifica,
}: {
  c: Cordoglio;
  occupato: boolean;
  onAzione: (id: string, azione: 'approva' | 'rifiuta' | 'elimina') => void;
  onModifica: (id: string, testo: string) => Promise<boolean>;
}) {
  const stato = statoDi(c);
  const [modifica, setModifica] = useState(false);
  const [bozza, setBozza] = useState(c.testo);
  const salva = async () => {
    if (bozza.trim().length < 2) return;
    if (await onModifica(c.pensiero_id, bozza)) setModifica(false);
  };
  return (
    <li className="rounded-xl border border-line bg-card p-4" data-testid="cordoglio" data-stato={stato}>
      <div className="flex items-start gap-3">
        <Miniatura url={c.foto_url} nome={c.nome_defunto} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="mr-1 truncate font-display text-[17px] font-semibold text-ink">{c.nome_defunto}</p>
            <span className={`rounded-full px-2 py-0.5 text-[11.5px] font-bold ${STILE_STATO[stato]}`}>{ETICHETTA_STATO[stato]}</span>
            {c.privato ? (
              <span className="flex items-center gap-1 rounded-full bg-night-800 px-2 py-0.5 text-[11.5px] font-bold text-paper">
                <EyeOff size={11} /> Privato
              </span>
            ) : (
              <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11.5px] font-bold text-sky-900">Pubblico</span>
            )}
          </div>
          <p className="mt-0.5 text-[12.5px] text-ink-soft">
            Da <strong>{c.nome}</strong>
            {c.relazione ? `, ${c.relazione}` : ''}
            {c.recapito ? <> · <span data-testid="recapito">{c.recapito}</span></> : null}
          </p>
        </div>
      </div>

      {modifica ? (
        <div className="mt-3">
          <label className="sr-only" htmlFor={`testo-${c.pensiero_id}`}>Testo del cordoglio</label>
          <textarea
            id={`testo-${c.pensiero_id}`}
            value={bozza}
            onChange={(e) => setBozza(e.target.value)}
            rows={4}
            maxLength={1000}
            className="w-full rounded-md border border-line bg-white p-3 text-[14px] text-ink"
          />
          <p className="mt-1 text-[11.5px] text-ink-faint">Correggi solo i refusi: il senso del messaggio non va cambiato.</p>
          <div className="mt-2 flex gap-2">
            <button onClick={() => void salva()} disabled={occupato} className="min-h-[40px] rounded-md bg-night-800 px-3.5 text-[13px] font-bold text-paper disabled:opacity-50">
              Salva correzione
            </button>
            <button onClick={() => { setModifica(false); setBozza(c.testo); }} className="flex min-h-[40px] items-center gap-1 rounded-md border border-line px-3.5 text-[13px] font-semibold text-ink-soft">
              <X size={14} /> Annulla
            </button>
          </div>
        </div>
      ) : (
        <p className="mt-3 text-[14px] italic leading-relaxed text-ink-soft"><span className="virgoletta-aperta">«</span>{c.testo}»</p>
      )}

      <p className="mt-2 text-[11.5px] text-ink-faint">
        Inviato il {dataCompleta(c.creato_il)}
        {c.approvato_il && stato === 'approvato' ? ` · approvato il ${dataCompleta(c.approvato_il)}` : ''}
        {c.modificato_il ? ' · testo corretto dall’agenzia' : ''}
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        {stato !== 'approvato' && (
          <button onClick={() => onAzione(c.pensiero_id, 'approva')} disabled={occupato}
            className="flex min-h-[40px] items-center gap-1.5 rounded-md bg-emerald-700 px-3.5 py-2 text-[13px] font-bold text-white hover:bg-emerald-800 disabled:opacity-50">
            <Check size={15} /> Approva
          </button>
        )}
        {stato !== 'respinto' && (
          <button onClick={() => onAzione(c.pensiero_id, 'rifiuta')} disabled={occupato}
            className="flex min-h-[40px] items-center gap-1.5 rounded-md border border-amber-400 px-3.5 py-2 text-[13px] font-semibold text-amber-900 hover:bg-amber-50 disabled:opacity-50">
            <X size={15} /> Respingi
          </button>
        )}
        {!modifica && (
          <button onClick={() => setModifica(true)} disabled={occupato}
            className="flex min-h-[40px] items-center gap-1.5 rounded-md border border-line px-3.5 py-2 text-[13px] font-semibold text-ink-soft hover:border-bronze-500 disabled:opacity-50">
            <Pencil size={14} /> Modifica refusi
          </button>
        )}
        <button onClick={() => onAzione(c.pensiero_id, 'elimina')} disabled={occupato}
          className="flex min-h-[40px] items-center gap-1.5 rounded-md border border-red-300 px-3.5 py-2 text-[13px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">
          <Trash2 size={15} /> Elimina
        </button>
      </div>
    </li>
  );
}

/** Gestione cordogli: l'agenzia vede solo i cordogli dei propri manifesti
 *  (filtro lato DB in agenzia_pensieri / puo_moderare_manifesto), il super-admin tutti. */
export function ModerazionePensieri() {
  const toast = useToast();
  const [items, setItems] = useState<Cordoglio[]>([]);
  const [caricamento, setCaricamento] = useState(true);
  const [occupato, setOccupato] = useState<string | null>(null);
  const [filtri, setFiltri] = useState<Filtri>(FILTRI_VUOTI);

  const carica = useCallback(async () => {
    const { data, error } = await supabase.rpc('agenzia_pensieri');
    if (error) {
      toast('Non riesco a caricare i cordogli. Riprova.');
    } else {
      setItems((data ?? []) as Cordoglio[]);
    }
    setCaricamento(false);
  }, [toast]);

  useEffect(() => {
    void carica();
  }, [carica]);

  const modera = async (id: string, azione: 'approva' | 'rifiuta' | 'elimina') => {
    if (azione === 'elimina' && !window.confirm('Eliminare definitivamente questo cordoglio? L’operazione non si può annullare.')) return;
    setOccupato(id);
    const { error } = await supabase.rpc('agenzia_modera_pensiero', { p_pensiero: id, p_azione: azione });
    setOccupato(null);
    if (error) {
      toast('Operazione non riuscita. Riprova.');
      return;
    }
    toast(
      azione === 'approva'
        ? 'Cordoglio approvato.'
        : azione === 'rifiuta'
          ? 'Cordoglio respinto: non sarà mai pubblicato.'
          : 'Cordoglio eliminato.',
    );
    void carica();
  };

  const modifica = async (id: string, testo: string) => {
    setOccupato(id);
    const { error } = await supabase.rpc('agenzia_modifica_pensiero', { p_pensiero: id, p_testo: testo });
    setOccupato(null);
    if (error) {
      toast(error.code === '42501' ? 'Solo l’agenzia proprietaria può correggere il testo.' : 'Correzione non riuscita. Riprova.');
      return false;
    }
    toast('Testo corretto.');
    void carica();
    return true;
  };

  const stampa = (manifestoId: string, nome: string) => {
    const righe = perLibro(items, manifestoId);
    if (righe.length === 0) {
      toast('Nessun cordoglio approvato da stampare per questo manifesto.');
      return;
    }
    if (!apriLibro({ nome_defunto: nome }, righe)) toast('Il browser ha bloccato la finestra di stampa. Consentila e riprova.');
  };

  const copiaLink = async (manifestoId: string) => {
    const { data, error } = await supabase.rpc('agenzia_link_famiglia', { p_manifesto: manifestoId });
    if (error || typeof data !== 'string') {
      toast('Non riesco a creare il link. Riprova.');
      return;
    }
    const url = `${window.location.origin}/famiglia/${data}`;
    try {
      await navigator.clipboard.writeText(url);
      toast('Link per la famiglia copiato. Consegnalo solo a un familiare.');
    } catch {
      window.prompt('Copia il link per la famiglia:', url);
    }
  };

  const conteggi = useMemo(() => contaStati(items), [items]);
  const visibili = useMemo(() => filtraCordogli(items, filtri), [items, filtri]);
  const manifesti = useMemo(() => {
    const m = new Map<string, string>();
    items.forEach((i) => m.set(i.manifesto_id, i.nome_defunto));
    return [...m.entries()];
  }, [items]);

  if (caricamento) {
    return (
      <div className="flex items-center gap-2 py-10 text-sm text-ink-soft">
        <Loader2 className="h-4 w-4 animate-spin" /> Carico i cordogli…
      </div>
    );
  }

  const campo = 'min-h-[44px] w-full rounded-md border border-line bg-white px-3 text-[14px] text-ink';

  return (
    <div>
      <div className="mb-4">
        <h2 className="font-display text-2xl font-semibold text-ink">Gestione cordogli</h2>
        <p className="text-[13px] text-ink-soft">
          Un cordoglio pubblico compare sul manifesto solo dopo l’approvazione. I cordogli privati restano alla famiglia e non sono mai pubblici.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" role="group" aria-label="Filtra per stato">
        {SCHEDE.map((s) => (
          <button
            key={s.id}
            onClick={() => setFiltri({ ...filtri, stato: s.id })}
            aria-pressed={filtri.stato === s.id}
            data-testid={`kpi-${s.id}`}
            className={`rounded-xl border p-4 text-left transition-colors ${
              filtri.stato === s.id ? 'border-bronze-500 bg-bronze-50 ring-1 ring-bronze-500' : 'border-line bg-card hover:border-bronze-500'
            }`}
          >
            <span className="block text-[11px] font-bold uppercase tracking-wider text-ink-faint">{s.etichetta}</span>
            <span className="mt-1 block font-display text-3xl font-semibold text-ink">{conteggi[s.id]}</span>
          </button>
        ))}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="relative block">
          <span className="sr-only">Cerca per defunto</span>
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" />
          <input type="search" placeholder="Defunto" value={filtri.defunto} onChange={(e) => setFiltri({ ...filtri, defunto: e.target.value })} className={`${campo} pl-9`} />
        </label>
        <label className="relative block">
          <span className="sr-only">Cerca per mittente o testo</span>
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" />
          <input type="search" placeholder="Mittente o testo" value={filtri.testo} onChange={(e) => setFiltri({ ...filtri, testo: e.target.value })} className={`${campo} pl-9`} />
        </label>
        <label className="block">
          <span className="sr-only">Stato</span>
          <select value={filtri.stato} onChange={(e) => setFiltri({ ...filtri, stato: e.target.value as FiltroStato })} className={campo}>
            <option value="tutti">Tutti gli stati</option>
            <option value="attesa">In attesa</option>
            <option value="approvato">Approvati</option>
            <option value="respinto">Respinti</option>
          </select>
        </label>
        <label className="block">
          <span className="sr-only">Ordinamento</span>
          <select value={filtri.ordine} onChange={(e) => setFiltri({ ...filtri, ordine: e.target.value as Filtri['ordine'] })} className={campo}>
            <option value="recenti">Più recenti</option>
            <option value="vecchi">Meno recenti</option>
          </select>
        </label>
      </div>

      <div className="mt-4">
        {visibili.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line bg-card p-6 text-center text-[13px] italic text-ink-faint" data-testid="nessun-cordoglio">
            {items.length === 0 ? 'Nessun cordoglio ricevuto.' : 'Nessun cordoglio corrisponde ai filtri.'}
          </p>
        ) : (
          <ul className="space-y-3">
            {visibili.map((c) => (
              <SchedaCordoglio key={c.pensiero_id} c={c} occupato={occupato === c.pensiero_id} onAzione={(id, a) => void modera(id, a)} onModifica={modifica} />
            ))}
          </ul>
        )}
      </div>

      {manifesti.length > 0 && (
        <div className="mt-8 rounded-xl border border-line bg-card p-4">
          <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
            <Printer size={15} /> Raccolta da consegnare alla famiglia
          </h3>
          <p className="mt-1 text-[12.5px] text-ink-soft">
            Stampa o salva in PDF i cordogli approvati di un manifesto (anche quelli privati), in un formato pulito da consegnare.
            Oppure dai a un familiare il link privato per moderare senza account: non condividerlo in pubblico.
          </p>
          <ul className="mt-3 space-y-2">
            {manifesti.map(([id, nome]) => (
              <li key={id} className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                <span className="min-w-0 flex-1 truncate text-ink">{nome}</span>
                <span className="flex shrink-0 gap-2">
                  <button onClick={() => stampa(id, nome)} className="flex min-h-[40px] items-center gap-1.5 rounded-md border border-line px-3 py-1.5 font-semibold text-ink-soft hover:border-bronze-500">
                    <Printer size={14} /> Stampa raccolta
                  </button>
                  <button onClick={() => void copiaLink(id)} className="flex min-h-[40px] items-center gap-1.5 rounded-md border border-line px-3 py-1.5 font-semibold text-ink-soft hover:border-bronze-500">
                    <Link2 size={14} /> <Copy size={14} /> Link famiglia
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
