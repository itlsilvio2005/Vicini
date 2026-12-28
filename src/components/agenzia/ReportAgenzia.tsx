import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Eye, FileText, Flower2, Loader2, MessageCircle, RefreshCw, TrendingUp, Trophy } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { Kpi, TitoloPagina } from '../gestionale/ui';

type Giorni = 30 | 90 | 365;
const PERIODI_REPORT: { giorni: Giorni; etichetta: string; testo: string }[] = [
  { giorni: 30, etichetta: '30 giorni', testo: 'ultimi 30 giorni' },
  { giorni: 90, etichetta: '90 giorni', testo: 'ultimi 90 giorni' },
  { giorni: 365, etichetta: '12 mesi', testo: 'ultimi 12 mesi' },
];

export interface MesePunto {
  mese: string; // AAAA-MM
  manifesti: number;
  visite: number;
}
export interface PiuSeguito {
  id: string;
  nome_defunto: string;
  foto_url: string | null;
  comune: string | null;
  visite: number;
  cordogli: number;
}
export interface DatiReport {
  giorni: number;
  kpi: { manifesti_pubblicati: number; visite_totali: number; cordogli_ricevuti: number; omaggi_ricevuti: number };
  serie: MesePunto[];
  top: PiuSeguito[];
}

const MESI_BREVI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const meseBreve = (aaaamm: string) => MESI_BREVI[Number(aaaamm.slice(5, 7)) - 1] ?? '';
const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);

/** La risposta del database viene riletta con cautela: un campo mancante vale zero, mai un errore a schermo. */
export function leggiReport(v: unknown): DatiReport | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Record<string, any>;
  const k = (o.kpi ?? {}) as Record<string, unknown>;
  return {
    giorni: n(o.giorni),
    kpi: {
      manifesti_pubblicati: n(k.manifesti_pubblicati),
      visite_totali: n(k.visite_totali),
      cordogli_ricevuti: n(k.cordogli_ricevuti),
      omaggi_ricevuti: n(k.omaggi_ricevuti),
    },
    serie: Array.isArray(o.serie) ? o.serie.map((m: any) => ({ mese: String(m.mese ?? ''), manifesti: n(m.manifesti), visite: n(m.visite) })) : [],
    top: Array.isArray(o.top)
      ? o.top.map((t: any) => ({ id: String(t.id), nome_defunto: String(t.nome_defunto ?? ''), foto_url: t.foto_url ?? null, comune: t.comune ?? null, visite: n(t.visite), cordogli: n(t.cordogli) }))
      : [],
  };
}

/** Grafico a barre leggero: visite (barra scura) e manifesti (barra bronzo), ognuno con la propria scala. */
export function GraficoAndamento({ serie }: { serie: MesePunto[] }) {
  const maxVisite = Math.max(1, ...serie.map((s) => s.visite));
  const maxManifesti = Math.max(1, ...serie.map((s) => s.manifesti));
  const totVisite = serie.reduce((a, s) => a + s.visite, 0);
  const totManifesti = serie.reduce((a, s) => a + s.manifesti, 0);

  if (serie.length === 0 || (totVisite === 0 && totManifesti === 0)) {
    return (
      <div className="rounded-xl border border-dashed border-line bg-paper-deep/40 p-8 text-center" data-testid="andamento-vuoto">
        <TrendingUp className="mx-auto h-7 w-7 text-bronze-500" />
        <p className="mt-2 text-[14px] font-semibold text-ink">Ancora nessun dato da mostrare</p>
        <p className="mx-auto mt-1 max-w-sm text-[13px] text-ink-soft">
          Appena pubblichi un manifesto e qualcuno lo apre, qui compare l’andamento mese per mese.
        </p>
      </div>
    );
  }

  return (
    <div data-testid="andamento-grafico">
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-soft">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-night-800" /> Visite ({totVisite})</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-bronze-500" /> Manifesti pubblicati ({totManifesti})</span>
      </div>
      <div className="flex h-44 items-end gap-1 sm:gap-2" role="img" aria-label={`Ultimi 12 mesi: ${totVisite} visite e ${totManifesti} manifesti pubblicati`}>
        {serie.map((s) => (
          <div key={s.mese} className="flex h-full min-w-0 flex-1 flex-col justify-end" title={`${meseBreve(s.mese)} ${s.mese.slice(0, 4)}: ${s.visite} visite, ${s.manifesti} manifesti`}>
            <div className="flex flex-1 items-end justify-center gap-[2px]">
              <div className="w-full max-w-[14px] rounded-t bg-night-800" style={{ height: `${s.visite ? Math.max(4, (s.visite / maxVisite) * 100) : 0}%` }} />
              <div className="w-full max-w-[14px] rounded-t bg-bronze-500" style={{ height: `${s.manifesti ? Math.max(4, (s.manifesti / maxManifesti) * 100) : 0}%` }} />
            </div>
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-1 sm:gap-2" aria-hidden>
        {serie.map((s) => (
          <span key={s.mese} className="min-w-0 flex-1 text-center text-[9.5px] uppercase text-ink-faint sm:text-[11px]">
            <span className="sm:hidden">{meseBreve(s.mese).slice(0, 1)}</span>
            <span className="hidden sm:inline">{meseBreve(s.mese)}</span>
          </span>
        ))}
      </div>
      <table className="sr-only">
        <caption>Visite e manifesti pubblicati per mese</caption>
        <thead><tr><th>Mese</th><th>Visite</th><th>Manifesti</th></tr></thead>
        <tbody>
          {serie.map((s) => (
            <tr key={s.mese}><td>{s.mese}</td><td>{s.visite}</td><td>{s.manifesti}</td></tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-[11.5px] text-ink-faint">Le due serie hanno scale diverse: confronta la forma, non l’altezza.</p>
    </div>
  );
}

export function ReportAgenzia() {
  const [giorni, setGiorni] = useState<Giorni>(30);
  const [dati, setDati] = useState<DatiReport | null>(null);
  const [caricamento, setCaricamento] = useState(true);
  const [errore, setErrore] = useState(false);

  // Solo l'ultima richiesta conta: una risposta lenta non copre il periodo scelto dopo.
  const richiesta = useRef(0);
  const carica = useCallback(async () => {
    const questa = ++richiesta.current;
    setCaricamento(true);
    setErrore(false);
    const { data, error } = await supabase.rpc('agenzia_report', { p_giorni: giorni });
    if (questa !== richiesta.current) return;
    const r = error ? null : leggiReport(data);
    if (!r) setErrore(true);
    setDati(r);
    setCaricamento(false);
  }, [giorni]);

  useEffect(() => {
    void carica();
  }, [carica]);

  const testo = PERIODI_REPORT.find((p) => p.giorni === giorni)!.testo;

  return (
    <div>
      <TitoloPagina
        titolo="Report e performance"
        sottotitolo={`Numeri reali della tua impresa: ${testo}.`}
        azioni={
          <button onClick={() => void carica()} className="flex min-h-[40px] items-center gap-2 rounded-md border border-line bg-card px-3 text-[13px] font-semibold text-ink-soft hover:border-bronze-500">
            <RefreshCw size={14} className={caricamento ? 'animate-spin' : ''} /> Aggiorna
          </button>
        }
      />
      <div role="tablist" aria-label="Periodo" className="mb-5 inline-flex angoli-annidati border border-line bg-card p-1">
        {PERIODI_REPORT.map((p) => (
          <button
            key={p.giorni}
            role="tab"
            aria-selected={giorni === p.giorni}
            onClick={() => setGiorni(p.giorni)}
            className={`min-h-[36px] rounded-md px-3.5 text-[12.5px] font-semibold ${giorni === p.giorni ? 'bg-night-800 text-paper' : 'text-ink-soft hover:text-ink'}`}
          >
            {p.etichetta}
          </button>
        ))}
      </div>

      {errore && (
        <div role="alert" className="mb-5 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-[13.5px] text-red-800">
          <AlertCircle size={18} className="flex-none" /> Impossibile caricare il report. Riprova tra poco.
        </div>
      )}

      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi testId="rep-pubblicati" icona={<FileText size={15} />} titolo="Manifesti pubblicati" valore={dati ? dati.kpi.manifesti_pubblicati : errore ? 0 : null} />
        <Kpi testId="rep-visite" icona={<Eye size={15} />} titolo="Visite totali" valore={dati ? dati.kpi.visite_totali : errore ? 0 : null} nota="Una per persona ogni 30 minuti" />
        <Kpi testId="rep-cordogli" icona={<MessageCircle size={15} />} titolo="Cordogli ricevuti" valore={dati ? dati.kpi.cordogli_ricevuti : errore ? 0 : null} />
        <Kpi testId="rep-omaggi" icona={<Flower2 size={15} />} titolo="Omaggi ricevuti" valore={dati ? dati.kpi.omaggi_ricevuti : errore ? 0 : null} />
      </div>

      <section className="mb-8 rounded-xl border border-line bg-card p-4 sm:p-5">
        <h2 className="mb-4 flex items-center gap-2 font-display text-xl font-semibold text-ink">
          <TrendingUp size={18} className="text-bronze-600" /> Andamento ultimi 12 mesi
        </h2>
        {dati ? <GraficoAndamento serie={dati.serie} /> : <div className="flex h-44 items-center justify-center">{caricamento && <Loader2 className="h-6 w-6 animate-spin text-ink-faint" />}</div>}
      </section>

      <section className="rounded-xl border border-line bg-card p-4 sm:p-5">
        <h2 className="mb-1 flex items-center gap-2 font-display text-xl font-semibold text-ink">
          <Trophy size={18} className="text-bronze-600" /> Manifesti più seguiti del periodo
        </h2>
        <p className="mb-4 text-[12.5px] text-ink-faint">Ordinati per visite, a parità per numero di cordogli. Periodo: {testo}.</p>
        {!dati ? (
          caricamento ? <Loader2 className="h-5 w-5 animate-spin text-ink-faint" /> : null
        ) : dati.top.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line p-6 text-center text-[13.5px] text-ink-faint" data-testid="top-vuoto">
            Nessun manifesto è stato aperto in questo periodo.
          </p>
        ) : (
          <ol className="divide-y divide-line-soft" data-testid="classifica">
            {dati.top.map((t, i) => (
              <li key={t.id} className="flex items-center gap-3 py-3" data-testid="classifica-riga">
                <span className="w-5 flex-none text-center text-[13px] font-bold text-ink-faint">{i + 1}</span>
                {t.foto_url ? (
                  <img src={t.foto_url} alt="" loading="lazy" className="h-11 w-11 flex-none rounded-full object-cover" />
                ) : (
                  <span className="grid h-11 w-11 flex-none place-items-center rounded-full bg-paper-deep text-[15px] font-semibold text-ink-soft" aria-hidden>
                    {t.nome_defunto.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <a href={`/manifesto/${t.id}`} target="_blank" rel="noopener noreferrer" className="block break-words text-[14px] font-semibold text-ink hover:text-bronze-700 hover:underline">
                    {t.nome_defunto}
                  </a>
                  <p className="text-[12.5px] text-ink-soft">
                    {t.visite} {t.visite === 1 ? 'visita' : 'visite'} · {t.cordogli} {t.cordogli === 1 ? 'cordoglio' : 'cordogli'}
                    {t.comune ? ` · ${t.comune}` : ''}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
