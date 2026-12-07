import { useCallback, useEffect, useState } from 'react';
import { Eye, ExternalLink, FilePlus2, Flower2, HeartHandshake, Pencil, QrCode, RefreshCw, ScanText, ScrollText } from 'lucide-react';
import { supabase, type Agenzia } from '../../lib/supabase';
import { Kpi, SelettorePeriodo, STATO_MANIFESTO, TitoloPagina, dataOra, inizioPeriodo, statoManifesto, type Periodo } from '../gestionale/ui';

export interface RigaManifestoRecente {
  id: string;
  nome_defunto: string;
  comune: string;
  foto_url: string | null;
  pubblicato: boolean | null;
  archiviato_il: string | null;
  created_at: string;
}

interface Numeri {
  pubblicati: number;
  cordogli: number;
  omaggi: number;
  visite: number;
}

/**
 * Home dell'area agenzia: numeri veri del periodo (Supabase, solo dati propri via RLS
 * e agenzia_andamento), azioni rapide, ultimi manifesti inseriti.
 */
export function HomeAgenzia({
  agenzia,
  pensieriInAttesa,
  onNuovoManifesto,
  onModifica,
  onApriQr,
  onNaviga,
  versione,
}: {
  agenzia: Agenzia;
  pensieriInAttesa: number;
  onNuovoManifesto: (ocr: boolean) => void;
  onModifica: (id: string) => void;
  onApriQr: () => void;
  onNaviga: (sezione: string) => void;
  /** Cambia quando un manifesto viene salvato: ricarica i dati. */
  versione: number;
}) {
  const [periodo, setPeriodo] = useState<Periodo>(7);
  const [numeri, setNumeri] = useState<Numeri | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [recenti, setRecenti] = useState<RigaManifestoRecente[] | null>(null);
  const [cordogliPerManifesto, setCordogliPerManifesto] = useState<Record<string, number>>({});

  const carica = useCallback(async () => {
    setNumeri(null);
    setErrore(null);
    const dal = inizioPeriodo(periodo);
    const [andamento, pubblicati] = await Promise.all([
      supabase.rpc('agenzia_andamento', { p_giorni: periodo }),
      supabase
        .from('manifesti')
        .select('id', { count: 'exact', head: true })
        .eq('agenzia_id', agenzia.id)
        .gte('pubblicato_il', dal),
    ]);
    const riga = Array.isArray(andamento.data) ? andamento.data[0] : andamento.data;
    if (andamento.error || pubblicati.error) {
      setErrore('Non riesco a caricare i numeri. Riprova tra poco.');
    }
    setNumeri({
      pubblicati: pubblicati.count ?? 0,
      cordogli: Number(riga?.pensieri_periodo ?? 0),
      omaggi: Number(riga?.omaggi_periodo ?? 0),
      visite: Number(riga?.aperture_periodo ?? 0),
    });
  }, [periodo, agenzia.id]);

  useEffect(() => {
    void carica();
  }, [carica, versione]);

  useEffect(() => {
    let annullato = false;
    void (async () => {
      const [m, s] = await Promise.all([
        supabase
          .from('manifesti')
          .select('id, nome_defunto, comune, foto_url, pubblicato, archiviato_il, created_at')
          .eq('agenzia_id', agenzia.id)
          .order('created_at', { ascending: false })
          .limit(6),
        supabase.rpc('agenzia_statistiche_manifesti'),
      ]);
      if (annullato) return;
      setRecenti(m.error ? [] : ((m.data ?? []) as RigaManifestoRecente[]));
      if (Array.isArray(s.data)) {
        setCordogliPerManifesto(
          Object.fromEntries((s.data as { manifesto_id: string; pensieri: number }[]).map((r) => [r.manifesto_id, Number(r.pensieri)])),
        );
      }
    })();
    return () => {
      annullato = true;
    };
  }, [agenzia.id, versione]);

  const azioni = [
    { id: 'nuovo', testo: 'Nuovo manifesto', nota: 'Compila i campi a mano', icona: <FilePlus2 size={22} />, fai: () => onNuovoManifesto(false) },
    { id: 'ocr', testo: 'Crea da epigrafe', nota: 'Foto del manifesto, lettura OCR in bozza', icona: <ScanText size={22} />, fai: () => onNuovoManifesto(true) },
    {
      id: 'modera',
      testo: 'Modera cordogli',
      nota: pensieriInAttesa > 0 ? `${pensieriInAttesa} in attesa` : 'Nessuno in attesa',
      icona: <HeartHandshake size={22} />,
      fai: () => onNaviga('cordogli'),
      badge: pensieriInAttesa,
    },
    { id: 'qr', testo: 'Generatore QR code', nota: 'PNG o SVG per la stampa', icona: <QrCode size={22} />, fai: onApriQr },
  ];

  return (
    <div>
      <TitoloPagina
        titolo={agenzia.nome}
        sottotitolo="Il riepilogo della tua attività su Vicini."
        azioni={
          <>
            <SelettorePeriodo valore={periodo} onCambia={setPeriodo} />
            <button
              onClick={() => void carica()}
              aria-label="Aggiorna i numeri"
              className="grid h-[44px] w-[44px] place-items-center rounded-lg border border-line bg-card text-ink-soft hover:border-bronze-500"
            >
              <RefreshCw size={16} />
            </button>
          </>
        }
      />

      {errore && <p className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-[13px] text-red-700" role="alert">{errore}</p>}

      <section aria-label="Numeri del periodo" className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi testId="kpi-pubblicati" icona={<ScrollText size={15} />} titolo="Manifesti pubblicati" valore={numeri?.pubblicati ?? null} />
        <Kpi testId="kpi-cordogli" icona={<HeartHandshake size={15} />} titolo="Cordogli ricevuti" valore={numeri?.cordogli ?? null} />
        <Kpi testId="kpi-omaggi" icona={<Flower2 size={15} />} titolo="Omaggi ricevuti" valore={numeri?.omaggi ?? null} nota="Lumini e fiori virtuali" />
        <Kpi testId="kpi-visite" icona={<Eye size={15} />} titolo="Visite ai manifesti" valore={numeri?.visite ?? null} nota="Una per persona ogni 30 minuti" />
      </section>

      <section aria-label="Azioni rapide" className="mb-8">
        <h2 className="mb-3 text-[12px] font-bold uppercase tracking-[0.16em] text-ink-faint">Azioni rapide</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {azioni.map((a) => (
            <button
              key={a.id}
              onClick={a.fai}
              className="group relative flex min-h-[120px] flex-col items-start gap-2 rounded-xl border border-line bg-card p-4 text-left transition hover:-translate-y-0.5 hover:border-bronze-500 hover:shadow-md"
            >
              <span className="grid h-10 w-10 place-items-center rounded-lg bg-night-800 text-bronze-300">{a.icona}</span>
              <span className="text-[14.5px] font-semibold text-ink">{a.testo}</span>
              <span className="text-[12px] text-ink-faint">{a.nota}</span>
              {!!a.badge && a.badge > 0 && (
                <span className="absolute right-3 top-3 min-w-[22px] rounded-full bg-red-600 px-1.5 py-0.5 text-center text-[11px] font-bold text-white" aria-label={`${a.badge} cordogli in attesa`}>
                  {a.badge > 99 ? '99+' : a.badge}
                </span>
              )}
            </button>
          ))}
        </div>
      </section>

      <section aria-label="Ultimi manifesti inseriti">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[12px] font-bold uppercase tracking-[0.16em] text-ink-faint">Ultimi manifesti inseriti</h2>
          <button onClick={() => onNaviga('manifesti')} className="text-[13px] font-semibold text-bronze-700 hover:underline">
            Vedi tutti
          </button>
        </div>
        {recenti === null ? (
          <div className="h-32 animate-pulse rounded-xl border border-line bg-card" />
        ) : recenti.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line bg-card p-6 text-center text-[13.5px] text-ink-soft">
            Non hai ancora inserito manifesti.{' '}
            <button onClick={() => onNuovoManifesto(false)} className="font-semibold text-bronze-700 underline">
              Crea il primo
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-line-soft overflow-hidden rounded-xl border border-line bg-card">
            {recenti.map((m) => {
              const stato = STATO_MANIFESTO[statoManifesto(m)];
              const leggibile = m.pubblicato || !!m.archiviato_il;
              return (
                <li key={m.id} className="flex flex-wrap items-center gap-3 p-3 sm:flex-nowrap sm:p-4" data-testid="manifesto-recente">
                  {m.foto_url ? (
                    <img src={m.foto_url} alt="" className="h-14 w-11 shrink-0 rounded object-cover" loading="lazy" />
                  ) : (
                    <span className="grid h-14 w-11 shrink-0 place-items-center rounded bg-paper-deep font-display text-lg text-ink-faint">
                      {m.nome_defunto.charAt(0)}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14.5px] font-semibold text-ink">{m.nome_defunto}</p>
                    <p className="text-[12px] text-ink-faint">
                      {m.comune} · inserito {dataOra(m.created_at)}
                    </p>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${stato.classe}`}>{stato.testo}</span>
                  <span className="flex items-center gap-1 text-[12px] text-ink-soft" title="Cordogli">
                    <HeartHandshake size={14} /> {cordogliPerManifesto[m.id] ?? 0}
                  </span>
                  <div className="flex gap-1">
                    <button
                      onClick={() => onModifica(m.id)}
                      aria-label={`Modifica ${m.nome_defunto}`}
                      className="grid h-10 w-10 place-items-center rounded-md border border-line text-ink-soft hover:border-bronze-500"
                    >
                      <Pencil size={15} />
                    </button>
                    {leggibile ? (
                      <a
                        href={`/manifesto/${m.id}`}
                        target="_blank"
                        rel="noopener"
                        aria-label={`Vista pubblica di ${m.nome_defunto}`}
                        className="grid h-10 w-10 place-items-center rounded-md border border-line text-ink-soft hover:border-bronze-500"
                      >
                        <ExternalLink size={15} />
                      </a>
                    ) : (
                      <span className="grid h-10 w-10 place-items-center rounded-md border border-line-soft text-line" title="Non ancora pubblico">
                        <ExternalLink size={15} />
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
