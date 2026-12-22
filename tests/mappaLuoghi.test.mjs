import test from 'node:test';
import assert from 'node:assert/strict';
import { GEO, RIQUADRO_MODENA, CENTRO_MODENA, urlIndicazioni } from '../src/geo.ts';
import { readFileSync } from 'node:fs';
import { distanzaM as distanzaLib, formattaDistanza, filtraLuoghi, ordinaPerDistanza, luogoDaParametro, idBreve } from '../src/lib/luoghi.ts';

// data.ts legge import.meta.env (Vite), quindi qui si leggono i luoghi dal sorgente.
const sorgente = readFileSync(new URL('../src/data.ts', import.meta.url), 'utf8');
const blocco = sorgente.slice(sorgente.indexOf('export const LUOGHI'), sorgente.indexOf('export const CHIESE_CERIMONIA'));
const LUOGHI = [...blocco.matchAll(/id: "(l-[^"]+)"[\s\S]*?indirizzo: "([^"]+)"/g)].map((m) => ({ id: m[1], indirizzo: m[2] }));

const distanzaM = (a, b) => {
  const R = 6371000, r = (x) => (x * Math.PI) / 180;
  const dLat = r(b.lat - a.lat), dLng = r(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

test('ogni luogo della mappa ha coordinate, e non ci sono coordinate orfane', () => {
  assert.equal(LUOGHI.length, 19);
  const ids = new Set(LUOGHI.map((l) => l.id));
  for (const l of LUOGHI) assert.ok(GEO[l.id], `manca la posizione di ${l.id}`);
  for (const id of Object.keys(GEO)) assert.ok(ids.has(id), `coordinate senza luogo: ${id}`);
});

test('tutti i punti cadono nel comune di Modena (lat/lng non invertiti)', () => {
  const q = RIQUADRO_MODENA;
  for (const [id, p] of Object.entries(GEO)) {
    assert.ok(p.lat > q.sud && p.lat < q.nord, `${id}: latitudine ${p.lat} fuori da Modena`);
    assert.ok(p.lng > q.ovest && p.lng < q.est, `${id}: longitudine ${p.lng} fuori da Modena`);
  }
});

test('nessun segnaposto sovrapposto a un altro (almeno 60 m)', () => {
  const e = Object.entries(GEO);
  for (let i = 0; i < e.length; i++)
    for (let j = i + 1; j < e.length; j++)
      assert.ok(distanzaM(e[i][1], e[j][1]) > 60, `${e[i][0]} e ${e[j][0]} troppo vicini`);
});

test('punti di controllo verificati su OpenStreetMap', () => {
  const duomo = { lat: 44.64631, lng: 10.92551 };
  assert.ok(distanzaM(GEO['l-duomo'], duomo) < 30);
  // Il Policlinico è a sud-est del centro (Via del Pozzo), non a nord.
  assert.ok(GEO['l-policlinico'].lat < duomo.lat);
  // Terracielo è a Fossalta, sulla Via Emilia Est: a est del centro, non a ovest.
  assert.ok(GEO['l-terracielo'].lng > duomo.lng + 0.04);
  const terracielo = LUOGHI.find((l) => l.id === 'l-terracielo');
  assert.match(terracielo.indirizzo, /Via Emilia Est, 1320/);
  // Baggiovara: Via Giardini 1355, a sud-ovest.
  assert.ok(GEO['l-baggiovara'].lat < 44.61 && GEO['l-baggiovara'].lng < 10.88);
  assert.ok(distanzaM({ lat: CENTRO_MODENA[0], lng: CENTRO_MODENA[1] }, duomo) < 50);
});

test('le indicazioni portano alle coordinate esatte', () => {
  assert.equal(
    urlIndicazioni({ lat: 44.64631, lng: 10.92551 }),
    'https://www.google.com/maps/dir/?api=1&destination=44.64631,10.92551',
  );
});

test('San Cataldo: cimitero principale, separato dal reparto islamico', () => {
  // OSM way 984857469 (Cimitero Nuovo «Aldo Rossi»), complesso di San Cataldo
  assert.ok(distanzaM(GEO['l-sancataldo'], { lat: 44.66142, lng: 10.90353 }) < 30);
  assert.ok(distanzaM(GEO['l-sancataldo'], GEO['l-repartoislamico']) > 200);
});

const L = [
  { id: 'l-duomo', nome: 'Duomo di Modena', categoria: 'chiese', indirizzo: 'Corso Duomo — Modena' },
  { id: 'l-sancataldo', nome: 'Cimitero di San Cataldo', categoria: 'cimiteri', indirizzo: 'Strada Cimitero San Cataldo — Modena' },
  { id: 'l-baggiovara', nome: 'Ospedale Civile di Baggiovara', categoria: 'ospedali', indirizzo: 'Via Pietro Giardini, 1355' },
];

test('filtro per categoria e ricerca senza accenti, per nome o via', () => {
  assert.deepEqual(filtraLuoghi(L, 'cimiteri', '').map((l) => l.id), ['l-sancataldo']);
  assert.deepEqual(filtraLuoghi(L, 'tutte', 'giardini').map((l) => l.id), ['l-baggiovara']);
  assert.deepEqual(filtraLuoghi(L, 'tutte', 'CATALDO').map((l) => l.id), ['l-sancataldo']);
  assert.deepEqual(filtraLuoghi(L, 'chiese', 'cataldo'), []);
  assert.equal(filtraLuoghi(L, 'tutte', '  ').length, 3);
});

test('distanze: ordinamento e formato', () => {
  const daBaggiovara = ordinaPerDistanza(L, GEO, GEO['l-baggiovara']).map((l) => l.id);
  assert.equal(daBaggiovara[0], 'l-baggiovara');
  assert.equal(formattaDistanza(342), '340 m');
  assert.equal(formattaDistanza(4), '10 m');
  assert.equal(formattaDistanza(1234), '1,2 km');
  assert.equal(formattaDistanza(15400), '15 km');
  assert.ok(Math.abs(distanzaLib(GEO['l-duomo'], GEO['l-sancataldo']) - distanzaM(GEO['l-duomo'], GEO['l-sancataldo'])) < 1);
});

test('link diretti ?luogo=: forma lunga e breve', () => {
  assert.equal(luogoDaParametro(L, 'duomo')?.id, 'l-duomo');
  assert.equal(luogoDaParametro(L, 'l-duomo')?.id, 'l-duomo');
  assert.equal(luogoDaParametro(L, 'Duomo ')?.id, 'l-duomo');
  assert.equal(luogoDaParametro(L, 'nessuno'), null);
  assert.equal(luogoDaParametro(L, null), null);
  assert.equal(idBreve(L[1]), 'sancataldo');
});

test('ricerca: la prima lettera non svuota la mappa', () => {
  const luoghi = [{ id: 'l-a', nome: 'Duomo', indirizzo: 'Corso Duomo', categoria: 'chiese' }];
  assert.equal(filtraLuoghi(luoghi, 'tutte', 'x').length, 1);
  assert.equal(filtraLuoghi(luoghi, 'tutte', 'xy').length, 0);
  assert.equal(filtraLuoghi(luoghi, 'tutte', 'du').length, 1);
});
