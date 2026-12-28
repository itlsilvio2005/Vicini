import { memo, Suspense, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { lazyPagina } from "./lib/lazyPagina";
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import {
  HeartHandshake,
  Clock,
  Heart,
  Link as IconaLink,
  Church,
  MoonStar,
  Landmark,
  MapPin,
  QrCode,
  ChevronDown,
  Send,
  CheckCircle2,
  Phone,
  Mail,
  BellRing,
  Flame,
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  CalendarPlus,
  Loader2,
  ShieldCheck,
  Share2,
  Building2,
  Archive,
  Video,
  Search,
  X,
} from "lucide-react";
import {
  COMUNI,
  urlPubblico,
  type Comune,
  type Manifesto,
} from "./data";
import { origineDaUrl, registraVisita } from "./lib/visite";
import { Badge, Field, inputCls, Modal, ModalHeader, Monogram, QrVisual, Reveal, SectionHeading, SFONDO_MAST, useToast } from "./lib";
import { GRUPPO_PENSIERI_ABILITATO } from "./lib/flags";
import { IconaLapide } from "./components/icone";
import { isSupabaseConfigured, supabase } from "./lib/supabase";
import { caricaManifesto, eUuid, infoAgenzia, ricaricaManifesti, useManifesti } from "./lib/manifesti";
import { haCameraArdente, haCommiato } from "./lib/tappeManifesto";
import { hrefTelefono } from "./lib/profiloAgenzia";
import { cerimoniaSvolta } from "./lib/dataFunerale";
import { nomeServizioDiretta } from "./lib/funerali";
import { linkMaps } from "./lib/editorManifesto";
import { linkCalendario } from "./lib/calendario";
import { CampoTrappola, bersaglioBot } from "./components/CampoTrappola";
import { OmaggiVirtuali } from "./components/OmaggiVirtuali";
import { AvvisoTestuale, EpigrafeOriginale } from "./components/TestoManifesto";
import { dataInLettere } from "./lib/dataFunerale";
import { AvvisiComune } from "./components/AvvisiComune";
import { usePensieriDi, useUltimoPensiero } from "./lib/pensieri";
import { filtroDatabase, nomeCorrisponde, paroleRicerca } from "./lib/ricercaNome";
import { archiviatoLeggibile } from "./lib/profiloAgenzia";
import { inBacheca, oggiRoma } from "./lib/dataFunerale";
import { LogoImpresa } from "./components/LogoImpresa";

// Gruppo Pensieri: caricato solo se il flag è attivo (spento per il pilota).
const GruppoChatPensieri = GRUPPO_PENSIERI_ABILITATO
  ? lazyPagina(() => import("./components/GruppoChatPensieri"), (m) => m.GruppoChatPensieri)
  : null;

const MESSAGGIO_PENSIERO_INVIATO =
  "Il tuo pensiero di cordoglio è stato inviato e sarà visibile dopo la verifica dell'agenzia.";

/* ---------------- helpers ---------------- */

function waLink(m: Manifesto) {
  const text =
    `Manifesto funebre — ${m.nome} (${m.comune}).\n` +
    `Funerale: ${m.funerale.giorno}, ore ${m.funerale.ora} — ${m.funerale.luogo}.\n` +
    `Per lasciare un pensiero: ${urlPubblico()}/manifesto/${m.id}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

function urlManifesto(m: Manifesto) {
  return `${urlPubblico()}/manifesto/${m.id}`;
}

/** Condivisione nativa (menu del telefono) o, in alternativa, copia del link negli appunti. */
function CopiaLinkBtn({ m, className = "", etichetta }: { m: Manifesto; className?: string; etichetta?: string }) {
  const toast = useToast();
  const condividi = async () => {
    const url = urlManifesto(m);
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ title: `Manifesto funebre — ${m.nome}`, text: `Manifesto funebre di ${m.nome} (${m.comune}).`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast("Link copiato. Ora puoi incollarlo dove vuoi.", "info");
    } catch (e) {
      // L'utente può chiudere il menu di condivisione: non è un errore da mostrare.
      if ((e as DOMException)?.name === "AbortError") return;
      toast("Non sono riuscito a copiare il link. Selezionalo dalla pagina e copialo a mano.");
    }
  };
  return (
    <button
      onClick={condividi}
      aria-label={etichetta ? undefined : "Condividi o copia il link del manifesto"}
      title="Condividi o copia il link"
      className={className}
    >
      <IconaLink size={etichetta ? 14 : 16} aria-hidden={etichetta ? true : undefined} />
      {etichetta}
    </button>
  );
}

function initialsOf(nome: string) {
  return nome
    .replace(/ved\.|in |don |dott\.|sig\./gi, "")
    .split(/\s+/)
    .filter((w) => w.length > 1 && /^[A-ZÀ-Ú]/i.test(w))
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

const slug = (c: string) => c.toLowerCase();

/* ---------------- Candela ---------------- */

function Candle({ className = "h-36 sm:h-44" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 200" className={`w-auto overflow-visible ${className}`} aria-hidden="true">
      <defs>
        {/* luce calda attorno alla fiamma */}
        <radialGradient id="cv-alone" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffd98a" stopOpacity="0.7" />
          <stop offset="30%" stopColor="#f2b75b" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#f2b75b" stopOpacity="0" />
        </radialGradient>
        {/* fiamma: cuore chiaro in basso, bordo ambra */}
        <radialGradient id="cv-fiamma" cx="50%" cy="78%" r="70%" fx="50%" fy="82%">
          <stop offset="0%" stopColor="#fffdf2" />
          <stop offset="28%" stopColor="#fff1c4" />
          <stop offset="62%" stopColor="#ffc35c" />
          <stop offset="100%" stopColor="#e8822f" stopOpacity="0.85" />
        </radialGradient>
        <linearGradient id="cv-base-fiamma" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#7aa2ff" stopOpacity="0" />
          <stop offset="100%" stopColor="#5b86f0" stopOpacity="0.75" />
        </linearGradient>
        {/* cera avorio, illuminata da sinistra */}
        <linearGradient id="cv-cera" x1="0" x2="1">
          <stop offset="0%" stopColor="#e2d3b4" />
          <stop offset="30%" stopColor="#fffaf0" />
          <stop offset="55%" stopColor="#f3e7cf" />
          <stop offset="100%" stopColor="#b9a47d" />
        </linearGradient>
        <linearGradient id="cv-riflesso" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffcf7a" stopOpacity="0.45" />
          <stop offset="45%" stopColor="#ffcf7a" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="cv-pozza" cx="50%" cy="40%" r="60%">
          <stop offset="0%" stopColor="#fff6dc" />
          <stop offset="100%" stopColor="#e6d2a6" />
        </radialGradient>
        <linearGradient id="cv-ottone" x1="0" x2="1">
          <stop offset="0%" stopColor="#7a5a26" />
          <stop offset="35%" stopColor="#e3c88f" />
          <stop offset="60%" stopColor="#b08a45" />
          <stop offset="100%" stopColor="#5e4419" />
        </linearGradient>
      </defs>

      <circle cx="60" cy="44" r="54" fill="url(#cv-alone)" className="candela-alone" />

      {/* stoppino */}
      <path d="M60 70c0-3 .4-5.5 1.4-7.6" stroke="#2a1d10" strokeWidth="1.7" strokeLinecap="round" fill="none" />
      <circle cx="61.4" cy="62.4" r="1.1" fill="#ff8a3d" />

      <g className="candela-fiamma">
        <path d="M60.6 16c5.6 11 11.4 19.5 11.4 31.5C72 56.3 66.8 63 60.6 63S49.2 56.3 49.2 47.5C49.2 35.5 55 27 60.6 16Z" fill="url(#cv-fiamma)" />
        <ellipse cx="60.6" cy="59.5" rx="3.6" ry="3.8" fill="url(#cv-base-fiamma)" opacity="0.7" />
        <ellipse cx="60.6" cy="49" rx="3.2" ry="7.5" fill="#fffef8" opacity="0.85" className="candela-cuore" />
      </g>

      {/* corpo della candela */}
      <path d="M40 76h40v100a3 3 0 0 1-3 3H43a3 3 0 0 1-3-3V76Z" fill="url(#cv-cera)" />
      <path d="M40 76h40v100a3 3 0 0 1-3 3H43a3 3 0 0 1-3-3V76Z" fill="url(#cv-riflesso)" />
      {/* bordo superiore con cera colata */}
      <path
        d="M40 76c0-3.2 9-5.6 20-5.6s20 2.4 20 5.6v4c-1.2 0-1.6 1.4-1.6 5.5v7.5a1.9 1.9 0 0 1-3.8 0v-9c0-2-1.6-2.6-4-2.9-3.4-.4-7-.6-10.6-.6s-8 .3-11.3.9c-2.4.4-3.3 1.4-3.3 3.6v14.5a2.1 2.1 0 0 1-4.2 0V84c0-2.3-.4-4-1.2-4V76Z"
        fill="#fbf3e2"
      />
      <ellipse cx="60" cy="76" rx="18.5" ry="4.2" fill="url(#cv-pozza)" />
      <ellipse cx="60" cy="75.4" rx="12" ry="2.2" fill="#fffaf0" opacity="0.7" />
      {/* filetti oro */}
      <rect x="40" y="150" width="40" height="1.2" fill="#b08a45" opacity="0.85" />
      <rect x="40" y="153.5" width="40" height="0.6" fill="#b08a45" opacity="0.6" />

      {/* piattino in ottone */}
      <ellipse cx="60" cy="188" rx="40" ry="6" fill="#050b16" opacity="0.55" />
      <path d="M24 181c0 4.4 16 8 36 8s36-3.6 36-8v-1.5H24V181Z" fill="url(#cv-ottone)" />
      <ellipse cx="60" cy="179.5" rx="36" ry="6.5" fill="url(#cv-ottone)" />
      <ellipse cx="60" cy="179" rx="28" ry="4.2" fill="#3d2c10" opacity="0.35" />
    </svg>
  );
}

/* ---------------- Band di apertura ---------------- */

function useSchermoLargo(): boolean {
  const query = "(min-width: 640px)";
  const [largo, setLargo] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const aggiorna = () => setLargo(mq.matches);
    aggiorna();
    mq.addEventListener("change", aggiorna);
    return () => mq.removeEventListener("change", aggiorna);
  }, []);
  return largo;
}

function BachecaBand({ manifesti, q, onQ }: { manifesti: Manifesto[]; q: string; onQ: (v: string) => void }) {
  // Su telefono il ticker non c'è proprio: niente movimento e niente testo nascosto.
  const schermoLargo = useSchermoLargo();
  const oggi = new Date().toLocaleDateString("it-IT", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <div className="relative overflow-hidden bg-night-900 text-paper">
      <div className="absolute inset-0" style={{ background: SFONDO_MAST }} aria-hidden="true" />
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(97deg, #0b1424 0%, rgba(11,20,36,0.9) 45%, rgba(11,20,36,0.55) 72%, rgba(16,29,51,0.75) 100%), linear-gradient(to top, #0b1424 6%, transparent 50%)",
        }}
        aria-hidden="true"
      />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-bronze-500/70 to-transparent" />

      <div className="relative mx-auto grid max-w-7xl gap-8 px-4 pb-7 pt-7 sm:px-6 sm:pb-10 sm:pt-10 lg:grid-cols-[1.3fr_0.7fr] lg:items-center">
        <div className="text-center sm:text-left">
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-bronze-300">
            <span className="sm:hidden">Provincia di Modena</span>
            <span className="hidden sm:inline">Bacheca digitale dei necrologi · Provincia di Modena</span>
          </p>
          <h1 className="mt-3 font-display text-[clamp(1.95rem,1.15rem+3.3vw,3.6rem)] font-semibold leading-[1.06] sm:mt-4">
            I necrologi del territorio,
            <em className="italic text-bronze-300"> sempre aggiornati.</em>
          </h1>
          <p className="mt-4 hidden max-w-xl text-[14px] leading-relaxed text-mist sm:block">
            Consulta gli avvisi funebri pubblicati direttamente dalle imprese locali, trova subito orari e indicazioni per la
            cerimonia e lascia un pensiero di cordoglio alla famiglia.
          </p>
          <div className="mt-5 sm:mt-6">
            <CampoRicercaNome valore={q} onCambia={onQ} />
          </div>
          <p className="mt-3.5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 sm:justify-start">
            <Link
              to="/oggi"
              className="inline-flex min-h-[44px] items-center gap-2 text-[14px] font-semibold text-bronze-300 underline decoration-bronze-500/60 underline-offset-4 transition hover:text-bronze-200"
            >
              <CalendarClock size={15} aria-hidden /> Funerali di oggi
            </Link>
            <span className="flex items-center gap-2 text-[12.5px] text-mist/90">
              <span className="blink-dot h-1.5 w-1.5 rounded-full bg-bronze-400" />
              <span className="hidden sm:inline">Modena, {oggi} ·</span>
              {manifesti.length} {manifesti.length === 1 ? "manifesto in pubblicazione" : "manifesti in pubblicazione"}
            </span>
          </p>
        </div>
        <div className="hidden items-end justify-end gap-6 lg:flex">
          <Candle />
          <div className="max-w-[230px] pb-2">
            <p className="text-[11.5px] leading-relaxed text-mist">
              Ogni manifesto ha una pagina propria raggiungibile anche da cellulare tramite QR code.
            </p>
          </div>
        </div>
      </div>

      {/* ticker ultime pubblicazioni */}
      {manifesti.length > 0 && schermoLargo && (
      <div className="relative border-t border-night-700 bg-night-950/85">
        <div className="mx-auto flex max-w-7xl items-stretch px-4 sm:px-6">
          <p className="flex shrink-0 items-center gap-2 border-r border-night-700 py-2.5 pr-4 text-[11px] font-bold uppercase tracking-[0.2em] text-bronze-400">
            <BellRing size={13} /> Ultime pubblicazioni
          </p>
          <div className="ticker-mask relative flex-1 overflow-hidden" aria-hidden="true">
            <div className="ticker-track flex w-max items-center gap-10 whitespace-nowrap py-2.5 pl-10 pr-10">
              {[...manifesti, ...manifesti].map((m, i) => (
                <span key={`${m.id}-${i}`} className="flex items-center gap-2 text-[12.5px] text-mist">
                  <Landmark size={12} className="text-bronze-500/80" />
                  <span className="font-display text-[15px] italic text-paper/90">{m.nome}</span>
                  <span>· {m.comune} ·</span>
                  <span className="text-paper/70">
                    funerale {m.funerale.giorno.split(",")[0]}, ore {m.funerale.ora}
                  </span>
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
      )}
    </div>
  );
}

/* ---------------- Fascia fiducia ---------------- */

const FIDUCIA = [
  {
    icon: ShieldCheck,
    titolo: "Solo fonti verificate",
    testo: "Ogni manifesto è pubblicato e gestito direttamente dall'impresa di onoranze funebri incaricata.",
  },
  {
    icon: HeartHandshake,
    titolo: "Cordoglio tutelato",
    testo: "I messaggi di partecipazione vengono verificati prima della pubblicazione, nel rispetto della famiglia.",
  },
  {
    icon: MapPin,
    titolo: "Indicazioni chiare",
    testo: "Orari di rosari, camere ardenti e cerimonie consultabili facilmente da smartphone, con accesso diretto alla mappa.",
  },
  {
    icon: Share2,
    titolo: "Condivisione immediata",
    testo: "Ogni avviso ha un link pulito e ordinato, pensato per essere inoltrato su WhatsApp a parenti e conoscenti.",
  },
] as const;

function FasciaFiducia() {
  return (
    <section aria-label="Come funziona Vicini" className="border-b border-line bg-card">
      <ul className="mx-auto grid max-w-7xl gap-6 px-4 py-8 sm:grid-cols-2 sm:px-6 lg:grid-cols-4 lg:gap-8">
        {FIDUCIA.map(({ icon: Icon, titolo, testo }) => (
          <li key={titolo} className="flex items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-bronze-500/50 bg-night-900 text-bronze-400">
              <Icon size={16} />
            </span>
            <span>
              <span className="block text-[13px] font-bold text-ink">{titolo}</span>
              <span className="mt-1 block text-[12.5px] leading-relaxed text-ink-soft">{testo}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------------- Sezione imprese funebri ---------------- */

function SezioneAgenzie() {
  return (
    <section id="area-agenzie" aria-labelledby="titolo-area-agenzie" className="scroll-mt-32 bg-night-900 text-paper">
      <div className="pointer-events-none h-px bg-gradient-to-r from-transparent via-bronze-500/70 to-transparent" />
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-14 sm:px-6 lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
        <div>
          <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.26em] text-bronze-300">
            <Building2 size={13} className="text-bronze-400" />
            Per le imprese di onoranze funebri
          </p>
          <h2 id="titolo-area-agenzie" className="mt-4 font-display text-3xl font-semibold leading-tight sm:text-4xl">
            Gestisci i manifesti online in pochi minuti, mantenendo il pieno controllo.
          </h2>
          <p className="mt-4 max-w-[65ch] text-[14px] leading-relaxed text-mist">
            Vicini nasce per affiancare le imprese del territorio nella pubblicazione digitale dei necrologi. Carichi il
            manifesto cartaceo o il PDF, verifichi i dati estratti in bozza e pubblichi un avviso ordinato, pronto da
            condividere con i familiari e dotato di moderazione integrata per i pensieri di cordoglio.
          </p>
        </div>
        <div className="rounded-xl border border-night-700 bg-night-800/70 p-6">
          <p className="text-[13px] leading-relaxed text-paper/90">
            Stiamo attivando le prime imprese partner sul territorio con un programma pilota dedicato e supporto diretto
            all&apos;avviamento.
          </p>
          <Link
            to="/accreditamento"
            aria-label="Richiedi l'accreditamento dell'agenzia"
            className="mt-5 inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-md border border-bronze-500 px-5 py-2.5 text-[13.5px] font-semibold text-bronze-300 transition hover:border-bronze-400 hover:bg-bronze-500/10 hover:text-bronze-200 active:scale-[0.98]"
          >
            Richiedi l&apos;accreditamento <ArrowRight size={15} />
          </Link>
        </div>
      </div>
    </section>
  );
}

/* ---------------- Bacheca (tab 1) ---------------- */

type Archiviato = { id: string; nome_defunto: string; comune: string | null; funerale_data: string | null; funerale_giorno: string | null; archiviato_il: string };

/** Manifesti archiviati (funerale passato da oltre 30 giorni, link leggibile 12 mesi) che corrispondono al nome cercato. */
function useArchiviatiPerNome(q: string, comune: string | null): { righe: Archiviato[]; inCorso: boolean } {
  const [righe, setRighe] = useState<Archiviato[]>([]);
  const [inCorso, setInCorso] = useState(false);
  const filtro = filtroDatabase(q);
  useEffect(() => {
    if (!filtro || !isSupabaseConfigured()) {
      setRighe([]);
      setInCorso(false);
      return;
    }
    let annullato = false;
    setInCorso(true);
    const t = window.setTimeout(() => {
      void supabase
        .from("manifesti")
        .select("id, nome_defunto, comune, funerale_data, funerale_giorno, archiviato_il")
        .eq("pubblicato", false)
        .not("archiviato_il", "is", null)
        .ilike("nome_defunto", `%${filtro}%`)
        .order("funerale_data", { ascending: false, nullsFirst: false })
        .limit(30)
        .then(({ data, error }) => {
          if (annullato) return;
          setInCorso(false);
          if (error || !Array.isArray(data)) return setRighe([]);
          const oggi = oggiRoma();
          setRighe((data as Archiviato[]).filter((m) => archiviatoLeggibile(m.funerale_data, m.archiviato_il, oggi)));
        });
    }, 300);
    return () => {
      annullato = true;
      window.clearTimeout(t);
    };
  }, [filtro]);
  const visibili = righe.filter((m) => nomeCorrisponde(m.nome_defunto, q) && (!comune || m.comune === comune));
  return { righe: visibili, inCorso };
}

function CampoRicercaNome({ valore, onCambia }: { valore: string; onCambia: (v: string) => void }) {
  return (
    <form
      role="search"
      className="relative mx-auto w-full max-w-xl sm:mx-0"
      onSubmit={(e) => {
        e.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur();
        document.getElementById("necrologi")?.scrollIntoView({ behavior: "smooth" });
      }}
    >
      <label htmlFor="cerca-nome" className="sr-only">
        Cerca per nome
      </label>
      <div className="flex items-stretch gap-1.5 rounded-xl bg-card p-1.5 shadow-lg shadow-night-950/30">
        <div className="relative flex-1">
          <input
            id="cerca-nome"
            type="search"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
            value={valore}
            onChange={(e) => onCambia(e.target.value)}
            placeholder="Cerca per nome o cognome…"
            className="h-11 w-full rounded-md bg-transparent pl-3 pr-10 text-[16px] text-ink outline-none placeholder:text-ink-faint focus-visible:ring-2 focus-visible:ring-bronze-600 [&::-webkit-search-cancel-button]:hidden"
          />
          {valore && (
            <button
              type="button"
              onClick={() => onCambia("")}
              aria-label="Cancella la ricerca"
              className="absolute right-1 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-md text-ink-faint transition hover:bg-paper-deep hover:text-ink"
            >
              <X size={16} />
            </button>
          )}
        </div>
        <button
          type="submit"
          aria-label="Cerca"
          className="grid h-11 w-12 shrink-0 place-items-center rounded-md bg-bronze-500 text-night-950 transition hover:bg-bronze-400"
        >
          <Search size={19} />
        </button>
      </div>
    </form>
  );
}

export function Bacheca() {
  const { comune } = useParams();
  const { manifesti, tutti, stato } = useManifesti();
  const caricamento = stato === "caricamento";
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  // Quello che si scrive compare subito nel campo; elenco e indirizzo (?q=, da condividere) seguono
  // appena il browser è libero, così la scrittura resta fluida anche con molti manifesti.
  const qIndirizzo = params.get("q") ?? "";
  const [testo, impostaQ] = useState(qIndirizzo);
  const q = useDeferredValue(testo);
  const cercaAttiva = paroleRicerca(q).length > 0;
  const ultimoIndirizzo = useRef(qIndirizzo);
  useEffect(() => {
    // Indirizzo cambiato da fuori (tasto indietro, link): il campo lo segue.
    if (qIndirizzo !== ultimoIndirizzo.current) {
      ultimoIndirizzo.current = qIndirizzo;
      impostaQ(qIndirizzo);
      return;
    }
    if (testo === qIndirizzo) return;
    const t = window.setTimeout(() => {
      const nuovi = new URLSearchParams(params);
      if (testo) nuovi.set("q", testo);
      else nuovi.delete("q");
      ultimoIndirizzo.current = testo;
      setParams(nuovi, { replace: true, preventScrollReset: true });
    }, 300);
    return () => window.clearTimeout(t);
  }, [testo, qIndirizzo, params, setParams]);

  const comuneAttivo = useMemo(() => {
    if (!comune) return null;
    return COMUNI.find((c) => slug(c) === comune) ?? null;
  }, [comune]);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    manifesti.forEach((m) => map.set(m.comune, (map.get(m.comune) ?? 0) + 1));
    return map;
  }, [manifesti]);

  const archiviati = useArchiviatiPerNome(cercaAttiva ? q : "", comuneAttivo);
  const trovati = useMemo(() => {
    if (!cercaAttiva) return [];
    const oggi = oggiRoma();
    return tutti
      .filter((m) => nomeCorrisponde(m.nome, q) && (!comuneAttivo || m.comune === comuneAttivo))
      .sort((a, b) => Number(inBacheca(b.funeraleData, oggi)) - Number(inBacheca(a.funeraleData, oggi)));
  }, [tutti, q, cercaAttiva, comuneAttivo]);

  /* rotta /bacheca/:comune non valida → torna alla bacheca completa */
  if (comune && !comuneAttivo) return <Navigate to="/bacheca" replace />;

  const visibili = comuneAttivo ? manifesti.filter((m) => m.comune === comuneAttivo) : manifesti;

  const titoloPagina = comuneAttivo
    ? `Manifesti funebri a ${comuneAttivo} · Vicini`
    : "Manifesti funebri · Provincia di Modena · Vicini";
  const descrizionePagina = comuneAttivo
    ? `Manifesti funebri e annunci di cordoglio nel comune di ${comuneAttivo}: orari dei funerali, camere ardenti e pensieri per le famiglie.`
    : "Manifesti funebri della provincia di Modena: Modena, Nonantola, Vignola, Carpi, Formigine, Sassuolo. Orari dei funerali e pensieri per le famiglie.";
  const urlPagina = `${window.location.origin}/bacheca${comuneAttivo ? `/${slug(comuneAttivo)}` : ""}`;

  return (
    <div>
      <Helmet>
        <title>{titoloPagina}</title>
        <meta name="description" content={descrizionePagina} />
        <link rel="canonical" href={urlPagina} />
        <meta property="og:title" content={titoloPagina} />
        <meta property="og:description" content={descrizionePagina} />
        <meta property="og:url" content={urlPagina} />
      </Helmet>
      <BachecaBand manifesti={manifesti} q={testo} onQ={impostaQ} />

      <div id="necrologi" className="mx-auto max-w-7xl scroll-mt-32 px-4 py-12 sm:px-6">
        <div className="mb-8 flex items-center gap-3">
          <h2 className="font-display text-2xl font-semibold text-ink">
            {comuneAttivo ? `Manifesti — Comune di ${comuneAttivo}` : "Necrologi in pubblicazione"}
          </h2>
          <span className="h-px flex-1 bg-line" />
          {comuneAttivo && (
            <Link to="/bacheca" className="link-rule text-[13px] font-semibold text-bronze-600">
              Vedi tutti
            </Link>
          )}
        </div>

        <div className="mb-6">
          <AvvisiComune comuneIniziale={comuneAttivo} />
        </div>

        {caricamento && (
          <div className="mb-8 grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-48 w-full animate-pulse rounded-xl border border-line bg-card shadow-sm">
                <div className="flex items-start gap-4 px-5 pt-5">
                  <div className="h-16 w-16 shrink-0 rounded-full bg-line-soft"></div>
                  <div className="w-full space-y-2">
                    <div className="h-5 w-3/4 rounded bg-line-soft"></div>
                    <div className="h-3 w-1/2 rounded bg-line-soft"></div>
                    <div className="mt-3 flex gap-2">
                      <div className="h-4 w-16 rounded bg-line-soft"></div>
                      <div className="h-4 w-20 rounded bg-line-soft"></div>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {!caricamento && (
          <Reveal className="mb-9 flex flex-wrap items-center gap-2">
            <Link
              to={`/bacheca${q ? `?q=${encodeURIComponent(q)}` : ""}`}
              aria-current={!comuneAttivo ? "page" : undefined}
              className={`rounded-full border px-4 py-2 text-[13px] font-semibold transition-colors duration-200 ${
                !comuneAttivo
                  ? "border-night-800 bg-night-800 text-paper shadow-md"
                  : "border-line bg-card text-ink-soft hover:border-bronze-500 hover:text-bronze-600"
              }`}
            >
              Tutti <span className="ml-1 opacity-70">{manifesti.length}</span>
            </Link>
            {COMUNI.filter((c) => (counts.get(c) ?? 0) > 0 || comuneAttivo === c).map((c) => {
              const n = counts.get(c) ?? 0;
              const attivo = comuneAttivo === c;
              return (
                <Link
                  key={c}
                  to={`/bacheca/${slug(c)}${q ? `?q=${encodeURIComponent(q)}` : ""}`}
                  aria-current={attivo ? "page" : undefined}
                  className={`rounded-full border px-4 py-2 text-[13px] font-semibold transition-colors duration-200 ${
                    attivo
                      ? "border-night-800 bg-night-800 text-paper shadow-md"
                      : "border-line bg-card text-ink-soft hover:border-bronze-500 hover:text-bronze-600"
                  }`}
                >
                  {c} <span className="ml-1 opacity-70">{n}</span>
                </Link>
              );
            })}
            {COMUNI.some((c) => (counts.get(c) ?? 0) === 0 && comuneAttivo !== c) && (
              <label className="relative">
                <span className="sr-only">Altri comuni</span>
                <select
                  value=""
                  onChange={(e) => e.target.value && navigate(`/bacheca/${e.target.value}${q ? `?q=${encodeURIComponent(q)}` : ""}`)}
                  className="h-[38px] cursor-pointer rounded-full border border-line bg-card pl-4 pr-8 text-[13px] font-medium text-ink-soft transition hover:border-bronze-500"
                >
                  <option value="">Altri comuni</option>
                  {COMUNI.filter((c) => (counts.get(c) ?? 0) === 0 && comuneAttivo !== c).map((c) => (
                    <option key={c} value={slug(c)}>
                      {c} (nessun manifesto)
                    </option>
                  ))}
                </select>
              </label>
            )}
          </Reveal>
        )}

        {!caricamento && cercaAttiva && (
          <section aria-labelledby="titolo-risultati" data-testid="risultati-ricerca">
            <p id="titolo-risultati" role="status" className="mb-5 text-[14px] text-ink-soft">
              {trovati.length + archiviati.righe.length === 0
                ? archiviati.inCorso
                  ? `Cerco «${q.trim()}»…`
                  : `Nessun manifesto trovato per «${q.trim()}»${comuneAttivo ? ` a ${comuneAttivo}` : ""}.`
                : `${trovati.length + archiviati.righe.length} ${trovati.length + archiviati.righe.length === 1 ? "manifesto trovato" : "manifesti trovati"} per «${q.trim()}»${comuneAttivo ? ` a ${comuneAttivo}` : ""}`}
            </p>
            {trovati.length > 0 && (
              <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
                {trovati.map((m, i) => (
                  <ManifestoCard key={m.id} m={m} delay={(i % 3) * 90} />
                ))}
              </div>
            )}
            {archiviati.righe.length > 0 && (
              <div className="mt-8">
                <h3 className="mb-3 flex items-center gap-2 text-[13px] font-semibold text-ink-soft">
                  <Archive size={15} aria-hidden /> Funerali dei mesi scorsi
                </h3>
                <ul className="divide-y divide-line-soft overflow-hidden rounded-xl border border-line bg-card">
                  {archiviati.righe.map((m) => (
                    <li key={m.id}>
                      <Link to={`/manifesto/${m.id}`} className="flex items-center justify-between gap-3 px-5 py-4 transition hover:bg-paper">
                        <span>
                          <span className="block font-display text-[18px] text-ink">{m.nome_defunto}</span>
                          <span className="text-[13px] text-ink-soft">
                            {[m.comune, m.funerale_giorno ? `Funerale ${m.funerale_giorno}` : null].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                        <ArrowRight size={16} aria-hidden className="shrink-0 text-bronze-600" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {trovati.length + archiviati.righe.length === 0 && !archiviati.inCorso && (
              <div className="rounded-lg border border-dashed border-line bg-card p-8 text-center text-sm text-ink-soft">
                <p>Controlla come è scritto il nome oppure prova con il solo cognome.</p>
                <button type="button" onClick={() => impostaQ("")} className="link-rule mt-3 font-semibold text-bronze-700">
                  Vedi tutti i manifesti
                </button>
              </div>
            )}
          </section>
        )}

        {!caricamento && !cercaAttiva && (
          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {visibili.map((m, i) => (
              <ManifestoCard key={m.id} m={m} delay={(i % 3) * 90} />
            ))}
          </div>
        )}

        {stato === "errore" && (
          <div role="alert" className="rounded-lg border border-dashed border-line bg-card p-10 text-center text-sm text-ink-faint">
            Non riusciamo a caricare i manifesti in questo momento. Riprova tra poco oppure chiama la reperibilità.
            <button
              type="button"
              onClick={() => void ricaricaManifesti()}
              className="mx-auto mt-4 flex min-h-[44px] items-center rounded-md border border-line bg-paper px-5 font-semibold text-ink transition hover:border-bronze-500"
            >
              Riprova
            </button>
          </div>
        )}

        {stato === "ok" && !cercaAttiva && visibili.length === 0 && (
          <p className="rounded-lg border border-dashed border-line bg-card p-10 text-center text-sm text-ink-faint">
            {comuneAttivo
              ? "Nessun manifesto in pubblicazione in questo comune al momento."
              : "Nessun manifesto in pubblicazione al momento."}
          </p>
        )}
      </div>
      {!comuneAttivo && !cercaAttiva && <FasciaFiducia />}
      {!comuneAttivo && <SezioneAgenzie />}
    </div>
  );
}

/* ---------------- Card manifesto (compatta + accordion) ---------------- */

// memo: scrivendo nella ricerca si ridisegnano solo le card che entrano o escono, non tutte a ogni lettera.
const ManifestoCard = memo(function ManifestoCard({
  m,
  delay,
}: {
  m: Manifesto;
  delay: number;
}) {
  const navigate = useNavigate();
  const [qrOpen, setQrOpen] = useState(false);
  const [cordoglioOpen, setCordoglioOpen] = useState(false);
  // QR e modulo del cordoglio si creano alla prima apertura e poi restano (il testo scritto non si perde).
  const [qrCreato, setQrCreato] = useState(false);
  const [cordoglioCreato, setCordoglioCreato] = useState(false);
  const { ultimo, totale } = useUltimoPensiero(m);
  const agenzia = infoAgenzia(m);
  const svolta = cerimoniaSvolta(m.funeraleData);
  // Un clic sulla card (fuori da pulsanti e link) apre la pagina completa del manifesto.
  const apri = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest("a, button, input, select, textarea, label, [role='dialog']")) return;
    if (window.getSelection()?.toString()) return;
    navigate(`/manifesto/${m.id}`);
  };

  return (
    <Reveal as="article" delay={delay} className="flex">
      <div onClick={apri} className="card-lift group flex w-full cursor-pointer flex-col overflow-hidden rounded-xl border border-line bg-card">
        <div className="h-[3px] w-full bg-linear-to-r/oklch from-bronze-600 via-bronze-400 to-bronze-600" />

        <div className="flex-1 px-5 pb-4 pt-5 sm:px-6">
          <div className="flex items-start gap-4">
            <Monogram initials={initialsOf(m.nome)} />
            <div className="min-w-0">
              <Link to={`/manifesto/${m.id}`} className="link-rule font-display text-[24px] font-bold leading-tight text-ink hover:text-bronze-700">
                {m.nome}
              </Link>
              <p className="mt-0.5 text-[13.5px] font-medium text-ink">
                {[
                  m.anni ? `di anni ${m.anni}` : null,
                  m.nascita && m.morte ? `${m.nascita} — ${m.morte}` : m.morte ? `† ${m.morte}` : m.nascita || null,
                ].filter(Boolean).join(" · ")}
              </p>
              <p className="mt-1 text-[13px] text-ink-soft">
                {[m.comune, m.rito ? `Rito ${m.rito.toLowerCase()}` : null].filter(Boolean).join(" · ")}
              </p>
              {svolta && <div className="mt-2"><Badge tone="amber">Cerimonia già svolta</Badge></div>}
            </div>
          </div>

          {/* sintesi sempre visibile */}
          <div className="mt-4 space-y-2 rounded-lg border border-line-soft bg-paper px-4 py-3">
            <p className="flex items-start gap-2.5 text-[13px] leading-snug">
              <CalendarClock size={14} className="mt-0.5 shrink-0 text-bronze-600" />
              <span>
                <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-bronze-700">
                  {svolta ? "Cerimonia (già svolta)" : "Cerimonia"}
                </span>
                <br />
                <strong className="text-ink">{m.funerale.giorno} · ore {m.funerale.ora}</strong>{" "}
                <span className="text-ink-soft">— {m.funerale.luogo}</span>
              </span>
            </p>
            {haCameraArdente(m) && (
            <p className="flex items-start gap-2.5 text-[12.5px] leading-snug text-ink-soft">
              <Clock size={14} className="mt-0.5 shrink-0 text-bronze-600/80" />
              <span>
                <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-ink-faint">Camera ardente</span>
                <br />
                {m.cameraArdente.luogo || m.cameraArdente.indirizzo}
                {m.cameraArdente.orari && (
                  <>
                    {(m.cameraArdente.luogo || m.cameraArdente.indirizzo) && " · "}
                    <strong className="font-semibold text-ink-soft">{m.cameraArdente.orari}</strong>
                  </>
                )}
              </span>
            </p>
            )}
          </div>

          {!m.cordogliNascosti && ultimo && (
            <blockquote className="mt-4 border-l-2 border-bronze-500 bg-paper px-3.5 py-2.5 text-[12.5px] italic leading-relaxed text-ink-soft">
              <span className="virgoletta-aperta">«</span>{ultimo.testo}»
              <footer className="mt-1 text-[11px] not-italic text-ink-faint">
                — {ultimo.nome}, {ultimo.quando} · {totale}{" "}
                {totale === 1 ? "pensiero" : "pensieri"}
              </footer>
            </blockquote>
          )}
        </div>

        {/* azioni */}
        <div className="border-t border-line-soft bg-paper px-5 py-3.5 sm:px-6">
          {!m.omaggiNascosti && <OmaggiVirtuali id={m.id} nome={m.nome} />}
          <div className="mt-2 flex items-center gap-2">
            {!m.cordogliNascosti ? (
            <button
              onClick={() => {
                setCordoglioCreato(true);
                setCordoglioOpen(true);
              }}
              className="flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-center leading-tight border border-night-700 bg-night-800 px-3 text-[12px] font-semibold text-paper transition hover:border-bronze-500 hover:text-bronze-300 active:scale-[0.98]"
            >
              <Heart size={13} /> Lascia un Pensiero
            </button>
            ) : (
              <span className="flex-1" />
            )}
            <a
              href={waLink(m)}
              target="_blank"
              rel="noreferrer"
              aria-label="Condividi su WhatsApp"
              title="Condividi su WhatsApp"
              className="grid h-9 w-9 place-items-center rounded-md border border-line bg-card text-[#3d6b4f] transition hover:border-[#3d6b4f] hover:bg-[#3d6b4f]/10 active:scale-95"
            >
              <WhatsAppIcon />
            </a>
            <CopiaLinkBtn
              m={m}
              className="grid h-9 w-9 place-items-center rounded-md border border-line bg-card text-ink-soft transition hover:border-bronze-500 hover:text-bronze-600 active:scale-95"
            />
            <button
              onClick={() => {
                setQrCreato(true);
                setQrOpen((v) => !v);
              }}
              aria-expanded={qrOpen}
              aria-label="Mostra QR code del manifesto"
              title="QR Code Manifesto"
              className={`grid h-9 w-9 place-items-center rounded-md border transition active:scale-95 ${
                qrOpen
                  ? "border-bronze-500 bg-bronze-300/25 text-bronze-700"
                  : "border-line bg-card text-ink-soft hover:border-bronze-500 hover:text-bronze-600"
              }`}
            >
              <QrCode size={16} />
            </button>
          </div>

          <div
            className={`grid transition-[grid-template-rows,opacity,margin-top] duration-500 ease-out ${
              qrOpen ? "mt-3.5 grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
            }`}
          >
            <div className="overflow-hidden">
              {qrCreato && <div className="flex items-center gap-4 rounded-lg border border-dashed border-bronze-500/60 bg-card p-3.5">
                <QrVisual url={`${urlManifesto(m)}?da=qr`} />
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-bronze-700">QR Code Manifesto</p>
                  <p className="mt-1 text-[12px] leading-relaxed text-ink-soft">
                    Inquadra per lasciare un pensiero dal cellulare.
                  </p>
                </div>
                <ChevronDown
                  size={16}
                  className={`ml-auto shrink-0 text-ink-faint transition-transform duration-300 ${qrOpen ? "rotate-180" : ""}`}
                />
              </div>}
            </div>
          </div>
        </div>

        <p className="flex items-center justify-between gap-3 border-t border-line-soft bg-card px-5 py-2 text-[11px] text-ink-faint sm:px-6">
          <span>
            Pratica curata da <strong className="font-semibold text-ink-soft">{agenzia.nome}</strong>
            {agenzia.telefono && (
              <>
                {" · "}
                <a href={`tel:${agenzia.telefono.replace(/\s/g, "")}`} className="text-bronze-700 hover:underline">
                  {agenzia.telefono}
                </a>
              </>
            )}
          </span>
          <Link to={`/manifesto/${m.id}`} className="flex min-h-[36px] shrink-0 items-center gap-1 text-[12px] font-bold text-bronze-700 hover:text-bronze-800">
            Apri manifesto <ArrowRight size={12} aria-hidden />
          </Link>
        </p>
      </div>

      {cordoglioCreato && <CordoglioModal manifesto={m} open={cordoglioOpen} onClose={() => setCordoglioOpen(false)} />}
    </Reveal>
  );
});

/* ---------------- Pagina completa manifesto (rotta SEO) ---------------- */

export function ManifestoDettaglio() {
  const { id } = useParams();
  const navigate = useNavigate();
  // Anche i manifesti già usciti dalla bacheca (funerale passato) si aprono dal link.
  const { tutti, stato } = useManifesti();
  // Se non è (ancora) nell'elenco si chiede subito quel solo manifesto, senza aspettare tutti gli altri:
  // chi apre un link ricevuto vede la pagina prima. Può anche essere archiviato (leggibile per 12 mesi
  // dal funerale) oppure non più disponibile.
  const [singolo, setSingolo] = useState<{ id: string; m: Manifesto | null | "errore" } | null>(null);

  const dallElenco = tutti.find((x) => x.id === id);
  const daCercare = !dallElenco && eUuid(id);
  useEffect(() => {
    if (!daCercare || !id || singolo?.id === id) return;
    let annullato = false;
    void caricaManifesto(id).then((m) => {
      if (!annullato) setSingolo({ id, m });
    });
    return () => {
      annullato = true;
    };
  }, [daCercare, id, singolo?.id]);

  const trovato = singolo && singolo.id === id && singolo.m && singolo.m !== "errore" ? singolo.m : undefined;
  // Il singolo ha la precedenza: quando poi arriva l'elenco la pagina non cambia sotto gli occhi.
  const m = trovato ?? dallElenco;

  // Conteggio anonimo delle aperture (Blocco 11). "?da=qr" / "?da=avviso" dicono da dove si arriva
  // e si tolgono dall'indirizzo, così chi copia il link dalla barra non gonfia i numeri del QR.
  const { pathname, search } = useLocation();
  const idVisibile = m?.id;
  useEffect(() => {
    if (!idVisibile) return;
    registraVisita(idVisibile, origineDaUrl(search));
    if (/[?&]da=/.test(search)) navigate(pathname, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idVisibile]);

  // Finché l'elenco o il singolo manifesto si stanno caricando non si manda via il visitatore.
  const singoloInArrivo = daCercare && singolo?.id !== id;
  const elencoInArrivo = stato === "caricamento" && (!eUuid(id) || singolo?.m === "errore");
  if (!m && (singoloInArrivo || elencoInArrivo)) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-24 text-center text-sm text-ink-faint" role="status">
        <Loader2 className="mx-auto mb-3 animate-spin" size={22} />
        Caricamento del manifesto…
      </div>
    );
  }
  if (!m && !eUuid(id)) return <Navigate to="/bacheca" replace />;
  if (!m) return <ManifestoNonDisponibile errore={singolo?.m === "errore"} />;

  return (
    <>
      {/* Meta tag Open Graph per condivisione social (WhatsApp, Facebook, ecc.) */}
      <Helmet>
        <title>{`${m.nome} · Manifesto Funebre · Vicini`}</title>
        {/* Pagine di persone reali: mai nei motori di ricerca, anche quando sono attive. */}
        <meta name="robots" content="noindex" />
        <meta name="description" content={`Manifesto funebre di ${m.nome} (${m.comune}). Funerale: ${m.funerale.giorno}, ore ${m.funerale.ora} - ${m.funerale.luogo}.`} />
        
        {/* Open Graph per Facebook, LinkedIn, WhatsApp */}
        <meta property="og:type" content="article" />
        <meta property="og:title" content={`Manifesto Funebre - ${m.nome}`} />
        <meta property="og:description" content={`${m.nome}, ${m.anni} anni. Funerale: ${m.funerale.giorno}, ore ${m.funerale.ora}.`} />
        <meta property="og:url" content={`${window.location.origin}/manifesto/${m.id}`} />
        <meta property="og:site_name" content="Vicini - Servizi Funebri Modena" />
        <meta property="og:locale" content="it_IT" />
        
        {/* Twitter Card */}
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={`Manifesto Funebre - ${m.nome}`} />
        <meta name="twitter:description" content={`${m.nome}, ${m.anni} anni. Funerale: ${m.funerale.giorno}, ore ${m.funerale.ora}.`} />
        
        {/* WhatsApp specifica */}
        <meta property="og:image" content={`${window.location.origin}/og-manifesto-default.jpg`} />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta property="og:image:alt" content={`Vicini - Manifesto Funebre ${m.nome}`} />
      </Helmet>
      <VistaManifesto m={m} />
    </>
  );
}

/**
 * La pagina pubblica del manifesto, senza caricamento dati: la usano la rotta /manifesto/:id
 * e l'anteprima dell'editor (/anteprima-manifesto), così l'anteprima è identica a ciò che vedono i cittadini.
 */
export function VistaManifesto({ m, anteprima = false }: { m: Manifesto; anteprima?: boolean }) {
  const navigate = useNavigate();
  const [cordoglioOpen, setCordoglioOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const pensieriM = usePensieriDi(m);
  const archiviato = !!m.archiviato;
  const svolta = !archiviato && cerimoniaSvolta(m.funeraleData);
  const agenzia = infoAgenzia(m);
  const IconRito = m.rito === "Musulmano" ? MoonStar : Church;
  const calendario = anteprima ? null : linkCalendario(m, urlManifesto(m), navigator.userAgent);

  return (
    <div>

      {/* intestazione scura, centrata */}
      <div className="bg-night-900 text-paper">
        <div className="mx-auto max-w-6xl px-4 pb-8 pt-5 sm:px-6 lg:pb-12 lg:pt-9">
          {!anteprima && (
          <button
            onClick={() => {
              try {
                if (window.history.length > 1) {
                  navigate(-1);
                  return;
                }
              } catch {
                /* anteprime sandbox: vai direttamente alla bacheca */
              }
              navigate("/bacheca");
            }}
            className="flex items-center gap-1.5 text-[13px] text-mist transition hover:text-bronze-300"
          >
            <ArrowLeft size={14} /> Torna alla bacheca
          </button>
          )}
          <div className="mt-4 flex flex-col items-center text-center lg:-mt-2">
            {m.foto ? (
              <img src={m.foto} alt={`Fotografia di ${m.nome}`} className="h-[64px] w-[64px] rounded-full border-2 border-bronze-500 object-cover lg:h-[80px] lg:w-[80px]" />
            ) : (
              <span className="grid h-[52px] w-[52px] place-items-center rounded-full border-2 border-bronze-500 bg-night-800 font-display text-[22px] font-semibold text-paper lg:h-[62px] lg:w-[62px] lg:text-[26px]" aria-hidden="true">
                {initialsOf(m.nome)}
              </span>
            )}
            {m.tipoAvviso && m.tipoAvviso !== "Annuncio" && (
              <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.22em] text-bronze-300">{m.tipoAvviso}</p>
            )}
            <h1 className="mt-3 font-display text-[29px] font-bold uppercase leading-tight tracking-[0.01em] sm:text-[36px] lg:mt-4 lg:text-[42px]">
              {m.titolo ? `${m.titolo} ` : ""}
              {m.nome}
            </h1>
            {m.secondaRiga && <p className="mt-1 font-display text-[18px] text-paper/90">{m.secondaRiga}</p>}
            {m.terzaRiga && <p className="font-display text-[15px] text-mist">{m.terzaRiga}</p>}
            <p className="mt-1 text-[15px] text-mist lg:text-[16px]">
              {m.anni ? `di anni ${m.anni}` : ""}
              {m.anni && (m.nascita || m.morte) ? " · " : ""}
              {m.nascita ? `nato/a ${m.nascita}` : ""}
              {m.nascita && m.morte ? " — " : ""}
              {!m.nascita && m.morte ? "† " : ""}
              {m.morte}
            </p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
              <span className="inline-flex items-center rounded bg-night-700/80 px-2.5 py-1 text-[12.5px] text-mist">
                {[
                  m.localita ? `${m.comune} · ${m.localita}` : m.comune,
                  ...(m.altriComuni ?? []),
                  m.rito ? `Rito ${m.rito.toLowerCase()}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              {archiviato && (
                <span className="inline-flex items-center gap-1 rounded border border-amber-400/40 bg-amber-400/10 px-2.5 py-1 text-[12px] font-semibold text-amber-200">
                  <Archive size={11} aria-hidden /> Archiviato
                </span>
              )}
              {svolta && (
                <span className="rounded border border-amber-400/40 bg-amber-400/10 px-2.5 py-1 text-[12px] font-semibold text-amber-200">Cerimonia già svolta</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {archiviato && (
        <div className="border-b border-line bg-paper-deep/60">
          <p className="mx-auto max-w-7xl px-4 py-3 text-[13px] leading-relaxed text-ink-soft sm:px-6" role="note">
            <strong className="font-semibold text-ink">Manifesto archiviato.</strong> La cerimonia si è già svolta: la
            pagina resta consultabile in sola lettura fino a un anno dal funerale. Non è più possibile lasciare pensieri o
            omaggi.
          </p>
        </div>
      )}

      {svolta && (
        <div className="border-b border-line bg-paper-deep/60">
          <p className="mx-auto max-w-7xl px-4 py-3 text-[13px] leading-relaxed text-ink-soft sm:px-6" role="note">
            <strong className="font-semibold text-ink">La cerimonia si è già svolta</strong> ({m.funerale.giorno}). Puoi
            ancora lasciare un pensiero per la famiglia.
          </p>
        </div>
      )}

      <div className="mx-auto grid max-w-6xl gap-6 px-4 pb-10 sm:px-6 lg:grid-cols-[1fr_380px] lg:grid-rows-[auto_1fr] lg:gap-x-8 lg:gap-y-4 lg:py-8">
        {/* azioni: su telefono subito sotto l'intestazione, su desktop nella colonna a destra */}
        <div className="lg:col-start-2 lg:row-start-1">
          {archiviato ? (
            <div className="-mx-4 border-b border-line-soft bg-white px-4 py-4 sm:mx-0 sm:mt-6 sm:rounded-lg sm:border lg:mt-0 lg:p-5">
              <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-soft">Condividi il ricordo</p>
              <div className="mt-2 flex flex-wrap items-center gap-x-4">
                <a href={waLink(m)} target="_blank" rel="noreferrer" className="inline-flex min-h-[40px] items-center gap-1.5 px-1 text-[13px] font-medium text-ink-soft transition hover:text-bronze-700">
                  <WhatsAppIcon /> Condividi su WhatsApp
                </a>
                <CopiaLinkBtn m={m} etichetta="Copia link" className="inline-flex min-h-[40px] items-center gap-1.5 px-1 text-[13px] font-medium text-ink-soft transition hover:text-bronze-700" />
              </div>
            </div>
          ) : (
            <div className="-mx-4 border-b border-line-soft bg-white px-4 pb-2 pt-4 sm:mx-0 sm:mt-6 sm:rounded-lg sm:border lg:mt-0 lg:px-5 lg:pb-3 lg:pt-5">
              <p className="hidden text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-soft lg:block">
                {m.cordogliNascosti && m.omaggiNascosti ? "Condividi" : "Partecipa al cordoglio"}
              </p>
              {(!m.cordogliNascosti || !m.omaggiNascosti) && (
                <div className="grid grid-cols-2 gap-2.5 lg:mt-3 lg:grid-cols-1">
                  {!m.cordogliNascosti && (
                    <button
                      onClick={() => setCordoglioOpen(true)}
                      className={`flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-md bg-night-800 px-2 text-[14px] font-medium text-paper transition hover:bg-night-700 lg:min-h-[40px] ${m.omaggiNascosti ? "col-span-2 lg:col-span-1" : ""}`}
                    >
                      <Heart size={16} /> Lascia un Pensiero
                    </button>
                  )}
                  {!m.omaggiNascosti && (
                    <div className={m.cordogliNascosti ? "col-span-2 lg:col-span-1" : ""}>
                      <OmaggiVirtuali id={m.id} nome={m.nome} />
                    </div>
                  )}
                </div>
              )}
              <div className="mt-1 flex flex-wrap items-center justify-center gap-x-2 lg:mt-3 lg:border-t lg:border-line-soft lg:pt-2">
                <a href={waLink(m)} target="_blank" rel="noreferrer" className="inline-flex min-h-[40px] items-center gap-1.5 px-1 text-[13px] text-ink-soft transition hover:text-bronze-700">
                  <Share2 size={14} aria-hidden className="sm:hidden" /><span className="hidden sm:inline-flex"><WhatsAppIcon /></span> <span className="sm:hidden">Condividi</span><span className="hidden sm:inline">Condividi su WhatsApp</span>
                </a>
                <span className="text-ink-faint/70" aria-hidden="true">·</span>
                <CopiaLinkBtn m={m} etichetta="Copia link" className="inline-flex min-h-[40px] items-center gap-1.5 px-1 text-[13px] text-ink-soft transition hover:text-bronze-700" />
                <span className="text-ink-faint/70 lg:hidden" aria-hidden="true">·</span>
                <button onClick={() => setQrOpen(true)} className="inline-flex min-h-[40px] items-center gap-1.5 px-1 text-[13px] text-ink-soft transition hover:text-bronze-700 lg:hidden">
                  <QrCode size={14} aria-hidden /> Mostra QR
                </button>
              </div>
            </div>
          )}
        </div>

        {/* colonna informazioni */}
        <div className="min-w-0 lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <AvvisoTestuale m={m} />
          <h2 className="mb-3 mt-2 font-display text-[22px] font-semibold text-ink lg:mb-4 lg:mt-0 lg:text-[26px]">Il percorso del commiato</h2>
          <div className="rounded-lg border border-line-soft bg-white px-4 py-1 sm:px-5">
            {[
              m.partenza && {
                icon: <Clock size={18} />,
                label: "Chiusura feretro e partenza",
                rows: [
                  [m.partenza.data ? dataInLettere(m.partenza.data) : "", m.partenza.ora ? `ore ${m.partenza.ora}` : ""].filter(Boolean).join(" · "),
                  m.partenza.luogo,
                ],
                nota: m.partenza.chiusuraOra ? `Chiusura del feretro alle ore ${m.partenza.chiusuraOra}` : undefined,
                maps: m.partenza.maps,
                cerca: [m.partenza.luogo, m.comune],
              },
              haCameraArdente(m) && {
                icon: <Clock size={18} />,
                label: "Camera Ardente",
                rows: [m.cameraArdente.luogo, m.cameraArdente.indirizzo],
                orari: m.cameraArdente.orari,
                nota: m.cameraArdente.indicazioni,
                maps: m.mapsCameraArdente,
                cerca: [m.cameraArdente.luogo, m.cameraArdente.indirizzo, m.cameraArdente.indirizzo ? undefined : m.comune],
              },
              m.rosario && {
                icon: <IconRito size={18} />,
                label: "Santo Rosario",
                rows: [
                  [m.rosario.data ? dataInLettere(m.rosario.data) : "", m.rosario.ora ? `ore ${m.rosario.ora}` : ""].filter(Boolean).join(" · "),
                  m.rosario.luogo,
                ],
                maps: m.rosario.maps,
                cerca: [m.rosario.luogo, m.comune],
              },
              {
                icon: <IconRito size={18} />,
                label: m.rito === "Musulmano" ? "Preghiera / Cerimonia" : "Funerale / Cerimonia",
                rows: [`${m.funerale.giorno} · ore ${m.funerale.ora}`, m.funerale.luogo, m.funerale.indirizzo],
                nota: m.funerale.dettagli,
                calendario,
                maps: m.mapsFunerale,
                cerca: [m.funerale.luogo, m.funerale.indirizzo, m.funerale.indirizzo ? undefined : m.comune],
              },
              haCommiato(m) && {
                icon: <IconaLapide size={18} />,
                label: m.commiato.tipo === "Cremazione" ? "Cinerario / Cremazione" : m.commiato.tipo || "Sepoltura",
                rows: [
                  [m.sepoltura?.data ? dataInLettere(m.sepoltura.data) : "", m.sepoltura?.ora ? `ore ${m.sepoltura.ora}` : ""].filter(Boolean).join(" · "),
                  m.commiato.luogo,
                  m.commiato.cimitero,
                  m.sepoltura?.posizione,
                ],
                nota: m.sepoltura?.accompagnamento,
                maps: m.sepoltura?.maps,
                cerca: [m.commiato.cimitero || m.commiato.luogo, m.commiato.cimitero && m.commiato.luogo ? m.commiato.luogo : m.comune],
              },
            ]
              .filter((x): x is Exclude<typeof x, null | undefined | "" | false> => !!x)
              .map((blocco, i, tutti) => (
                <InfoBlock key={blocco.label} {...blocco} primo={i === 0} ultimo={i === tutti.length - 1} />
              ))}
          </div>

          {m.diretta && !archiviato && (
            <a
              href={m.diretta}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="mt-4 flex items-center gap-3 rounded-xl border border-bronze-500/60 bg-card px-5 py-4 transition hover:border-bronze-500 hover:bg-paper-deep/60"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-night-800 text-bronze-300">
                <Video size={18} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold text-ink">Segui la diretta della cerimonia</span>
                <span className="block text-[12px] text-ink-soft">
                  Per chi non può essere presente{nomeServizioDiretta(m.diretta) ? ` · si apre su ${nomeServizioDiretta(m.diretta)}` : " · si apre in un'altra pagina"}
                </span>
              </span>
              <ArrowRight size={16} className="shrink-0 text-bronze-600" />
            </a>
          )}

          {m.ringraziamento && (
            <section aria-label="La famiglia ringrazia" className="mt-6 rounded-xl border border-line bg-paper-deep/50 px-5 py-5">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-bronze-700">La famiglia ringrazia</p>
              <p className="mt-2 whitespace-pre-line font-display text-[17px] leading-relaxed text-ink">{m.ringraziamento}</p>
            </section>
          )}

          {m.epigrafe && <EpigrafeOriginale url={m.epigrafe} />}

          {/* Gruppo Pensieri (dietro flag) o elenco dei pensieri approvati; niente nei manifesti archiviati */}
          {archiviato || m.cordogliNascosti ? null : GruppoChatPensieri && isSupabaseConfigured() && !anteprima ? (
            <div className="mt-10">
              <Suspense fallback={null}>
                <GruppoChatPensieri manifestoId={m.id} manifestoNome={m.nome} />
              </Suspense>
            </div>
          ) : (
            <>
              <section className="mt-6 rounded-lg border border-line-soft bg-white p-4 lg:mt-8 lg:border-0 lg:bg-transparent lg:p-0">
              <h2 className="font-display text-[20px] font-semibold text-ink lg:text-[26px]">
                Pensieri e cordogli ({pensieriM.length})
              </h2>
              <ul className="mt-3 space-y-3 lg:mt-4">
                {pensieriM.length === 0 && (
                  <li className="text-center lg:rounded-lg lg:border lg:border-line-soft lg:bg-white lg:px-6 lg:py-6">
                    <p className="hidden text-[15px] text-ink lg:block">Nessun pensiero pubblicato</p>
                    {!anteprima && (
                      <button
                        onClick={() => setCordoglioOpen(true)}
                        className="inline-flex min-h-[40px] w-full items-center justify-center rounded-md border border-line bg-white px-4 text-[14px] font-medium text-ink transition hover:border-bronze-500 hover:text-bronze-700 lg:mt-3 lg:min-h-[36px] lg:w-auto"
                      >
                        Lascia tu il primo pensiero
                      </button>
                    )}
                  </li>
                )}
                {pensieriM.map((p, i) => (
                  <li key={i} className="rounded-lg border border-line-soft bg-white px-5 py-4 text-[13.5px] italic leading-relaxed text-ink-soft">
                    <span className="virgoletta-aperta">«</span>{p.testo}»
                    <span className="mt-1.5 block text-[11.5px] not-italic text-ink-faint">
                      — {p.nome}
                      {p.relazione ? `, ${p.relazione}` : ""} · {p.quando}
                    </span>
                  </li>
                ))}
              </ul>
              </section>
            </>
          )}
          <p className="mt-8 text-[12px] text-ink-faint">Pubblicato {m.pubblicato.toLowerCase()}</p>
        </div>

        <div className="space-y-4 lg:col-start-2 lg:row-start-2 lg:self-start">
          {/* agenzia: nome e logo portano alla scheda pubblica dell'impresa */}
          <div className="rounded-lg border border-line-soft bg-white p-4 lg:p-5">
            <p className="text-[13px] text-ink-soft lg:text-[12px] lg:font-semibold lg:uppercase lg:tracking-[0.06em]">Pratica curata da</p>
            {eUuid(m.agenzia) ? (
              <Link to={`/agenzia/${m.agenzia}`} className="group mt-1 flex items-center gap-3">
                {agenzia.logo && (
                  <LogoImpresa src={agenzia.logo} alt="" className="h-12 w-12 rounded-md border border-line p-0.5" />
                )}
                <span className="font-display text-[20px] font-semibold text-ink group-hover:text-bronze-700 group-hover:underline">
                  {agenzia.nome}
                </span>
              </Link>
            ) : (
              <p className="mt-1 font-display text-[20px] font-semibold text-ink">{agenzia.nome}</p>
            )}
            <ul className="mt-2 space-y-1 text-[14px] text-ink-soft">
              {agenzia.telefono && (
                <li>
                  <a href={hrefTelefono(agenzia.telefono) || `tel:${agenzia.telefono.replace(/\s/g, "")}`} className="hover:text-bronze-600">
                    {agenzia.telefono}
                  </a>
                </li>
              )}
              {agenzia.indirizzo && <li>{agenzia.indirizzo}</li>}
              {agenzia.email && (
                <li>
                  <a href={`mailto:${agenzia.email}`} className="hover:text-bronze-600">
                    {agenzia.email}
                  </a>
                </li>
              )}
            </ul>
            {eUuid(m.agenzia) && (
              <Link to={`/agenzia/${m.agenzia}`} className="mt-3 inline-flex items-center gap-1 text-[14px] text-bronze-700 hover:underline">
                Scheda impresa <ArrowRight size={14} />
              </Link>
            )}
          </div>

          {/* QR compatto solo su desktop: da telefono si condivide il link o si apre «Mostra QR» */}
          {!archiviato && (
            <div className="hidden rounded-lg border border-line-soft bg-white p-5 lg:block">
              <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-soft">QR Code Manifesto</p>
              <div className="mt-3 flex items-center gap-4">
                <span className="rounded-lg border border-line-soft p-1"><QrVisual url={`${urlManifesto(m)}?da=qr`} size={60} /></span>
                <p className="text-[14px] leading-snug text-ink-soft">Inquadra per visualizzare<br />dal cellulare</p>
              </div>
            </div>
          )}
        </div>
      </div>

      <Modal open={qrOpen} onClose={() => setQrOpen(false)} labelledBy="qr-manifesto-titolo">
        <ModalHeader id="qr-manifesto-titolo" title="QR Code Manifesto" sub="Fallo inquadrare a chi è con te per aprire il manifesto." onClose={() => setQrOpen(false)} />
        <div className="flex justify-center px-6 py-6">
          <QrVisual url={`${urlManifesto(m)}?da=qr`} size={220} />
        </div>
      </Modal>

      {!archiviato && !m.cordogliNascosti && <CordoglioModal manifesto={m} open={cordoglioOpen} onClose={() => setCordoglioOpen(false)} />}
    </div>
  );
}

/** Link a un manifesto non più consultabile (oltre 12 mesi, ritirato o inesistente). */
function ManifestoNonDisponibile({ errore }: { errore: boolean }) {
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
      <Helmet>
        <title>Manifesto non disponibile · Vicini</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      <Archive className="mx-auto mb-4 text-bronze-600" size={28} />
      <h1 className="font-display text-3xl font-semibold text-ink">
        {errore ? "Manifesto momentaneamente non raggiungibile" : "Manifesto non più disponibile"}
      </h1>
      <p className="mt-3 text-[14px] leading-relaxed text-ink-soft">
        {errore
          ? "Non riusciamo a caricare la pagina in questo momento. Controlla la connessione e riprova tra poco."
          : "Questo manifesto non è più consultabile: i manifesti restano visibili fino a un anno dalla cerimonia, oppure sono stati ritirati dall'impresa che li aveva pubblicati."}
      </p>
      <Link
        to="/bacheca"
        className="mt-6 inline-flex items-center gap-2 rounded-md border border-night-700 bg-night-800 px-4 py-2.5 text-[13px] font-semibold text-paper hover:border-bronze-500 hover:text-bronze-300"
      >
        Vai alla bacheca <ArrowRight size={14} />
      </Link>
    </div>
  );
}

/* ---------------- InfoBlock ---------------- */

function InfoBlock({
  icon,
  label,
  rows,
  orari,
  nota,
  calendario,
  maps,
  cerca,
  primo = false,
  ultimo = false,
}: {
  icon: React.ReactNode;
  label: string;
  rows: (string | undefined)[];
  orari?: string;
  nota?: string;
  /** Link «Aggiungi al calendario» (solo la cerimonia, se deve ancora svolgersi). */
  calendario?: string | null;
  /** Link https a Google Maps (facoltativo). */
  maps?: string;
  /** Luogo e indirizzo: senza link incollato dall'agenzia si cerca questo su Google Maps. */
  cerca?: (string | undefined)[];
  /** Prima e ultima tappa: la linea del percorso parte e finisce sulle icone. */
  primo?: boolean;
  ultimo?: boolean;
}) {
  const linkDiretto = maps && /^https:\/\//i.test(maps) ? maps : "";
  const linkRicerca = linkDiretto ? "" : linkMaps(...(cerca ?? []));
  const indicazioni = linkDiretto || linkRicerca;
  const testo = rows.filter(Boolean).join(" · ");
  return (
    <div className="flex gap-3.5">
      <div className="flex w-5 shrink-0 flex-col items-center" aria-hidden="true">
        <span className={`mb-1.5 h-3.5 w-px ${primo ? "" : "bg-line"}`} />
        <span className="text-ink-soft">{icon}</span>
        <span className={`mt-1.5 w-px flex-1 ${ultimo ? "" : "bg-line"}`} />
      </div>
      <div className={`min-w-0 flex-1 py-4 ${ultimo ? "" : "border-b border-line-soft"}`}>
        <div className="flex items-start justify-between gap-3">
          <p className="text-[12.5px] font-semibold uppercase tracking-[0.04em] text-ink">{label}</p>
          {indicazioni && (
            <a
              href={indicazioni}
              target="_blank"
              rel="noopener noreferrer nofollow"
              aria-label={`Indicazioni per ${label}. ${linkDiretto ? "Apri su Google Maps" : "Cerca su Google Maps"}`}
              className="-my-2 inline-flex min-h-[36px] shrink-0 items-center gap-1 text-[14px] text-bronze-700 hover:underline"
            >
              Indicazioni <ArrowRight size={13} aria-hidden />
            </a>
          )}
        </div>
        {testo && <p className="mt-0.5 text-[14px] leading-snug text-ink">{testo}</p>}
        {orari && <p className="mt-0.5 text-[14px] text-ink-soft">Orario: {orari}</p>}
        {nota && <p className="mt-1 text-[12.5px] italic leading-snug text-ink-faint">{nota}</p>}
        {calendario && (
          <a
            href={calendario}
            {...(calendario.startsWith("https:") ? { target: "_blank", rel: "noopener noreferrer nofollow" } : {})}
            className="-mb-2 mt-1 inline-flex min-h-[40px] items-center gap-1.5 text-[14px] text-bronze-700 hover:underline"
          >
            <CalendarPlus size={15} aria-hidden /> Aggiungi al calendario
          </a>
        )}
      </div>
    </div>
  );
}

function WhatsAppIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="lucide">
      <path d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.7-1.2A9 9 0 1 0 12 3Z" />
      <path d="M8.5 9.5c.5 2.5 3.5 5.5 6 6l1.5-1.5-2-1.2-1 .6c-1-.5-2-1.5-2.5-2.5l.6-1-1.2-2Z" fill="currentColor" stroke="none" />
    </svg>
  );
}

/* ---------------- Modale Cordoglio ---------------- */

function CordoglioModal({
  manifesto,
  open,
  onClose,
}: {
  manifesto: Manifesto;
  open: boolean;
  onClose: () => void;
}) {
  const toast = useToast();
  const pensieriM = usePensieriDi(manifesto);
  const [nome, setNome] = useState("");
  const [relazione, setRelazione] = useState("");
  const [testo, setTesto] = useState("");
  const [privato, setPrivato] = useState(false);
  const [recapito, setRecapito] = useState("");
  const [err, setErr] = useState<Record<string, string>>({});
  const [caricamento, setCaricamento] = useState(false);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    // Campo trappola: lo controlla il server (finge il successo e non salva).
    const trappola = bersaglioBot(e.currentTarget) ? "1" : null;
    const errs: Record<string, string> = {};
    if (nome.trim().length < 2) errs.nome = "Indica il tuo nome o quello della famiglia.";
    if (testo.trim().length < 5) errs.testo = "Scrivi qualche parola di cordoglio.";
    else if (testo.trim().length > 600) errs.testo = "Massimo 600 caratteri.";
    if (recapito.trim().length > 120) errs.recapito = "Massimo 120 caratteri.";
    setErr(errs);
    if (Object.keys(errs).length > 0) return;

    setCaricamento(true);

    // Se Supabase è configurato, salva nel database
    if (isSupabaseConfigured()) {
      const èUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(manifesto.id);
      if (èUuid) {
        const { error } = await supabase.rpc('lascia_pensiero', {
          p_manifesto: manifesto.id,
          p_nome: nome.trim(),
          p_relazione: relazione.trim() || null,
          p_testo: testo.trim(),
          p_trappola: trappola,
          p_privato: privato,
          p_recapito: recapito.trim() || null,
        });

        if (error) {
          console.error('Errore salvataggio pensiero:', error);
          const m = String(error.message || '');
          toast(
            /filtro di moderazione|Hai già inviato|Hai inviato molti|troppo lung|link|Indica il tuo nome|non trovato/i.test(m)
              ? m
              : "Errore nel salvataggio del pensiero. Riprova.",
          );
          setCaricamento(false);
          return;
        }
      }
      // Manifesti di esempio (id non UUID): il pensiero resta solo sulla pagina.
    }

    // Il pensiero NON compare subito: resta in attesa di approvazione.
    setNome(""); setRelazione(""); setTesto(""); setPrivato(false); setRecapito("");
    setCaricamento(false);
    onClose();
    toast(MESSAGGIO_PENSIERO_INVIATO);
  };

  return (
    <Modal open={open} onClose={onClose} labelledBy="cordoglio-title">
      <ModalHeader
        id="cordoglio-title"
        onClose={onClose}
        title={<span className="flex items-center gap-2"><Heart size={20} className="text-bronze-600" /> Lascia un pensiero</span>}
        sub={`In memoria di ${manifesto.nome} — sarà visibile dopo la verifica dell’agenzia`}
      />
      <form onSubmit={submit} className="relative space-y-4 px-6 py-5" noValidate>
        <CampoTrappola />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome" required error={err.nome}>
            <input value={nome} onChange={(e) => setNome(e.target.value)} className={inputCls(!!err.nome)} placeholder="Nome e cognome o famiglia" />
          </Field>
          <Field label="Legame" hint="facoltativo">
            <input value={relazione} onChange={(e) => setRelazione(e.target.value)} className={inputCls()} placeholder="Es. amici, colleghi, vicini…" />
          </Field>
        </div>
        <Field label="Il tuo pensiero" required error={err.testo}>
          <textarea
            value={testo}
            onChange={(e) => setTesto(e.target.value)}
            rows={4}
            maxLength={600}
            className={`${inputCls(!!err.testo)} resize-none`}
            placeholder="Poche parole sincere sono sufficienti…"
          />
        </Field>
        <label className="flex cursor-pointer items-start gap-3 text-[13px] text-ink-soft">
          <input type="checkbox" checked={privato} onChange={(e) => setPrivato(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-bronze-600" />
          <span>
            <strong className="block text-ink">Invia solo alla famiglia</strong>
            Il messaggio non comparirà sul manifesto: lo leggeranno solo l’agenzia e la famiglia.
          </span>
        </label>
        <Field label="Come contattarti" hint="facoltativo, visibile solo all’agenzia" error={err.recapito}>
          <input
            value={recapito}
            onChange={(e) => setRecapito(e.target.value)}
            maxLength={120}
            className={inputCls(!!err.recapito)}
            placeholder="Telefono o email, se vuoi essere ricontattato"
            autoComplete="off"
          />
        </Field>

        {pensieriM.length > 0 && (
          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.18em] text-ink-faint">
              Pensieri già lasciati ({pensieriM.length})
            </p>
            <ul className="nice-scroll max-h-44 space-y-2 overflow-y-auto pr-1">
              {pensieriM.map((p, i) => (
                <li key={i} className="rounded-md border border-line-soft bg-paper px-3.5 py-2.5 text-[12.5px] italic leading-relaxed text-ink-soft">
                  <span className="virgoletta-aperta">«</span>{p.testo}»
                  <span className="mt-1 block text-[11px] not-italic text-ink-faint">
                    — {p.nome}
                    {p.relazione ? `, ${p.relazione}` : ""} · {p.quando}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <button
          type="submit"
          disabled={caricamento}
          className="flex w-full items-center justify-center gap-2 rounded-md bg-night-800 px-4 py-3 text-sm font-semibold text-paper transition hover:bg-night-700 active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {caricamento ? (
            <>
              <Loader2 size={15} className="animate-spin" /> Invio...
            </>
          ) : (
            <>
              <Send size={15} /> Invia il pensiero
            </>
          )}
        </button>
        <p className="text-[11.5px] leading-relaxed text-ink-faint" data-testid="pensiero-informativa">
          Nome, legame e testo servono a pubblicare il pensiero dopo la verifica; il recapito lo vede solo l’agenzia. Leggi
          l’{" "}
          <Link to="/privacy#pensieri" target="_blank" rel="noopener" className="underline hover:text-ink">
            informativa privacy
          </Link>
          .
        </p>
      </form>
    </Modal>
  );
}