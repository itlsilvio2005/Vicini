import { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, Check, Copy, Loader2, Mail, MapPin, Phone, RefreshCw, RotateCcw, Search, Trash2, UserRound, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useToast } from '../../lib';
import { TitoloPagina, dataOra } from '../gestionale/ui';

/**
 * Richieste di accreditamento lasciate dalle imprese nel modulo pubblico /accreditamento
 * (Blocco 20). Nessun account viene creato: Silvio le ricontatta, poi manda il link di
 * registrazione e approva l'account in «Agenzie».
 */

export type StatoAccreditamento = 'nuova' | 'contattata' | 'attivata' | 'scartata';

export interface RichiestaAccreditamento {
  id: number;
  creata_il: string;
  nome_agenzia: string;
  referente: string;
  email: string;
  telefono: string | null;
  comune: string | null;
  messaggio: string | null;
  stato: StatoAccreditamento;
  nota_interna: string | null;
  aggiornata_il: string;
  /** Stato dell'account registrato con la stessa email: null = nessun account. */
  account_stato: 'in_attesa' | 'attiva' | 'sospesa' | 'rifiutata' | 'privato' | null;
}

export const STATO_ACCREDITAMENTO: Record<StatoAccreditamento, { testo: string; classe: string }> = {
  nuova: { testo: 'Nuova', classe: 'bg-amber-100 text-amber-900' },
  contattata: { testo: 'Contattata', classe: 'bg-sky-100 text-sky-900' },
  attivata: { testo: 'Attivata', classe: 'bg-emerald-100 text-emerald-900' },
  scartata: { testo: 'Scartata', classe: 'bg-zinc-200 text-zinc-700' },
};

type Filtro = 'da_gestire' | StatoAccreditamento | 'tutte';
const FILTRI: { id: Filtro; testo: string }[] = [
  { id: 'da_gestire', testo: 'Da gestire' },
  { id: 'nuova', testo: 'Nuove' },
  { id: 'contattata', testo: 'Contattate' },
  { id: 'attivata', testo: 'Attivate' },
  { id: 'scartata', testo: 'Scartate' },
  { id: 'tutte', testo: 'Tutte' },
];

/** Link di registrazione da mandare all'impresa: apre /login già sulla registrazione agenzia. */
export function linkRegistrazione(email: string): string {
  return `${window.location.origin}/login?agenzia=1&email=${encodeURIComponent(email)}`;
}

function mailto(r: RichiestaAccreditamento): string {
  const oggetto = 'Vicini: la vostra richiesta di accreditamento';
  const corpo =
    `Buongiorno ${r.referente},\n\n` +
    `grazie per aver chiesto l'accreditamento di ${r.nome_agenzia} su Vicini.\n\n` +
    `Per creare l'accesso all'area agenzia usate questo link (l'email è già inserita):\n${linkRegistrazione(r.email)}\n\n` +
    `Appena registrati attiviamo l'account.\n\nUn saluto,\nVicini`;
  return `mailto:${r.email}?subject=${encodeURIComponent(oggetto)}&body=${encodeURIComponent(corpo)}`;
}

function StatoAccount({ r, onNaviga }: { r: RichiestaAccreditamento; onNaviga: (s: string) => void }) {
  const toast = useToast();
  const copia = async () => {
    try {
      await navigator.clipboard.writeText(linkRegistrazione(r.email));
      toast('Link di registrazione copiato.');
    } catch {
      window.prompt('Copia il link di registrazione:', linkRegistrazione(r.email));
    }
  };
  const base = 'mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md px-3 py-2 text-[12.5px]';
  switch (r.account_stato) {
    case 'in_attesa':
      return (
        <div className={`${base} bg-amber-50 text-amber-900`} data-testid="account-stato">
          <span>Ha già creato l’account: è in attesa della tua approvazione.</span>
          <button onClick={() => onNaviga('agenzie')} className="font-semibold underline">
            Apri «Agenzie»
          </button>
        </div>
      );
    case 'attiva':
      return (
        <div className={`${base} bg-emerald-50 text-emerald-900`} data-testid="account-stato">
          <span>Account agenzia attivo.</span>
          {r.stato !== 'attivata' && <span className="text-emerald-800">Puoi segnare la richiesta come «Attivata».</span>}
        </div>
      );
    case 'sospesa':
    case 'rifiutata':
      return (
        <div className={`${base} bg-paper-deep text-ink`} data-testid="account-stato">
          <span>Esiste un account agenzia {r.account_stato === 'sospesa' ? 'sospeso' : 'rifiutato'} con questa email.</span>
          <button onClick={() => onNaviga('agenzie')} className="font-semibold underline">
            Apri «Agenzie»
          </button>
        </div>
      );
    case 'privato':
      return (
        <div className={`${base} bg-paper-deep text-ink`} data-testid="account-stato">
          <span>Con questa email esiste un account privato (non agenzia).</span>
        </div>
      );
    default:
      return (
        <div className={`${base} bg-paper-deep text-ink-soft`} data-testid="account-stato">
          <span>Nessun account con questa email.</span>
          <button onClick={() => void copia()} className="flex items-center gap-1 font-semibold text-bronze-700 underline">
            <Copy size={12} /> Copia link di registrazione
          </button>
        </div>
      );
  }
}

function Scheda({
  r, occupato, onStato, onNota, onElimina, onNaviga,
}: {
  r: RichiestaAccreditamento;
  occupato: boolean;
  onStato: (s: StatoAccreditamento) => void;
  onNota: (nota: string) => void;
  onElimina: () => void;
  onNaviga: (s: string) => void;
}) {
  const [nota, setNota] = useState(r.nota_interna ?? '');
  useEffect(() => setNota(r.nota_interna ?? ''), [r.nota_interna]);
  const notaCambiata = nota.trim() !== (r.nota_interna ?? '').trim();
  const pulsante = 'flex min-h-[36px] items-center gap-1.5 rounded-md px-3 text-[12.5px] font-semibold disabled:opacity-50';

  return (
    <li className="rounded-xl border border-line bg-card p-4 sm:p-5" data-testid="richiesta-accreditamento">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${STATO_ACCREDITAMENTO[r.stato].classe}`}>{STATO_ACCREDITAMENTO[r.stato].testo}</span>
        <span className="text-[15px] font-semibold text-ink">{r.nome_agenzia}</span>
        <span className="ml-auto text-[12px] text-ink-faint" title={`Aggiornata ${dataOra(r.aggiornata_il)}`}>
          {dataOra(r.creata_il)}
        </span>
      </div>
      <div className="mt-2 grid gap-x-6 gap-y-1.5 text-[13px] text-ink-soft sm:grid-cols-2">
        <p className="flex items-center gap-2">
          <UserRound size={14} className="shrink-0 text-ink-faint" /> {r.referente}
        </p>
        {r.comune && (
          <p className="flex items-center gap-2">
            <MapPin size={14} className="shrink-0 text-ink-faint" /> {r.comune}
          </p>
        )}
        <a href={mailto(r)} className="flex min-h-[28px] items-center gap-2 font-semibold text-bronze-700 underline" data-testid="accreditamento-email">
          <Mail size={14} className="shrink-0" /> <span className="break-all">{r.email}</span>
        </a>
        {r.telefono && (
          <a href={`tel:${r.telefono.replace(/[^\d+]/g, '')}`} className="flex min-h-[28px] items-center gap-2 font-semibold text-bronze-700 underline" data-testid="accreditamento-telefono">
            <Phone size={14} className="shrink-0" /> {r.telefono}
          </a>
        )}
      </div>
      {r.messaggio && <p className="mt-3 whitespace-pre-line rounded-md border border-line-soft px-3 py-2 text-[13px] text-ink">{r.messaggio}</p>}
      <StatoAccount r={r} onNaviga={onNaviga} />

      <label className="mt-3 block">
        <span className="mb-1 block text-[11px] font-bold uppercase tracking-[0.14em] text-ink-faint">Nota interna (solo per te)</span>
        <textarea
          value={nota}
          onChange={(e) => setNota(e.target.value)}
          rows={2}
          maxLength={2000}
          placeholder="Es. chiamato il 12/12, richiamare lunedì mattina"
          className="w-full rounded-md border border-line bg-paper px-3 py-2 text-[13px] text-ink focus:border-bronze-500 focus:outline-none focus:ring-2 focus:ring-bronze-500/30"
        />
      </label>
      {notaCambiata && (
        <div className="mt-1 flex gap-2">
          <button disabled={occupato} onClick={() => onNota(nota)} className={`${pulsante} bg-night-800 text-paper hover:bg-night-700`}>
            Salva nota
          </button>
          <button disabled={occupato} onClick={() => setNota(r.nota_interna ?? '')} className={`${pulsante} border border-line text-ink-soft`}>
            Annulla
          </button>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2 border-t border-line-soft pt-3">
        {r.stato !== 'contattata' && r.stato !== 'attivata' && (
          <button disabled={occupato} onClick={() => onStato('contattata')} className={`${pulsante} border border-line text-ink hover:border-bronze-500`}>
            <Phone size={14} /> Contattata
          </button>
        )}
        {r.stato !== 'attivata' && (
          <button disabled={occupato} onClick={() => onStato('attivata')} className={`${pulsante} bg-emerald-700 text-white hover:bg-emerald-800`}>
            <Check size={14} /> Attivata
          </button>
        )}
        {r.stato !== 'scartata' && r.stato !== 'attivata' && (
          <button disabled={occupato} onClick={() => onStato('scartata')} className={`${pulsante} border border-line text-ink-soft hover:border-red-300 hover:text-red-700`}>
            <X size={14} /> Scarta
          </button>
        )}
        {r.stato !== 'nuova' && (
          <button disabled={occupato} onClick={() => onStato('nuova')} className={`${pulsante} border border-line text-ink-soft hover:border-bronze-500`}>
            <RotateCcw size={14} /> Riporta a nuova
          </button>
        )}
        <button disabled={occupato} onClick={onElimina} className={`${pulsante} ml-auto border border-red-300 text-red-700 hover:bg-red-50`} aria-label={`Elimina la richiesta di ${r.nome_agenzia}`}>
          <Trash2 size={14} /> Elimina
        </button>
      </div>
    </li>
  );
}

export function AccreditamentiAdmin({ onNaviga, onCambio }: { onNaviga: (s: string) => void; onCambio?: () => void }) {
  const toast = useToast();
  const [filtro, setFiltro] = useState<Filtro>('da_gestire');
  const [cerca, setCerca] = useState('');
  const [righe, setRighe] = useState<RichiestaAccreditamento[] | null>(null);
  const [errore, setErrore] = useState(false);
  const [occupato, setOccupato] = useState<number | null>(null);

  const carica = useCallback(async () => {
    setRighe(null);
    setErrore(false);
    const { data, error } = await supabase.rpc('admin_richieste_accreditamento', { p_stato: null });
    if (error) setErrore(true);
    setRighe(error ? [] : ((data ?? []) as RichiestaAccreditamento[]));
  }, []);
  useEffect(() => {
    void carica();
  }, [carica]);

  const conteggi = useMemo(() => {
    const c: Record<Filtro, number> = { da_gestire: 0, nuova: 0, contattata: 0, attivata: 0, scartata: 0, tutte: 0 };
    for (const r of righe ?? []) {
      c[r.stato] += 1;
      c.tutte += 1;
      if (r.stato === 'nuova' || r.stato === 'contattata') c.da_gestire += 1;
    }
    return c;
  }, [righe]);

  const visibili = useMemo(() => {
    const q = cerca.trim().toLowerCase();
    return (righe ?? []).filter((r) => {
      if (filtro === 'da_gestire' ? r.stato !== 'nuova' && r.stato !== 'contattata' : filtro !== 'tutte' && r.stato !== filtro) return false;
      if (!q) return true;
      return [r.nome_agenzia, r.referente, r.email, r.comune ?? '', r.telefono ?? ''].some((v) => v.toLowerCase().includes(q));
    });
  }, [righe, filtro, cerca]);

  const aggiorna = async (r: RichiestaAccreditamento, p_stato: StatoAccreditamento | null, p_nota: string | null) => {
    setOccupato(r.id);
    const { error } = await supabase.rpc('admin_aggiorna_accreditamento', { p_id: r.id, p_stato, p_nota });
    setOccupato(null);
    if (error) {
      toast('Operazione non riuscita. Riprova.');
      return;
    }
    setRighe((prev) =>
      (prev ?? []).map((x) =>
        x.id === r.id
          ? { ...x, stato: p_stato ?? x.stato, nota_interna: p_nota === null ? x.nota_interna : p_nota.trim() || null, aggiornata_il: new Date().toISOString() }
          : x,
      ),
    );
    if (p_stato) toast(`Segnata come «${STATO_ACCREDITAMENTO[p_stato].testo}».`);
    else toast('Nota salvata.');
    onCambio?.();
  };

  const elimina = async (r: RichiestaAccreditamento) => {
    if (!window.confirm(`Eliminare definitivamente la richiesta di «${r.nome_agenzia}»?\n\nI dati di contatto vengono cancellati e non si possono recuperare.`)) return;
    setOccupato(r.id);
    const { error } = await supabase.rpc('admin_elimina_accreditamento', { p_id: r.id });
    setOccupato(null);
    if (error) {
      toast('Eliminazione non riuscita. Riprova.');
      return;
    }
    setRighe((prev) => (prev ?? []).filter((x) => x.id !== r.id));
    toast('Richiesta eliminata.');
    onCambio?.();
  };

  return (
    <div>
      <TitoloPagina
        titolo="Richieste di accreditamento"
        sottotitolo="Imprese che hanno lasciato i contatti dal modulo pubblico. Contattale tu, poi manda il link di registrazione e approva l’account in «Agenzie»."
        azioni={
          <button onClick={() => void carica()} aria-label="Aggiorna" className="grid h-[44px] w-[44px] place-items-center rounded-lg border border-line bg-card text-ink-soft hover:border-bronze-500">
            <RefreshCw size={16} />
          </button>
        }
      />
      {errore && (
        <p className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-[13px] text-red-700" role="alert">
          Non riesco a leggere le richieste. Controlla che lo script SQL del blocco 20 sia stato eseguito.
        </p>
      )}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap gap-1 angoli-annidati border border-line bg-card p-1 text-[12.5px] font-semibold" role="tablist">
          {FILTRI.map((f) => (
            <button
              key={f.id}
              role="tab"
              aria-selected={filtro === f.id}
              onClick={() => setFiltro(f.id)}
              className={`min-h-[36px] rounded-md px-3 ${filtro === f.id ? 'bg-night-800 text-paper' : 'text-ink-soft'}`}
            >
              {f.testo}
              {righe !== null && <span className="ml-1.5 tabular-nums opacity-70">{conteggi[f.id]}</span>}
            </button>
          ))}
        </div>
        <label className="relative min-w-[220px] flex-1 sm:max-w-xs">
          <span className="sr-only">Cerca nelle richieste</span>
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" />
          <input
            value={cerca}
            onChange={(e) => setCerca(e.target.value)}
            placeholder="Cerca impresa, email, comune…"
            className="min-h-[44px] w-full rounded-lg border border-line bg-card pl-9 pr-3 text-[13.5px] text-ink focus:border-bronze-500 focus:outline-none"
          />
        </label>
      </div>
      {righe === null ? (
        <Loader2 className="h-6 w-6 animate-spin text-ink-faint" />
      ) : visibili.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-card p-8 text-center text-[13.5px] text-ink-faint">
          <Building2 className="mx-auto mb-2 h-6 w-6" aria-hidden="true" />
          {righe.length === 0 ? 'Nessuna richiesta ricevuta finora.' : 'Nessuna richiesta con questi filtri.'}
        </div>
      ) : (
        <ul className="space-y-3">
          {visibili.map((r) => (
            <Scheda
              key={r.id}
              r={r}
              occupato={occupato === r.id}
              onStato={(s) => void aggiorna(r, s, null)}
              onNota={(n) => void aggiorna(r, null, n)}
              onElimina={() => void elimina(r)}
              onNaviga={onNaviga}
            />
          ))}
        </ul>
      )}
      <p className="mt-6 text-[12px] text-ink-faint">
        Le richieste vengono cancellate in automatico dopo 24 mesi. «Elimina» le cancella subito (per esempio se l’impresa lo chiede o se è spam).
      </p>
    </div>
  );
}
