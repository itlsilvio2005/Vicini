import { useCallback, useEffect, useMemo, useState, lazy, Suspense } from "react";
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
  Flame,
  Phone,
  ScrollText,
  Landmark,
  Map as MapIcon,
  HeartHandshake,
  Lock,
  LogOut,
} from "lucide-react";
import { EMAIL_CONTATTO, REPERIBILITA } from "./data";
import { ErrorBoundary, ToastProvider, useToast } from "./lib";
import { AuthProvider, useAuth } from "./lib/auth";
import { supabase, isSupabaseConfigured } from "./lib/supabase";
import { HelmetProvider } from "react-helmet-async";
import { Bacheca, ManifestoDettaglio } from "./Bacheca";
import { Privacy } from "./Privacy";
import { Termini } from "./Termini";
import { Famiglia } from "./Famiglia";
const AnteprimaManifesto = lazy(() => import("./AnteprimaManifesto").then((m) => ({ default: m.AnteprimaManifesto })));
const Dpa = lazy(() => import("./Dpa").then((m) => ({ default: m.Dpa })));
const Oggi = lazy(() => import("./Oggi").then((m) => ({ default: m.Oggi })));
const Imprese = lazy(() => import("./Imprese").then((m) => ({ default: m.Imprese })));
const AgenziaPubblica = lazy(() => import("./AgenziaPubblica").then((m) => ({ default: m.AgenziaPubblica })));
const Luoghi = lazy(() => import("./Luoghi").then((m) => ({ default: m.Luoghi })));
const B2C = lazy(() => import("./B2C").then((m) => ({ default: m.B2C })));
const LoginUnificato = lazy(() => import("./components/LoginUnificato").then((m) => ({ default: m.LoginUnificato })));
const DashboardAgenzia = lazy(() => import("./components/DashboardAgenzia").then((m) => ({ default: m.DashboardAgenzia })));
const AreaAdmin = lazy(() => import("./components/admin/AreaAdmin").then((m) => ({ default: m.AreaAdmin })));
const AssistenteVicini = lazy(() => import("./components/AssistenteVicini").then((m) => ({ default: m.AssistenteVicini })));
const PannelloNotifiche = lazy(() => import("./components/NotificheNucleo").then((m) => ({ default: m.PannelloNotifiche })));

const NAV = [
  { to: "/bacheca", label: "Bacheca Manifesti", short: "Bacheca", icon: <ScrollText size={16} /> },
  { to: "/imprese", label: "Le imprese del luogo", short: "Imprese", icon: <Landmark size={16} /> },
  { to: "/mappa", label: "Mappa & Luoghi del Territorio", short: "Mappa", icon: <MapIcon size={16} /> },
  { to: "/volonta-nucleo", label: "Le Mie Volontà & Il Nucleo", short: "Volontà", icon: <HeartHandshake size={16} /> },
  { to: "/area-riservata", label: "Area Riservata", short: "Area", icon: <Lock size={16} /> },
];

const TITOLI: Record<string, string> = {
  "/bacheca": "Bacheca Manifesti",
  "/imprese": "Le imprese del luogo",
  "/mappa": "Mappa & Luoghi del Territorio",
  "/volonta-nucleo": "Le Mie Volontà & Il Nucleo",
  "/area-riservata": "Area Riservata",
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
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  /* Ogni rotta aggiorna titolo, posizione di scroll e registra la visita anonima */
  useEffect(() => {
    const segmento = location.pathname.split("/")[1] || "bacheca";
    const base = "/" + segmento;
    try {
      const titolo = TITOLI[base === "/" ? "/bacheca" : base] ?? TITOLI["/bacheca"];
      document.title = `Vicini — ${titolo} · Provincia di Modena`;
    } catch {
      /* anteprime sandbox: ignora */
    }
    try {
      window.scrollTo({ top: 0 });
    } catch {
      window.scrollTo(0, 0);
    }

    // Tracciamento anonimo GDPR-safe per il pannello Admin (esclude le navigazioni dell'admin stesso)
    if (isSupabaseConfigured() && utente?.ruolo !== "admin" && segmento !== "admin" && segmento !== "anteprima-manifesto") {
      if (segmento === "manifesto") {
        supabase.rpc("registra_interazione", { p_evento: "apertura_manifesto" }).then(() => {});
      } else {
        supabase.rpc("registra_interazione", { p_evento: `visita_${segmento}` }).then(() => {});
      }
    }
  }, [location.pathname, utente?.ruolo]);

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

  const rotte = (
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
        <Route path="/cookie" element={<Navigate to="/privacy#cookie" replace />} />
        <Route path="/famiglia/:token" element={<Famiglia />} />
        <Route path="/admin" element={<AreaAdmin />} />
        <Route path="/admin/:sezione" element={<AreaAdmin />} />
        <Route path="*" element={<Navigate to="/bacheca" replace />} />
      </Routes>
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
      {/* ---------- Header sticky con Tab Bar ---------- */}
      <header className="sticky top-0 z-50 border-b border-night-700 bg-night-900/95 shadow-lg shadow-night-950/30 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 pt-2 sm:gap-4 sm:px-6 sm:pt-3">
          <button onClick={() => navigate("/bacheca")} className="group flex items-center gap-3 text-left">
            <span className="grid h-9 w-9 place-items-center rounded-lg sm:h-10 sm:w-10 border border-bronze-500/60 bg-night-800 transition group-hover:border-bronze-400">
              <Flame size={19} className="text-bronze-400" />
            </span>
            <span className="leading-none">
              <span className="block font-display text-[24px] font-semibold sm:text-[26px] tracking-wide text-paper">Vicini</span>
              <span className="mt-1 hidden text-[10px] font-semibold uppercase tracking-[0.28em] text-mist sm:block">
                Servizi funebri · Modena
              </span>
            </span>
          </button>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {/* Pannello Notifiche (solo per utenti loggati) */}
            {utente && <PannelloNotifiche />}

            {/* Reperibilità 24h solo se il numero è configurato (VITE_REPERIBILITA) e quindi verificato. */}
            {REPERIBILITA && (
              <>
                <p className="hidden items-center gap-2 text-[11.5px] text-mist lg:flex">
                  <span className="blink-dot inline-block h-1.5 w-1.5 rounded-full bg-bronze-400" />
                  Reperibilità 24h · {oggi}
                </p>
                <a
                  href={`tel:${REPERIBILITA.replace(/\s/g, "")}`}
                  className="flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-md border border-night-600 px-3 py-1.5 text-[13px] font-semibold text-bronze-300 transition hover:border-bronze-500 hover:text-bronze-200"
                >
                  <Phone size={14} /> <span className="sm:hidden">Chiama 24h</span><span className="hidden sm:inline">{REPERIBILITA}</span>
                </a>
              </>
            )}
          </div>
        </div>

        {/* Tab bar */}
        <div className="mt-2 border-t border-night-800 sm:mt-3">
          <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 sm:px-6">
            <nav className="nice-scroll flex flex-1 gap-0 overflow-x-auto sm:gap-1" aria-label="Sezioni della piattaforma">
              {NAV.map((t, idx) => {
                const active = sezioneCorrente === t.to;
                return (
                  <button
                    key={t.to}
                    onClick={() => navigate(t.to)}
                    aria-current={active ? "page" : undefined}
                    className={`relative flex shrink-0 items-center gap-1.5 px-1.5 pb-3 pt-2.5 text-[12.5px] font-semibold tracking-wide transition-colors sm:gap-2 sm:px-3 sm:text-[13px] ${
                      active ? "text-bronze-300" : "text-mist hover:text-paper"
                    }`}
                  >
                    <span className={`hidden font-display text-[11px] italic sm:inline ${active ? "text-bronze-400" : "text-mist-dark"}`}>
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <span className={`${active ? "text-bronze-400" : "hidden text-mist-dark sm:inline"}`}>{t.icon}</span>
                    <span className="hidden md:inline">{t.label}</span>
                    <span className="md:hidden">{t.short}</span>
                    {t.to === "/area-riservata" && utente && (
                      <span className="h-1.5 w-1.5 rounded-full bg-[#7fbf9a]" title="Accesso attivo" />
                    )}
                    <span
                      className={`absolute inset-x-1 bottom-0 h-[3px] origin-left rounded-t-full bg-gradient-to-r from-bronze-600 via-bronze-400 to-bronze-600 transition-transform duration-300 ${
                        active ? "scale-x-100" : "scale-x-0"
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </nav>
            <p className="hidden shrink-0 pb-2.5 font-display text-sm italic tracking-wide text-mist lg:block">
              sezione{" "}
              <span className="text-bronze-300">
                {String(Math.max(1, NAV.findIndex((t) => t.to === sezioneCorrente) + 1)).padStart(2, "0")}
              </span>{" "}
              / 05
            </p>
          </div>
        </div>
      </header>

      {/* ---------- Vista attiva ---------- */}
      <main className="flex-1">
        {rotte}
      </main>

      <Suspense fallback={null}>
        <AssistenteVicini />
      </Suspense>

      {/* ---------- Footer persistente ---------- */}
      <footer className="border-t-2 border-bronze-600 bg-night-950 text-mist">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 sm:px-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-sm">
            <div className="flex items-center gap-2.5">
              <Flame size={18} className="text-bronze-400" />
              <span className="font-display text-xl font-semibold text-paper">Vicini</span>
              <span className="text-[10px] uppercase tracking-[0.22em] text-mist">Provincia di Modena</span>
            </div>
            <p className="mt-3 text-[12.5px] leading-relaxed text-mist/90">
              Vicini è una bacheca digitale indipendente dedicata alla consultazione dei necrologi locali. Gli avvisi sono
              inseriti sotto la responsabilità delle imprese di onoranze funebri accreditate. Per richieste di rettifica o
              rimozione:{" "}
              <a href={`mailto:${EMAIL_CONTATTO}`} className="link-rule font-semibold text-bronze-300 hover:text-bronze-200">
                {EMAIL_CONTATTO}
              </a>
            </p>
          </div>

          <div className="grid grid-cols-2 gap-8 text-[12.5px] sm:grid-cols-3">
            <div>
              <p className="mb-2.5 text-[10px] font-bold uppercase tracking-[0.2em] text-bronze-400">Sezioni</p>
              <ul className="space-y-1.5">
                {NAV.map((t) => (
                  <li key={t.to}>
                    <button onClick={() => navigate(t.to)} className="link-rule text-paper/85 transition hover:text-bronze-300">
                      {t.short}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="mb-2.5 text-[10px] font-bold uppercase tracking-[0.2em] text-bronze-400">Comuni</p>
              <ul className="space-y-1.5">
                <li>
                  <button onClick={() => navigate("/oggi")} className="link-rule font-semibold text-paper transition hover:text-bronze-300">
                    Funerali di oggi
                  </button>
                </li>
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
              <p className="mb-2.5 text-[10px] font-bold uppercase tracking-[0.2em] text-bronze-400">Contatti</p>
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
            Vicini — progetto per la provincia di Modena · © 2026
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
              <Router>
                <Shell />
              </Router>
            </ToastProvider>
          </AuthProvider>
        </Suspense>
      </ErrorBoundary>
    </HelmetProvider>
  );
}