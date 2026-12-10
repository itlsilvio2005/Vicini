import { useCallback, useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { LocateFixed, MapPin, Maximize2 } from "lucide-react";
import type { Luogo } from "../data";
import { CENTRO_MODENA, GEO } from "../geo";
import { CAT_STYLES } from "../luoghiStile";

// File separato e caricato solo dopo "Mostra la mappa": MapLibre pesa circa 1 MB (300 KB compressi)
// e non deve rallentare l'apertura di /mappa, che mostra subito filtri ed elenco.

/* ---------------- Mappa MapLibre GL + OpenFreeMap ---------------- */

// Margine extra in alto: legenda e pulsanti coprono la fascia superiore della mappa.
const PADDING = { top: 96, bottom: 36, left: 36, right: 36 };

export default function MappaVettoriale({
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

