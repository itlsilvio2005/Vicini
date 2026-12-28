import { MappaSuRichiesta } from "./components/MappaSuRichiesta";
import { lazyPagina } from "./lib/lazyPagina";
import { mappaConsentita } from "./lib/consensoMappa";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { MapPin, Phone, Clock3, ExternalLink, Navigation, Search, X, LocateFixed, Link2, Check } from "lucide-react";
import { CATEGORIE_LUOGHI, LUOGHI, type CatLuogo, type Luogo } from "./data";
import { GEO, urlIndicazioni, type GeoPoint } from "./geo";
import { CAT_STYLES, IconaCategoria, ORDINE_CATEGORIE } from "./luoghiStile";
import { distanzaM, filtraLuoghi, formattaDistanza, idBreve, luogoDaParametro, ordinaPerDistanza } from "./lib/luoghi";

import { Badge, Modal, ModalHeader, PageMast, Reveal } from "./lib";
import { CambioIcona } from "./components/CambioIcona";
import { useSfumaBordi } from "./lib/sfumaBordi";

// MapLibre (circa 300 KB compressi) si scarica solo quando la mappa viene davvero aperta.
const MappaVettoriale = lazyPagina(() => import("./components/MappaLuoghi"), (m) => m.default);

const CATEGORIE_VALIDE = new Set(CATEGORIE_LUOGHI.map((c) => c.id));

/* ---------------- Pagina /mappa ---------------- */

export function Luoghi() {
  const sfumaCategorie = useSfumaBordi();
  const [params, setParams] = useSearchParams();
  const catParam = params.get("cat") as CatLuogo | "tutte" | null;
  const cat: CatLuogo | "tutte" = catParam && CATEGORIE_VALIDE.has(catParam) ? catParam : "tutte";

  const [testo, setTesto] = useState("");
  const [hoverId, setHoverId] = useState<string | null>(null);
  // Luogo scelto: scheda sulla mappa (se aperta) e segnaposto evidenziato.
  const [scelto, setScelto] = useState<Luogo | null>(() => luogoDaParametro(LUOGHI, params.get("luogo")));
  // Scheda completa in finestra.
  const [dettagli, setDettagli] = useState<Luogo | null>(null);
  const [mappaAttiva, setMappaAttiva] = useState(false);
  const [posizione, setPosizione] = useState<GeoPoint | null>(null);
  const [geoMsg, setGeoMsg] = useState<string | null>(null);
  const [copiato, setCopiato] = useState(false);
  const elencoRef = useRef<HTMLUListElement>(null);

  const visibili = useMemo(() => {
    const f = filtraLuoghi(LUOGHI, cat, testo);
    return posizione ? ordinaPerDistanza(f, GEO, posizione) : f;
  }, [cat, testo, posizione]);

  // Link diretto (?luogo=duomo) con la mappa non ancora consentita: si apre la scheda completa.
  // Se in questa scheda la mappa è già stata aperta, basta la scheda breve sulla mappa.
  const primoLink = useRef(true);
  useEffect(() => {
    if (!primoLink.current) return;
    primoLink.current = false;
    let consentita = false;
    try {
      consentita = mappaConsentita(window.sessionStorage);
    } catch {
      /* sessionStorage non disponibile */
    }
    if (scelto && !consentita) setDettagli(scelto);
  }, [scelto]);

  // Il luogo scelto resta nell'indirizzo, così il link si può condividere.
  const aggiornaParametri = useCallback(
    (modifica: (p: URLSearchParams) => void) => {
      const p = new URLSearchParams(params);
      modifica(p);
      setParams(p, { replace: true });
    },
    [params, setParams]
  );

  const seleziona = useCallback(
    (l: Luogo) => {
      setScelto(l);
      setCopiato(false);
      if (!mappaAttiva) setDettagli(l);
      aggiornaParametri((p) => p.set("luogo", idBreve(l)));
      // Su telefono la mappa è sopra l'elenco: la si riporta in vista.
      if (mappaAttiva && window.matchMedia("(max-width: 1023px)").matches) {
        document.getElementById("mappa-luoghi")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    },
    [mappaAttiva, aggiornaParametri]
  );

  const chiudiScheda = useCallback(() => {
    setScelto(null);
    aggiornaParametri((p) => p.delete("luogo"));
  }, [aggiornaParametri]);

  const cambiaCategoria = (c: CatLuogo | "tutte") => {
    aggiornaParametri((p) => (c === "tutte" ? p.delete("cat") : p.set("cat", c)));
    if (scelto && c !== "tutte" && scelto.categoria !== c) chiudiScheda();
  };

  const localizza = useCallback(() => {
    if (!navigator.geolocation) {
      setGeoMsg("La posizione non è disponibile in questo browser.");
      return;
    }
    setGeoMsg("Ricerca della posizione in corso…");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setPosizione({ lat: p.coords.latitude, lng: p.coords.longitude });
        setGeoMsg("Elenco ordinato dal luogo più vicino a te.");
        elencoRef.current?.scrollTo({ top: 0 });
      },
      () => setGeoMsg("Posizione non disponibile o negata: puoi cercare per nome o via."),
      { timeout: 8000, maximumAge: 60000 }
    );
  }, []);

  const distanza = (l: Luogo) => (posizione && GEO[l.id] ? formattaDistanza(distanzaM(posizione, GEO[l.id])) : null);

  const copiaLink = async (l: Luogo) => {
    const url = `${window.location.origin}/mappa?luogo=${idBreve(l)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiato(true);
    } catch {
      window.prompt("Copia il link:", url);
    }
  };

  const nomeCategoria = CATEGORIE_LUOGHI.find((c) => c.id === cat)?.nome ?? "Tutti i luoghi";

  return (
    <div>
      <PageMast
        kicker="Mappa & Luoghi del Territorio"
        title={
          <>
            I luoghi del <em className="italic text-bronze-300">commiato</em>
          </>
        }
        sub="Chiese, cimiteri, ospedali, case funerarie e luoghi di culto ortodossi e islamici di Modena: cerca un luogo, guarda dov'è e apri le indicazioni stradali."
        meta={
          <>
            <span className="flex items-center gap-2">
              <MapPin size={13} className="text-bronze-400" /> {LUOGHI.length} luoghi verificati su OpenStreetMap
            </span>
          </>
        }
      />

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
        {/* Filtri per categoria: una riga scorrevole su telefono */}
        <div
          ref={sfumaCategorie}
          className="sfuma-bordi nice-scroll -mx-4 mb-6 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
          role="group"
          aria-label="Categorie di luoghi"
        >
          {CATEGORIE_LUOGHI.map((c) => {
            const n = c.id === "tutte" ? LUOGHI.length : LUOGHI.filter((l) => l.categoria === c.id).length;
            const attivo = cat === c.id;
            const st = c.id === "tutte" ? null : CAT_STYLES[c.id];
            return (
              <button
                key={c.id}
                onClick={() => cambiaCategoria(c.id)}
                aria-pressed={attivo}
                className={`flex shrink-0 items-center gap-2 rounded-full border py-1.5 pl-1.5 pr-3.5 text-[13px] font-semibold transition ${
                  attivo
                    ? "border-night-800 bg-night-800 text-paper shadow-md"
                    : "border-line bg-card text-ink-soft hover:border-bronze-500 hover:text-ink"
                } ${c.id === "tutte" ? "pl-3.5" : ""}`}
              >
                {st && c.id !== "tutte" && (
                  <span
                    className="grid h-6 w-6 place-items-center rounded-full text-white"
                    style={{ background: st.color }}
                  >
                    <IconaCategoria cat={c.id} size={14} />
                  </span>
                )}
                {c.breve} <span className={attivo ? "text-paper/70" : "text-ink-faint"}>{n}</span>
              </button>
            );
          })}
        </div>

        <div className="grid gap-6 lg:grid-cols-[1.25fr_0.75fr] lg:gap-8">
          <div id="mappa-luoghi" className="scroll-mt-20 lg:sticky lg:top-24 lg:self-start">
            <div className="relative">
              <MappaSuRichiesta altezza={420}>
                {() => (
                  <Suspense
                    fallback={
                      <div
                        className="grid h-[440px] w-full place-items-center rounded-xl border border-line bg-paper-deep text-[13px] text-ink-faint sm:h-[580px]"
                        role="status"
                      >
                        Caricamento della mappa…
                      </div>
                    }
                  >
                    <MappaVettoriale
                      luoghi={visibili}
                      onSeleziona={seleziona}
                      scelto={scelto}
                      evidenziato={hoverId}
                      posizione={posizione}
                      onLocalizza={localizza}
                      onPronta={() => setMappaAttiva(true)}
                    />
                  </Suspense>
                )}
              </MappaSuRichiesta>

              {mappaAttiva && scelto && (
                <SchedaSullaMappa
                  luogo={scelto}
                  distanza={distanza(scelto)}
                  copiato={copiato}
                  onChiudi={chiudiScheda}
                  onDettagli={() => setDettagli(scelto)}
                  onCopia={() => copiaLink(scelto)}
                />
              )}
            </div>
            {mappaAttiva && (
              <div className="mt-2.5 flex flex-wrap items-center gap-x-3.5 gap-y-1.5 px-1 text-[11.5px] text-ink-soft" aria-label="Legenda">
                {ORDINE_CATEGORIE.filter((c) => visibili.some((l) => l.categoria === c)).map((c) => (
                  <span key={c} className="flex items-center gap-1.5">
                    <span
                      className="grid h-[18px] w-[18px] place-items-center rounded-full text-white"
                      style={{ background: CAT_STYLES[c].color }}
                    >
                      <IconaCategoria cat={c} size={11} />
                    </span>
                    {CAT_STYLES[c].label}
                  </span>
                ))}
                <span className="text-ink-faint">Tocca un segnaposto per la scheda.</span>
              </div>
            )}
          </div>

          <div className="flex flex-col rounded-xl border border-line bg-card">
            <div className="space-y-3 border-b border-line-soft p-4">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="font-display text-xl font-semibold text-ink">{nomeCategoria}</h2>
                <span className="shrink-0 text-[12px] text-ink-faint" aria-live="polite">
                  {visibili.length} {visibili.length === 1 ? "luogo" : "luoghi"}
                </span>
              </div>
              <div className="flex gap-2">
                <label className="relative flex-1">
                  <span className="sr-only">Cerca un luogo per nome o via</span>
                  <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" />
                  <input
                    type="search"
                    value={testo}
                    onChange={(e) => setTesto(e.target.value)}
                    placeholder="Cerca per nome o via"
                    className="h-11 w-full rounded-md border border-line bg-paper pl-9 pr-3 text-[14px] text-ink placeholder:text-ink-faint focus:border-bronze-500 focus:outline-none"
                  />
                </label>
                <button
                  type="button"
                  onClick={localizza}
                  aria-pressed={!!posizione}
                  className={`flex h-11 shrink-0 items-center gap-1.5 rounded-md border px-3 text-[13px] font-semibold transition ${
                    posizione
                      ? "border-night-800 bg-night-800 text-paper"
                      : "border-line bg-paper text-ink-soft hover:border-bronze-500 hover:text-ink"
                  }`}
                >
                  <LocateFixed size={15} /> Vicino a me
                </button>
              </div>
              {geoMsg && <p className="text-[12px] text-ink-faint">{geoMsg}</p>}
            </div>

            <ul ref={elencoRef} className="nice-scroll max-h-[520px] flex-1 divide-y divide-line-soft overflow-y-auto">
              {visibili.length === 0 && (
                <li className="px-5 py-8 text-center text-[13.5px] text-ink-faint">
                  Nessun luogo trovato. Prova con un'altra parola o scegli «Tutti».
                </li>
              )}
              {visibili.map((l) => {
                const st = CAT_STYLES[l.categoria];
                const attivo = scelto?.id === l.id;
                const d = distanza(l);
                return (
                  <li key={l.id}>
                    <button
                      onClick={() => seleziona(l)}
                      onMouseEnter={() => setHoverId(l.id)}
                      onMouseLeave={() => setHoverId(null)}
                      aria-current={attivo ? "true" : undefined}
                      className={`group flex w-full items-start gap-3 px-4 py-3 text-left transition ${
                        attivo ? "bg-bronze-300/20" : hoverId === l.id ? "bg-paper" : "hover:bg-paper"
                      }`}
                    >
                      <span
                        className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full text-white"
                        style={{ background: st.color }}
                      >
                        <IconaCategoria cat={l.categoria} size={17} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[14px] font-bold leading-snug text-ink">{l.nome}</span>
                        <span className="mt-0.5 block text-[12px] leading-snug text-ink-faint">{l.indirizzo}</span>
                      </span>
                      {d && (
                        <span className="mt-0.5 shrink-0 rounded-full bg-paper-deep px-2 py-0.5 text-[11.5px] font-semibold tabular-nums text-ink-soft">
                          {d}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>

      <Modal open={!!dettagli} onClose={() => setDettagli(null)} labelledBy="luogo-title" wide>
        {dettagli && (
          <>
            <ModalHeader
              id="luogo-title"
              onClose={() => setDettagli(null)}
              title={dettagli.nome}
              sub={
                <span className="flex flex-wrap items-center gap-2">
                  <Badge tone="bronze">{CAT_STYLES[dettagli.categoria].label}</Badge>
                  {dettagli.indirizzo}
                </span>
              }
            />
            <div className="grid gap-6 px-6 py-6 md:grid-cols-[1.2fr_0.8fr]">
              <div>
                <p className="text-[14px] leading-relaxed text-ink-soft">{dettagli.descrizione}</p>
                <p className="mb-2.5 mt-6 text-[11px] font-bold uppercase tracking-[0.18em] text-ink-faint">Servizi offerti</p>
                <ul className="space-y-2">
                  {dettagli.servizi.map((s) => (
                    <li key={s} className="flex items-start gap-2.5 text-[13.5px] text-ink-soft">
                      <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rotate-45 border border-bronze-500 bg-bronze-300/50" />
                      {s}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="space-y-3.5">
                <div className="rounded-lg border border-line bg-paper p-4">
                  <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-ink-faint">
                    <MapPin size={13} className="text-bronze-600" /> Indirizzo
                  </p>
                  <p className="mt-1.5 text-[13.5px] font-semibold text-ink">{dettagli.indirizzo}</p>
                </div>
                {dettagli.orari && (
                  <div className="rounded-lg border border-line bg-paper p-4">
                    <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-ink-faint">
                      <Clock3 size={13} className="text-bronze-600" /> Orari
                    </p>
                    <p className="mt-1.5 text-[13.5px] font-semibold text-ink">{dettagli.orari}</p>
                  </div>
                )}
                {dettagli.telefono && (
                  <div className="rounded-lg border border-line bg-paper p-4">
                    <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-ink-faint">
                      <Phone size={13} className="text-bronze-600" /> Contatti
                    </p>
                    <a
                      href={`tel:${dettagli.telefono.replace(/[^\d+]/g, "").slice(0, 12)}`}
                      className="mt-1.5 block text-[13.5px] font-semibold text-bronze-700 hover:underline"
                    >
                      {dettagli.telefono}
                    </a>
                  </div>
                )}
                {GEO[dettagli.id] && (
                  <a
                    href={urlIndicazioni(GEO[dettagli.id])}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-center gap-2 rounded-md bg-night-800 px-4 py-2.5 text-[13px] font-semibold text-paper transition hover:bg-night-700"
                  >
                    <Navigation size={14} /> Indicazioni stradali
                  </a>
                )}
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(dettagli.nome + " " + dettagli.indirizzo)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-center gap-2 rounded-md border border-line bg-card px-4 py-2.5 text-[13px] font-semibold text-ink-soft transition hover:border-bronze-500 hover:text-bronze-700"
                >
                  <ExternalLink size={14} /> Cerca su Google Maps
                </a>
              </div>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}

/* Scheda breve del luogo, in basso sulla mappa: nome, indirizzo e le azioni che servono subito. */
function SchedaSullaMappa({
  luogo,
  distanza,
  copiato,
  onChiudi,
  onDettagli,
  onCopia,
}: {
  luogo: Luogo;
  distanza: string | null;
  copiato: boolean;
  onChiudi: () => void;
  onDettagli: () => void;
  onCopia: () => void;
}) {
  const st = CAT_STYLES[luogo.categoria];
  const pos = GEO[luogo.id];
  return (
    <section
      data-testid="scheda-luogo"
      aria-label={`Scheda: ${luogo.nome}`}
      className="anim-fade absolute inset-x-2 bottom-10 z-20 rounded-xl border border-line bg-card p-3.5 shadow-2xl sm:inset-x-auto sm:bottom-3 sm:left-3 sm:w-[360px]"
    >
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-white" style={{ background: st.color }}>
          <IconaCategoria cat={luogo.categoria} size={19} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em]" style={{ color: st.color }}>
            {st.label}
            {distanza && <span className="ml-1.5 font-semibold normal-case tracking-normal text-ink-faint">· {distanza}</span>}
          </p>
          <h3 className="mt-0.5 text-[15px] font-bold leading-snug text-ink">{luogo.nome}</h3>
          <p className="mt-0.5 text-[12.5px] leading-snug text-ink-soft">{luogo.indirizzo}</p>
        </div>
        <button
          type="button"
          onClick={onChiudi}
          aria-label="Chiudi la scheda"
          className="-mr-1 -mt-1 grid h-9 w-9 shrink-0 place-items-center rounded-full text-ink-faint transition hover:bg-paper hover:text-ink"
        >
          <X size={17} />
        </button>
      </div>
      <div className="mt-3 grid grid-cols-[1fr_auto_auto] gap-2">
        {pos && (
          <a
            href={urlIndicazioni(pos)}
            target="_blank"
            rel="noreferrer"
            className="flex h-10 items-center justify-center gap-1.5 rounded-md bg-night-800 px-3 text-[13px] font-semibold text-paper transition hover:bg-night-700"
          >
            <Navigation size={14} /> Indicazioni
          </a>
        )}
        <button
          type="button"
          onClick={onDettagli}
          className="h-10 rounded-md border border-line bg-paper px-3 text-[13px] font-semibold text-ink transition hover:border-bronze-500"
        >
          Dettagli
        </button>
        <button
          type="button"
          onClick={onCopia}
          aria-label={copiato ? "Link copiato" : "Copia il link di questo luogo"}
          title={copiato ? "Link copiato" : "Copia il link"}
          className="grid h-10 w-10 place-items-center rounded-md border border-line bg-paper text-ink-soft transition hover:border-bronze-500 hover:text-ink"
        >
          <CambioIcona cambiata={copiato} prima={<Link2 size={15} />} dopo={<Check size={15} className="text-[#2e8159]" />} />
        </button>
      </div>
    </section>
  );
}
