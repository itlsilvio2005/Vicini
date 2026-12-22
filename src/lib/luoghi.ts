import type { CatLuogo, Luogo } from '../data';
import type { GeoPoint } from '../geo';
import { nomeCorrisponde, paroleRicerca } from './ricercaNome.ts';

/** Distanza in linea d'aria tra due punti, in metri (formula dell'emisenoverso). */
export function distanzaM(a: GeoPoint, b: GeoPoint): number {
  const R = 6371000;
  const r = (x: number) => (x * Math.PI) / 180;
  const dLat = r(b.lat - a.lat);
  const dLng = r(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** «350 m», «1,2 km», «12 km»: in linea d'aria, arrotondata. */
export function formattaDistanza(m: number): string {
  if (m < 1000) return `${Math.max(10, Math.round(m / 10) * 10)} m`;
  if (m < 10000) return `${(m / 1000).toFixed(1).replace('.', ',')} km`;
  return `${Math.round(m / 1000)} km`;
}

/** Filtro per categoria e per testo (nome o indirizzo, senza accenti, parole a inizio parola). Con una sola lettera non si filtra ancora. */
export function filtraLuoghi(luoghi: Luogo[], cat: CatLuogo | 'tutte', testo: string): Luogo[] {
  const cerca = paroleRicerca(testo).length > 0;
  return luoghi.filter(
    (l) => (cat === 'tutte' || l.categoria === cat) && (!cerca || nomeCorrisponde(`${l.nome} ${l.indirizzo}`, testo)),
  );
}

/** Ordina per distanza dalla posizione data; i luoghi senza coordinate vanno in fondo. */
export function ordinaPerDistanza(luoghi: Luogo[], geo: Record<string, GeoPoint>, da: GeoPoint): Luogo[] {
  const d = (l: Luogo) => (geo[l.id] ? distanzaM(da, geo[l.id]) : Infinity);
  return [...luoghi].sort((a, b) => d(a) - d(b));
}

/** Legge ?luogo= dall'indirizzo: accetta «l-duomo» e la forma breve «duomo». */
export function luogoDaParametro(luoghi: Luogo[], valore: string | null): Luogo | null {
  if (!valore) return null;
  const v = valore.trim().toLowerCase();
  return luoghi.find((l) => l.id === v || l.id === `l-${v}`) ?? null;
}

/** Forma breve dell'id per i link (/mappa?luogo=duomo). */
export function idBreve(l: Luogo): string {
  return l.id.replace(/^l-/, '');
}
