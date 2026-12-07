// Blocco 9: src/lib/funerali.ts
// Si avvia con: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { funeraliDelGiorno, nomeServizioDiretta, normalizzaLinkDiretta, oraInMinuti } from '../src/lib/funerali.ts';

test('link diretta: stessa regola del vincolo nel database', () => {
  assert.equal(normalizzaLinkDiretta(''), null);
  assert.equal(normalizzaLinkDiretta('   '), null);
  assert.equal(normalizzaLinkDiretta(' https://www.youtube.com/live/abc?si=x '), 'https://www.youtube.com/live/abc?si=x');
  assert.equal(normalizzaLinkDiretta('https://us02web.zoom.us/j/123?pwd=a'), 'https://us02web.zoom.us/j/123?pwd=a');
  assert.equal(normalizzaLinkDiretta('http://www.youtube.com/live/abc'), 'errore');
  assert.equal(normalizzaLinkDiretta('javascript:alert(1)'), 'errore');
  assert.equal(normalizzaLinkDiretta('https://www.youtube.com/watch?v=a b'), 'errore');
  assert.equal(normalizzaLinkDiretta('https://localhost/x'), 'errore');
  assert.equal(normalizzaLinkDiretta('https://example.com/"><script>'), 'errore');
  assert.equal(normalizzaLinkDiretta(`https://example.com/${'a'.repeat(500)}`), 'errore');
});

test('nome del servizio dal link', () => {
  assert.equal(nomeServizioDiretta('https://youtu.be/abc'), 'YouTube');
  assert.equal(nomeServizioDiretta('https://m.facebook.com/x/live'), 'Facebook');
  assert.equal(nomeServizioDiretta('https://us02web.zoom.us/j/1'), 'Zoom');
  assert.equal(nomeServizioDiretta('https://notyoutube.com/x'), null);
  assert.equal(nomeServizioDiretta('non è un link'), null);
});

test('ora del funerale in minuti', () => {
  assert.equal(oraInMinuti('10:30'), 630);
  assert.equal(oraInMinuti('ore 9.15'), 555);
  assert.equal(oraInMinuti('h 15'), 900);
  assert.equal(oraInMinuti('25:00'), null);
  assert.equal(oraInMinuti(''), null);
});

test('funerali del giorno ordinati per ora, senza ora in fondo', () => {
  const m = (id, data, ora) => ({ id, funeraleData: data, funerale: { ora } });
  const elenco = [
    m('a', '2026-12-07', '15:00'),
    m('b', '2026-12-08', '09:00'),
    m('c', '2026-12-07', ''),
    m('d', '2026-12-07', '9.30'),
    m('e', undefined, '10:00'),
  ];
  assert.deepEqual(funeraliDelGiorno(elenco, '2026-12-07').map((x) => x.id), ['d', 'a', 'c']);
  assert.deepEqual(funeraliDelGiorno(elenco, '2026-12-08').map((x) => x.id), ['b']);
});
