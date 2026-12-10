import type { CatLuogo } from "./data";

/* Colori e icone delle categorie di /mappa: usati dall'elenco e dai filtri (Luoghi.tsx)
   e dai segnaposto (MappaLuoghi.tsx). Le icone sono tracciati SVG a 24×24 con tratto sottile:
   così lo stesso disegno serve al componente React e all'HTML del segnaposto MapLibre. */

/** Tracciati delle icone (stile lucide, ISC; croce ortodossa e lapide disegnate per Vicini). */
const TRACCIATI: Record<CatLuogo, string[]> = {
  // lucide "church"
  chiese: [
    "M10 9h4",
    "M12 7v5",
    "M14 21v-3a2 2 0 0 0-4 0v3",
    "m18 9 3.52 2.147a1 1 0 0 1 .48.854V19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6.999a1 1 0 0 1 .48-.854L6 9",
    "M6 21V7a1 1 0 0 1 .376-.782l5-3.999a1 1 0 0 1 1.249.001l5 4A1 1 0 0 1 18 7v14",
  ],
  // lapide (come IconaLapide in components/icone.tsx)
  cimiteri: ["M6 20V9a6 6 0 0 1 12 0v11", "M4 20h16", "M10 10h4", "M12 7.5v6"],
  // lucide "hospital"
  ospedali: [
    "M12 7v4",
    "M14 21v-3a2 2 0 0 0-4 0v3",
    "M14 9h-4",
    "M18 11h2a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2h2",
    "M18 21V5a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16",
  ],
  // lucide "house-heart"
  funerarie: [
    "M8.62 13.8A2.25 2.25 0 1 1 12 10.836a2.25 2.25 0 1 1 3.38 2.966l-2.626 2.856a.998.998 0 0 1-1.507 0z",
    "M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  ],
  // croce ortodossa: tre bracci, quello in basso inclinato
  ortodosso: ["M12 2v20", "M9.5 5h5", "M6.5 9.5h11", "M8.5 17.5l7-2.5"],
  // lucide "moon-star"
  musulmano: [
    "M18 5h4",
    "M20 3v4",
    "M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401",
  ],
};

export const CAT_STYLES: Record<CatLuogo, { color: string; soft: string; label: string }> = {
  chiese: { color: "#a9803a", soft: "rgba(169,128,58,0.13)", label: "Chiesa cattolica" },
  cimiteri: { color: "#5f6b7a", soft: "rgba(95,107,122,0.13)", label: "Cimitero" },
  ospedali: { color: "#2f6fb0", soft: "rgba(47,111,176,0.12)", label: "Ospedale" },
  funerarie: { color: "#7b4f9e", soft: "rgba(123,79,158,0.12)", label: "Casa funeraria" },
  ortodosso: { color: "#b24a32", soft: "rgba(178,74,50,0.12)", label: "Chiesa ortodossa" },
  musulmano: { color: "#2e8159", soft: "rgba(46,129,89,0.12)", label: "Luogo di culto islamico" },
};

/** Ordine fisso delle categorie (filtri, legenda). */
export const ORDINE_CATEGORIE: CatLuogo[] = ["chiese", "cimiteri", "ospedali", "funerarie", "ortodosso", "musulmano"];

export function IconaCategoria({ cat, size = 16, className }: { cat: CatLuogo; size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {TRACCIATI[cat].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

/** HTML del segnaposto a goccia per MapLibre: colore della categoria e icona bianca al centro. */
export function htmlSegnaposto(cat: CatLuogo): string {
  const { color } = CAT_STYLES[cat];
  const icona = TRACCIATI[cat].map((d) => `<path d="${d}"/>`).join("");
  return (
    `<svg class="vicini-goccia" width="34" height="44" viewBox="0 0 34 44" aria-hidden="true">` +
    `<path d="M17 43c-1-4.6-4-8.2-7.6-12.2C5.6 26.6 2 22.6 2 17a15 15 0 0 1 30 0c0 5.6-3.6 9.6-7.4 13.8C21 34.8 18 38.4 17 43Z" fill="${color}" stroke="#fff" stroke-width="2"/>` +
    `<g transform="translate(8 8) scale(.75)" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${icona}</g>` +
    `</svg>`
  );
}
