/** Validazione dei dati fiscali (gli stessi controlli sono nel database). Vuoto = non compilato, mai un errore. */

export interface DatiFiscali {
  ragione_sociale: string;
  legale_rappresentante: string;
  referente_aziendale: string;
  partita_iva: string;
  codice_fiscale: string;
  codice_sdi: string;
  pec: string;
  referente_privacy: string;
  referente_privacy_email: string;
}

export const FISCALI_VUOTI: DatiFiscali = {
  ragione_sociale: '', legale_rappresentante: '', referente_aziendale: '', partita_iva: '', codice_fiscale: '',
  codice_sdi: '', pec: '', referente_privacy: '', referente_privacy_email: '',
};

export const emailOk = (e: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) && e.length <= 120;

/** Partita IVA italiana: 11 cifre con cifra di controllo (algoritmo di Luhn dell'Agenzia delle Entrate). */
export function partitaIvaValida(v: string): boolean {
  if (!/^[0-9]{11}$/.test(v)) return false;
  let somma = 0;
  for (let i = 0; i < 11; i++) {
    let c = Number(v[i]);
    if (i % 2 === 1) {
      c *= 2;
      if (c > 9) c -= 9;
    }
    somma += c;
  }
  return somma % 10 === 0;
}

export const codiceFiscaleValido = (v: string) => /^([0-9]{11}|[A-Za-z0-9]{16})$/.test(v);
export const sdiValido = (v: string) => /^[A-Za-z0-9]{7}$/.test(v);

export type ErroriFiscali = Partial<Record<keyof DatiFiscali, string>>;

export function validaFiscali(d: DatiFiscali): ErroriFiscali {
  const e: ErroriFiscali = {};
  const t = (k: keyof DatiFiscali) => d[k].trim();
  if (t('partita_iva') && !partitaIvaValida(t('partita_iva'))) e.partita_iva = 'La partita IVA ha 11 cifre e una cifra di controllo valida.';
  if (t('codice_fiscale') && !codiceFiscaleValido(t('codice_fiscale'))) e.codice_fiscale = 'Il codice fiscale ha 16 caratteri (11 cifre per una società).';
  if (t('codice_sdi') && !sdiValido(t('codice_sdi'))) e.codice_sdi = 'Il codice SDI ha 7 caratteri.';
  if (t('pec') && !emailOk(t('pec'))) e.pec = 'Indirizzo PEC non valido.';
  if (t('referente_privacy_email') && !emailOk(t('referente_privacy_email'))) e.referente_privacy_email = 'Indirizzo email non valido.';
  for (const k of ['ragione_sociale', 'legale_rappresentante', 'referente_aziendale', 'referente_privacy'] as const) {
    if (t(k).length > (k === 'ragione_sociale' ? 150 : 120)) e[k] = 'Testo troppo lungo.';
  }
  return e;
}

/** Valori da scrivere: stringa vuota → null; SDI e codici in maiuscolo. */
export function payloadFiscali(d: DatiFiscali): Record<string, string | null> {
  const n = (v: string) => (v.trim() === '' ? null : v.trim());
  return {
    ragione_sociale: n(d.ragione_sociale),
    legale_rappresentante: n(d.legale_rappresentante),
    referente_aziendale: n(d.referente_aziendale),
    partita_iva: n(d.partita_iva),
    codice_fiscale: n(d.codice_fiscale)?.toUpperCase() ?? null,
    codice_sdi: n(d.codice_sdi)?.toUpperCase() ?? null,
    pec: n(d.pec)?.toLowerCase() ?? null,
    referente_privacy: n(d.referente_privacy),
    referente_privacy_email: n(d.referente_privacy_email)?.toLowerCase() ?? null,
  };
}

export function fiscaliDaRiga(r: Record<string, unknown> | null | undefined): DatiFiscali {
  const d = { ...FISCALI_VUOTI };
  for (const k of Object.keys(d) as (keyof DatiFiscali)[]) d[k] = typeof r?.[k] === 'string' ? (r[k] as string) : '';
  return d;
}
