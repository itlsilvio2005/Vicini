// Blocco 12: src/lib/libroPensieri.ts
// Si avvia con: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { htmlLibro, pensieriDelLibro } from '../src/lib/libroPensieri.ts';

const P = (nome, testo, approvato, creato_il, relazione = null) => ({ nome, testo, approvato, creato_il, relazione });

test('libro: solo pensieri approvati, dal primo all\'ultimo', () => {
  const r = pensieriDelLibro([
    P('Terzo', 'c', true, '2026-12-03T10:00:00Z'),
    P('In attesa', 'x', false, '2026-12-01T10:00:00Z'),
    P('Primo', 'a', true, '2026-12-01T09:00:00Z'),
  ]);
  assert.deepEqual(r.map((p) => p.nome), ['Primo', 'Terzo']);
});

test('libro: testo dei visitatori sempre come testo, mai come HTML', () => {
  const html = htmlLibro(
    { nome_defunto: 'Persona <b>di</b> Prova', ringraziamento: 'Grazie\na tutti' },
    [P('<script>x</script>', 'Ciao "a" & <img src=x onerror=alert(1)>\nseconda riga', true, '2026-12-01T09:00:00Z', 'amico')],
  );
  assert.ok(!html.includes('<script>x'));
  assert.ok(!html.includes('<img src=x'));
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;<br>seconda riga'));
  assert.ok(html.includes('Persona &lt;b&gt;di&lt;/b&gt; Prova'));
  assert.ok(html.includes('La famiglia ringrazia</b>Grazie<br>a tutti'));
  assert.ok(html.includes('1 pensiero'));
});

test('libro vuoto: lo dice', () => {
  const html = htmlLibro({ nome_defunto: 'X' }, [P('A', 'b', false, '2026-12-01T09:00:00Z')]);
  assert.ok(html.includes('Nessun pensiero approvato.'));
  assert.ok(html.includes('0 pensieri'));
});
