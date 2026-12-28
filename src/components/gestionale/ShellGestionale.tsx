import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Bell, ChevronDown, ExternalLink, Keyboard, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Search, X } from 'lucide-react';
import { LOGO_CHIARO, LOGO_SCURO, ViciniLogoPeople } from '../icone';
import { RicercaRapida, type RisultatoRicerca } from './RicercaRapida';
import { Badge } from './ui';
import { CambioIcona } from '../CambioIcona';
import { LogoImpresa } from '../LogoImpresa';

export interface VoceMenu {
  id: string;
  etichetta: string;
  icona: ReactNode;
  badge?: number;
  /** Etichetta piccola a destra (es. «da attivare» per un servizio spento). */
  nota?: string;
}
export interface GruppoMenu {
  titolo: string;
  voci: VoceMenu[];
}
/** Scorciatoia da tastiera: un tasto («n») o una sequenza («g m»). */
export interface Scorciatoia {
  tasti: string;
  descrizione: string;
  azione: () => void;
}

/** Vero se si sta scrivendo in un campo: lì i tasti singoli non devono fare nulla. */
export function staScrivendo(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el || !el.tagName) return false;
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
}

export interface AvvisoCampanella {
  id: string;
  testo: string;
  dettaglio?: string;
  azione: () => void;
}

const CHIAVE_COMPATTA = 'vicini_sidebar_compatta';
const CHIAVE_SERVIZI = 'vicini_sidebar_servizi_chiusi';
/** Nota delle voci che finiscono in «Servizi aggiuntivi». */
export const NOTA_DA_ATTIVARE = 'da attivare';

function leggiCompatta(): boolean {
  try {
    return localStorage.getItem(CHIAVE_COMPATTA) === '1';
  } catch {
    return false;
  }
}

/**
 * Guscio comune dell'area agenzia e dell'area super-admin: barra laterale a gruppi
 * (compattabile su desktop, cassetto su telefono), barra in alto con ricerca rapida
 * Ctrl/Cmd+K, campanella e menu utente.
 */
export function ShellGestionale({
  marchio,
  etichettaArea,
  gruppi,
  attiva,
  onNaviga,
  comandi,
  caricaRicerca,
  segnapostoRicerca,
  campanella,
  email,
  vociUtente,
  onEsci,
  scorciatoie = [],
  ricercaPropria = false,
  children,
}: {
  marchio: { nome: string; logoUrl?: string | null; nota?: string };
  etichettaArea: string;
  gruppi: GruppoMenu[];
  attiva: string;
  onNaviga: (id: string) => void;
  comandi: RisultatoRicerca[];
  caricaRicerca?: () => Promise<RisultatoRicerca[]>;
  segnapostoRicerca: string;
  campanella?: { titolo: string; vuoto: string; avvisi: AvvisoCampanella[] };
  email: string;
  vociUtente: { etichetta: string; icona: ReactNode; azione: () => void }[];
  onEsci: () => void;
  scorciatoie?: Scorciatoia[];
  /** La pagina ha già una sua ricerca: su telefono la barra in alto mostra il logo al posto della ricerca globale. */
  ricercaPropria?: boolean;
  children: ReactNode;
}) {
  const [compatta, setCompatta] = useState(leggiCompatta);
  const [cassetto, setCassetto] = useState(false);
  const [ricerca, setRicerca] = useState(false);
  const [menuAperto, setMenuAperto] = useState<'campanella' | 'utente' | null>(null);
  const [aiuto, setAiuto] = useState(false);
  const [serviziChiusi, setServiziChiusi] = useState(() => {
    try {
      return localStorage.getItem(CHIAVE_SERVIZI) === '1';
    } catch {
      return false;
    }
  });
  const menuRef = useRef<HTMLDivElement>(null);
  const sequenza = useRef<{ tasto: string; quando: number } | null>(null);
  const scorciatoieRef = useRef(scorciatoie);
  scorciatoieRef.current = scorciatoie;

  // Tasti singoli: «/» ricerca, «?» elenco scorciatoie, più quelli dell'area (n, g m…).
  // Non scattano mentre si scrive in un campo o quando è aperta una finestra.
  useEffect(() => {
    const tasto = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || staScrivendo(e.target)) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const k = e.key.toLowerCase();
      if (k === '/') {
        e.preventDefault();
        setRicerca(true);
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        setAiuto(true);
        return;
      }
      const prima = sequenza.current && Date.now() - sequenza.current.quando < 1200 ? sequenza.current.tasto : null;
      const combinazione = prima ? `${prima} ${k}` : k;
      const trovata = scorciatoieRef.current.find((s) => s.tasti === combinazione) ?? (prima ? scorciatoieRef.current.find((s) => s.tasti === k) : undefined);
      if (trovata) {
        e.preventDefault();
        sequenza.current = null;
        trovata.azione();
        return;
      }
      sequenza.current = scorciatoieRef.current.some((s) => s.tasti.startsWith(`${k} `)) ? { tasto: k, quando: Date.now() } : null;
    };
    document.addEventListener('keydown', tasto);
    return () => document.removeEventListener('keydown', tasto);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(CHIAVE_COMPATTA, compatta ? '1' : '0');
    } catch {
      /* navigazione privata */
    }
  }, [compatta]);

  // Ctrl/Cmd+K apre la ricerca ovunque nell'area.
  useEffect(() => {
    const tasto = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setRicerca((v) => !v);
      }
    };
    document.addEventListener('keydown', tasto);
    return () => document.removeEventListener('keydown', tasto);
  }, []);

  // Chiude i menu a tendina cliccando fuori o con Esc.
  useEffect(() => {
    if (!menuAperto) return;
    const fuori = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuAperto(null);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setMenuAperto(null);
    document.addEventListener('mousedown', fuori);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', fuori);
      document.removeEventListener('keydown', esc);
    };
  }, [menuAperto]);

  const vai = useCallback(
    (id: string) => {
      setCassetto(false);
      setMenuAperto(null);
      onNaviga(id);
    },
    [onNaviga],
  );

  const totaleAvvisi = campanella?.avvisi.length ?? 0;

  // I servizi spenti escono dai loro gruppi e finiscono in una sezione richiudibile in fondo.
  const gruppiAttivi = gruppi
    .map((g) => ({ ...g, voci: g.voci.filter((v) => v.nota !== NOTA_DA_ATTIVARE) }))
    .filter((g) => g.voci.length > 0);
  const daAttivare = gruppi.flatMap((g) => g.voci.filter((v) => v.nota === NOTA_DA_ATTIVARE));
  const serviziVisibili = !serviziChiusi || daAttivare.some((v) => v.id === attiva);
  const cambiaServizi = () => {
    const chiusi = serviziVisibili;
    setServiziChiusi(chiusi);
    try {
      localStorage.setItem(CHIAVE_SERVIZI, chiusi ? '1' : '0');
    } catch {
      /* navigazione privata */
    }
  };

  const voce = (v: VoceMenu, stretta: boolean) => {
    const sel = v.id === attiva;
    return (
      <li key={v.id}>
        <button
          onClick={() => vai(v.id)}
          aria-current={sel ? 'page' : undefined}
          title={stretta ? ((v.badge ?? 0) > 0 ? `${v.etichetta}: ${v.badge} da gestire` : v.etichetta) : undefined}
          className={`relative flex min-h-[40px] w-full items-center gap-3 rounded-md px-3 text-[13.5px] font-medium transition-colors ${
            stretta ? 'justify-center' : ''
          } ${sel ? 'bg-night-700 text-paper' : 'text-mist hover:bg-white/5 hover:text-paper'}`}
        >
          {sel && <span className="absolute inset-y-2 left-0 w-[3px] rounded-r bg-bronze-400" aria-hidden="true" />}
          <span className={`shrink-0 ${sel ? 'text-bronze-300' : ''}`}>{v.icona}</span>
          {!stretta && <span className="truncate">{v.etichetta}</span>}
          {stretta && <span className="sr-only">{v.etichetta}</span>}
          {!stretta && v.nota && !v.badge && (
            <span className="ml-auto rounded border border-night-600 px-1 text-[11px] uppercase tracking-wider text-mist-dark">{v.nota}</span>
          )}
          {!stretta && <Badge n={v.badge ?? 0} />}
          {stretta && (v.badge ?? 0) > 0 && (
            <span className="absolute right-0.5 top-0.5 min-w-[16px] rounded-full bg-red-600 px-1 text-center text-[10px] font-bold leading-4 text-white">
              {(v.badge ?? 0) > 9 ? '9+' : v.badge}
              <span className="sr-only"> da gestire</span>
            </span>
          )}
        </button>
      </li>
    );
  };

  const barra = (inCassetto: boolean) => {
    const stretta = compatta && !inCassetto;
    return (
      <div className="flex h-full flex-col">
        <div className={`flex items-center gap-3 border-b border-night-700 px-4 ${stretta ? 'justify-center' : ''} min-h-[64px]`}>
          <ViciniLogoPeople className="h-8 w-8 shrink-0" {...LOGO_SCURO} />
          {!stretta && (
            <span className="min-w-0 leading-none">
              <span className="block font-display text-[22px] font-bold text-white">Vicini</span>
              <span className="mt-1 block text-[11px] font-semibold uppercase tracking-[0.24em] text-mist">{etichettaArea}</span>
            </span>
          )}
          {inCassetto && (
            <button onClick={() => setCassetto(false)} aria-label="Chiudi menu" className="ml-auto rounded-md p-2 text-mist hover:text-paper">
              <X size={18} />
            </button>
          )}
        </div>

        <div className={`flex items-center gap-3 border-b border-night-700 px-4 py-3 ${stretta ? 'justify-center' : ''}`} title={marchio.nome}>
          {marchio.logoUrl ? (
            <LogoImpresa src={marchio.logoUrl} alt="" className="h-9 w-9 rounded-md p-0.5" />
          ) : (
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-night-700 font-display text-lg font-semibold text-bronze-300">
              {marchio.nome.trim().charAt(0).toUpperCase() || 'V'}
            </span>
          )}
          {!stretta && (
            <span className="min-w-0">
              <span className="block truncate text-[13.5px] font-semibold text-paper">{marchio.nome}</span>
              {marchio.nota && <span className="block truncate text-[11px] text-mist">{marchio.nota}</span>}
            </span>
          )}
        </div>

        <nav className="nice-scroll flex-1 overflow-y-auto px-2 py-3" aria-label="Sezioni">
          {gruppiAttivi.map((g) => (
            <div key={g.titolo} className="mb-3">
              {stretta ? (
                <div className="mx-3 mb-2 border-t border-night-700" aria-hidden="true" />
              ) : (
                <p className="px-3 pb-1.5 pt-1 text-[11px] font-bold uppercase tracking-[0.2em] text-mist-dark">{g.titolo}</p>
              )}
              <ul className="space-y-0.5">{g.voci.map((v) => voce(v, stretta))}</ul>
            </div>
          ))}
          {daAttivare.length > 0 && (
            <div className="mb-3 border-t border-night-700 pt-3">
              {!stretta && (
                <button
                  onClick={cambiaServizi}
                  aria-expanded={serviziVisibili}
                  className="flex min-h-[36px] w-full items-center justify-between rounded-md px-3 text-[11px] font-bold uppercase tracking-[0.2em] text-mist-dark hover:text-paper"
                >
                  Servizi aggiuntivi
                  <ChevronDown size={14} className={`transition-transform ${serviziVisibili ? 'rotate-180' : ''}`} aria-hidden />
                </button>
              )}
              {(serviziVisibili || stretta) && <ul className="space-y-0.5">{daAttivare.map((v) => voce(v, stretta))}</ul>}
            </div>
          )}
        </nav>

        <a
          href="/bacheca"
          className={`flex items-center gap-2 border-t border-night-700 px-5 py-3 text-[12px] text-mist hover:text-paper ${stretta ? 'justify-center' : ''}`}
          title="Vai al sito pubblico"
        >
          <ExternalLink size={14} /> {!stretta && 'Sito pubblico'}
        </a>
      </div>
    );
  };

  return (
    <div className="flex min-h-dvh bg-paper">
      {/* Barra laterale desktop */}
      <aside
        className={`sticky top-0 hidden h-dvh shrink-0 border-r border-night-700 bg-night-900 transition-[width] duration-200 lg:block ${
          compatta ? 'w-[76px]' : 'w-64'
        }`}
      >
        {barra(false)}
      </aside>

      {/* Cassetto mobile */}
      {cassetto && (
        <div className="fixed inset-0 z-[80] lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-night-950/60" onClick={() => setCassetto(false)} />
          <aside className="absolute inset-y-0 left-0 w-[82%] max-w-[300px] bg-night-800 shadow-2xl">{barra(true)}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Barra in alto */}
        <header className="sticky top-0 z-40 flex min-h-[64px] items-center gap-2 border-b border-line-soft bg-white px-3 sm:gap-3 sm:px-5">
          <button
            onClick={() => setCassetto(true)}
            aria-label="Apri menu"
            className="grid h-10 w-10 place-items-center rounded-md text-ink hover:bg-paper-deep lg:hidden"
          >
            <Menu size={22} strokeWidth={1.75} />
          </button>
          <button
            onClick={() => setCompatta((v) => !v)}
            aria-label={compatta ? 'Espandi barra laterale' : 'Riduci barra laterale'}
            className="hidden h-10 w-10 place-items-center rounded-md text-ink-soft hover:bg-paper-deep lg:grid"
          >
            <CambioIcona cambiata={compatta} prima={<PanelLeftClose size={19} />} dopo={<PanelLeftOpen size={19} />} />
          </button>

          <span className="flex min-w-0 flex-1 items-center gap-2 sm:hidden">
            <ViciniLogoPeople className="h-8 w-8 shrink-0" {...LOGO_CHIARO} />
            <span className="font-display text-[26px] font-bold leading-none text-[#0F1B2D]">Vicini</span>
          </span>
          <button
            onClick={() => setRicerca(true)}
            className={`hidden sm:flex min-h-[40px] min-w-0 flex-1 items-center gap-2 rounded-lg border border-line bg-paper px-3 text-left text-[13px] text-ink-faint hover:border-bronze-400 sm:max-w-md`}
            aria-label="Ricerca rapida (Ctrl+K)"
          >
            <Search size={15} className="shrink-0" />
            <span className="truncate">{segnapostoRicerca}</span>
            <kbd className="ml-auto hidden shrink-0 rounded border border-line bg-card px-1.5 py-0.5 text-[10px] font-semibold sm:block">Ctrl K</kbd>
          </button>

          <div ref={menuRef} className="ml-auto flex items-center gap-1 sm:gap-2">
            {campanella && (
              <div className="relative">
                <button
                  onClick={() => setMenuAperto((m) => (m === 'campanella' ? null : 'campanella'))}
                  aria-label={`${campanella.titolo}: ${totaleAvvisi}`}
                  aria-expanded={menuAperto === 'campanella'}
                  className="relative grid h-10 w-10 place-items-center rounded-md text-ink-soft hover:bg-paper-deep"
                >
                  <Bell size={21} strokeWidth={1.75} />
                  {totaleAvvisi > 0 && (
                    <span className="absolute right-0.5 top-0.5 min-w-[17px] rounded-full bg-red-600 px-1 text-center text-[10px] font-bold leading-[17px] text-white ring-2 ring-white">
                      {totaleAvvisi > 9 ? '9+' : totaleAvvisi}
                    </span>
                  )}
                </button>
                {menuAperto === 'campanella' && (
                  <div className="absolute right-0 top-12 z-50 w-[min(88vw,340px)] overflow-hidden rounded-xl border border-line bg-card shadow-xl">
                    <p className="border-b border-line-soft px-4 py-2.5 text-[12px] font-bold uppercase tracking-wider text-ink-faint">{campanella.titolo}</p>
                    {campanella.avvisi.length === 0 ? (
                      <p className="px-4 py-6 text-center text-[13px] text-ink-faint">{campanella.vuoto}</p>
                    ) : (
                      <ul className="nice-scroll max-h-80 overflow-y-auto">
                        {campanella.avvisi.map((a) => (
                          <li key={a.id}>
                            <button
                              onClick={() => {
                                setMenuAperto(null);
                                a.azione();
                              }}
                              className="block w-full border-b border-line-soft px-4 py-2.5 text-left hover:bg-paper-deep"
                            >
                              <span className="block text-[13px] font-semibold text-ink">{a.testo}</span>
                              {a.dettaglio && <span className="block truncate text-[12px] text-ink-faint">{a.dettaglio}</span>}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="relative">
              <button
                onClick={() => setMenuAperto((m) => (m === 'utente' ? null : 'utente'))}
                aria-label="Menu utente"
                aria-expanded={menuAperto === 'utente'}
                className="flex min-h-[40px] items-center gap-2 rounded-md px-2 text-ink-soft hover:bg-paper-deep"
              >
                <span className="grid h-9 w-9 place-items-center rounded-full bg-night-800 text-[15px] font-medium uppercase text-white">
                  {email.charAt(0) || '?'}
                </span>
                <span className="hidden max-w-[180px] truncate text-[13px] md:block">{email}</span>
                <ChevronDown size={14} className="hidden md:block" />
              </button>
              {menuAperto === 'utente' && (
                <div className="absolute right-0 top-12 z-50 w-60 overflow-hidden rounded-xl border border-line bg-card py-1 shadow-xl" role="menu">
                  <p className="truncate border-b border-line-soft px-4 py-2.5 text-[12px] text-ink-faint">{email}</p>
                  {vociUtente.map((v) => (
                    <button
                      key={v.etichetta}
                      role="menuitem"
                      onClick={() => {
                        setMenuAperto(null);
                        v.azione();
                      }}
                      className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-[13.5px] text-ink hover:bg-paper-deep"
                    >
                      {v.icona} {v.etichetta}
                    </button>
                  ))}
                  <button
                    role="menuitem"
                    onClick={onEsci}
                    className="flex w-full items-center gap-2.5 border-t border-line-soft px-4 py-2.5 text-left text-[13.5px] font-semibold text-red-700 hover:bg-red-50"
                  >
                    <LogOut size={15} /> Esci
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">{children}</main>
      </div>

      {aiuto && <AiutoScorciatoie scorciatoie={scorciatoie} onChiudi={() => setAiuto(false)} />}

      <RicercaRapida
        aperta={ricerca}
        onChiudi={() => setRicerca(false)}
        comandi={[
          ...comandi,
          { id: 'scorciatoie', gruppo: 'Comandi', titolo: 'Scorciatoie da tastiera', dettaglio: 'Tasto ?', icona: <Keyboard size={15} />, azione: () => setAiuto(true) },
        ]}
        carica={caricaRicerca}
        segnaposto={segnapostoRicerca}
      />
    </div>
  );
}

const TASTI_FISSI: { tasti: string; descrizione: string }[] = [
  { tasti: 'Ctrl K', descrizione: 'Ricerca rapida e comandi' },
  { tasti: '/', descrizione: 'Ricerca rapida' },
  { tasti: '?', descrizione: 'Questo elenco' },
  { tasti: 'Esc', descrizione: 'Chiude finestre e menu' },
];

function AiutoScorciatoie({ scorciatoie, onChiudi }: { scorciatoie: Scorciatoia[]; onChiudi: () => void }) {
  const chiudiRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    chiudiRef.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onChiudi();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onChiudi]);
  const righe = [...TASTI_FISSI, ...scorciatoie.map((s) => ({ tasti: s.tasti, descrizione: s.descrizione }))];
  return (
    <div className="fixed inset-0 z-[95] grid place-items-center bg-night-950/60 p-3" onClick={onChiudi}>
      <div role="dialog" aria-modal="true" aria-label="Scorciatoie da tastiera" onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-xl border border-line bg-card p-5 shadow-2xl">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-display text-xl font-semibold text-ink">Scorciatoie da tastiera</h2>
          <button ref={chiudiRef} onClick={onChiudi} aria-label="Chiudi" className="grid h-10 w-10 place-items-center rounded-md text-ink-soft hover:bg-paper-deep">
            <X size={18} />
          </button>
        </div>
        <ul className="nice-scroll max-h-[60dvh] divide-y divide-line-soft overflow-y-auto">
          {righe.map((r) => (
            <li key={r.tasti} className="flex items-center justify-between gap-3 py-2 text-[13.5px] text-ink">
              <span>{r.descrizione}</span>
              <span className="flex shrink-0 gap-1">
                {r.tasti.split(' ').map((t, i) => (
                  <kbd key={i} className="min-w-[24px] rounded border border-line bg-paper px-1.5 py-0.5 text-center text-[11px] font-semibold text-ink-soft">
                    {t.toUpperCase()}
                  </kbd>
                ))}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[12px] text-ink-faint">Le lettere non fanno nulla mentre scrivi in un campo.</p>
      </div>
    </div>
  );
}
