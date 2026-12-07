// Fase 2: logica pura dell'editor manifesti (src/lib/editorManifesto.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DATI_VUOTI, bozzaDiversa, calcolaEta, chiaveBozza, chipCerimonia, chipDecesso, componiNome, correzioneSicura,
  datiDaRiga, erroriSalvataggio, formattaTesto, isoATesto, leggiBozzaLocale, linkMaps, linkMapsValido,
  mancantiPubblicazione, riservatiDaDati, rigaDaDati, salvaBozzaLocale, scartaBozzaLocale, testoAIso,
} from '../src/lib/editorManifesto.ts';

const archivio = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k), m };
};

test('nome e età', () => {
  assert.equal(componiNome(' Mario ', 'Rossi '), 'Mario Rossi');
  assert.equal(componiNome('', 'Rossi'), 'Rossi');
  assert.equal(calcolaEta('1940-05-10', '2026-12-01'), '86');
  assert.equal(calcolaEta('1940-12-02', '2026-12-01'), '85');
  assert.equal(calcolaEta('2030-01-01', '2026-12-01'), '');
  assert.equal(calcolaEta('', '2026-12-01'), '');
});

test('date: testo ↔ ISO, senza inventare', () => {
  assert.equal(testoAIso('1 dicembre 2026'), '2026-12-01');
  assert.equal(testoAIso('Lunedì 7 dicembre 2026'), '2026-12-07');
  assert.equal(testoAIso('05/12/2026'), '2026-12-05');
  assert.equal(testoAIso('2026-12-05'), '2026-12-05');
  assert.equal(testoAIso('9 febbraio'), '');
  assert.equal(testoAIso('31/02/2026'), '');
  assert.equal(testoAIso('boh'), '');
  assert.equal(isoATesto('2026-12-01'), '1 dicembre 2026');
  assert.equal(isoATesto('2026-13-01'), '');
});

test('scorciatoie Ieri / Oggi / +1gg / +2gg', () => {
  assert.equal(chipDecesso.ieri('2026-12-01'), '2026-11-30');
  assert.equal(chipDecesso.oggi('2026-12-01'), '2026-12-01');
  assert.equal(chipCerimonia.piu1('2026-12-31'), '2027-01-01');
  assert.equal(chipCerimonia.piu2('2026-12-30'), '2027-01-01');
});

test('link Maps: generato e validato', () => {
  assert.equal(linkMaps('Chiesa di San Pietro', 'Modena'), 'https://www.google.com/maps/search/?api=1&query=Chiesa%20di%20San%20Pietro%2C%20Modena');
  assert.equal(linkMaps('', ' '), '');
  assert.ok(linkMapsValido(''));
  assert.ok(linkMapsValido('https://maps.app.goo.gl/abc'));
  assert.ok(!linkMapsValido('http://maps.app.goo.gl/abc'));
  assert.ok(!linkMapsValido('javascript:alert(1)'));
  assert.ok(!linkMapsValido('https://x.it/a b'));
});

test('testo formattato: grassetto, corsivo, a capo, nessun HTML', () => {
  const p = formattaTesto('Ciao **tutti**\nin *pace*\n\n<script>alert(1)</script>');
  assert.equal(p.length, 2);
  assert.deepEqual(p[0].map((x) => x.tipo), ['testo', 'grassetto', 'acapo', 'testo', 'corsivo']);
  // il tag resta testo semplice: React lo mostra come lettere, non lo esegue
  assert.deepEqual(p[1], [{ tipo: 'testo', testo: '<script>alert(1)</script>' }]);
  assert.deepEqual(formattaTesto('  '), []);
});

test("'Migliora forma': nessun fatto nuovo", () => {
  const orig = 'e mancato ai suoi cari il 5 dicembre a modena, lo ricordano la moglie Anna e i figli';
  assert.ok(correzioneSicura(orig, 'È mancato ai suoi cari il 5 dicembre a Modena; lo ricordano la moglie Anna e i figli.'));
  assert.ok(!correzioneSicura(orig, 'È mancato ai suoi cari il 6 dicembre a Modena, lo ricordano la moglie Anna e i figli.'));
  assert.ok(!correzioneSicura(orig, 'È mancato ai suoi cari il 5 dicembre a Modena. Lascia il fratello Giuseppe.'));
  assert.ok(!correzioneSicura(orig, ''));
  assert.ok(!correzioneSicura('ciao', 'Ciao a tutti, vi aspettiamo numerosi alla funzione religiosa di domani mattina in chiesa'));
});

test('pubblicazione: campi obbligatori', () => {
  assert.equal(mancantiPubblicazione(DATI_VUOTI).length, 7);
  const ok = { ...DATI_VUOTI, nome_visualizzato: 'Mario Rossi', comune: 'Modena', rito: 'Civile', data_morte: '2026-12-01', funerale_data: '2026-12-03', funerale_ora: '10:00', funerale_luogo: 'Chiesa' };
  assert.equal(mancantiPubblicazione(ok).length, 0);
  // data del decesso illeggibile ma presente come testo: non si perde e non blocca
  assert.equal(mancantiPubblicazione({ ...ok, data_morte: '', data_morte_testo: '9 febbraio' }).length, 0);
  assert.equal(mancantiPubblicazione({ ...ok, funerale_ora: ' ' }).map((m) => m.campo).join(), 'funerale_ora');
});

test('riga per il database: niente recapiti, bozza, epigrafe solo con immagine', () => {
  const d = { ...DATI_VUOTI, nome: 'Mario', cognome: 'Rossi', nome_visualizzato: '', email_famiglia: ['a@b.it'], telefono_famiglia: ['333 1234567'], operatori: ['x'], mostra_epigrafe: true };
  const r = rigaDaDati(d);
  assert.equal(r.nome_defunto, 'Mario Rossi');
  for (const k of ['email_famiglia', 'telefono_famiglia', 'operatori', 'pubblicato']) assert.ok(!(k in r), `${k} non deve stare in manifesti`);
  assert.equal(r.mostra_epigrafe, false);
  assert.equal(rigaDaDati({ ...d, immagine_manifesto_url: 'https://x/y.jpg' }).mostra_epigrafe, true);
  assert.deepEqual(riservatiDaDati({ ...d, email_famiglia: [' a@b.it', 'a@b.it', ''] }).email_famiglia, ['a@b.it']);
  // senza data del funerale il vecchio testo del giorno si azzera
  assert.equal(rigaDaDati(d).funerale_giorno, null);
  assert.ok(!('funerale_giorno' in rigaDaDati({ ...d, funerale_data: '2026-12-03' })));
});

test('da riga del database al modulo: manifesti vecchi restano validi', () => {
  const d = datiDaRiga({ nome_defunto: 'Anna Benassi', anni: 87, data_nascita: '12 marzo 1938', data_morte: '9 febbraio', comune: 'Modena', rito: 'Cattolico', funerale_data: '2026-02-12' });
  assert.equal(d.nome_visualizzato, 'Anna Benassi');
  assert.equal(d.nome, '');
  assert.equal(d.data_nascita, '1938-03-12');
  assert.equal(d.data_morte, '');
  assert.equal(d.data_morte_testo, '9 febbraio'); // illeggibile ma conservato
  assert.equal(d.anni, '87');
  assert.equal(d.tipo_avviso, 'Annuncio');
  assert.equal(rigaDaDati(d).data_morte, '9 febbraio');
  assert.deepEqual(d.email_famiglia, []);
});

test('bozza locale: salvata, riletta, scartata; recapiti mai nel browser', () => {
  const a = archivio();
  const k = chiaveBozza('ag1', null);
  const d = { ...DATI_VUOTI, nome: 'Mario', email_famiglia: ['segreta@famiglia.it'], telefono_famiglia: ['333 1234567'], operatori: ['op1'] };
  salvaBozzaLocale(a, k, d, 1000);
  const grezzo = a.getItem(k);
  assert.ok(!grezzo.includes('segreta@famiglia.it') && !grezzo.includes('333 1234567') && !grezzo.includes('op1'));
  const r = leggiBozzaLocale(a, k);
  assert.equal(r.salvata, 1000);
  assert.equal(r.dati.nome, 'Mario');
  assert.ok(!('email_famiglia' in r.dati));
  assert.ok(bozzaDiversa(DATI_VUOTI, r.dati));
  assert.ok(!bozzaDiversa({ ...DATI_VUOTI, nome: 'Mario' }, r.dati));
  scartaBozzaLocale(a, k);
  assert.equal(leggiBozzaLocale(a, k), null);
  a.setItem(k, '{rotto');
  assert.equal(leggiBozzaLocale(a, k), null);
  a.setItem(k, JSON.stringify({ salvata: 1, dati: { nome: 5, altri_comuni: 'x', comune: 'Carpi' } }));
  assert.deepEqual(leggiBozzaLocale(a, k).dati, { comune: 'Carpi' });
  assert.notEqual(chiaveBozza('ag1', 'm1'), chiaveBozza('ag1', null));
});

test('errori di salvataggio', () => {
  assert.deepEqual(erroriSalvataggio({ ...DATI_VUOTI, nome: 'Mario' }), []);
  assert.equal(erroriSalvataggio(DATI_VUOTI).length, 1);
  assert.equal(erroriSalvataggio({ ...DATI_VUOTI, nome: 'M', funerale_maps_url: 'http://x.it' }).length, 1);
  assert.equal(erroriSalvataggio({ ...DATI_VUOTI, nome: 'M', email_famiglia: ['no'] }).length, 1);
  assert.equal(erroriSalvataggio({ ...DATI_VUOTI, nome: 'M', telefono_famiglia: ['abc'] }).length, 1);
  assert.equal(erroriSalvataggio({ ...DATI_VUOTI, nome: 'M', mostra_epigrafe: true }).length, 1);
});
