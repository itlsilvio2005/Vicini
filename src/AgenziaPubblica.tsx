import { MappaSuRichiesta } from "./components/MappaSuRichiesta";
import { lazyPagina } from "./lib/lazyPagina";
import { Suspense, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import {
  Archive, ArrowRight, BadgeCheck, Clock3, ExternalLink, Globe, Loader2, Mail, MapPin, Navigation, Phone, ScrollText,
} from "lucide-react";
import { isSupabaseConfigured, supabase } from "./lib/supabase";
import { eUuid, useManifesti } from "./lib/manifesti";
import { useAuth } from "./lib/auth";
import {
  COLONNE_PUBBLICHE_AGENZIA, archiviatoLeggibile, formattaTelefono, hrefTelefono, linkGoogleMaps, normalizzaSito, urlApriMaps,
} from "./lib/profiloAgenzia";
import { oggiRoma } from "./lib/dataFunerale";
import { Monogram } from "./lib";

interface SedePubblica {
  nome: string;
  indirizzo: string | null;
  comune: string | null;
  telefono: string | null;
  lat: number | null;
  lng: number | null;
}

const MappaSede = lazyPagina(() => import("./components/MappaSede"), (m) => m.default);

/** Solo le colonne pubbliche (le stesse concesse ad anon dal database). */
interface SchedaAgenzia {
  id: string;
  nome: string;
  indirizzo: string;
  telefono: string;
  email: string;
  descrizione: string | null;
  logo_url: string | null;
  foto_sede_url: string | null;
  orari_apertura: string | null;
  servizi_offerti: string[] | null;
  aree_coperte: string[] | null;
  telefono_secondario: string | null;
  sito_web: string | null;
  comune: string | null;
  lat: number | null;
  lng: number | null;
  scheda_pubblica: boolean | null;
}

interface Archiviato {
  id: string;
  nome_defunto: string;
  comune: string;
  funerale_data: string | null;
  funerale_giorno: string | null;
  archiviato_il: string;
}

type Stato = "caricamento" | "ok" | "assente" | "errore";

const iniziali = (s: string) =>
  s.split(/\s+/).filter((p) => p.length > 2 || /^[A-Z]/.test(p)).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("") || "V";

export function AgenziaPubblica() {
  const { id } = useParams();
  const { utente } = useAuth();
  const { tutti, stato: statoManifesti } = useManifesti();
  const [stato, setStato] = useState<Stato>("caricamento");
  const [a, setA] = useState<SchedaAgenzia | null>(null);
  const [archiviati, setArchiviati] = useState<Archiviato[]>([]);
  const [mostraArchivio, setMostraArchivio] = useState(false);
  const [sedi, setSedi] = useState<SedePubblica[]>([]);

  useEffect(() => {
    let annullato = false;
    if (!eUuid(id) || !isSupabaseConfigured()) {
      setStato("assente");
      return;
    }
    setStato("caricamento");
    void supabase
      .from("agenzie")
      .select(COLONNE_PUBBLICHE_AGENZIA.join(","))
      .eq("id", id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (annullato) return;
        if (error) {
          console.error("Errore caricamento scheda agenzia:", error);
          setStato("errore");
          return;
        }
        setA((data as unknown as SchedaAgenzia) ?? null);
        setStato(data ? "ok" : "assente");
      });
    // Sedi aggiuntive: la funzione espone solo nome, indirizzo, comune, telefono e coordinate (mai email o dati fiscali).
    void supabase.rpc("sedi_pubbliche", { p_agenzia: id }).then(({ data, error }) => {
      if (annullato || error || !Array.isArray(data)) return;
      setSedi(data as SedePubblica[]);
    });
    // Manifesti archiviati ancora consultabili (il database applica il limite dei 12 mesi). Mai bozze.
    void supabase
      .from("manifesti")
      .select("id, nome_defunto, comune, funerale_data, funerale_giorno, archiviato_il")
      .eq("agenzia_id", id)
      .eq("pubblicato", false)
      .not("archiviato_il", "is", null)
      .order("funerale_data", { ascending: false, nullsFirst: false })
      .limit(60)
      .then(({ data, error }) => {
        if (annullato || error || !Array.isArray(data)) return;
        const oggi = oggiRoma();
        setArchiviati((data as Archiviato[]).filter((m) => archiviatoLeggibile(m.funerale_data, m.archiviato_il, oggi)));
      });
    return () => {
      annullato = true;
    };
  }, [id]);

  if (stato === "caricamento") {
    return (
      <div className="mx-auto max-w-3xl px-4 py-24 text-center text-sm text-ink-faint" role="status">
        <Loader2 className="mx-auto mb-3 animate-spin" size={22} />
        Caricamento della scheda…
      </div>
    );
  }

  if (stato !== "ok" || !a) {
    return (
      <div className="mx-auto max-w-xl px-4 py-24 text-center">
        <Helmet>
          <title>Scheda non disponibile · Vicini</title>
          <meta name="robots" content="noindex" />
        </Helmet>
        <h1 className="font-display text-3xl font-semibold text-ink">
          {stato === "errore" ? "Scheda momentaneamente non raggiungibile" : "Scheda non disponibile"}
        </h1>
        <p className="mt-3 text-[14px] leading-relaxed text-ink-soft">
          {stato === "errore"
            ? "Controlla la connessione e riprova tra poco."
            : "Questa impresa non ha una scheda pubblica su Vicini, oppure non è più accreditata."}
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

  const telH24 = formattaTelefono(a.telefono);
  const tel2 = a.telefono_secondario ? formattaTelefono(a.telefono_secondario) : "";
  const sito = a.sito_web ? normalizzaSito(a.sito_web) : "";
  const maps = linkGoogleMaps(a);
  const luogo = [a.indirizzo, a.comune && !a.indirizzo.toLowerCase().includes(a.comune.toLowerCase()) ? a.comune : ""]
    .filter(Boolean)
    .join(", ");
  const attivi = tutti.filter((m) => m.agenzia === a.id);
  const aree = (a.aree_coperte ?? []).filter(Boolean);
  const servizi = (a.servizi_offerti ?? []).filter(Boolean);
  const descrizioneMeta = (a.descrizione || `Impresa di onoranze funebri${a.comune ? ` a ${a.comune}` : ""}. Reperibilità ${telH24}.`).slice(0, 160);

  return (
    <div>
      <Helmet>
        <title>{`${a.nome} · Impresa di onoranze funebri · Vicini`}</title>
        <meta name="description" content={descrizioneMeta} />
        <meta property="og:title" content={a.nome} />
        <meta property="og:description" content={descrizioneMeta} />
      </Helmet>

      {/* intestazione: foto della sede attenuata, oppure fondo scuro */}
      <div className="relative overflow-hidden bg-night-900 text-paper">
        {a.foto_sede_url ? (
          <img src={a.foto_sede_url} alt="" className="absolute inset-0 h-full w-full object-cover opacity-25" aria-hidden="true" />
        ) : (
          <div
            className="pointer-events-none absolute inset-0"
            style={{ background: "radial-gradient(800px 400px at 85% -10%, rgba(176,138,69,0.16) 0%, rgba(176,138,69,0.152) 9.3%, rgba(176,138,69,0.132) 17.4%, rgba(176,138,69,0.104) 24.7%, rgba(176,138,69,0.072) 31.7%, rgba(176,138,69,0.041) 38.8%, rgba(176,138,69,0.017) 46.5%, rgba(176,138,69,0.002) 55.1%, rgba(176,138,69,0) 60%)" }}
            aria-hidden="true"
          />
        )}
        <div className="relative mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            {a.logo_url ? (
              <img
                src={a.logo_url}
                alt={`Logo di ${a.nome}`}
                className="h-24 w-24 shrink-0 rounded-xl border border-bronze-500/40 bg-white object-contain p-1.5"
              />
            ) : (
              <Monogram initials={iniziali(a.nome)} size={92} />
            )}
            <div className="min-w-0">
              <p className="inline-flex items-center gap-1.5 rounded-full border border-bronze-500/50 bg-night-800/70 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-bronze-300">
                <BadgeCheck size={13} /> Impresa accreditata
              </p>
              <h1 className="mt-3 font-display text-3xl font-semibold leading-tight sm:text-5xl">{a.nome}</h1>
              {luogo && (
                <p className="mt-2 flex items-start gap-1.5 text-[14px] text-mist">
                  <MapPin size={15} className="mt-0.5 shrink-0 text-bronze-400" /> {luogo}
                </p>
              )}
            </div>
          </div>

          {/* azioni principali: grandi e a portata di pollice */}
          <div className="mt-7 grid gap-2 sm:flex sm:flex-wrap">
            <a
              href={hrefTelefono(a.telefono)}
              className="flex min-h-[48px] items-center justify-center gap-2 rounded-md bg-bronze-500 px-5 text-[14px] font-bold text-night-950 transition hover:bg-bronze-400"
            >
              <Phone size={16} /> Chiama 24 ore su 24 · {telH24}
            </a>
            <a
              href={maps}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-[48px] items-center justify-center gap-2 rounded-md border border-night-600 bg-night-800/70 px-5 text-[14px] font-semibold text-paper transition hover:border-bronze-500 hover:text-bronze-300"
            >
              <Navigation size={16} /> Apri in Google Maps
            </a>
            {sito && (
              <a
                href={sito}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-md border border-night-600 bg-night-800/70 px-5 text-[14px] font-semibold text-paper transition hover:border-bronze-500 hover:text-bronze-300"
              >
                <Globe size={16} /> Sito web <ExternalLink size={13} />
              </a>
            )}
          </div>
        </div>
      </div>

      {utente?.ruolo === "agenzia" && a.scheda_pubblica === false && (
        <p className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-center text-[13px] text-amber-900">
          Anteprima: la scheda non è ancora attiva. Attivala dal Profilo nella dashboard per renderla visibile ai cittadini.
        </p>
      )}

      <div className="mx-auto grid max-w-5xl gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="space-y-8">
          {a.descrizione && (
            <section aria-label="Chi siamo">
              <h2 className="font-display text-2xl font-semibold text-ink">L&apos;impresa</h2>
              <p className="mt-3 whitespace-pre-line text-[14.5px] leading-relaxed text-ink-soft">{a.descrizione}</p>
            </section>
          )}

          <section aria-label="Manifesti pubblicati">
            <h2 className="flex items-center gap-2 font-display text-2xl font-semibold text-ink">
              <ScrollText size={19} className="text-bronze-600" /> Manifesti pubblicati
            </h2>
            {statoManifesti === "caricamento" ? (
              <p className="mt-3 text-[13px] text-ink-faint">Caricamento…</p>
            ) : attivi.length === 0 ? (
              <p className="mt-3 rounded-lg border border-dashed border-line bg-card p-5 text-center text-[13px] italic text-ink-faint">
                Nessun manifesto pubblicato in questo momento.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-line-soft overflow-hidden rounded-xl border border-line bg-card">
                {attivi.map((m) => (
                  <li key={m.id}>
                    <Link to={`/manifesto/${m.id}`} className="flex items-center justify-between gap-3 px-5 py-4 transition hover:bg-paper">
                      <span className="min-w-0">
                        <span className="block truncate font-display text-lg font-semibold text-ink">{m.nome}</span>
                        <span className="block text-[12.5px] text-ink-faint">
                          {m.comune}
                          {m.funerale.giorno ? ` · Funerale ${m.funerale.giorno}${m.funerale.ora ? `, ore ${m.funerale.ora}` : ""}` : ""}
                        </span>
                      </span>
                      <ArrowRight size={15} className="shrink-0 text-bronze-600" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {archiviati.length > 0 && (
            <section aria-label="Manifesti archiviati">
              <button
                type="button"
                onClick={() => setMostraArchivio((v) => !v)}
                aria-expanded={mostraArchivio}
                className="flex min-h-[44px] items-center gap-2 text-[14px] font-semibold text-ink-soft hover:text-bronze-700"
              >
                <Archive size={16} className="text-bronze-600" />
                {mostraArchivio ? "Nascondi" : "Mostra"} i manifesti archiviati ({archiviati.length})
              </button>
              {mostraArchivio && (
                <>
                  <p className="mt-1 text-[12.5px] text-ink-faint">Consultabili in sola lettura fino a un anno dalla cerimonia.</p>
                  <ul className="mt-3 divide-y divide-line-soft overflow-hidden rounded-xl border border-line bg-card">
                    {archiviati.map((m) => (
                      <li key={m.id}>
                        <Link to={`/manifesto/${m.id}`} className="flex items-center justify-between gap-3 px-5 py-3 transition hover:bg-paper">
                          <span className="min-w-0">
                            <span className="block truncate font-semibold text-ink">{m.nome_defunto}</span>
                            <span className="block text-[12px] text-ink-faint">
                              {m.comune}
                              {m.funerale_giorno ? ` · ${m.funerale_giorno}` : ""}
                            </span>
                          </span>
                          <ArrowRight size={14} className="shrink-0 text-ink-faint" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          )}
        </div>

        {/* colonna contatti */}
        <aside className="space-y-5 lg:sticky lg:top-32 lg:self-start" aria-label="Contatti">
          <div className="rounded-xl border border-line bg-card p-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-ink-faint">Contatti</p>
            <ul className="mt-3 space-y-2.5 text-[13.5px] text-ink-soft">
              <li>
                <a href={hrefTelefono(a.telefono)} className="flex items-center gap-2 font-semibold text-ink hover:text-bronze-700">
                  <Phone size={14} className="text-bronze-600" /> {telH24}
                  <span className="rounded bg-night-800 px-1.5 py-0.5 text-[10px] font-bold text-bronze-300">H24</span>
                </a>
              </li>
              {tel2 && (
                <li>
                  <a href={hrefTelefono(tel2)} className="flex items-center gap-2 hover:text-bronze-700">
                    <Phone size={14} className="text-bronze-600" /> {tel2}
                  </a>
                </li>
              )}
              {a.email && (
                <li>
                  <a href={`mailto:${a.email}`} className="flex items-center gap-2 break-all hover:text-bronze-700">
                    <Mail size={14} className="shrink-0 text-bronze-600" /> {a.email}
                  </a>
                </li>
              )}
              {a.orari_apertura && (
                <li className="flex items-start gap-2">
                  <Clock3 size={14} className="mt-0.5 shrink-0 text-bronze-600" /> <span>Ufficio: {a.orari_apertura}</span>
                </li>
              )}
            </ul>
          </div>

          {typeof a.lat === "number" && typeof a.lng === "number" && (
            <div className="space-y-2">
              <MappaSuRichiesta altezza={200}>
                {() => (
                  <Suspense fallback={<div className="h-[200px] animate-pulse rounded-lg bg-paper-deep" />}>
                    <MappaSede lat={a.lat!} lng={a.lng!} altezza={200} etichetta={`Posizione della sede di ${a.nome}`} />
                  </Suspense>
                )}
              </MappaSuRichiesta>
              <a href={maps} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-bronze-700 hover:underline">
                Indicazioni stradali <ExternalLink size={12} />
              </a>
            </div>
          )}

          {sedi.length > 0 && (
            <section aria-label="Le nostre sedi" className="rounded-xl border border-line bg-card p-5" data-testid="sedi-pubbliche">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-ink-faint">Le nostre sedi</p>
              <ul className="mt-3 space-y-4">
                {sedi.map((sd) => {
                  const m = urlApriMaps(sd.indirizzo ?? "", sd.comune ?? "", sd.lat, sd.lng);
                  return (
                    <li key={`${sd.nome}-${sd.indirizzo}`} className="text-[13.5px] text-ink-soft">
                      <p className="font-semibold text-ink">{sd.nome}</p>
                      <p>{[sd.indirizzo, sd.comune].filter(Boolean).join(", ")}</p>
                      {sd.telefono && (
                        <p>
                          <a href={hrefTelefono(sd.telefono)} className="hover:text-bronze-700">{formattaTelefono(sd.telefono)}</a>
                        </p>
                      )}
                      {typeof sd.lat === "number" && typeof sd.lng === "number" && (
                        <div className="mt-2">
                          <MappaSuRichiesta altezza={140}>
                            {() => (
                              <Suspense fallback={<div className="h-[140px] animate-pulse rounded-lg bg-paper-deep" />}>
                                <MappaSede lat={sd.lat!} lng={sd.lng!} altezza={140} etichetta={`Posizione della sede ${sd.nome}`} />
                              </Suspense>
                            )}
                          </MappaSuRichiesta>
                        </div>
                      )}
                      {m && (
                        <a href={m} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-bronze-700 hover:underline">
                          Apri in Maps <ExternalLink size={12} />
                        </a>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {aree.length > 0 && (
            <div className="rounded-xl border border-line bg-card p-5">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-ink-faint">Comuni serviti</p>
              <p className="mt-2 text-[13.5px] leading-relaxed text-ink-soft">{aree.join(", ")}</p>
            </div>
          )}

          {servizi.length > 0 && (
            <div className="rounded-xl border border-line bg-card p-5">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-ink-faint">Servizi</p>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {servizi.map((s) => (
                  <li key={s} className="rounded-full border border-line bg-paper px-3 py-1 text-[12px] text-ink-soft">
                    {s}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="text-[11.5px] leading-relaxed text-ink-faint">
            I dati della scheda sono inseriti e aggiornati dall&apos;impresa. L&apos;accreditamento indica che l&apos;impresa è stata
            verificata da Vicini per pubblicare manifesti; non è una classifica né una raccomandazione.
          </p>
        </aside>
      </div>
    </div>
  );
}
