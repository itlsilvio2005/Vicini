/**
 * Dati del titolare del trattamento / gestore di Vicini: fonte unica per footer, Privacy, Termini e DPA.
 *
 * Si impostano con variabili d'ambiente su Vercel. I campi facoltativi vuoti (P.IVA, PEC, sede, REA)
 * non compaiono da nessuna parte: niente "P.IVA —" o segnaposto. Quando ci saranno basterà valorizzare
 * la variabile e ripubblicare il sito.
 *
 *   VITE_TITOLARE_NOME     nome o ragione sociale   (ripiego: Silvio Boahene)
 *   VITE_TITOLARE_CITTA    città                    (ripiego: Modena (MO))
 *   VITE_CONTATTO_EMAIL    email per privacy e contatti (ripiego: info.vicini059@gmail.com)
 *   VITE_TITOLARE_SEDE     indirizzo completo della sede (facoltativo)
 *   VITE_TITOLARE_PIVA     partita IVA                 (facoltativo)
 *   VITE_TITOLARE_PEC      PEC                         (facoltativo)
 *   VITE_TITOLARE_REA      numero REA, solo società    (facoltativo)
 */
export interface Titolare {
  nome: string;
  citta: string;
  email: string;
  sede?: string;
  piva?: string;
  pec?: string;
  rea?: string;
}

export const TITOLARE_PREDEFINITO: Titolare = {
  nome: 'Silvio Boahene',
  citta: 'Modena (MO)',
  email: 'info.vicini059@gmail.com',
};

type Ambiente = Record<string, string | boolean | undefined>;

function val(env: Ambiente, chiave: string): string | undefined {
  const v = env[chiave];
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t ? t : undefined;
}

export function leggiTitolare(env: Ambiente): Titolare {
  const t: Titolare = {
    nome: val(env, 'VITE_TITOLARE_NOME') ?? TITOLARE_PREDEFINITO.nome,
    citta: val(env, 'VITE_TITOLARE_CITTA') ?? TITOLARE_PREDEFINITO.citta,
    email: val(env, 'VITE_CONTATTO_EMAIL') ?? TITOLARE_PREDEFINITO.email,
  };
  const sede = val(env, 'VITE_TITOLARE_SEDE');
  const piva = val(env, 'VITE_TITOLARE_PIVA');
  const pec = val(env, 'VITE_TITOLARE_PEC');
  const rea = val(env, 'VITE_TITOLARE_REA');
  if (sede) t.sede = sede;
  if (piva) t.piva = piva;
  if (pec) t.pec = pec;
  if (rea) t.rea = rea;
  return t;
}

/** «Silvio Boahene, Modena (MO)» oppure «Ragione Srl, Via X 1, 41121 Modena (MO)». */
export function identitaTitolare(t: Titolare): string {
  return [t.nome, t.sede ?? t.citta].join(', ');
}

/** Voci legali da mostrare dopo il nome, solo quelle valorizzate. */
export function vociLegali(t: Titolare): string[] {
  const voci: string[] = [];
  if (t.piva) voci.push(`P.IVA ${t.piva}`);
  if (t.rea) voci.push(`REA ${t.rea}`);
  if (t.pec) voci.push(`PEC ${t.pec}`);
  return voci;
}

/** Riga del piè di pagina: «Vicini è gestito da Silvio Boahene, Modena (MO) · © 2026». */
export function rigaFooter(t: Titolare, anno: number): string {
  return [`Vicini è gestito da ${identitaTitolare(t)}`, ...vociLegali(t), `© ${anno}`].join(' · ');
}
