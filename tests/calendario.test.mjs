// «Aggiungi al calendario»: src/lib/calendario.ts e api/calendario.js, senza rete.
import test from 'node:test';
import assert from 'node:assert/strict';
import { linkCalendario, orarioCerimonia } from '../src/lib/calendario.ts';
import handler, { istanteRoma } from '../api/calendario.js';

const ID = '0b5c3a52-7d1e-4c1a-9a43-5f2d8c6e1a01';
const URL_M = `https://vicini.example/manifesto/${ID}`;
const ANDROID = 'Mozilla/5.0 (Linux; Android 16; Pixel 7) Chrome/140 Mobile';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari';
const M = {
  id: ID, nome: 'Persona & Prova', comune: 'Modena', funeraleData: '2026-12-28',
  funerale: { ora: '10:30', luogo: 'Chiesa di prova', indirizzo: 'Via di Prova 1' },
};

test('orario: solo se è certo', () => {
  assert.deepEqual(orarioCerimonia('10:30'), [10, 30]);
  assert.deepEqual(orarioCerimonia('ore 9.15'), [9, 15]);
  assert.deepEqual(orarioCerimonia('h 10'), [10, 0]);
  for (const x of ['', undefined, 'da definire', '10:30 circa', '9:00 - 10:00', '25:00', '10:75']) assert.equal(orarioCerimonia(x), null);
});

test('link: file .ics su iPhone, Google Calendar su Android', () => {
  assert.equal(linkCalendario(M, URL_M, IPHONE, '2026-12-23'), `/api/calendario?id=${ID}`);
  const u = new URL(linkCalendario(M, URL_M, ANDROID, '2026-12-23'));
  assert.equal(u.hostname, 'calendar.google.com');
  assert.equal(u.searchParams.get('text'), 'Funerale di Persona & Prova');
  assert.equal(u.searchParams.get('dates'), '20261228T103000/20261228T113000');
  assert.equal(u.searchParams.get('ctz'), 'Europe/Rome');
  assert.equal(u.searchParams.get('location'), 'Chiesa di prova, Via di Prova 1');
});

test('nessun link se la cerimonia è passata, archiviata o senza data e ora certe', () => {
  const con = (x) => linkCalendario({ ...M, ...x }, URL_M, IPHONE, '2026-12-23');
  assert.equal(con({ funeraleData: '2026-12-22' }), null);
  assert.equal(con({ funeraleData: undefined }), null);
  assert.equal(con({ archiviato: '2026-12-22T00:00:00Z' }), null);
  assert.equal(con({ id: 'm-esempio' }), null);
  assert.equal(con({ funerale: { ...M.funerale, ora: 'da definire' } }), null);
  assert.ok(con({ funeraleData: '2026-12-23' }), 'il giorno stesso sì');
});

test('ora di Roma: inverno, estate e giorni del cambio', () => {
  const iso = (d, o) => new Date(istanteRoma(d, o)).toISOString();
  assert.equal(iso('2026-12-28', '10:30'), '2026-12-28T09:30:00.000Z');
  assert.equal(iso('2026-07-01', '10:30'), '2026-07-01T08:30:00.000Z');
  assert.equal(iso('2027-03-28', '10:00'), '2027-03-28T08:00:00.000Z');
  assert.equal(iso('2026-10-25', '10:00'), '2026-10-25T09:00:00.000Z');
  assert.equal(istanteRoma('2026-02-31', '10:00'), null);
});

async function chiama(id, righe, ok = true) {
  process.env.SITE_URL = 'https://vicini.example';
  process.env.VITE_SUPABASE_URL = 'https://test.supabase.co';
  process.env.VITE_SUPABASE_ANON_KEY = 'chiave-di-test';
  const out = { header: {}, chiesto: '' };
  const res = {
    setHeader: (k, v) => { out.header[k.toLowerCase()] = v; },
    status(s) { out.stato = s; return this; },
    send(c) { out.corpo = c; return this; },
  };
  const vero = globalThis.fetch;
  globalThis.fetch = async (u) => { out.chiesto = String(u); return { ok, status: ok ? 200 : 500, json: async () => righe }; };
  try { await handler({ query: { id } }, res); } finally { globalThis.fetch = vero; }
  return out;
}

const RIGA = {
  nome_defunto: 'Nicolò, Persona di Prova', tipo_avviso: 'Annuncio', comune: 'Modena', funerale_data: '2026-12-28', funerale_ora: '10:30',
  funerale_luogo: 'Chiesa di Sant’Agostino; già cappella con un nome molto lungo perché così la riga va a capo', funerale_indirizzo: null,
};

test('.ics: evento valido, righe entro 75 byte, caratteri protetti', async () => {
  const out = await chiama(ID, [RIGA]);
  assert.equal(out.stato, 200);
  assert.match(out.header['content-type'], /^text\/calendar/);
  assert.ok(out.corpo.split('\r\n').every((r) => Buffer.byteLength(r) <= 75));
  assert.ok(!/[^\r]\n/.test(out.corpo));
  const intero = out.corpo.replace(/\r\n /g, '');
  assert.match(intero, /DTSTART:20261228T093000Z\r\nDTEND:20261228T103000Z/);
  assert.match(intero, /SUMMARY:Funerale di Nicolò\\, Persona di Prova\r\n/);
  assert.match(intero, /LOCATION:Chiesa di Sant’Agostino\\; già cappella .* a capo\\, Modena\r\n/);
  assert.match(intero, new RegExp(`URL:https://vicini.example/manifesto/${ID}`));
  const q = new URL(out.chiesto).searchParams;
  assert.equal(q.get('pubblicato'), 'eq.true', 'mai bozze');
  assert.equal(q.get('archiviato_il'), 'is.null');
});

test('.ics: un trigesimo non diventa un funerale', async () => {
  assert.match((await chiama(ID, [{ ...RIGA, tipo_avviso: 'Trigesimo' }])).corpo, /SUMMARY:Cerimonia per /);
});

test('.ics: 404 senza manifesto o senza ora certa, 503 se il database non risponde', async () => {
  assert.equal((await chiama(ID, [])).stato, 404);
  assert.equal((await chiama(ID, [{ ...RIGA, funerale_ora: 'da definire' }])).stato, 404);
  const no = await chiama('non-un-uuid', []);
  assert.equal(no.stato, 404);
  assert.equal(no.chiesto, '');
  assert.equal((await chiama(ID, null, false)).stato, 503);
});
