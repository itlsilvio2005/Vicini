import { useCallback, useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import { LocateFixed, Maximize2 } from "lucide-react";
import type { Luogo } from "../data";
import { CENTRO_MODENA, GEO, type GeoPoint } from "../geo";
import { CAT_STYLES, htmlSegnaposto } from "../luoghiStile";
import { MappaNonDisponibile, creaMappa } from "./mappaBase";

// File separato e caricato solo dopo "Mostra la mappa": MapLibre pesa circa 1 MB (300 KB compressi)
// e non deve rallentare l'apertura di /mappa, che mostra subito filtri ed elenco.

/* ---------------- Mappa MapLibre GL + OpenFreeMap ---------------- */

// Margine extra: pulsanti in alto e scheda del luogo in basso coprono parte della mappa.
const PADDING = { top: 64, bottom: 48, left: 40, right: 40 };
// Quando c'è la scheda aperta il punto scelto va sopra di essa.
const PADDING_SCHEDA = { top: 40, bottom: 190, left: 20, right: 20 };

export default function MappaVettoriale({
  luoghi,
  onSeleziona,
  scelto,
  evidenziato,
  posizione,
  onLocalizza,
  onPronta,
}: {
  luoghi: Luogo[];
  onSeleziona: (l: Luogo) => void;
  scelto: Luogo | null;
  evidenziato: string | null;
  posizione: GeoPoint | null;
  onLocalizza: () => void;
  onPronta: () => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<Map<string, { mk: maplibregl.Marker; el: HTMLButtonElement }>>(new Map());
  const etichettaRef = useRef<maplibregl.Popup | null>(null);
  const boundsRef = useRef<maplibregl.LngLatBounds | null>(null);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const onSelezionaRef = useRef(onSeleziona);
  onSelezionaRef.current = onSeleziona;
  const [nonDisponibile, setNonDisponibile] = useState(false);
  // Inquadratura in attesa: mentre si scrive nella ricerca la mappa si muove una volta sola, alla fine.
  const inquadraRef = useRef<number | undefined>(undefined);

  /* inizializzazione una sola volta */
  useEffect(() => {
    if (!boxRef.current || mapRef.current) return;

    const map = creaMappa({
      container: boxRef.current,
      center: [CENTRO_MODENA[1], CENTRO_MODENA[0]], // MapLibre usa [lng, lat]
      zoom: 12,
      attributionControl: { compact: true },
      // Rotella con Ctrl/⌘ su computer e due dita su telefono: la pagina continua a scorrere normalmente.
      cooperativeGestures: true,
    });

    // Senza mappa restano l'elenco, la ricerca e le schede dei luoghi.
    if (!map) {
      setNonDisponibile(true);
      return;
    }

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    etichettaRef.current = new maplibregl.Popup({
      offset: [0, -40],
      anchor: "bottom",
      closeButton: false,
      closeOnClick: false,
      className: "vicini-etichetta",
    });

    // Sotto lo zoom 13 i segnaposto si rimpiccioliscono: in centro le chiese sono a poche centinaia di metri.
    const aggiornaScala = () => boxRef.current?.classList.toggle("vicini-zoom-basso", map.getZoom() < 13);
    map.on("zoom", aggiornaScala);
    aggiornaScala();

    // L'attribuzione parte chiusa (resta il tasto «i»): aperta finirebbe sotto la scheda del luogo.
    map.once("load", () =>
      boxRef.current?.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show")
    );

    mapRef.current = map;
    onPronta();
    const segnaposto = markersRef.current;
    return () => {
      window.clearTimeout(inquadraRef.current);
      map.remove();
      mapRef.current = null;
      segnaposto.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  /* segnaposto per i luoghi filtrati e adattamento automatico della visuale */
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    // Si toccano solo i segnaposto che entrano o escono dal filtro: gli altri restano dove sono.
    const presenti = markersRef.current;
    const daMostrare = new Set(luoghi.filter((l) => GEO[l.id]).map((l) => l.id));
    let cambiati = false;
    presenti.forEach(({ mk }, id) => {
      if (daMostrare.has(id)) return;
      mk.remove();
      presenti.delete(id);
      cambiati = true;
    });

    const bounds = new maplibregl.LngLatBounds();
    let count = 0;

    luoghi.forEach((l) => {
      const pos = GEO[l.id];
      if (!pos) return;
      count++;
      bounds.extend([pos.lng, pos.lat]);
      if (presenti.has(l.id)) return;
      cambiati = true;

      const el = document.createElement("button");
      el.type = "button";
      el.className = "vicini-pin-wrap";
      el.dataset.luogo = l.id;
      el.setAttribute("aria-label", `${l.nome}, ${CAT_STYLES[l.categoria].label}, ${l.indirizzo}`);
      el.innerHTML = htmlSegnaposto(l.categoria);
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        onSelezionaRef.current(l);
      });
      el.addEventListener("mouseenter", () => mostraEtichetta(l));
      el.addEventListener("mouseleave", () => mostraEtichetta(null));
      el.addEventListener("focus", () => mostraEtichetta(l));
      el.addEventListener("blur", () => mostraEtichetta(null));

      // anchor "bottom": la punta della goccia coincide con la coordinata, a ogni livello di zoom.
      const mk = new maplibregl.Marker({ element: el, anchor: "bottom" }).setLngLat([pos.lng, pos.lat]).addTo(map);
      // I punti più a sud stanno davanti: le gocce si coprono come su una mappa vera.
      el.dataset.z = String(Math.round((45 - pos.lat) * 10000));
      mk.getElement().style.zIndex = el.dataset.z;
      presenti.set(l.id, { mk, el });
    });

    boundsRef.current = count > 0 ? bounds : null;
    // Stessi luoghi in un altro ordine (es. per distanza): la visuale non si muove.
    if (!cambiati) return;
    window.clearTimeout(inquadraRef.current);
    if (count === 0) return;
    inquadraRef.current = window.setTimeout(() => {
      if (count === 1) {
        const pos = GEO[luoghi.find((l) => GEO[l.id])!.id];
        map.flyTo({ center: [pos.lng, pos.lat], zoom: 15, duration: 700 });
      } else {
        map.fitBounds(bounds, { padding: PADDING, maxZoom: 15, duration: 700 });
      }
    }, 300);
  }, [luoghi, mostraEtichetta]);

  /* volo sul luogo scelto, lasciando spazio alla scheda in basso */
  useEffect(() => {
    if (!scelto || !mapRef.current) return;
    const pos = GEO[scelto.id];
    if (pos) {
      window.clearTimeout(inquadraRef.current);
      mapRef.current.flyTo({
        center: [pos.lng, pos.lat],
        zoom: Math.max(mapRef.current.getZoom(), 15),
        padding: PADDING_SCHEDA,
        duration: 900,
      });
    }
  }, [scelto]);

  /* segnaposto attivo: quello scelto o quello sotto il mouse nell'elenco */
  useEffect(() => {
    const attivo = evidenziato ?? scelto?.id ?? null;
    markersRef.current.forEach(({ el, mk }, id) => {
      const on = id === attivo;
      el.classList.toggle("is-active", on);
      mk.getElement().style.zIndex = on ? "100000" : el.dataset.z ?? "";
    });
    // L'etichetta serve solo al passaggio del mouse: il luogo scelto ha già la sua scheda.
    mostraEtichetta(evidenziato ? luoghi.find((l) => l.id === evidenziato) ?? null : null);
  }, [evidenziato, scelto, luoghi, mostraEtichetta]);

  /* punto «sei qui» */
  useEffect(() => {
    const map = mapRef.current;
    userMarkerRef.current?.remove();
    userMarkerRef.current = null;
    if (!map || !posizione) return;
    const dot = document.createElement("div");
    dot.className = "vicini-qui";
    dot.setAttribute("aria-label", "La tua posizione");
    userMarkerRef.current = new maplibregl.Marker({ element: dot }).setLngLat([posizione.lng, posizione.lat]).addTo(map);
    const b = boundsRef.current ? new maplibregl.LngLatBounds(boundsRef.current.toArray()) : new maplibregl.LngLatBounds();
    b.extend([posizione.lng, posizione.lat]);
    map.fitBounds(b, { padding: PADDING, maxZoom: 14, duration: 900 });
  }, [posizione]);

  const vediTutti = () => {
    const map = mapRef.current;
    const b = boundsRef.current;
    if (map && b) map.fitBounds(b, { padding: PADDING, maxZoom: 15, duration: 700 });
  };

  if (nonDisponibile) {
    return (
      <MappaNonDisponibile
        className="h-[220px]"
        nota="L'elenco dei luoghi funziona lo stesso: tocca un nome per l'indirizzo e le indicazioni stradali."
      />
    );
  }

  return (
    <div className="relative z-10 isolate overflow-hidden rounded-xl border border-line shadow-sm">
      <div ref={boxRef} className="h-[440px] w-full sm:h-[580px]" aria-label="Mappa dei luoghi del commiato" />

      {/* comandi in alto a sinistra (lo zoom è in alto a destra) */}
      <div className="pointer-events-none absolute left-2.5 top-2.5 flex gap-2">
        <button
          type="button"
          onClick={onLocalizza}
          aria-label="Mostra la mia posizione"
          className="pointer-events-auto flex h-10 items-center gap-2 rounded-lg border border-line bg-card/95 px-3 text-[12.5px] font-semibold text-ink shadow-md backdrop-blur transition hover:border-bronze-500 active:scale-95"
        >
          <LocateFixed size={15} className="text-bronze-600" /> <span className="hidden sm:inline">La mia posizione</span>
        </button>
        <button
          type="button"
          onClick={vediTutti}
          aria-label="Vedi tutti i luoghi"
          className="pointer-events-auto flex h-10 items-center gap-2 rounded-lg border border-line bg-card/95 px-3 text-[12.5px] font-semibold text-ink shadow-md backdrop-blur transition hover:border-bronze-500 active:scale-95"
        >
          <Maximize2 size={14} className="text-bronze-600" /> <span className="hidden sm:inline">Vedi tutti</span>
        </button>
      </div>

    </div>
  );
}
