import { MappaSuRichiesta } from "./components/MappaSuRichiesta";
import { useCallback, useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  Church,
  MoonStar,
  Cross,
  Building2,
  MapPin,
  Phone,
  Clock3,
  ExternalLink,
  ListFilter,
  LocateFixed,
  Maximize2,
  Navigation,
} from "lucide-react";
import { LUOGHI, type CatLuogo, type Luogo } from "./data";
import { CENTRO_MODENA, GEO, urlIndicazioni } from "./geo";
import { Badge, Modal, ModalHeader, PageMast, Reveal } from "./lib";

const CAT_STYLES: Record<
  CatLuogo,
  { color: string; soft: string; label: string; Icon: React.ComponentType<{ size?: number | string; className?: string }> }
> = {
  chiese: { color: "#c7a262", soft: "rgba(199,162,98,0.14)", label: "Chiesa Cattolica", Icon: Church },
  sanitarie: { color: "#8ea6c8", soft: "rgba(142,166,200,0.13)", label: "Ospedale / Cimitero / Casa Funeraria", Icon: Building2 },
  ortodosso: { color: "#d8b25c", soft: "rgba(216,178,92,0.15)", label: "Luogo Ortodosso", Icon: Cross },
  musulmano: { color: "#7fbf9a", soft: "rgba(127,191,154,0.13)", label: "Luogo Musulmano", Icon: MoonStar },
};

const FILTRI_CATEGORIA: { id: CatLuogo | "tutte"; nome: string; breve: string }[] = [
  { id: "tutte", nome: "Tutti i luoghi", breve: "Tutti" },
  { id: "chiese", nome: "Chiese e Luoghi di Culto Cattolici", breve: "Chiese" },
  { id: "sanitarie", nome: "Cimiteri, Ospedali e Case Funerarie", breve: "Cimiteri & Strutture" },
  { id: "ortodosso", nome: "Comunità Ortodossa", breve: "Chiese ortodosse" },
  { id: "musulmano", nome: "Comunità Islamica", breve: "Culto islamico" },
];

/* ---------------- Mappa MapLibre GL + OpenFreeMap ---------------- */

// Margine extra in alto: legenda e pulsanti coprono la fascia superiore della mappa.
const PADDING = { top: 96, bottom: 36, left: 36, right: 36 };

function MappaVettoriale({
  luoghi,
  onSeleziona,
  focus,
  evidenziato,
}: {
  luoghi: Luogo[];
  onSeleziona: (l: Luogo) => void;
  focus: Luogo | null;
  evidenziato: string | null;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<Map<string, { mk: maplibregl.Marker; el: HTMLButtonElement }>>(new Map());
  const etichettaRef = useRef<maplibregl.Popup | null>(null);
  const boundsRef = useRef<maplibregl.LngLatBounds | null>(null);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const [geoMsg, setGeoMsg] = useState<string | null>(null);

  /* inizializzazione una sola volta */
  useEffect(() => {
    if (!boxRef.current || mapRef.current) return;

    maplibregl.setWorkerUrl("/assets/maplibre-gl-worker.mjs");
    const map = new maplibregl.Map({
      container: boxRef.current,
      style: "https://tiles.openfreemap.org/styles/positron",
      center: [CENTRO_MODENA[1], CENTRO_MODENA[0]], // MapLibre usa [lng, lat]
      zoom: 12,
      attributionControl: { compact: true },
      // Rotella con Ctrl/⌘ su computer e due dita su telefono: la pagina continua a scorrere normalmente.
      cooperativeGestures: true,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
    etichettaRef.current = new maplibregl.Popup({
      offset: 16,
      closeButton: false,
      closeOnClick: false,
      className: "vicini-etichetta",
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  const mostraEtichetta = useCallback((l: Luogo | null) => {
    const map = mapRef.current;
    const pop = etichettaRef.current;
    if (!map || !pop) return;
    const pos = l ? GEO[l.id] : null;
    if (!l || !pos) {
      pop.remove();
      return;
    }
    pop.setLngLat([pos.lng, pos.lat]).setText(l.nome).addTo(map);
  }, []);

  /* marker per i luoghi filtrati e adattamento automatico della visuale */
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach(({ mk }) => mk.remove());
    markersRef.current.clear();

    const bounds = new maplibregl.LngLatBounds();
    let count = 0;

    luoghi.forEach((l) => {
      const pos = GEO[l.id];
      if (!pos) return;
      count++;
      bounds.extend([pos.lng, pos.lat]);

      const st = CAT_STYLES[l.categoria];
      const el = document.createElement("button");
      el.type = "button";
      el.className = "vicini-pin-wrap cursor-pointer border-0 bg-transparent p-0";
      el.setAttribute("aria-label", `${l.nome}, ${l.indirizzo}`);
      el.innerHTML = `<span class="vicini-pin" style="--pin:${st.color}"></span>`;
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        onSeleziona(l);
      });
      el.addEventListener("mouseenter", () => mostraEtichetta(l));
      el.addEventListener("mouseleave", () => mostraEtichetta(null));
      el.addEventListener("focus", () => mostraEtichetta(l));
      el.addEventListener("blur", () => mostraEtichetta(null));

      // anchor "center": il centro del pallino coincide con la coordinata, a ogni livello di zoom.
      const mk = new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat([pos.lng, pos.lat]).addTo(map);
      markersRef.current.set(l.id, { mk, el });
    });

    boundsRef.current = count > 0 ? bounds : null;
    if (count === 1) {
      const pos = GEO[luoghi.find((l) => GEO[l.id])!.id];
      map.flyTo({ center: [pos.lng, pos.lat], zoom: 15, duration: 700 });
    } else if (count > 1) {
      map.fitBounds(bounds, { padding: PADDING, maxZoom: 15, duration: 700 });
    }
  }, [luoghi, onSeleziona, mostraEtichetta]);

  /* volo sul luogo selezionato dall'elenco */
  useEffect(() => {
    if (!focus || !mapRef.current) return;
    const pos = GEO[focus.id];
    if (pos) {
      mapRef.current.flyTo({ center: [pos.lng, pos.lat], zoom: 16, duration: 900 });
    }
  }, [focus]);

  /* marker attivo: quello scelto o quello sotto il mouse nell'elenco */
  useEffect(() => {
    const attivo = evidenziato ?? focus?.id ?? null;
    markersRef.current.forEach(({ el, mk }, id) => {
      const on = id === attivo;
      el.classList.toggle("is-active", on);
      mk.getElement().style.zIndex = on ? "5" : "";
    });
    mostraEtichetta(attivo ? luoghi.find((l) => l.id === attivo) ?? null : null);
  }, [evidenziato, focus, luoghi, mostraEtichetta]);

  const vediTutti = () => {
    const map = mapRef.current;
    const b = boundsRef.current;
    if (map && b) map.fitBounds(b, { padding: PADDING, maxZoom: 15, duration: 700 });
  };

  const localizzami = () => {
    const map = mapRef.current;
    if (!map || !navigator.geolocation) {
      setGeoMsg("Geolocalizzazione non disponibile in questo browser.");
      return;
    }
    setGeoMsg("Ricerca della posizione in corso…");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const lngLat: [number, number] = [p.coords.longitude, p.coords.latitude];
        userMarkerRef.current?.remove();
        const dot = document.createElement("div");
        dot.style.cssText =
          "width:16px;height:16px;border-radius:9999px;background:#b08a45;border:3px solid #ddc38d;box-shadow:0 0 0 4px rgba(176,138,69,0.25);";
        userMarkerRef.current = new maplibregl.Marker({ element: dot }).setLngLat(lngLat).addTo(map);
        map.flyTo({ center: lngLat, zoom: 14, duration: 900 });
        setGeoMsg("Posizione trovata: la mappa è centrata su di te.");
      },
      () => setGeoMsg("Geolocalizzazione non disponibile o negata."),
      { timeout: 8000 }
    );
  };

  return (
    <div className="relative z-10 isolate overflow-hidden rounded-xl border border-night-700 shadow-inner">
      <div ref={boxRef} className="h-[420px] w-full sm:h-[540px]" aria-label="Mappa dei luoghi del commiato" />

      {/* overlay comandi */}
      <div className="pointer-events-none absolute inset-x-3 top-3 flex items-start justify-between gap-3">
        {/* Legenda solo da tablet in su: su telefono coprirebbe i marker, e i filtri sopra la mappa mostrano già i colori. */}
        <div className="pointer-events-auto hidden flex-wrap gap-1.5 rounded-lg border border-night-700 bg-night-900/95 px-3 py-2 text-[10.5px] text-mist shadow-lg backdrop-blur sm:flex">
          {Object.entries(CAT_STYLES).map(([k, v]) => (
            <span key={k} className="flex items-center gap-1.5 pr-1">
              <span className="h-2 w-2 rounded-full" style={{ background: v.color }} />
              {v.label}
            </span>
          ))}
        </div>
        <div className="pointer-events-auto ml-auto flex flex-col items-end gap-2">
          <button
            onClick={localizzami}
            className="flex items-center gap-2 rounded-lg border border-bronze-500/70 bg-night-900/95 px-3.5 py-2 text-[12px] font-bold text-bronze-300 shadow-lg backdrop-blur transition hover:bg-bronze-500 hover:text-night-950 active:scale-95"
          >
            <LocateFixed size={14} /> La mia posizione
          </button>
          <button
            onClick={vediTutti}
            className="flex items-center gap-2 rounded-lg border border-night-600 bg-night-900/95 px-3.5 py-2 text-[12px] font-bold text-mist shadow-lg backdrop-blur transition hover:text-paper active:scale-95"
          >
            <Maximize2 size={13} /> Vedi tutti
          </button>
        </div>
      </div>

      {geoMsg && (
        <p className="anim-fade absolute bottom-12 left-3 rounded-md border border-night-600 bg-night-900/95 px-3 py-1.5 text-[11.5px] text-mist shadow-lg backdrop-blur">
          {geoMsg}
        </p>
      )}

      <p className="flex items-center gap-2 border-t border-night-700 bg-night-900 px-5 py-2.5 text-[11px] text-mist">
        <MapPin size={12} className="shrink-0 text-bronze-400" />
        Tocca un segnaposto o un luogo dell'elenco per la scheda completa. Posizioni da OpenStreetMap.
      </p>
    </div>
  );
}

/* ---------------- Sezione Luoghi (tab 3) ---------------- */

export function Luoghi() {
  const [cat, setCat] = useState<CatLuogo | "tutte">("tutte");
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [sel, setSel] = useState<Luogo | null>(null);
  const [focus, setFocus] = useState<Luogo | null>(null);

  const visibili = cat === "tutte" ? LUOGHI : LUOGHI.filter((l) => l.categoria === cat);

  const seleziona = useCallback((l: Luogo) => {
    setSel(l);
    setFocus(l);
  }, []);

  return (
    <div>
      <PageMast
        kicker="Mappa & Luoghi del Territorio"
        title={
          <>
            I luoghi del <em className="italic text-bronze-300">commiato</em>
          </>
        }
        sub="Chiese cattoliche di Modena, cimiteri, ospedali e case funerarie, luoghi di culto ortodossi e musulmani: una mappa reale del territorio, filtrabile per categoria per orientare le famiglie nel momento del bisogno."
        meta={
          <>
            <span className="flex items-center gap-2">
              <MapPin size={13} className="text-bronze-400" /> {visibili.length} luoghi visibili
            </span>
            <span className="hidden h-1 w-1 rounded-full bg-bronze-500 sm:inline-block" />
            <span>Filtro interattivo per categoria</span>
          </>
        }
      />

      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <Reveal className="mb-8 flex flex-wrap gap-2">
          {FILTRI_CATEGORIA.map((c) => {
            const n = c.id === "tutte" ? LUOGHI.length : LUOGHI.filter((l) => l.categoria === c.id).length;
            const attivo = cat === c.id;
            return (
              <button
                key={c.id}
                onClick={() => {
                  setCat(c.id);
                  setFocus(null);
                }}
                aria-pressed={attivo}
                className={`flex items-center gap-2 rounded-full border px-4 py-2 text-[13px] font-semibold transition ${
                  attivo
                    ? "border-night-800 bg-night-800 text-paper shadow-md"
                    : "border-line bg-card text-ink-soft hover:border-bronze-500 hover:text-bronze-600"
                }`}
              >
                {c.id !== "tutte" && (
                  <span className="inline-block h-2 w-2 rounded-full" style={{ background: CAT_STYLES[c.id as CatLuogo].color }} />
                )}
                {c.breve} <span className="opacity-70">({n})</span>
              </button>
            );
          })}
        </Reveal>

        <div className="grid gap-8 lg:grid-cols-[1.15fr_0.85fr]">
          <Reveal className="lg:sticky lg:top-24 lg:self-start">
            <MappaSuRichiesta altezza={420}>
              {() => <MappaVettoriale luoghi={visibili} onSeleziona={seleziona} focus={focus} evidenziato={hoverId} />}
            </MappaSuRichiesta>
          </Reveal>

          <Reveal delay={120}>
            <div className="flex h-full flex-col rounded-xl border border-line bg-card">
              <div className="flex items-center justify-between border-b border-line-soft px-5 py-3.5">
                <h3 className="flex items-center gap-2 font-display text-xl font-semibold text-ink">
                  <ListFilter size={16} className="text-bronze-600" />
                  {FILTRI_CATEGORIA.find((c) => c.id === cat)?.nome}
                </h3>
                <span className="text-[12px] text-ink-faint">{visibili.length} risultati</span>
              </div>
              <ul className="nice-scroll max-h-[560px] flex-1 divide-y divide-line-soft overflow-y-auto">
                {visibili.map((l) => {
                  const st = CAT_STYLES[l.categoria];
                  const Ic = st.Icon;
                  return (
                    <li key={l.id}>
                      <button
                        onClick={() => seleziona(l)}
                        onMouseEnter={() => setHoverId(l.id)}
                        onMouseLeave={() => setHoverId(null)}
                        className={`group flex w-full items-start gap-3.5 px-5 py-3.5 text-left transition ${
                          hoverId === l.id ? "bg-bronze-300/15" : "hover:bg-paper"
                        }`}
                      >
                        <span
                          className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full border"
                          style={{ background: st.soft, borderColor: `${st.color}66`, color: st.color }}
                        >
                          <Ic size={16} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[14px] font-bold leading-snug text-ink group-hover:text-bronze-700">
                            {l.nome}
                          </span>
                          <span className="mt-0.5 flex items-center gap-1.5 text-[12px] text-ink-faint">
                            <MapPin size={11} /> {l.indirizzo}
                          </span>
                        </span>
                        <span className="mt-1 h-2 w-2 shrink-0 rounded-full" style={{ background: st.color }} aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </Reveal>
        </div>
      </div>

      <Modal open={!!sel} onClose={() => setSel(null)} labelledBy="luogo-title" wide>
        {sel && (
          <>
            <ModalHeader
              id="luogo-title"
              onClose={() => setSel(null)}
              title={sel.nome}
              sub={
                <span className="flex flex-wrap items-center gap-2">
                  <Badge tone="bronze">{CAT_STYLES[sel.categoria].label}</Badge>
                  {sel.indirizzo}
                </span>
              }
            />
            <div className="grid gap-6 px-6 py-6 md:grid-cols-[1.2fr_0.8fr]">
              <div>
                <p className="text-[14px] leading-relaxed text-ink-soft">{sel.descrizione}</p>
                <p className="mb-2.5 mt-6 text-[11px] font-bold uppercase tracking-[0.18em] text-ink-faint">Servizi offerti</p>
                <ul className="space-y-2">
                  {sel.servizi.map((s) => (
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
                  <p className="mt-1.5 text-[13.5px] font-semibold text-ink">{sel.indirizzo}</p>
                </div>
                {sel.orari && (
                  <div className="rounded-lg border border-line bg-paper p-4">
                    <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-ink-faint">
                      <Clock3 size={13} className="text-bronze-600" /> Orari
                    </p>
                    <p className="mt-1.5 text-[13.5px] font-semibold text-ink">{sel.orari}</p>
                  </div>
                )}
                {sel.telefono && (
                  <div className="rounded-lg border border-line bg-paper p-4">
                    <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-ink-faint">
                      <Phone size={13} className="text-bronze-600" /> Contatti
                    </p>
                    <a
                      href={`tel:${sel.telefono.replace(/[^\d+]/g, "").slice(0, 12)}`}
                      className="mt-1.5 block text-[13.5px] font-semibold text-bronze-700 hover:underline"
                    >
                      {sel.telefono}
                    </a>
                  </div>
                )}
                {GEO[sel.id] && (
                  <a
                    href={urlIndicazioni(GEO[sel.id])}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-center gap-2 rounded-md bg-night-800 px-4 py-2.5 text-[13px] font-semibold text-paper transition hover:bg-night-700"
                  >
                    <Navigation size={14} /> Indicazioni stradali
                  </a>
                )}
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(sel.nome + " " + sel.indirizzo)}`}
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