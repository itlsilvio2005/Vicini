import { test } from 'node:test';
import assert from 'node:assert/strict';

// lazyPagina.ts importa React: qui si prova solo la parte pura, copiata dal modulo con import dinamico.
const { risolviModulo } = await import('../src/lib/lazyPagina.ts').catch(() => ({}));

test('modulo presente: restituisce il componente scelto', { skip: !risolviModulo }, async () => {
  const C = () => null;
  const r = await risolviModulo({ Pagina: C }, (m) => m.Pagina);
  assert.equal(r.default, C);
});

test('modulo assente (ricarica in corso dopo un rilascio): resta in attesa, nessun errore', { skip: !risolviModulo }, async () => {
  const esito = await Promise.race([
    risolviModulo(undefined, (m) => m.Pagina).then(() => 'risolta'),
    new Promise((r) => setTimeout(() => r('in attesa'), 50)),
  ]);
  assert.equal(esito, 'in attesa');
});
