import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { segnalaErrore } from "./lib/errori";
import { eErroreCaricamentoModulo, ricaricaPerVersioneNuova } from "./lib/versioneNuova";

/* ================= Reveal on scroll ================= */

export function Reveal({
  children,
  className = "",
  delay = 0,
  as: Tag = "div",
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  as?: "div" | "section" | "article" | "li" | "span";
}) {
  const ref = useRef<HTMLElement | null>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setInView(true);
          io.disconnect();
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <Tag
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ref={ref as any}
      className={`reveal ${inView ? "is-in" : ""} ${className}`}
      style={{ ["--rv-delay" as string]: `${delay}ms` }}
    >
      {children}
    </Tag>
  );
}

/* ================= Modal shell ================= */

export function Modal({
  open,
  onClose,
  children,
  wide = false,
  labelledBy,
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
  labelledBy?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;
  // Portal su <body>: così z-[90] vale per tutta la pagina e la finestra resta sopra
  // il bottone dell'assistente (fixed, z-50) anche se aperta dentro una sezione
  // che crea un proprio contesto di sovrapposizione (es. la mappa in Luoghi).
  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center p-0 sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
    >
      <div className="anim-fade absolute inset-0 bg-night-950/70 backdrop-blur-[3px]" onClick={onClose} />
      <div
        className={`anim-rise relative max-h-[92dvh] w-full overflow-y-auto nice-scroll rounded-t-2xl border border-line bg-card shadow-2xl sm:rounded-xl ${
          wide ? "sm:max-w-3xl" : "sm:max-w-lg"
        }`}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function ModalHeader({
  title,
  sub,
  onClose,
  id,
}: {
  title: React.ReactNode;
  sub?: React.ReactNode;
  onClose: () => void;
  id?: string;
}) {
  return (
    <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-line-soft bg-card/95 px-6 py-4 backdrop-blur">
      <div>
        <h3 id={id} className="font-display text-2xl font-semibold leading-tight text-ink">
          {title}
        </h3>
        {sub && <p className="mt-0.5 text-xs text-ink-faint">{sub}</p>}
      </div>
      <button
        onClick={onClose}
        aria-label="Chiudi"
        className="rounded-md border border-line bg-paper p-1.5 text-ink-soft transition hover:border-bronze-500 hover:text-bronze-600"
      >
        <X size={16} />
      </button>
    </div>
  );
}

/* ================= Toast ================= */

type Toast = { id: number; msg: string; tone: "ok" | "info" };
const ToastCtx = createContext<(msg: string, tone?: "ok" | "info") => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((msg: string, tone: "ok" | "info" = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, msg, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-5 left-1/2 z-[120] flex w-full max-w-md -translate-x-1/2 flex-col items-center gap-2 px-4">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`anim-rise pointer-events-auto flex w-full items-center gap-3 rounded-lg border px-4 py-3 text-sm shadow-xl ${
              t.tone === "ok"
                ? "border-bronze-500/50 bg-night-900 text-paper"
                : "border-line bg-card text-ink"
            }`}
          >
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                t.tone === "ok" ? "bg-bronze-400" : "bg-ink-faint"
              }`}
            />
            <span className="leading-snug">{t.msg}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ================= Section heading ================= */

export function SectionHeading({
  num,
  kicker,
  title,
  sub,
  light = false,
}: {
  num: string;
  kicker: string;
  title: React.ReactNode;
  sub?: React.ReactNode;
  light?: boolean;
}) {
  return (
    <Reveal className="mb-10">
      <div className="flex items-center gap-3">
        <span className={`font-display text-lg italic ${light ? "text-bronze-300" : "text-bronze-600"}`}>
          {num}
        </span>
        <span
          className={`text-[11px] font-semibold uppercase tracking-[0.22em] ${
            light ? "text-mist" : "text-ink-faint"
          }`}
        >
          {kicker}
        </span>
        <span className={`h-px flex-1 ${light ? "bg-night-600" : "bg-line"}`} />
      </div>
      <h2
        className={`mt-4 font-display text-4xl font-semibold leading-[1.05] sm:text-5xl ${
          light ? "text-paper" : "text-ink"
        }`}
      >
        {title}
      </h2>
      {sub && (
        <p className={`mt-3 max-w-2xl text-[15px] leading-relaxed ${light ? "text-mist" : "text-ink-soft"}`}>
          {sub}
        </p>
      )}
    </Reveal>
  );
}

/* ================= Monogram medallion ================= */

export function Monogram({ initials: ini, size = 76 }: { initials: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 76 76" aria-hidden="true" className="shrink-0">
      <circle cx="38" cy="38" r="36" fill="#101d33" />
      <circle cx="38" cy="38" r="36" fill="none" stroke="#c7a262" strokeWidth="1.4" />
      <circle cx="38" cy="38" r="30.5" fill="none" stroke="#c7a262" strokeWidth="0.7" opacity="0.65" />
      <circle cx="38" cy="38" r="27" fill="none" stroke="#ddc38d" strokeWidth="0.4" opacity="0.35" />
      <text
        x="38"
        y="46.5"
        textAnchor="middle"
        fontFamily="Playfair Display, Georgia, serif"
        fontSize="27"
        fontWeight="600"
        fill="#ecdcba"
      >
        {ini}
      </text>
      <path d="M24 58c4.6 2.2 9.2 3.2 14 3.2s9.4-1 14-3.2" fill="none" stroke="#c7a262" strokeWidth="0.8" opacity="0.8" />
      <path d="M24 18c4.6-2.2 9.2-3.2 14-3.2s9.4 1 14 3.2" fill="none" stroke="#c7a262" strokeWidth="0.8" opacity="0.8" />
    </svg>
  );
}

/* ================= QR code reale ================= */

/** QR code scansionabile che punta a `url` (usa qrcode.react). */
export function QrVisual({ url, size = 116 }: { url: string; size?: number }) {
  return (
    <span className="inline-block rounded-sm bg-[#fbf8f0] p-1.5" role="img" aria-label="QR code del manifesto">
      <QRCodeSVG value={url} size={size} level="M" bgColor="#fbf8f0" fgColor="#1c2b45" marginSize={0} />
    </span>
  );
}

/* ================= Form primitives ================= */

export function Field({
  label,
  required,
  error,
  children,
  hint,
}: {
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-baseline justify-between text-xs font-semibold uppercase tracking-[0.14em] text-ink-soft">
        <span>
          {label} {required && <><span className="text-bronze-600" aria-hidden="true">*</span><span className="sr-only"> (obbligatorio)</span></>}
        </span>
        {hint && <span className="normal-case tracking-normal text-[11px] font-normal text-ink-faint">{hint}</span>}
      </span>
      {children}
      {error && <span className="mt-1 block text-xs font-medium text-[#9a3b2e]">{error}</span>}
    </label>
  );
}

export const inputCls = (invalid?: boolean) =>
  `w-full rounded-md border bg-white/70 px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-faint/70 transition focus:border-bronze-500 focus:bg-white focus:outline-none ${
    invalid ? "border-[#9a3b2e]" : "border-line"
  }`;

export function Switch({
  on,
  onChange,
  label,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors duration-300 ${
        on ? "border-bronze-600 bg-bronze-500" : "border-line bg-paper-deep"
      }`}
    >
      <span
        className={`absolute top-[2px] h-[18px] w-[18px] rounded-full bg-card shadow transition-transform duration-300 left-[3px] ${
          on ? "translate-x-[19px]" : "translate-x-0"
        }`}
      />
    </button>
  );
}

/* ================= PageMast — banda istituzionale di apertura sezione ================= */

/** Bagliore bronzo discreto al posto delle vecchie foto di copertina. */
export const SFONDO_MAST =
  "radial-gradient(ellipse 60% 90% at 88% 10%, rgba(199,162,98,0.22), transparent 62%), radial-gradient(ellipse 50% 70% at 70% 100%, rgba(44,70,116,0.45), transparent 70%)";

export function PageMast({
  kicker,
  title,
  sub,
  meta,
}: {
  kicker: React.ReactNode;
  title: React.ReactNode;
  sub: React.ReactNode;
  meta?: React.ReactNode;
}) {
  return (
    <div className="relative overflow-hidden bg-night-900 text-paper border-b border-night-800">
      {/* Sfondo solo in CSS: nessuna foto da caricare (niente licenze, niente peso in 4G). */}
      <div className="absolute inset-0" style={{ background: SFONDO_MAST }} aria-hidden="true" />
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(97deg, #0b1424 0%, rgba(11,20,36,0.92) 45%, rgba(11,20,36,0.65) 72%, rgba(16,29,51,0.8) 100%), linear-gradient(to top, #0b1424 6%, transparent 50%)",
        }}
        aria-hidden="true"
      />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-bronze-500/70 to-transparent" />
      
      <div className="relative mx-auto max-w-7xl px-4 py-7 sm:px-6 sm:py-12">
        <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-bronze-300">
          {kicker}
        </p>
        <h1 className="mt-3 font-display text-[32px] font-semibold leading-[1.05] sm:mt-4 sm:text-5xl lg:text-[54px]">
          {title}
        </h1>
        <p className="mt-3 max-w-xl text-[14.5px] leading-relaxed text-mist sm:mt-4">
          {sub}
        </p>
        {meta && (
          <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-mist sm:mt-6">
            {meta}
          </p>
        )}
      </div>
    </div>
  );
}

/* ================= Error boundary (l'anteprima non resta mai bianca) ================= */

export class ErrorBoundary extends React.Component<
  {
    children: React.ReactNode;
    /** Percorso della pagina racchiusa: l'errore occupa solo lo spazio della pagina e sparisce cambiando percorso. */
    pagina?: string;
  },
  { error: Error | null }
> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidUpdate(prima: { pagina?: string }) {
    if (this.state.error && prima.pagina !== this.props.pagina) this.setState({ error: null });
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // Codice di una versione precedente non più disponibile: si ricarica una volta invece di mostrare l'errore.
    if (eErroreCaricamentoModulo(error) && ricaricaPerVersioneNuova()) return;
    segnalaErrore('react', error, info.componentStack ?? undefined);
  }

  render() {
    if (this.state.error && this.props.pagina !== undefined) {
      return (
        <div role="alert" className="mx-auto max-w-xl px-4 py-24 text-center">
          <h1 className="font-display text-3xl font-semibold text-ink">Questa pagina non si è aperta</h1>
          <p className="mt-3 text-[14px] leading-relaxed text-ink-soft">
            Si è verificato un errore imprevisto. Puoi ricaricare la pagina o continuare con il resto del sito.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={() => window.location.reload()}
              className="min-h-[44px] rounded-md bg-night-800 px-5 text-sm font-bold text-paper transition hover:bg-night-700"
            >
              Ricarica la pagina
            </button>
            <a href="/bacheca" className="link-rule inline-flex min-h-[44px] items-center text-sm font-semibold text-bronze-700">
              Vai ai necrologi
            </a>
          </div>
        </div>
      );
    }
    if (this.state.error) {
      return (
        <div className="grid min-h-screen place-items-center bg-night-950 p-6 text-paper">
          <div className="w-full max-w-md rounded-xl border border-bronze-500/50 bg-night-900 p-8 text-center">
            <p className="font-display text-3xl font-semibold">Vicini</p>
            <p className="mt-3 text-sm leading-relaxed text-mist">
              Si è verificato un errore imprevisto durante il caricamento della piattaforma.
            </p>
            <p className="mt-3 rounded-md border border-night-700 bg-night-800 px-3 py-2 font-mono text-[11px] text-bronze-300">
              {String(this.state.error.message || this.state.error)}
            </p>
            <button
              onClick={() => {
                this.setState({ error: null });
                try {
                  window.location.reload();
                } catch {
                  this.forceUpdate();
                }
              }}
              className="mt-5 rounded-md bg-bronze-500 px-5 py-2.5 text-sm font-bold text-night-950 transition hover:bg-bronze-400"
            >
              Ricarica la pagina
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function Badge({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "bronze" | "neutral" | "night" | "green" | "amber" }) {
  const tones: Record<string, string> = {
    bronze: "border-bronze-500/50 bg-bronze-300/20 text-bronze-700",
    neutral: "border-line bg-paper-deep text-ink-soft",
    night: "border-night-600 bg-night-800 text-paper",
    green: "border-[#4c7a5a]/40 bg-[#4c7a5a]/10 text-[#3c6349]",
    amber: "border-bronze-600/40 bg-bronze-300/15 text-bronze-700",
  };
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${tones[tone]}`}>
      {children}
    </span>
  );
}
