import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { eErroreCaricamentoModulo, ricaricaPerVersioneNuova } from '../src/lib/versioneNuova.ts';

const leggi = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('/mappa non importa MapLibre direttamente: arriva solo con la mappa aperta', () => {
  const luoghi = leggi('src/Luoghi.tsx');
  assert.doesNotMatch(luoghi, /from ["']maplibre-gl["']/);
  assert.doesNotMatch(luoghi, /maplibre-gl\.css/);
  assert.match(luoghi, /lazyPagina\(\(\) => import\(["']\.\/components\/MappaLuoghi["']\)/);
});

test('il cambio pagina non usa transizioni e ha un caricamento visibile dentro <main>', () => {
  const app = leggi('src/App.tsx');
  assert.match(app, /<Router useTransitions=\{false\}>/);
  assert.match(app, /<main className="flex-1">\s*\{\/\*[\s\S]*?\*\/\}\s*<Suspense/);
  assert.match(app, /data-testid="caricamento-pagina"/);
});

test('i file mancanti sotto /assets non diventano index.html', () => {
  const vercel = JSON.parse(leggi('vercel.json'));
  const spa = vercel.rewrites.find((r) => r.destination === '/index.html');
  assert.equal(spa.source, '/((?!assets/).*)');
  assert.ok(!new RegExp(`^${spa.source.replace(/^\//, '/')}$`).test('/assets/Luoghi-vecchio.js'));
  assert.ok(new RegExp(`^${spa.source}$`).test('/mappa'));
});

test('riconosce gli errori di modulo mancante di Chrome, Firefox e Safari', () => {
  assert.ok(eErroreCaricamentoModulo(new TypeError('Failed to fetch dynamically imported module: https://x/assets/Luoghi-abc.js')));
  assert.ok(eErroreCaricamentoModulo(new TypeError('error loading dynamically imported module')));
  assert.ok(eErroreCaricamentoModulo(new TypeError('Importing a module script failed.')));
  assert.ok(!eErroreCaricamentoModulo(new Error('Cannot read properties of undefined')));
});

test('ricarica al massimo una volta ogni 30 secondi', () => {
  const dati = new Map();
  const archivio = { getItem: (k) => dati.get(k) ?? null, setItem: (k, v) => dati.set(k, v) };
  let ricariche = 0;
  globalThis.window = { location: { reload: () => ricariche++ } };
  assert.equal(ricaricaPerVersioneNuova(1_000_000, archivio), true);
  assert.equal(ricaricaPerVersioneNuova(1_010_000, archivio), false);
  assert.equal(ricaricaPerVersioneNuova(1_040_001, archivio), true);
  assert.equal(ricariche, 2);
});
