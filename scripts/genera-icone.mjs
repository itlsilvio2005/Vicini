// Genera le icone per la schermata Home (PWA) da un unico disegno SVG.
// Uso: node scripts/genera-icone.mjs  (i PNG sono già nel repo: rieseguire solo se cambia il disegno)
import sharp from 'sharp';
import { mkdirSync, writeFileSync } from 'node:fs';

// Logo «Due persone a V»: stessi tracciati di ViciniLogoPeople (src/components/icone.tsx), da non ridisegnare.
const LOGO = `<circle cx="11.5" cy="9.5" r="4.6" fill="#0F1B2D"/>
  <circle cx="28.5" cy="9.5" r="4.6" fill="#B89548"/>
  <path d="M4.0 21.6 C7.4 16.2 14.4 16.4 18.2 20.8 C23.2 26.4 25.4 29.4 28.6 29.5 C26.2 32.0 23.2 34.8 21.2 36.6 C20.4 37.3 19.2 37.3 18.4 36.5 C13.6 31.8 8.2 26.5 4.4 22.8 C3.8 22.2 3.8 21.9 4.0 21.6 Z" fill="#0F1B2D"/>
  <path d="M21.4 22.2 C25.2 16.6 32.4 16.5 36.0 21.6 C36.3 22.0 36.2 22.6 35.7 23.1 C33.2 25.5 30.8 27.4 28.8 28.1 C27.0 28.7 25.4 27.4 23.6 25.3 C22.6 24.1 21.9 23.1 21.4 22.2 Z" fill="#B89548"/>`;

/** margine: quota di spazio vuoto attorno al logo (le icone "maskable" vengono ritagliate a cerchio). */
export const svg = (arrotondato, margine) => {
  const s = (40 * (1 - 2 * margine)) / 33; // il disegno occupa circa 33 unità (y 4.9 → 37.3), centrato in (20, 21)
  const tx = 20 - 20 * s;
  const ty = 20 - 21 * s;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">
  <rect width="40" height="40" rx="${arrotondato ? 8 : 0}" fill="#F7F4EE"/>
  <g transform="translate(${tx} ${ty}) scale(${s})">${LOGO}</g>
</svg>`;
};

mkdirSync('public/icone', { recursive: true });
const uscite = [
  ['public/icone/icona-192.png', 192, svg(false, 0.2)],
  ['public/icone/icona-512.png', 512, svg(false, 0.2)],
  ['public/icone/icona-maskable-512.png', 512, svg(false, 0.28)],
  ['public/icone/apple-touch-icon.png', 180, svg(false, 0.2)],
  ['public/icone/favicon-32.png', 32, svg(true, 0.06)],
  ['public/icone/favicon.svg', 0, svg(true, 0.06)],
];
for (const [file, lato, disegno] of uscite) {
  if (!lato) {
    writeFileSync(file, disegno);
    console.log('creato', file);
    continue;
  }
  await sharp(Buffer.from(disegno)).resize(lato, lato).png({ compressionLevel: 9 }).toFile(file);
  console.log('creato', file);
}
