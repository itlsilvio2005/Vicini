import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import { MappaNonDisponibile, creaMappa } from './mappaBase';

/**
 * Mappa con un solo segnaposto per la sede dell'agenzia.
 * Con `onSposta` il segnaposto si può trascinare per correggere la posizione.
 * Caricata in modo pigro: MapLibre pesa e serve solo qui e in /mappa.
 */
export default function MappaSede({
  lat,
  lng,
  onSposta,
  altezza = 220,
  etichetta,
}: {
  lat: number;
  lng: number;
  onSposta?: (lat: number, lng: number) => void;
  altezza?: number;
  etichetta: string;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const spostaRef = useRef(onSposta);
  spostaRef.current = onSposta;
  const [nonDisponibile, setNonDisponibile] = useState(false);

  useEffect(() => {
    if (!boxRef.current || mapRef.current) return;
    const map = creaMappa({
      container: boxRef.current,
      center: [lng, lat],
      zoom: 15,
      attributionControl: { compact: true },
    });
    if (!map) {
      setNonDisponibile(true);
      return;
    }
    map.scrollZoom.disable();
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
    const marker = new maplibregl.Marker({ color: '#9a7434', draggable: !!spostaRef.current })
      .setLngLat([lng, lat])
      .addTo(map);
    marker.on('dragend', () => {
      const p = marker.getLngLat();
      spostaRef.current?.(Number(p.lat.toFixed(6)), Number(p.lng.toFixed(6)));
    });
    mapRef.current = map;
    markerRef.current = marker;
    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const m = markerRef.current;
    if (!m) return;
    const p = m.getLngLat();
    if (Math.abs(p.lat - lat) > 1e-7 || Math.abs(p.lng - lng) > 1e-7) {
      m.setLngLat([lng, lat]);
      mapRef.current?.easeTo({ center: [lng, lat] });
    }
  }, [lat, lng]);

  if (nonDisponibile) return <MappaNonDisponibile altezza={altezza} />;

  return (
    <div
      ref={boxRef}
      role="img"
      aria-label={etichetta}
      className="w-full overflow-hidden rounded-lg border border-gray-200"
      style={{ height: altezza }}
    />
  );
}
