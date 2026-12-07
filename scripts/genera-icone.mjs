// Genera le icone per la schermata Home (PWA) da un unico disegno SVG.
// Uso: node scripts/genera-icone.mjs  (i PNG sono già nel repo: rieseguire solo se cambia il disegno)
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';

const FIAMMA = "M16 6c1.6 4.2 6 6.4 6 11a6 6 0 0 1-12 0c0-2.4 1.1-4.2 2.3-5.9.6 1.3 1.6 2.1 2.5 2.2C14.3 11.3 15 8.6 16 6Z";

/** margine: quota di spazio vuoto attorno alla fiamma (le icone "maskable" vengono ritagliate a cerchio). */
const svg = (arrotondato, margine) => {
  const s = (32 * (1 - 2 * margine)) / 17; // la fiamma è alta 17 unità, centrata in (16, 14.5)
  const tx = 16 - 16 * s;
  const ty = 16 - 14.5 * s;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <rect width="32" height="32" rx="${arrotondato ? 7 : 0}" fill="#0B1424"/>
  <path d="${FIAMMA}" fill="#C7A262" transform="translate(${tx} ${ty}) scale(${s})"/>
</svg>`;
};

mkdirSync('public/icone', { recursive: true });
const uscite = [
  ['public/icone/icona-192.png', 192, svg(false, 0.2)],
  ['public/icone/icona-512.png', 512, svg(false, 0.2)],
  ['public/icone/icona-maskable-512.png', 512, svg(false, 0.28)],
  ['public/icone/apple-touch-icon.png', 180, svg(false, 0.2)],
  ['public/icone/favicon-32.png', 32, svg(true, 0.1)],
];
for (const [file, lato, disegno] of uscite) {
  await sharp(Buffer.from(disegno)).resize(lato, lato).png({ compressionLevel: 9 }).toFile(file);
  console.log('creato', file);
}
