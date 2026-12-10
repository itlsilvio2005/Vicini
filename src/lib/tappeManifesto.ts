// Quali tappe del percorso del commiato mostrare sulla pagina pubblica.
// Regola: si mostra solo ciò che l'agenzia ha scritto. Una tappa senza dati non compare
// (niente titolo vuoto con «Indicazioni» verso il solo comune, niente «Cremazione» inventata).

type ConCameraArdente = { cameraArdente: { luogo?: string; indirizzo?: string; orari?: string; indicazioni?: string } };
type ConCommiato = {
  commiato: { tipo?: string; luogo?: string; cimitero?: string };
  sepoltura?: { data?: string; ora?: string; maps?: string; posizione?: string; accompagnamento?: string };
};

const pieno = (...v: (string | undefined | null)[]) => v.some((x) => String(x ?? '').trim() !== '');

export function haCameraArdente(m: ConCameraArdente): boolean {
  const c = m.cameraArdente;
  return pieno(c.luogo, c.indirizzo, c.orari, c.indicazioni);
}

export function haCommiato(m: ConCommiato): boolean {
  const s = m.sepoltura;
  return pieno(m.commiato.tipo, m.commiato.luogo, m.commiato.cimitero, s?.data, s?.ora, s?.maps, s?.posizione, s?.accompagnamento);
}
