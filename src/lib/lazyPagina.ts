import { lazy, type ComponentType } from 'react';

// Dopo un nuovo rilascio, un import() di un file della versione vecchia fallisce: versioneNuova.ts
// intercetta l'evento di Vite (vite:preloadError), ricarica la pagina e chiama preventDefault().
// In quel caso Vite risolve l'import con `undefined` invece di un errore: React leggeva
// `undefined.default` e mostrava per un attimo «Si è verificato un errore imprevisto»
// (registrato davvero il 10/12 su /admin). Qui, se il modulo non c'è, si resta in attesa
// della ricarica già partita.

/** Il componente del modulo, oppure una promessa che non si risolve mai (pagina in ricarica). */
export function risolviModulo<M, C>(modulo: M | undefined | null, scegli: (m: M) => C): Promise<{ default: C }> {
  if (modulo == null) return new Promise(() => {});
  return Promise.resolve({ default: scegli(modulo) });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyPagina<M, P = any>(carica: () => Promise<M>, scegli: (m: M) => ComponentType<P>) {
  return lazy(() => carica().then((m) => risolviModulo(m, scegli)));
}
