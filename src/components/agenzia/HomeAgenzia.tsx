import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CalendarHeart, CheckCircle2, Church, Circle, Eye, ExternalLink, FilePlus2, FileText, Flower2, HeartHandshake, Pencil, QrCode, RefreshCw, ScanText, ScrollText, X,
} from 'lucide-react';
import { supabase, type Agenzia } from '../../lib/supabase';
import { Kpi, SelettorePeriodo, STATO_MANIFESTO, TitoloPagina, dataOra, inizioPeriodo, statoManifesto, type Periodo } from '../gestionale/ui';
import { agendaAgenzia, passiAvvio, traGiorni, variazione, type RigaElenco, type Variazione } from '../../lib/cruscottoAgenzia';

export interface RigaManifestoRecente extends RigaElenco {
  comune: string;
  foto_url: string | null;
  archiviato_il: string | null;
}

interface Numeri {
  pubblicati: number;
  cordogli: number;
  omaggi: number;
  visite: number;
}

type Confronti = Partial<Record<keyof Numeri, Variazione | null>>;

const COLONNE_HOME = 'id, nome_defunto, comune, foto_url, pubblicato, archiviato_il, created_at, funerale_data, funerale_ora, tipo_avviso, data_morte';
const CHIAVE_GUIDA_CHIUSA = 'vicini_guida_avvio_chiusa';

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
  const navigate = useNavigate();
  const [numeri, setNumeri] = useState<Numeri | null>(null);
  const [confronti, setConfronti] = useState<Confronti>({});
  const [errore, setErrore] = useState<string | null>(null);
  const [tutti, setTutti] = useState<RigaManifestoRecente[] | null>(null);
  const [guidaChiusa, setGuidaChiusa] = useState(() => {
    try {
      return localStorage.getItem(CHIAVE_GUIDA_CHIUSA) === agenzia.id;
    } catch {
      return false;
    }
  });
  const [cordogliPerManifesto, setCordogliPerManifesto] = useState<Record<string, number>>({});

  const carica = useCallback(async () => {
    setNumeri(null);
    setConfronti({});
    setErrore(null);
    const dal = inizioPeriodo(periodo);
    const conta = (da: string) =>
      supabase.from('manifesti').select('id', { count: 'exact', head: true }).eq('agenzia_id', agenzia.id).gte('pubblicato_il', da);
    // Il periodo precedente si ricava dagli ultimi 2N giorni meno gli ultimi N: nessuna funzione nuova nel database.
    const [andamento, pubblicati, andamento2, pubblicati2] = await Promise.all([
      supabase.rpc('agenzia_andamento', { p_giorni: periodo }),
      conta(dal),
      supabase.rpc('agenzia_andamento', { p_giorni: periodo * 2 }),
      conta(inizioPeriodo(periodo * 2)),
    ]);
    const riga = Array.isArray(andamento.data) ? andamento.data[0] : andamento.data;
    if (andamento.error || pubblicati.error) {
      setErrore('Non riesco a caricare i numeri. Riprova tra poco.');
    }
    const n: Numeri = {
      pubblicati: pubblicati.count ?? 0,
      cordogli: Number(riga?.pensieri_periodo ?? 0),
      omaggi: Number(riga?.omaggi_periodo ?? 0),
      visite: Number(riga?.aperture_periodo ?? 0),
    };
    setNumeri(n);
    const riga2 = andamento2.error ? null : Array.isArray(andamento2.data) ? andamento2.data[0] : andamento2.data;
    const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
    setConfronti({
      pubblicati: pubblicati2.error || pubblicati2.count === null ? null : variazione(n.pubblicati, pubblicati2.count),
      cordogli: riga2 ? variazione(n.cordogli, num(riga2.pensieri_periodo)) : null,
      omaggi: riga2 ? variazione(n.omaggi, num(riga2.omaggi_periodo)) : null,
      visite: riga2 ? variazione(n.visite, num(riga2.aperture_periodo)) : null,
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
          .select(COLONNE_HOME)
          .eq('agenzia_id', agenzia.id)
          .order('created_at', { ascending: false })
          .limit(500),
        supabase.rpc('agenzia_statistiche_manifesti'),
      ]);
      if (annullato) return;
      setTutti(m.error ? [] : ((m.data ?? []) as unknown as RigaManifestoRecente[]));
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

  const recenti = tutti === null ? null : tutti.slice(0, 6);
  const agenda = useMemo(() => (tutti ? agendaAgenzia(tutti) : null), [tutti]);
  const passi = useMemo(
    () =>
      tutti
        ? passiAvvio({
            logo_url: agenzia.logo_url,
            telefono: agenzia.telefono,
            descrizione: agenzia.descrizione,
            scheda_pubblica: agenzia.scheda_pubblica,
            manifesti: tutti.length,
            pubblicati: tutti.filter((r) => r.pubblicato || r.archiviato_il).length,
          })
        : [],
    [tutti, agenzia],
  );
  const passiFatti = passi.filter((p) => p.fatto).length;
  const mostraGuida = !guidaChiusa && passi.length > 0 && passiFatti < passi.length;
  const chiudiGuida = () => {
    setGuidaChiusa(true);
    try {
      localStorage.setItem(CHIAVE_GUIDA_CHIUSA, agenzia.id);
    } catch {
      /* navigazione privata */
    }
  };
  const vaiPasso = (sezione: string) => (sezione === 'nuovo' ? onNuovoManifesto(false) : onNaviga(sezione));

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

      {mostraGuida && (
        <section aria-label="Primi passi" className="mb-8 rounded-xl border border-bronze-300 bg-bronze-50/60 p-4 sm:p-5" data-testid="guida-avvio">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-xl font-semibold text-ink">Per partire bene</h2>
              <p className="text-[13px] text-ink-soft">
                {passiFatti} di {passi.length} passi fatti. Le famiglie vedono la tua impresa su ogni manifesto.
              </p>
            </div>
            <button onClick={chiudiGuida} aria-label="Nascondi la guida" className="grid h-10 w-10 shrink-0 place-items-center rounded-md text-ink-soft hover:bg-paper-deep">
              <X size={16} />
            </button>
          </div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-paper-deep" aria-hidden="true">
            <div className="h-full rounded-full bg-bronze-500" style={{ width: `${Math.round((passiFatti / passi.length) * 100)}%` }} />
          </div>
          <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
            {passi.map((p) => (
              <li key={p.id}>
                <button
                  onClick={() => vaiPasso(p.sezione)}
                  disabled={p.fatto}
                  className={`flex min-h-[44px] w-full items-center gap-2 rounded-md px-2 text-left text-[13.5px] ${
                    p.fatto ? 'text-ink-faint line-through' : 'text-ink hover:bg-card'
                  }`}
                >
                  {p.fatto ? <CheckCircle2 size={16} className="shrink-0 text-emerald-600" aria-label="Fatto" /> : <Circle size={16} className="shrink-0 text-bronze-600" aria-label="Da fare" />}
                  {p.testo}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Numeri del periodo" className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi testId="kpi-pubblicati" icona={<ScrollText size={15} />} titolo="Manifesti pubblicati" valore={numeri?.pubblicati ?? null} confronto={confronti.pubblicati} />
        <Kpi testId="kpi-cordogli" icona={<HeartHandshake size={15} />} titolo="Cordogli ricevuti" valore={numeri?.cordogli ?? null} confronto={confronti.cordogli} />
        <Kpi testId="kpi-omaggi" icona={<Flower2 size={15} />} titolo="Omaggi ricevuti" valore={numeri?.omaggi ?? null} confronto={confronti.omaggi} nota="Lumini e fiori virtuali" />
        <Kpi testId="kpi-visite" icona={<Eye size={15} />} titolo="Visite ai manifesti" valore={numeri?.visite ?? null} confronto={confronti.visite} nota="Una per persona ogni 30 minuti" />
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

      <section aria-label="Da fare" className="mb-8" data-testid="agenda">
        <h2 className="mb-3 text-[12px] font-bold uppercase tracking-[0.16em] text-ink-faint">Da fare</h2>
        {agenda === null ? (
          <div className="h-24 animate-pulse rounded-xl border border-line bg-card" />
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            <SchedaAgenda
              titolo="Cerimonie di oggi e domani"
              icona={<Church size={16} />}
              vuoto="Nessuna cerimonia oggi o domani."
              righe={[
                ...agenda.funeraliOggi.map((m) => ({ m, nota: `Oggi${m.funerale_ora ? ` ore ${m.funerale_ora}` : ''}` })),
                ...agenda.funeraliDomani.map((m) => ({ m, nota: `Domani${m.funerale_ora ? ` ore ${m.funerale_ora}` : ''}` })),
              ].map(({ m, nota }) => ({ id: m.id, titolo: m.nome_defunto, nota: `${nota} · ${m.comune}`, azione: () => onModifica(m.id) }))}
              testId="agenda-cerimonie"
            />
            <SchedaAgenda
              titolo="Bozze da pubblicare"
              icona={<FileText size={16} />}
              vuoto="Nessuna bozza in sospeso."
              righe={agenda.bozze.slice(0, 4).map((m) => ({ id: m.id, titolo: m.nome_defunto, nota: `Bozza dal ${dataOra(m.created_at)}`, azione: () => onModifica(m.id) }))}
              extra={agenda.bozze.length > 4 ? { testo: `Vedi tutte le ${agenda.bozze.length} bozze`, azione: () => navigate('/dashboard-agenzia/manifesti?stato=bozza') } : undefined}
              testId="agenda-bozze"
            />
            <SchedaAgenda
              titolo="Cordogli da approvare"
              icona={<HeartHandshake size={16} />}
              vuoto="Nessun cordoglio in attesa."
              righe={pensieriInAttesa > 0 ? [{ id: 'cordogli', titolo: pensieriInAttesa === 1 ? '1 cordoglio in attesa' : `${pensieriInAttesa} cordogli in attesa`, nota: 'Le famiglie li vedono solo dopo la tua approvazione', azione: () => onNaviga('cordogli') }] : []}
              testId="agenda-cordogli"
            />
            <SchedaAgenda
              titolo="Anniversari della settimana"
              icona={<CalendarHeart size={16} />}
              vuoto="Nessun anniversario nei prossimi 7 giorni."
              righe={agenda.anniversari.slice(0, 4).map((a) => ({
                id: a.riga.id,
                titolo: a.riga.nome_defunto,
                nota: `${a.anni === 1 ? 'Primo anniversario' : `${a.anni}° anniversario`} ${traGiorni(a.giorni)}`,
                azione: () => onNaviga('anniversari'),
              }))}
              testId="agenda-anniversari"
            />
          </div>
        )}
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

function SchedaAgenda({
  titolo, icona, vuoto, righe, extra, testId,
}: {
  titolo: string;
  icona: React.ReactNode;
  vuoto: string;
  righe: { id: string; titolo: string; nota: string; azione: () => void }[];
  extra?: { testo: string; azione: () => void };
  testId: string;
}) {
  return (
    <div className="rounded-xl border border-line bg-card" data-testid={testId}>
      <p className="flex items-center gap-2 border-b border-line-soft px-4 py-2.5 text-[13px] font-semibold text-ink">
        <span className="text-bronze-600">{icona}</span> {titolo}
        {righe.length > 0 && <span className="ml-auto rounded-full bg-paper-deep px-2 text-[11px] font-bold text-ink-soft">{righe.length}</span>}
      </p>
      {righe.length === 0 ? (
        <p className="px-4 py-4 text-[13px] text-ink-faint">{vuoto}</p>
      ) : (
        <ul className="divide-y divide-line-soft">
          {righe.map((r) => (
            <li key={r.id}>
              <button onClick={r.azione} className="block min-h-[44px] w-full px-4 py-2 text-left hover:bg-paper-deep">
                <span className="block break-words text-[13.5px] font-semibold text-ink">{r.titolo}</span>
                <span className="block text-[12px] text-ink-faint">{r.nota}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {extra && (
        <button onClick={extra.azione} className="block min-h-[40px] w-full border-t border-line-soft px-4 text-left text-[12.5px] font-semibold text-bronze-700 hover:underline">
          {extra.testo}
        </button>
      )}
    </div>
  );
}
