// Vista profilo agenzia (Blocco 7): src/lib/profiloAgenzia.ts
// Si avvia con: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COLONNE_MODIFICABILI, COLONNE_PUBBLICHE_AGENZIA, archiviatoLeggibile, completezzaProfilo, daAgenzia,
  erroreFileImmagine, formattaTelefono, fraseCompletezza, hrefTelefono, linkGoogleMaps, normalizzaSito,
  payloadProfilo, percorsoDaUrl, percorsoImmagine, profiloModificato, telefonoValido, validaProfilo,
} from '../src/lib/profiloAgenzia.ts';

const RIGA = {
  id: 'a0000000-0000-4000-8000-000000000001',
  user_id: 'u0000000-0000-4000-8000-000000000001',
  nome: 'Agenzia di Prova',
  indirizzo: 'Via Agenzia 3',
  telefono: '059364218',
  email: 'info@agenzia.example',
  descrizione: null,
  aree_coperte: ['Modena', 'Nonantola'],
  servizi_offerti: null,
  created_at: '2026-01-01T00:00:00Z',
};

test('campi protetti: mai nel payload né tra le colonne modificabili', () => {
  const p = payloadProfilo(daAgenzia(RIGA));
  for (const vietato of ['id', 'user_id', 'created_at', 'updated_at', 'ruolo', 'approved', 'approvata', 'piano']) {
    assert.ok(!(vietato in p), `payload contiene ${vietato}`);
    assert.ok(!COLONNE_MODIFICABILI.includes(vietato), `colonna modificabile ${vietato}`);
  }
  for (const k of Object.keys(p)) assert.ok(COLONNE_MODIFICABILI.includes(k), `${k} non è modificabile`);
});

test('colonne pubbliche: niente titolare né timestamp di sistema', () => {
  for (const vietato of ['user_id', 'created_at', 'updated_at']) assert.ok(!COLONNE_PUBBLICHE_AGENZIA.includes(vietato));
});

test('telefono: validazione e formato', () => {
  assert.equal(telefonoValido('059 364 218'), true);
  assert.equal(telefonoValido('+39 333 1234567'), true);
  assert.equal(telefonoValido('800 123 456'), true);
  assert.equal(telefonoValido('chiamaci'), false);
  assert.equal(telefonoValido('123'), false);
  assert.equal(telefonoValido('999 1234567'), false);
  assert.equal(formattaTelefono('059364218'), '059 364 218');
  assert.equal(formattaTelefono('0536-123456'), '0536 123 456');
  assert.equal(formattaTelefono('3331234567'), '333 123 4567');
  assert.equal(formattaTelefono('+390591234567'), '+39 059 123 4567');
  assert.equal(formattaTelefono('0212345678'), '02 123 45678');
  assert.equal(hrefTelefono('059 364 218'), 'tel:+39059364218');
  assert.equal(hrefTelefono('+39 333 123 4567'), 'tel:+393331234567');
});

test('sito web: aggiunge https e rifiuta indirizzi pericolosi', () => {
  assert.equal(normalizzaSito('www.agenzia.it'), 'https://www.agenzia.it');
  assert.equal(normalizzaSito('http://agenzia.it/chi-siamo'), 'http://agenzia.it/chi-siamo');
  assert.equal(normalizzaSito('javascript:alert(1)'), '');
  assert.equal(normalizzaSito('https://utente:pw@agenzia.it'), '');
  assert.equal(normalizzaSito('non è un sito'), '');
  assert.equal(normalizzaSito(''), '');
});

test('validazione inline dei campi', () => {
  const d = daAgenzia(RIGA);
  assert.deepEqual(validaProfilo(d), {});
  const e = validaProfilo({ ...d, email: 'non-email', telefono: '', sito_web: 'ftp://x', nome: 'A', lat: 44.6, lng: null });
  assert.ok(e.email && e.telefono && e.sito_web && e.nome && e.lat);
  assert.ok(validaProfilo({ ...d, lat: 0, lng: 0 }).lat, 'coordinate fuori Italia');
});

test('modifiche non salvate', () => {
  const salvato = daAgenzia(RIGA);
  assert.equal(profiloModificato({ ...salvato }, salvato), false);
  assert.equal(profiloModificato({ ...salvato, aree_coperte: 'Modena,  Nonantola ' }, salvato), false);
  assert.equal(profiloModificato({ ...salvato, nome: 'Altro nome' }, salvato), true);
  assert.equal(profiloModificato({ ...salvato, scheda_pubblica: true }, salvato), true);
});

test('completezza: suggerisce logo e numero H24', () => {
  const vuoto = daAgenzia({ nome: 'X', indirizzo: 'Via X 1', telefono: '', email: '' });
  const c = completezzaProfilo(vuoto, null);
  assert.equal(c.percentuale, 0);
  assert.equal(fraseCompletezza(c), 'Aggiungi il logo e il numero H24 per completare la scheda.');
  const pieno = { ...daAgenzia(RIGA), descrizione: 'Impresa di onoranze funebri attiva dal 1950 a Modena e provincia.', lat: 44.64, lng: 10.92, scheda_pubblica: true };
  const c2 = completezzaProfilo(pieno, 'https://x.supabase.co/storage/v1/object/public/agenzie-loghi/a/logo.png');
  assert.equal(c2.percentuale, 100);
  assert.equal(fraseCompletezza(c2), 'La scheda è completa.');
});

test('immagini: formato, dimensione, percorso nella cartella dell\'agenzia', () => {
  assert.equal(erroreFileImmagine({ type: 'image/png', size: 1000, name: 'logo.png' }, 'logo'), null);
  assert.match(erroreFileImmagine({ type: 'image/svg+xml', size: 1000, name: 'logo.svg' }, 'logo'), /Formato/);
  assert.match(erroreFileImmagine({ type: 'image/png', size: 3 * 1024 * 1024, name: 'logo.png' }, 'logo'), /2 MB/);
  assert.equal(erroreFileImmagine({ type: 'image/jpeg', size: 3 * 1024 * 1024, name: 'sede.jpg' }, 'sede'), null);
  assert.equal(percorsoImmagine('abc', 'logo', 'image/webp', 1), 'abc/logo-1.webp');
  const url = 'https://p.supabase.co/storage/v1/object/public/agenzie-loghi/abc/logo-1.webp';
  assert.equal(percorsoDaUrl(url, 'agenzie-loghi', 'abc'), 'abc/logo-1.webp');
  assert.equal(percorsoDaUrl(url, 'agenzie-loghi', 'altra'), null);
  assert.equal(percorsoDaUrl('https://esterno.example/logo.png', 'agenzie-loghi', 'abc'), null);
});

test('Google Maps: coordinate verificate o indirizzo', () => {
  assert.equal(linkGoogleMaps({ lat: 44.6471, lng: 10.9252 }), 'https://www.google.com/maps/search/?api=1&query=44.647100,10.925200');
  assert.equal(linkGoogleMaps({ nome: 'Agenzia', indirizzo: 'Via Emilia 1', comune: 'Modena' }),
    'https://www.google.com/maps/search/?api=1&query=Agenzia%2C%20Via%20Emilia%201%2C%20Modena');
});

test('manifesto archiviato: leggibile per 12 mesi dal funerale', () => {
  assert.equal(archiviatoLeggibile('2026-11-01', '2026-12-02T01:30:00Z', '2026-12-06'), true);
  assert.equal(archiviatoLeggibile('2025-12-06', '2026-01-06T01:30:00Z', '2026-12-06'), true);
  assert.equal(archiviatoLeggibile('2025-12-05', '2026-01-05T01:30:00Z', '2026-12-06'), false);
  assert.equal(archiviatoLeggibile('2026-11-01', null, '2026-12-06'), false);
  assert.equal(archiviatoLeggibile(null, '2026-12-02T01:30:00Z', '2026-12-06'), true);
});
