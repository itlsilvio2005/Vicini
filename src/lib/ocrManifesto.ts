import { COMUNI } from '../data';
import { dataDaTestoOcr, oggiRoma } from './dataFunerale';

// Lettura del testo di un'epigrafe (OCR): campi obbligatori e analisi del testo.
// Regola di sicurezza: l'OCR restituisce SOLO ciò che è scritto in modo univoco;
// il manifesto che ne nasce è sempre una bozza.

// ---------------------------------------------------------------------------
// Campi obbligatori per PUBBLICARE (stesso elenco del trigger
// manifesti_controllo_pubblicazione nel database). La bozza si salva anche
// incompleta: serve solo il nome.
// ---------------------------------------------------------------------------
export const CAMPI_OBBLIGATORI: { campo: string; etichetta: string }[] = [
  { campo: 'nome_defunto', etichetta: 'Nome e cognome' },
  { campo: 'comune', etichetta: 'Comune' },
  { campo: 'rito', etichetta: 'Rito' },
  { campo: 'data_morte', etichetta: 'Data di morte' },
  { campo: 'funerale_data', etichetta: 'Data della cerimonia' },
  { campo: 'funerale_ora', etichetta: 'Ora della cerimonia' },
  { campo: 'funerale_luogo', etichetta: 'Chiesa / luogo della cerimonia' },
];
export const NOMI_OBBLIGATORI = new Set(CAMPI_OBBLIGATORI.map((c) => c.campo));

/** Etichette dei campi obbligatori vuoti. */
export function campiMancanti(dati: Record<string, unknown>): string[] {
  return CAMPI_OBBLIGATORI.filter(({ campo }) => {
    const v = dati[campo];
    return v === null || v === undefined || String(v).trim() === '';
  }).map((c) => c.etichetta);
}

/** Campi che l'OCR prova a leggere. Quelli non letti con certezza restano null. */
export const CAMPI_OCR = [
  'nome_defunto', 'anni', 'data_morte', 'comune',
  'funerale_data', 'funerale_ora', 'funerale_luogo',
  'camera_ardente_luogo', 'camera_ardente_orari',
  'commiato_tipo', 'commiato_cimitero',
] as const;
export type CampoOcr = (typeof CAMPI_OCR)[number];
export type EstrattoOcr = Record<CampoOcr, string | null>;

const RE_ORA = /\bore\s*(\d{1,2})[:.,](\d{2})\b/gi;
const RE_GIORNO = /((?:luned[iì]|marted[iì]|mercoled[iì]|gioved[iì]|venerd[iì]|sabato|domenica)\s+\d{1,2}\s+[a-zàèéìòù]+(?:\s+\d{4})?)/gi;
const RE_CHIESA = /((?:Chiesa\s+Parrocchiale|Chiesa|Parrocchia|Duomo|Santuario|Abbazia|Pieve)\s+(?:di\s+)?[^\n,.;]{3,45})/gi;
const RE_CONTESTO_FUNERALE = /funeral|esequie|cerimonia|messa|rito\s+funebre|liturgia|preghiera\s+funebre/i;
const RE_CONTESTO_ALTRO = /rosario|veglia|camera\s+ardente|visit[ae]|salma\s+sar[aà]\s+espost/i;

/**
 * Sceglie un valore solo se è univoco: o è l'unica occorrenza nel testo, o è
 * l'unica in una frase che parla del funerale (e non di rosario / camera
 * ardente). In ogni altro caso → null: meglio un campo vuoto da compilare che
 * un orario sbagliato pubblicato.
 */
function valoreUnivoco(frasi: string[], re: RegExp, formatta: (m: RegExpMatchArray) => string): string | null {
  const tutte: { valore: string; frase: string }[] = [];
  for (const frase of frasi) {
    for (const m of frase.matchAll(re)) tutte.push({ valore: formatta(m), frase });
  }
  const distinti = [...new Set(tutte.map((t) => t.valore))];
  if (distinti.length === 0) return null;
  const nelContesto = [
    ...new Set(
      tutte
        .filter((t) => RE_CONTESTO_FUNERALE.test(t.frase) && !RE_CONTESTO_ALTRO.test(t.frase))
        .map((t) => t.valore),
    ),
  ];
  if (nelContesto.length === 1) return nelContesto[0];
  if (nelContesto.length > 1) return null;
  if (distinti.length === 1 && !RE_CONTESTO_ALTRO.test(tutte[0].frase)) return distinti[0];
  return null;
}

/**
 * Estrae i campi dal testo OCR. Regola: si restituisce SOLO ciò che è scritto
 * nel testo in modo univoco. Nessun valore di default, nessun indirizzo o
 * orario "tipico" aggiunto, nessuna deduzione (es. cremazione → crematorio).
 */
export function analizzaTestoManifesto(rawText: string, oggi: string = oggiRoma()): EstrattoOcr {
  const testo = rawText.replace(/\r/g, '\n').trim();
  const righe = testo.split('\n').map((r) => r.trim()).filter(Boolean);
  // Frasi: righe spezzate anche sulla punteggiatura forte.
  const frasi = righe.flatMap((r) => r.split(/(?<=[.;])\s+/)).filter(Boolean);
  const r: EstrattoOcr = Object.fromEntries(CAMPI_OCR.map((c) => [c, null])) as EstrattoOcr;

  // Età ("di anni 84" / "anni 84"): solo se c'è una sola età nel testo.
  const eta = [...new Set([...testo.matchAll(/(?:di\s+anni|anni)\s+(\d{1,3})\b/gi)].map((m) => m[1]))];
  if (eta.length === 1) r.anni = eta[0];

  // Comune: solo se nel testo compare un solo comune della provincia.
  const comuni = COMUNI.filter((c) => new RegExp(`\\b${c}\\b`, 'i').test(testo));
  if (comuni.length === 1) r.comune = comuni[0];

  // Ora, giorno e luogo della cerimonia: solo se univoci (vedi valoreUnivoco).
  r.funerale_ora = valoreUnivoco(frasi, RE_ORA, (m) => {
    const h = Number(m[1]);
    const min = Number(m[2]);
    return h <= 23 && min <= 59 ? `${m[1].padStart(2, '0')}:${m[2]}` : '';
  }) || null;
  // Data della cerimonia: solo se il testo è univoco E la data si ricava senza dubbi
  // (anno scritto, oppure giorno della settimana che combacia con una data vicina).
  r.funerale_data = dataDaTestoOcr(valoreUnivoco(frasi, RE_GIORNO, (m) => m[1].trim()), oggi);
  r.funerale_luogo = valoreUnivoco(frasi, RE_CHIESA, (m) => m[1].trim());

  // Data di morte.
  const matchMorte = testo.match(/(?:il\s+giorno|mancat[oa].*?il|spent[oa].*?il|decedut[oa].*?il|scompars[oa].*?il)\s+(\d{1,2}\s+[a-zàèéìòù]+(?:\s+\d{4})?|\d{1,2}[/-]\d{1,2}[/-]\d{2,4})/i);
  if (matchMorte) r.data_morte = matchMorte[1].trim();

  // Camera ardente: si copia la riga così com'è scritta, senza indirizzi aggiunti.
  const rigaCamera = righe.find((x) => /camera\s+ardente|salma\s+sar[aà]\s+espost/i.test(x));
  if (rigaCamera) {
    r.camera_ardente_luogo = rigaCamera.slice(0, 120);
    const orari = rigaCamera.match(/dalle\s+(?:ore\s+)?(\d{1,2}[:.]\d{2})\s+alle\s+(?:ore\s+)?(\d{1,2}[:.]\d{2})/i);
    if (orari) r.camera_ardente_orari = `${orari[1].replace('.', ':')} - ${orari[2].replace('.', ':')}`;
  }

  // Commiato: il tipo solo se nominato esplicitamente e senza ambiguità.
  const tipi = [
    /cremazion|cremat[oa]\b/i.test(testo) ? 'Cremazione' : null,
    /tumulazion|tumulat[oa]\b/i.test(testo) ? 'Tumulazione' : null,
    /inumazion|inumat[oa]\b/i.test(testo) ? 'Inumazione' : null,
  ].filter(Boolean) as string[];
  if (tipi.length === 1) r.commiato_tipo = tipi[0];
  const rigaCimitero = righe.find((x) => /cimitero|tempio\s+crematorio/i.test(x));
  if (rigaCimitero) {
    const m = rigaCimitero.match(/((?:cimitero|tempio\s+crematorio)[^\n,.;]{0,60})/i);
    if (m) r.commiato_cimitero = m[1].trim();
  }

  // Nome del defunto: riga prima di "di anni N", oppure riga tutta maiuscola.
  const idxAnni = righe.findIndex((x) => /(?:di\s+anni|anni)\s+\d{1,3}/i.test(x));
  if (idxAnni > 0) {
    const candidata = righe[idxAnni - 1].replace(/[^a-zA-ZÀ-ÿ'\s-]/g, '').trim();
    if (candidata.split(/\s+/).length >= 2 && candidata.length <= 45) {
      r.nome_defunto = candidata === candidata.toUpperCase()
        ? candidata.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, p: string, l: string) => p + l.toUpperCase())
        : candidata;
    }
  }
  if (!r.nome_defunto) {
    const maiuscole = righe.filter((x) => {
      const pulita = x.replace(/[^a-zA-ZÀ-ÿ\s]/g, '').trim();
      const parole = pulita.split(/\s+/);
      return (
        parole.length >= 2 && parole.length <= 4 && pulita.length >= 6 &&
        pulita === pulita.toUpperCase() &&
        !/ONORANZE|FUNEBRI|COMUNE|PROVINCIA|MODENA|FAMIGLIA|RINGRAZIA|CHIESA|CIMITERO/i.test(pulita)
      );
    });
    if (maiuscole.length === 1) {
      r.nome_defunto = maiuscole[0].toLowerCase().replace(/\b\w/g, (l) => l.toUpperCase());
    }
  }

  return r;
}

