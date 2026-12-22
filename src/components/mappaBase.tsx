import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { MapPinOff } from 'lucide-react';
// Il file di lavoro di MapLibre arriva dal pacchetto e Vite gli dà un nome che cambia con il contenuto:
// i browser lo tengono in memoria un anno, con un nome fisso un aggiornamento lascerebbe in uso quello vecchio.
import urlWorker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

/** Crea la mappa; null se il browser non può disegnarla (WebGL spento o assente). */
export function creaMappa(opzioni: Omit<maplibregl.MapOptions, 'style'>): maplibregl.Map | null {
  try {
    maplibregl.setWorkerUrl(urlWorker);
    return new maplibregl.Map({ ...opzioni, style: 'https://tiles.openfreemap.org/styles/positron' });
  } catch (e) {
    console.warn('Mappa non disponibile in questo browser:', e);
    return null;
  }
}

/** Al posto della mappa quando il browser non la supporta: il resto della pagina continua a funzionare. */
export function MappaNonDisponibile({ className = '', altezza, nota }: { className?: string; altezza?: number; nota?: string }) {
  return (
    <div
      role="status"
      className={`flex w-full flex-col items-center justify-center gap-2 rounded-lg border border-line bg-paper-deep px-4 text-center text-[13px] text-ink-soft ${className}`}
      style={{ height: altezza }}
    >
      <MapPinOff size={20} className="text-bronze-600" aria-hidden />
      <p className="font-semibold text-ink">Mappa non disponibile in questo browser</p>
      {nota && <p className="max-w-sm">{nota}</p>}
    </div>
  );
}
