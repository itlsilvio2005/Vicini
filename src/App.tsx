import { useCallback, useEffect, useMemo, useRef, useState, Suspense } from "react";
import { lazyPagina } from "./lib/lazyPagina";
import {
  BrowserRouter,
  MemoryRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import {
  Phone,
  ScrollText,
  Landmark,
  Map as MapIcon,
  HeartHandshake,
  Lock,
  LogOut,
  CalendarClock,
  Menu,
  X,
  MessageCircle,
} from "lucide-react";
import { EMAIL_CONTATTO, REPERIBILITA, TITOLARE } from "./data";
import { rigaFooter } from "./lib/titolare";
import { LOGO_SCURO, ViciniLogoPeople } from "./components/icone";
import { ErrorBoundary, ToastProvider, useToast } from "./lib";
import { AuthProvider, useAuth } from "./lib/auth";
import { supabase, isSupabaseConfigured } from "./lib/supabase";
import { HelmetProvider } from "react-helmet-async";
import { Bacheca, ManifestoDettaglio } from "./Bacheca";
import { NonTrovata } from "./NonTrovata";
const AnteprimaManifesto = lazyPagina(() => import("./AnteprimaManifesto"), (m) => m.AnteprimaManifesto);
const Privacy = lazyPagina(() => import("./Privacy"), (m) => m.Privacy);
const Termini = lazyPagina(() => import("./Termini"), (m) => m.Termini);
const Famiglia = lazyPagina(() => import("./Famiglia"), (m) => m.Famiglia);
const Dpa = lazyPagina(() => import("./Dpa"), (m) => m.Dpa);
const Accreditamento = lazyPagina(() => import("./Accreditamento"), (m) => m.Accreditamento);
// Pagine del menu principale: piccole (2-12 KB compressi). Si scaricano in anticipo quando il browser
// è libero (vedi precaricaPagineMenu), così il clic sul menu le trova già pronte.
const caricaOggi = () => import("./Oggi");
const caricaImprese = () => import("./Imprese");
const caricaLuoghi = () => import("./Luoghi");
const caricaB2C = () => import("./B2C");
const Oggi = lazyPagina(() => caricaOggi(), (m) => m.Oggi);
const Imprese = lazyPagina(() => caricaImprese(), (m) => m.Imprese);
const AgenziaPubblica = lazyPagina(() => import("./AgenziaPubblica"), (m) => m.AgenziaPubblica);
const Luoghi = lazyPagina(() => caricaLuoghi(), (m) => m.Luoghi);
const B2C = lazyPagina(() => caricaB2C(), (m) => m.B2C);

function precaricaPagineMenu() {
  const avvia = () => {
    for (const carica of [caricaOggi, caricaImprese, caricaLuoghi, caricaB2C]) carica().catch(() => {});
  };
  try {
    // Risparmio dati attivo sul telefono: niente download anticipati.
    if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
  } catch {
    /* ignora */
  }
  if ("requestIdleCallback" in window) window.requestIdleCallback(avvia, { timeout: 4000 });
  else setTimeout(avvia, 2500);
}
const LoginUnificato = lazyPagina(() => import("./components/LoginUnificato"), (m) => m.LoginUnificato);
const DashboardAgenzia = lazyPagina(() => import("./components/DashboardAgenzia"), (m) => m.DashboardAgenzia);
const AreaAdmin = lazyPagina(() => import("./components/admin/AreaAdmin"), (m) => m.AreaAdmin);
const AssistenteVicini = lazyPagina(() => import("./components/AssistenteVicini"), (m) => m.AssistenteVicini);
const PannelloNotifiche = lazyPagina(() => import("./components/NotificheNucleo"), (m) => m.PannelloNotifiche);

const NAV = [
  { to: "/bacheca", label: "Bacheca Necrologi", short: "Necrologi", icon: <ScrollText size={16} /> },
  { to: "/oggi", label: "Funerali di oggi", short: "Oggi", icon: <CalendarClock size={16} /> },
  { to: "/imprese", label: "Imprese funebri", short: "Imprese", icon: <Landmark size={16} /> },
  { to: "/mappa", label: "Mappa", short: "Mappa", icon: <MapIcon size={16} /> },
  { to: "/volonta-nucleo", label: "La mia Volontà", short: "Volontà", icon: <HeartHandshake size={16} /> },
];

const TITOLI: Record<string, string> = {
  "/bacheca": "Necrologi",
  "/imprese": "Imprese funebri",
  "/mappa": "Mappa dei luoghi",
  "/volonta-nucleo": "Le mie volontà",
  "/area-riservata": "Area riservata",
  "/admin": "Amministrazione",
  "/agenzia": "Scheda dell'impresa",
  "/oggi": "Funerali di oggi e domani",
};

/* In alcuni iframe sandbox la History API non è disponibile:
   URL puliti dove possibile, router in memoria come fallback sicuro. */
const historyDisponibile = (() => {
  try {
    // replaceState: verifica che la History API funzioni senza aggiungere una voce alla cronologia
    window.history.replaceState(window.history.state, "", window.location.href);
    return true;
  } catch {
    return false;
  }
})();

function Shell() {
  const { utente, logout, caricamento: authInCorso } = useAuth();
  const [prefill, setPrefill] = useState<{ id: string; ts: number } | null>(null);
  const [menuAperto, setMenuAperto] = useState(false);
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    precaricaPagineMenu();
  }, []);

  /* Ogni rotta aggiorna titolo e posizione di scroll */
  useEffect(() => {
    setMenuAperto(false);
    const segmento = location.pathname.split("/")[1] || "bacheca";
    const base = "/" + segmento;
    try {
      const titolo = TITOLI[base === "/" ? "/bacheca" : base] ?? TITOLI["/bacheca"];
      document.title = `Vicini — ${titolo} · Provincia di Modena`;
    } catch {
      /* anteprime sandbox: ignora */
    }
    // Con un'àncora (es. /privacy#cookie) è la pagina a portarsi sulla sezione giusta.
    if (!location.hash) window.scrollTo({ top: 0, behavior: "instant" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  /* Visita anonima GDPR-safe per il pannello Admin: una per pagina aperta, quando si sa se chi naviga è l'admin (escluso) */
  const ultimaVisita = useRef("");
  useEffect(() => {
    if (authInCorso || ultimaVisita.current === location.pathname) return;
    ultimaVisita.current = location.pathname;
    const segmento = location.pathname.split("/")[1] || "bacheca";
    if (isSupabaseConfigured() && utente?.ruolo !== "admin" && segmento !== "admin" && segmento !== "anteprima-manifesto") {
      if (segmento === "manifesto") {
        supabase.rpc("registra_interazione", { p_evento: "apertura_manifesto" }).then(() => {});
      } else {
        supabase.rpc("registra_interazione", { p_evento: `visita_${segmento}` }).then(() => {});
      }
    }
  }, [location.pathname, authInCorso, utente?.ruolo]);

  const scegliAgenzia = useCallback(
    (id: string) => {
      setPrefill({ id, ts: Date.now() });
      navigate("/volonta-nucleo");
    },
    [navigate]
  );

  const esci = useCallback(async () => {
    await logout();
    toast("Sessione chiusa. L'area agenzia è di nuovo protetta.", "info");
    navigate("/login");
  }, [logout, toast, navigate]);

  const oggi = useMemo(
    () =>
      new Date().toLocaleDateString("it-IT", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      }),
    []
  );

  const sezioneCorrente = "/" + (location.pathname.split("/")[1] ?? "bacheca");
  // Area agenzia e area super-admin hanno il loro guscio (barra laterale): niente intestazione e piè di pagina del sito.
  const areaGestionale = sezioneCorrente === "/dashboard-agenzia" || sezioneCorrente === "/admin" || sezioneCorrente === "/anteprima-manifesto";

  // Se una pagina va in errore resta visibile il resto del sito e basta cambiare pagina per proseguire.
  const rotte = (
    <ErrorBoundary pagina={location.pathname}>
      <Routes>
        <Route path="/" element={<Navigate to="/bacheca" replace />} />
        <Route
          path="/bacheca"
          element={<Bacheca />}
        />
        <Route
          path="/bacheca/:comune"
          element={<Bacheca />}
        />
        <Route
          path="/manifesto/:id"
          element={<ManifestoDettaglio />}
        />
        <Route path="/oggi" element={<Oggi />} />
        <Route path="/anteprima-manifesto" element={<AnteprimaManifesto />} />
        <Route path="/imprese" element={<Imprese onScegli={scegliAgenzia} />} />
        <Route path="/agenzia/:id" element={<AgenziaPubblica />} />
        <Route path="/mappa" element={<Luoghi />} />
        <Route path="/volonta-nucleo" element={<B2C prefillAgenzia={prefill} />} />
        <Route path="/login" element={<LoginUnificato />} />
        <Route path="/dashboard-agenzia" element={<DashboardAgenzia />} />
        <Route path="/dashboard-agenzia/:sezione" element={<DashboardAgenzia />} />
        <Route
          path="/area-privata"
          element={utente?.ruolo === "admin" ? <Navigate to="/admin" replace /> : <B2C prefillAgenzia={null} />}
        />
        <Route
          path="/area-riservata"
          element={
            authInCorso ? (
              <div className="py-24 text-center text-sm text-ink-faint" role="status">Caricamento…</div>
            ) : utente ? (
              utente.ruolo === "agenzia" ? (
                <Navigate to="/dashboard-agenzia" replace />
              ) : utente.ruolo === "admin" ? (
                <Navigate to="/admin" replace />
              ) : location.search.includes("agenzia=1") ? (
                // Accesso dalla scheda Agenzia: l'area agenzia accetta gli inviti dei collaboratori
                // e manda chi non è accreditato su /accreditamento.
                <Navigate to="/dashboard-agenzia" replace />
              ) : (
                <Navigate to="/area-privata" replace />
              )
            ) : (
              <Navigate to="/login" replace />
            )
          }
        />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/termini" element={<Termini />} />
        <Route path="/dpa" element={<Dpa />} />
        <Route path="/accreditamento" element={<Accreditamento />} />
        <Route path="/cookie" element={<Navigate to="/privacy#cookie" replace />} />
        <Route path="/famiglia/:token" element={<Famiglia />} />
        <Route path="/admin" element={<AreaAdmin />} />
        <Route path="/admin/:sezione" element={<AreaAdmin />} />
        <Route path="*" element={<NonTrovata />} />
      </Routes>
    </ErrorBoundary>
  );

  if (areaGestionale) {
    return (
      <Suspense
        fallback={<div className="flex min-h-screen items-center justify-center text-sm text-ink-faint" role="status">Caricamento…</div>}
      >
        {rotte}
      </Suspense>
    );
  }

  return (
    <div className="paper-ambient flex min-h-screen flex-col">
      {/* ---------- Header sticky: una riga su desktop, logo + Accedi + menu su telefono ---------- */}
      <header className="sticky top-0 z-50 border-b border-night-700/80 bg-night-900">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
          <button onClick={() => navigate("/bacheca")} className="group flex shrink-0 items-center gap-2.5 text-left" aria-label="Vicini, torna ai necrologi">
            <ViciniLogoPeople className="h-8 w-8" {...LOGO_SCURO} />
            <span className="font-display text-[25px] font-bold leading-none text-white">Vicini</span>
          </button>

          <nav className="hidden flex-1 items-center justify-center gap-1 lg:flex" aria-label="Sezioni della piattaforma">
            {NAV.map((t) => {
              const active = sezioneCorrente === t.to;
              return (
                <button
                  key={t.to}
                  onClick={() => navigate(t.to)}
                  aria-current={active ? "page" : undefined}
                  className={`relative flex h-16 items-center px-3.5 text-[14px] font-normal transition-colors ${
                    active ? "text-bronze-300" : "text-paper/90 hover:text-paper"
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </nav>

          <div className="ml-auto flex shrink-0 items-center gap-2 lg:ml-0">
            {utente && <PannelloNotifiche />}
            {REPERIBILITA && (
              <a
                href={`tel:${REPERIBILITA.replace(/\s/g, "")}`}
                className="hidden min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-md border border-night-600 px-3 py-1.5 text-[13px] font-semibold text-bronze-300 transition hover:border-bronze-500 hover:text-bronze-200 xl:flex"
                title={`Reperibilità 24h · ${oggi}`}
              >
                <Phone size={14} /> {REPERIBILITA}
              </a>
            )}
            <button
              onClick={() => navigate("/area-riservata")}
              aria-current={sezioneCorrente === "/area-riservata" || sezioneCorrente === "/login" ? "page" : undefined}
              className="flex min-h-[36px] items-center gap-1.5 rounded-md border border-bronze-500/80 px-3.5 text-[14px] font-normal text-bronze-300 transition hover:border-bronze-400 hover:bg-bronze-500/10 hover:text-bronze-200"
            >
              {utente ? (
                <>
                  <span className="h-1.5 w-1.5 rounded-full bg-[#7fbf9a]" aria-hidden="true" /> La mia area
                </>
              ) : (
                "Accedi"
              )}
            </button>
            <button
              onClick={() => setMenuAperto(true)}
              aria-label="Menu del sito"
              aria-expanded={menuAperto}
              className="grid h-11 w-11 place-items-center rounded-md text-paper transition hover:bg-night-800 lg:hidden"
            >
              <Menu size={22} />
            </button>
          </div>
        </div>
      </header>

      {/* ---------- Cassetto del menu su telefono e tablet ---------- */}
      {menuAperto && (
        <div className="fixed inset-0 z-[60] lg:hidden" role="dialog" aria-modal="true" aria-label="Menu del sito">
          <button className="absolute inset-0 bg-night-950/60" aria-label="Chiudi il menu" onClick={() => setMenuAperto(false)} />
          <div className="absolute inset-y-0 right-0 flex w-[min(20rem,86vw)] flex-col bg-night-900 text-paper shadow-2xl">
            <div className="flex h-16 items-center justify-between border-b border-night-700 px-4">
              <span className="font-display text-xl font-semibold">Menu</span>
              <button onClick={() => setMenuAperto(false)} aria-label="Chiudi il menu" className="grid h-11 w-11 place-items-center rounded-md hover:bg-night-800">
                <X size={22} />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-2 py-3" aria-label="Sezioni del sito">
              {[...NAV, { to: "/area-riservata", label: utente ? "La mia area" : "Accedi", icon: <Lock size={18} /> }].map((t) => {
                const active = sezioneCorrente === t.to;
                return (
                  <button
                    key={t.to}
                    onClick={() => navigate(t.to)}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-[48px] w-full items-center gap-3 rounded-md px-3 text-left text-[15px] font-semibold transition ${
                      active ? "bg-night-800 text-bronze-300" : "text-paper/90 hover:bg-night-800"
                    }`}
                  >
                    <span className={active ? "text-bronze-400" : "text-mist"}>{t.icon}</span>
                    {t.label}
                  </button>
                );
              })}
              <button
                onClick={() => {
                  setMenuAperto(false);
                  window.dispatchEvent(new Event("vicini:apri-assistente"));
                }}
                className="mt-2 flex min-h-[48px] w-full items-center gap-3 rounded-md border-t border-night-700 px-3 pt-1 text-left text-[15px] font-semibold text-paper/90 hover:bg-night-800"
              >
                <MessageCircle size={18} className="text-mist" /> Hai una domanda?
              </button>
            </nav>
            {REPERIBILITA && (
              <a
                href={`tel:${REPERIBILITA.replace(/\s/g, "")}`}
                className="m-4 flex min-h-[48px] items-center justify-center gap-2 rounded-md border border-night-600 text-[14px] font-semibold text-bronze-300"
              >
                <Phone size={16} /> Reperibilità 24h · {REPERIBILITA}
              </a>
            )}
          </div>
        </div>
      )}

      {/* ---------- Vista attiva ---------- */}
      <main className="flex-1">
        {/* Confine di caricamento DENTRO <main>: mentre arriva il codice di una pagina restano visibili
            intestazione e piè di pagina e compare subito "Caricamento…", invece del vecchio schermo fermo. */}
        <Suspense
          fallback={
            <div data-testid="caricamento-pagina" className="py-24 text-center text-sm text-ink-faint" role="status">
              Caricamento…
            </div>
          }
        >
          {rotte}
        </Suspense>
      </main>

      <Suspense fallback={null}>
        <AssistenteVicini />
      </Suspense>

      {/* ---------- Footer persistente ---------- */}
      <footer className="border-t-2 border-bronze-600 bg-night-950 text-mist">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 sm:px-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-sm">
            <div className="flex items-center gap-2.5">
              <ViciniLogoPeople className="h-7 w-7" {...LOGO_SCURO} />
              <span className="font-display text-xl font-bold text-white">Vicini</span>
              <span className="text-[11px] uppercase tracking-[0.22em] text-mist">Provincia di Modena</span>
            </div>
            <p className="mt-3 text-[12.5px] leading-relaxed text-mist/90">
              Vicini è una bacheca digitale indipendente dedicata alla consultazione dei necrologi locali. Gli avvisi sono
              inseriti sotto la responsabilità delle imprese di onoranze funebri accreditate. Per richieste di rettifica o
              rimozione:{" "}
              <a href={`mailto:${EMAIL_CONTATTO}`} className="link-rule font-semibold text-bronze-300 hover:text-bronze-200">
                {EMAIL_CONTATTO}
              </a>
            </p>
            <button
              onClick={() => navigate("/accreditamento")}
              className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-md py-2 text-left leading-snug border border-night-600 px-4 text-[12.5px] font-semibold text-bronze-300 transition hover:border-bronze-500 hover:text-bronze-200"
            >
              Sei un&apos;impresa funebre? Richiedi l&apos;accreditamento
            </button>
          </div>

          <div className="grid grid-cols-2 gap-8 text-[12.5px] sm:grid-cols-3">
            <div>
              <p className="mb-2.5 text-[11px] font-bold uppercase tracking-[0.2em] text-bronze-400">Sezioni</p>
              <ul className="space-y-1.5">
                {NAV.map((t) => (
                  <li key={t.to}>
                    <button onClick={() => navigate(t.to)} className="link-rule text-paper/85 transition hover:text-bronze-300">
                      {t.label}
                    </button>
                  </li>
                ))}
                <li>
                  <button onClick={() => navigate("/area-riservata")} className="link-rule text-paper/85 transition hover:text-bronze-300">
                    {utente ? "La mia area" : "Accedi"}
                  </button>
                </li>
              </ul>
            </div>
            <div>
              <p className="mb-2.5 text-[11px] font-bold uppercase tracking-[0.2em] text-bronze-400">Comuni</p>
              <ul className="space-y-1.5">
                {["Modena", "Nonantola", "Vignola", "Carpi", "Formigine", "Sassuolo"].map((c) => (
                  <li key={c}>
                    <button
                      onClick={() => navigate(`/bacheca/${c.toLowerCase()}`)}
                      className="link-rule text-paper/85 transition hover:text-bronze-300"
                    >
                      {c}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="mb-2.5 text-[11px] font-bold uppercase tracking-[0.2em] text-bronze-400">Contatti</p>
              <ul className="space-y-1.5">
                {REPERIBILITA && (
                  <li>
                    Reperibilità:{" "}
                    <a href={`tel:${REPERIBILITA.replace(/\s/g, "")}`} className="font-semibold text-bronze-300">
                      {REPERIBILITA}
                    </a>
                  </li>
                )}
                <li>
                  <a href={`mailto:${EMAIL_CONTATTO}`} className="link-rule text-paper/85 hover:text-bronze-300">
                    {EMAIL_CONTATTO}
                  </a>
                </li>
                <li>
                  <button onClick={() => window.dispatchEvent(new Event("vicini:apri-assistente"))} className="link-rule text-paper/85 transition hover:text-bronze-300">
                    Hai una domanda?
                  </button>
                </li>
                <li>
                  <button onClick={() => navigate("/privacy")} className="link-rule text-paper/85 transition hover:text-bronze-300">
                    Informativa privacy
                  </button>
                </li>
                <li>
                  <button onClick={() => navigate("/privacy#cookie")} className="link-rule text-paper/85 transition hover:text-bronze-300">
                    Cookie
                  </button>
                </li>
                <li>
                  <button onClick={() => navigate("/termini")} className="link-rule text-paper/85 transition hover:text-bronze-300">
                    Termini d’uso
                  </button>
                </li>
                {utente ? (
                  <li>
                    <button
                      onClick={esci}
                      className="flex items-center gap-1.5 text-[12px] font-semibold text-bronze-300 hover:text-bronze-200"
                    >
                      <LogOut size={12} /> Esci ({utente.email})
                    </button>
                  </li>
                ) : null}
              </ul>
            </div>
          </div>
        </div>
        <div className="border-t border-night-800">
          <p className="mx-auto max-w-7xl px-4 py-4 text-[11px] text-mist/70 sm:px-6">
            {rigaFooter(TITOLARE, new Date().getFullYear())}
          </p>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  const Router = historyDisponibile ? BrowserRouter : MemoryRouter;
  return (
    <HelmetProvider>
      <ErrorBoundary>
        <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-stone-500 text-sm">Caricamento...</div>}>
          <AuthProvider>
            <ToastProvider>
              {/* useTransitions={false}: il cambio pagina è immediato. Con le transizioni (predefinite in
                  React Router 7) il browser restava sulla pagina vecchia, senza alcun segnale, finché il
                  codice della nuova pagina non era scaricato: su rete lenta sembrava bloccato. */}
              <Router useTransitions={false}>
                <Shell />
              </Router>
            </ToastProvider>
          </AuthProvider>
        </Suspense>
      </ErrorBoundary>
    </HelmetProvider>
  );
}