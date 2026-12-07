// Blocco 18: src/lib/cruscottoAgenzia.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  agendaAgenzia, contaPerStato, filtraManifesti, normalizzaRicerca, passiAvvio, statoRiga, traGiorni, variazione,
} from '../src/lib/cruscottoAgenzia.ts';

const r = (id, x = {}) => ({ id: String(id), nome_defunto: `Persona ${id}`, comune: 'Modena', pubblicato: false, archiviato_il: null, created_at: `2026-12-0${id}T10:00:00Z`, ...x });

test('stato di una riga: pubblicato, archiviato, bozza', () => {
  assert.equal(statoRiga({ pubblicato: true, archiviato_il: null }), 'pubblicato');
  assert.equal(statoRiga({ pubblicato: false, archiviato_il: '2026-12-01T00:00:00Z' }), 'archiviato');
  assert.equal(statoRiga({ pubblicato: null }), 'bozza');
});

test('conteggi per stato', () => {
  const righe = [r(1, { pubblicato: true }), r(2), r(3), r(4, { archiviato_il: '2026-12-04T00:00:00Z' })];
  assert.deepEqual(contaPerStato(righe), { tutti: 4, bozza: 2, pubblicato: 1, archiviato: 1 });
});

test('ricerca senza accenti, su nome e comune, tutte le parole', () => {
  const righe = [r(1, { nome_defunto: 'Nicolò Bianchi', comune: 'Carpi' }), r(2, { nome_defunto: 'Anna Rossi', comune: 'Modena' })];
  assert.equal(normalizzaRicerca('  NICOLÒ   b '), 'nicolo b');
  assert.deepEqual(filtraManifesti(righe, 'tutti', 'nicolo').map((x) => x.id), ['1']);
  assert.deepEqual(filtraManifesti(righe, 'tutti', 'rossi modena').map((x) => x.id), ['2']);
  assert.deepEqual(filtraManifesti(righe, 'tutti', 'rossi carpi'), []);
  assert.deepEqual(filtraManifesti(righe, 'pubblicato', ''), []);
});

test('ordinamenti: recenti, nome, funerale più vicino con ora e senza data in fondo', () => {
  const righe = [
    r(1, { nome_defunto: 'Zeno', funerale_data: '2026-12-10', funerale_ora: '15:00' }),
    r(2, { nome_defunto: 'Anna', funerale_data: null }),
    r(3, { nome_defunto: 'Marco', funerale_data: '2026-12-10', funerale_ora: '9.30' }),
    r(4, { nome_defunto: 'Èlia', funerale_data: '2026-12-08' }),
  ];
  assert.deepEqual(filtraManifesti(righe, 'tutti', '').map((x) => x.id), ['4', '3', '2', '1']);
  assert.deepEqual(filtraManifesti(righe, 'tutti', '', 'nome').map((x) => x.nome_defunto), ['Anna', 'Èlia', 'Marco', 'Zeno']);
  assert.deepEqual(filtraManifesti(righe, 'tutti', '', 'funerale').map((x) => x.id), ['4', '3', '1', '2']);
  assert.equal(righe[0].id, '1', 'array di partenza intatto');
});

test('agenda: funerali di oggi e domani solo se pubblicati/archiviati, bozze dalla più vecchia', () => {
  const oggi = '2026-12-07';
  const righe = [
    r(1, { pubblicato: true, funerale_data: '2026-12-07', funerale_ora: '15:00' }),
    r(2, { pubblicato: true, funerale_data: '2026-12-07', funerale_ora: '10:00' }),
    r(3, { pubblicato: false, funerale_data: '2026-12-07' }), // bozza: non conta come cerimonia
    r(4, { archiviato_il: '2026-12-06T00:00:00Z', funerale_data: '2026-12-08' }),
    r(5, { pubblicato: true, funerale_data: '2026-12-09' }),
    r(6),
  ];
  const a = agendaAgenzia(righe, oggi);
  assert.deepEqual(a.funeraliOggi.map((x) => x.id), ['2', '1']);
  assert.deepEqual(a.funeraliDomani.map((x) => x.id), ['4']);
  assert.deepEqual(a.bozze.map((x) => x.id), ['3', '6']);
});

test('agenda: anniversari dei prossimi 7 giorni, non quelli già creati', () => {
  const righe = [
    r(1, { pubblicato: true, nome_defunto: 'Mario Neri', data_morte: '10 dicembre 2025', tipo_avviso: 'Annuncio' }),
    r(2, { pubblicato: true, nome_defunto: 'Lia Gialli', data_morte: '30 dicembre 2025', tipo_avviso: 'Annuncio' }),
  ];
  const a = agendaAgenzia(righe, '2026-12-07');
  assert.equal(a.anniversari.length, 1);
  assert.equal(a.anniversari[0].riga.nome_defunto, 'Mario Neri');
  assert.equal(a.anniversari[0].giorni, 3);
  assert.equal(a.anniversari[0].anni, 1);
  assert.equal(traGiorni(0), 'oggi');
  assert.equal(traGiorni(1), 'domani');
  assert.equal(traGiorni(3), 'tra 3 giorni');
});

test('variazione sul periodo precedente: onesta, mai divisione per zero', () => {
  assert.deepEqual(variazione(12, 20), { testo: '+50% sul periodo precedente', tono: 'su' });
  assert.deepEqual(variazione(4, 12), { testo: '−50% sul periodo precedente', tono: 'giu' });
  assert.deepEqual(variazione(5, 10), { testo: 'come il periodo precedente', tono: 'pari' });
  assert.equal(variazione(5, 5), null, 'precedente zero: nessun confronto');
  assert.deepEqual(variazione(0, 0), { testo: 'come il periodo precedente', tono: 'pari' });
  assert.equal(variazione(3, null), null);
});

test('primi passi: tutti da fare per un account nuovo, tutti fatti per uno completo', () => {
  const nuovi = passiAvvio({ manifesti: 0, pubblicati: 0 });
  assert.equal(nuovi.length, 6);
  assert.ok(nuovi.every((p) => !p.fatto));
  const completi = passiAvvio({
    logo_url: 'https://x/logo.png', telefono: '059 123456', descrizione: 'Impresa di onoranze funebri a Modena dal 1950, servizio H24.',
    scheda_pubblica: true, manifesti: 3, pubblicati: 1,
  });
  assert.ok(completi.every((p) => p.fatto));
});
