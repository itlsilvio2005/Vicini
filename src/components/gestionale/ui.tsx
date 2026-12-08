import type { ReactNode } from 'react';
import { Hourglass, Loader2 } from 'lucide-react';

import { PERIODI, type Periodo } from '../../lib/periodo';
export { PERIODI, inizioPeriodo, type Periodo } from '../../lib/periodo';

export function SelettorePeriodo({ valore, onCambia }: { valore: Periodo; onCambia: (p: Periodo) => void }) {
  return (
    <div role="tablist" aria-label="Periodo" className="flex flex-1 rounded-full border border-line bg-white p-1 sm:inline-flex sm:flex-none">
      {PERIODI.map((p) => (
        <button
          key={p.giorni}
          role="tab"
          aria-selected={valore === p.giorni}
          onClick={() => onCambia(p.giorni)}
          className={`min-h-[36px] flex-1 whitespace-nowrap rounded-full px-3.5 text-[14px] transition-colors sm:flex-none ${
            valore === p.giorni ? 'bg-night-800 text-white' : 'text-ink-soft hover:text-ink'
          }`}
        >
          {p.etichetta}
        </button>
      ))}
    </div>
  );
}

export function Kpi({
  icona, titolo, valore, nota, testId, confronto,
}: {
  icona: ReactNode; titolo: string; valore: number | string | null; nota?: string; testId?: string;
  /** Confronto col periodo precedente (Blocco 18). */
  confronto?: { testo: string; tono: 'su' | 'giu' | 'pari' } | null;
}) {
  return (
    <div className="rounded-xl border border-line-soft bg-white p-4 shadow-[0_1px_2px_rgba(16,29,51,0.04)] sm:p-5" data-testid={testId}>
      <div className="flex items-start justify-between gap-2">
        <p className="font-body text-[30px] font-bold leading-none tabular-nums tracking-tight text-ink">
          {valore === null ? <Loader2 className="h-6 w-6 animate-spin text-line" aria-label="Caricamento" /> : valore}
        </p>
        <span className="text-ink-soft [&>svg]:h-[22px] [&>svg]:w-[22px]" aria-hidden="true">{icona}</span>
      </div>
      <p className="mt-3 text-[14.5px] leading-snug text-ink">{titolo}</p>
      {nota && <p className="mt-0.5 text-[12.5px] text-ink-faint">{nota}</p>}
      {confronto && valore !== null && (
        <p
          className={`mt-1 text-[11.5px] font-medium ${confronto.tono === 'su' ? 'text-emerald-700' : confronto.tono === 'giu' ? 'text-amber-800' : 'text-ink-faint'}`}
          data-testid={testId ? `${testId}-confronto` : undefined}
        >
          {confronto.tono === 'su' ? '▲ ' : confronto.tono === 'giu' ? '▼ ' : ''}{confronto.testo}
        </p>
      )}
    </div>
  );
}

export function TitoloPagina({ titolo, sottotitolo, azioni, kicker }: { titolo: string; sottotitolo?: ReactNode; azioni?: ReactNode; kicker?: string }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-3 gap-y-5">
      <div className="min-w-0">
        {kicker && <p className="mb-2 text-[12px] font-medium uppercase tracking-[0.08em] text-ink-soft">{kicker}</p>}
        <h1 className="font-display text-[32px] font-semibold leading-tight text-ink">{titolo}</h1>
        {sottotitolo && <p className="mt-1.5 text-[15px] text-ink-soft">{sottotitolo}</p>}
      </div>
      {azioni && <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">{azioni}</div>}
    </div>
  );
}

/** Pagina pulita per le voci delle fasi successive: mai un 404. */
export function InArrivo({ titolo, descrizione, children }: { titolo: string; descrizione: string; children?: ReactNode }) {
  return (
    <div>
      <TitoloPagina titolo={titolo} />
      <div className="rounded-xl border border-dashed border-line bg-card p-8 text-center" data-testid="in-arrivo">
        <Hourglass className="mx-auto h-8 w-8 text-bronze-500" />
        <p className="mt-3 font-display text-xl font-semibold text-ink">In arrivo nella prossima fase</p>
        <p className="mx-auto mt-1 max-w-md text-[13.5px] text-ink-soft">{descrizione}</p>
      </div>
      {children}
    </div>
  );
}

export function Badge({ n, tono = 'rosso', etichetta }: { n: number; tono?: 'rosso' | 'ambra'; etichetta?: string }) {
  if (n <= 0) return null;
  return (
    <span
      className={`ml-auto min-w-[20px] rounded-full px-1.5 py-0.5 text-center text-[11px] font-bold leading-none text-white ${
        tono === 'rosso' ? 'bg-red-600' : 'bg-amber-500'
      }`}
      aria-label={etichetta ?? `${n} da gestire`}
    >
      {n > 99 ? '99+' : n}
    </span>
  );
}

export const STATO_MANIFESTO: Record<'bozza' | 'pubblicato' | 'archiviato', { testo: string; classe: string }> = {
  bozza: { testo: 'Bozza', classe: 'bg-stone-200 text-stone-700' },
  pubblicato: { testo: 'Pubblicato', classe: 'bg-emerald-100 text-emerald-800' },
  archiviato: { testo: 'Archiviato', classe: 'bg-sky-100 text-sky-800' },
};

export function statoManifesto(m: { pubblicato: boolean | null; archiviato_il?: string | null }): 'bozza' | 'pubblicato' | 'archiviato' {
  if (m.pubblicato) return 'pubblicato';
  if (m.archiviato_il) return 'archiviato';
  return 'bozza';
}

export const dataOra = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('it-IT', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
