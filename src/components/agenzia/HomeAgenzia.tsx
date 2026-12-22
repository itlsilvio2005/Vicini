import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { IconaCandela, IconaScansione } from '../icone';
import {
  CalendarHeart, CheckCircle2, ChevronDown, Church, Circle, Plus, Eye, ExternalLink, FilePlus2, FileText, Heart, HeartHandshake, Pencil, QrCode, RefreshCw, X,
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
  const [passiAperti, setPassiAperti] = useState(false);
  const [cordogliPerManifesto, setCordogliPerManifesto] = useState<Record<string, number>>({});

  // Solo l'ultima richiesta conta: cambiando periodo in fretta una risposta lenta non copre quella nuova.
  const richiesta = useRef(0);
  const carica = useCallback(async () => {
    const questa = ++richiesta.current;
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
    if (questa !== richiesta.current) return;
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
    { id: 'ocr', testo: 'Crea da epigrafe', nota: 'Foto del manifesto, lettura OCR in bozza', icona: <IconaScansione size={22} />, fai: () => onNuovoManifesto(true) },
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
        kicker="Dashboard agenzia"
        titolo={agenzia.nome}
        sottotitolo="Il riepilogo della tua attività su Vicini"
        azioni={
          <>
            <SelettorePeriodo valore={periodo} onCambia={setPeriodo} />
            <button
              onClick={() => void carica()}
              aria-label="Aggiorna i numeri"
              className="grid h-[46px] w-[46px] shrink-0 place-items-center rounded-lg border border-line bg-white text-ink-soft hover:border-bronze-500"
            >
              <RefreshCw size={18} />
            </button>
            {/* Su telefono «Nuovo manifesto» è nelle azioni principali subito sotto. */}
            <button
              onClick={() => onNuovoManifesto(false)}
              className="hidden min-h-[44px] items-center gap-2 rounded-lg bg-night-800 px-4 text-[13.5px] font-semibold text-paper hover:bg-night-700 lg:inline-flex"
            >
              <Plus size={16} aria-hidden /> Nuovo manifesto
            </button>
          </>
        }
      />

      {errore && <p className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-[13px] text-red-700" role="alert">{errore}</p>}

      {mostraGuida && (
        <section aria-label="Primi passi" className="mb-5 rounded-xl border border-bronze-300/70 bg-bronze-200/25 px-4 py-3.5" data-testid="guida-avvio">
          <button
            onClick={() => setPassiAperti((v) => !v)}
            aria-expanded={passiAperti}
            aria-controls="passi-avvio"
            className="flex w-full items-center justify-between gap-3 text-left"
          >
            <h2 className="text-[15px] font-medium text-ink">
              Per partire bene <span className="font-normal text-ink-soft">· {passiFatti}/{passi.length}</span>
              <span className="sr-only">{passiAperti ? ', nascondi passi' : ', mostra passi'}</span>
            </h2>
            <ChevronDown size={18} className={`shrink-0 text-ink-soft transition-transform ${passiAperti ? 'rotate-180' : ''}`} aria-hidden />
          </button>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-paper-deep" aria-hidden="true">
            <div className="h-full rounded-full bg-bronze-500" style={{ width: `${Math.round((passiFatti / passi.length) * 100)}%` }} />
          </div>
          <div id="passi-avvio" hidden={!passiAperti} className="mt-3 border-t border-bronze-200 pt-2">
            <ul className="grid gap-1 sm:grid-cols-2">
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
            <button onClick={chiudiGuida} className="mt-1 inline-flex min-h-[40px] items-center gap-1.5 rounded-md px-2 text-[13px] text-ink-soft hover:bg-card">
              <X size={14} aria-hidden /> Nascondi la guida
            </button>
          </div>
        </section>
      )}

      <div className="flex flex-col">
      <section aria-label="Numeri del periodo" className="order-2 mb-8 grid grid-cols-2 gap-3.5 lg:order-1 lg:grid-cols-4">
        <Kpi testId="kpi-pubblicati" icona={<FileText />} titolo="Manifesti pubblicati" valore={numeri?.pubblicati ?? null} confronto={confronti.pubblicati} />
        <Kpi testId="kpi-cordogli" icona={<Heart />} titolo="Cordogli ricevuti" valore={numeri?.cordogli ?? null} confronto={confronti.cordogli} />
        <Kpi testId="kpi-omaggi" icona={<IconaCandela />} titolo="Omaggi ricevuti" valore={numeri?.omaggi ?? null} confronto={confronti.omaggi} nota="Lumini e fiori" />
        <Kpi testId="kpi-visite" icona={<Eye />} titolo="Visite ai manifesti" valore={numeri?.visite ?? null} confronto={confronti.visite} nota="Una per persona ogni 30 minuti" />
      </section>

      {/* Su telefono, come nel mockup: due pulsanti principali; gli altri comandi stanno sotto «Da fare». */}
      <div className="order-1 mb-5 grid grid-cols-2 gap-3 lg:hidden">
        <button
          onClick={() => onNuovoManifesto(false)}
          className="flex min-h-[48px] items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-night-800 px-2 text-[14px] min-[360px]:text-[15px] font-medium text-white hover:bg-night-700"
        >
          <Plus size={18} aria-hidden /> Nuovo manifesto
        </button>
        <button
          onClick={() => onNuovoManifesto(true)}
          className="flex min-h-[48px] items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-bronze-500 bg-white px-2 text-[14px] min-[360px]:text-[15px] font-medium text-ink hover:bg-bronze-200/30"
        >
          <IconaScansione size={18} className="text-bronze-600" aria-hidden /> Da epigrafe
        </button>
      </div>

      <section aria-label="Azioni rapide" className="order-4 mb-6 hidden lg:order-2 lg:mb-8 lg:block">
        <h2 className="mb-3 hidden text-[12px] font-bold uppercase tracking-[0.16em] text-ink-faint lg:block">Azioni rapide</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {azioni.map((a) => {
            const primaria = a.id === 'nuovo' || a.id === 'ocr';
            return (
              <button
                key={a.id}
                onClick={a.fai}
                className={`group relative flex flex-col items-start rounded-xl border text-left transition hover:-translate-y-0.5 hover:shadow-md ${
                  primaria
                    ? 'min-h-[104px] gap-2 border-night-800 bg-night-800 p-4 text-paper hover:bg-night-700 lg:min-h-[120px]'
                    : 'min-h-[64px] flex-row items-center gap-3 border-line bg-card px-3 py-2.5 hover:border-bronze-500 lg:min-h-[120px] lg:flex-col lg:items-start lg:gap-2 lg:p-4'
                }`}
              >
                <span className={`grid shrink-0 place-items-center rounded-lg ${primaria ? 'h-10 w-10 bg-night-700 text-bronze-300' : 'h-9 w-9 bg-paper-deep text-bronze-700 lg:h-10 lg:w-10'}`}>{a.icona}</span>
                <span className="min-w-0">
                  <span className={`block font-semibold ${primaria ? 'text-[15px] text-paper' : 'text-[13.5px] text-ink lg:text-[14.5px]'}`}>{a.testo}</span>
                  <span className={`block text-[12px] ${primaria ? 'text-mist' : 'hidden text-ink-faint lg:block'}`}>{a.nota}</span>
                </span>
                {!!a.badge && a.badge > 0 && (
                  <span className="absolute right-2 top-2 min-w-[22px] rounded-full bg-red-600 px-1.5 py-0.5 text-center text-[11px] font-bold text-white" aria-label={`${a.badge} cordogli in attesa`}>
                    {a.badge > 99 ? '99+' : a.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>
      </div>

      <section aria-label="Da fare" className="mb-8" data-testid="agenda">
        <h2 className="mb-3 hidden text-[12px] font-bold uppercase tracking-[0.16em] text-ink-faint lg:block">Da fare</h2>
        {agenda === null ? (
          <div className="h-24 animate-pulse rounded-xl border border-line bg-card" />
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            <SchedaAgenda
              titolo="Cerimonie di oggi e domani"
              kicker="Da fare"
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

      {/* Su telefono gli altri comandi rapidi, sotto l'agenda */}
      {/* Una colonna sotto i 480px: in mezza larghezza «Generatore QR code» andava a capo. */}
      <div className="mb-8 grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 lg:hidden">
        {azioni.filter((a) => a.id === 'modera' || a.id === 'qr').map((a) => (
          <button
            key={a.id}
            onClick={a.fai}
            className="relative flex min-h-[60px] items-center gap-3 rounded-xl border border-line-soft bg-white px-3 py-2.5 text-left hover:border-bronze-500"
          >
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-paper-deep text-bronze-700 [&>svg]:h-5 [&>svg]:w-5">{a.icona}</span>
            <span className="min-w-0">
              <span className="block whitespace-nowrap text-[14px] font-medium text-ink">{a.testo}</span>
              <span className="block truncate text-[12px] text-ink-faint">{a.nota}</span>
            </span>
            {!!a.badge && a.badge > 0 && (
              <span className="absolute right-2 top-2 min-w-[22px] rounded-full bg-red-600 px-1.5 py-0.5 text-center text-[11px] font-bold text-white" aria-label={`${a.badge} cordogli in attesa`}>
                {a.badge > 99 ? '99+' : a.badge}
              </span>
            )}
          </button>
        ))}
      </div>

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
                  {/* Su telefono nome e data prendono tutta la riga; stato e pulsanti vanno sotto,
                      allineati al testo (prima il nome si riduceva a «Per…»). */}
                  <div className="min-w-0 flex-1 basis-[calc(100%-3.5rem)] sm:basis-auto">
                    <p className="truncate text-[14.5px] font-semibold text-ink">{m.nome_defunto}</p>
                    <p className="text-[12px] text-ink-faint">
                      {m.comune} · inserito {dataOra(m.created_at)}
                    </p>
                  </div>
                  <span className={`ml-14 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold sm:ml-0 ${stato.classe}`}>{stato.testo}</span>
                  <span className="flex items-center gap-1 text-[12px] text-ink-soft" title="Cordogli">
                    <Heart size={14} /> {cordogliPerManifesto[m.id] ?? 0}
                  </span>
                  <div className="ml-auto flex gap-1 sm:ml-0">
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
  titolo, icona, vuoto, righe, extra, testId, kicker,
}: {
  titolo: string;
  /** Etichetta sopra il titolo, solo su telefono (sul desktop c'è il titolo della sezione). */
  kicker?: string;
  icona: React.ReactNode;
  vuoto: string;
  righe: { id: string; titolo: string; nota: string; azione: () => void }[];
  extra?: { testo: string; azione: () => void };
  testId: string;
}) {
  return (
    <div className="rounded-xl border border-line-soft bg-white shadow-[0_1px_2px_rgba(16,29,51,0.04)]" data-testid={testId}>
      <div className="px-4 pb-2 pt-3.5">
        {kicker && <p className="mb-1.5 text-[12px] font-medium uppercase tracking-[0.08em] text-ink-soft lg:hidden">{kicker}</p>}
        <p className="flex items-center gap-2 text-[16px] font-semibold text-ink">
          <span className="hidden text-bronze-600 lg:inline">{icona}</span> {titolo}
          {righe.length > 0 && <span className="ml-auto rounded-full bg-paper-deep px-2 text-[11px] font-bold text-ink-soft">{righe.length}</span>}
        </p>
      </div>
      {righe.length === 0 ? (
        <p className="px-4 py-4 text-[13px] text-ink-faint">{vuoto}</p>
      ) : (
        <ul className="divide-y divide-line-soft">
          {righe.map((r) => (
            <li key={r.id}>
              <button onClick={r.azione} className="block min-h-[44px] w-full px-4 py-2 text-left hover:bg-paper-deep">
                <span className="block break-words text-[15px] text-ink">{r.titolo}</span>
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
