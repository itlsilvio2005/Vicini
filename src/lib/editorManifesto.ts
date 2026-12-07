/**
 * Logica pura dell'editor manifesti a schede (Fase 2, Blocco 15).
 * Niente React e niente rete: così si prova con i test e non può rompere la pagina.
 */
import { aggiungiGiorni, oggiRoma } from './dataFunerale.ts';

export const TIPI_AVVISO = ['Annuncio', 'Ringraziamento', 'Trigesimo', 'Anniversario'] as const;
export type TipoAvviso = (typeof TIPI_AVVISO)[number];

const MESI = [
  'gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno',
  'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre',
];

/** Tutti i campi del modulo. Date in formato AAAA-MM-GG ('' = vuoto), orari "HH:MM". */
export interface DatiEditor {
  tipo_avviso: TipoAvviso;
  sede_nome: string;
  nome: string;
  cognome: string;
  nome_visualizzato: string;
  data_nascita: string;
  data_morte: string;
  /** Testo originale se la data non si riesce a leggere con certezza (manifesti vecchi, OCR): non si perde. */
  data_nascita_testo: string;
  data_morte_testo: string;
  anni: string;
  titolo: string;
  seconda_riga: string;
  terza_riga: string;
  comune: string;
  localita: string;
  altri_comuni: string[];
  rito: string;
  /** Riservati: finiscono SOLO nella tabella manifesti_riservati, mai in manifesti. */
  email_famiglia: string[];
  telefono_famiglia: string[];
  operatori: string[];
  scadenza_visibilita: string;
  citazione: string;
  apertura: string;
  corpo_testo: string;
  firma_impresa: string;
  chiusura_feretro_ora: string;
  partenza_data: string;
  partenza_ora: string;
  partenza_luogo: string;
  partenza_maps_url: string;
  funerale_data: string;
  funerale_ora: string;
  funerale_luogo: string;
  funerale_indirizzo: string;
  funerale_maps_url: string;
  funerale_dettagli: string;
  diretta_url: string;
  rosario_data: string;
  rosario_ora: string;
  rosario_luogo: string;
  rosario_maps_url: string;
  commiato_tipo: string;
  commiato_data: string;
  commiato_ora: string;
  commiato_luogo: string;
  commiato_cimitero: string;
  commiato_maps_url: string;
  commiato_posizione: string;
  commiato_accompagnamento: string;
  camera_ardente_luogo: string;
  camera_ardente_indirizzo: string;
  camera_ardente_orari: string;
  camera_ardente_indicazioni: string;
  camera_ardente_maps_url: string;
  foto_url: string;
  immagine_manifesto_url: string;
  mostra_epigrafe: boolean;
  cordogli_nascosti: boolean;
  omaggi_nascosti: boolean;
}

export const DATI_VUOTI: DatiEditor = {
  tipo_avviso: 'Annuncio', sede_nome: '', nome: '', cognome: '', nome_visualizzato: '',
  data_nascita: '', data_morte: '', data_nascita_testo: '', data_morte_testo: '', anni: '', titolo: '', seconda_riga: '', terza_riga: '',
  comune: '', localita: '', altri_comuni: [], rito: '',
  email_famiglia: [], telefono_famiglia: [], operatori: [], scadenza_visibilita: '',
  citazione: '', apertura: '', corpo_testo: '', firma_impresa: '',
  chiusura_feretro_ora: '', partenza_data: '', partenza_ora: '', partenza_luogo: '', partenza_maps_url: '',
  funerale_data: '', funerale_ora: '', funerale_luogo: '', funerale_indirizzo: '', funerale_maps_url: '',
  funerale_dettagli: '', diretta_url: '',
  rosario_data: '', rosario_ora: '', rosario_luogo: '', rosario_maps_url: '',
  commiato_tipo: '', commiato_data: '', commiato_ora: '', commiato_luogo: '', commiato_cimitero: '',
  commiato_maps_url: '', commiato_posizione: '', commiato_accompagnamento: '',
  camera_ardente_luogo: '', camera_ardente_indirizzo: '', camera_ardente_orari: '',
  camera_ardente_indicazioni: '', camera_ardente_maps_url: '',
  foto_url: '', immagine_manifesto_url: '', mostra_epigrafe: false, cordogli_nascosti: false, omaggi_nascosti: false,
};

/** Campi senza i quali non si può PUBBLICARE (stesso elenco del trigger nel database). */
export const OBBLIGATORI_PUBBLICAZIONE: { campo: keyof DatiEditor; etichetta: string; scheda: string }[] = [
  { campo: 'nome_visualizzato', etichetta: 'Nome visualizzato', scheda: 'dati' },
  { campo: 'comune', etichetta: 'Comune', scheda: 'dati' },
  { campo: 'rito', etichetta: 'Rito', scheda: 'dati' },
  { campo: 'data_morte', etichetta: 'Data del decesso', scheda: 'dati' },
  { campo: 'funerale_data', etichetta: 'Data del funerale', scheda: 'cerimonia' },
  { campo: 'funerale_ora', etichetta: 'Ora del funerale', scheda: 'cerimonia' },
  { campo: 'funerale_luogo', etichetta: 'Luogo del funerale', scheda: 'cerimonia' },
];

export function mancantiPubblicazione(d: DatiEditor): { campo: keyof DatiEditor; etichetta: string; scheda: string }[] {
  return OBBLIGATORI_PUBBLICAZIONE.filter(({ campo }) => {
    if (campo === 'data_morte') return !d.data_morte && !d.data_morte_testo.trim();
    return String(d[campo] ?? '').trim() === '';
  });
}

/* ---------------- nome ed età ---------------- */

export function componiNome(nome: string, cognome: string): string {
  return [nome, cognome].map((x) => x.trim()).filter(Boolean).join(' ');
}

const RE_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

function isoValido(a: number, m: number, g: number): string | null {
  if (a < 1850 || a > 2200 || m < 1 || m > 12 || g < 1 || g > 31) return null;
  const iso = `${a}-${String(m).padStart(2, '0')}-${String(g).padStart(2, '0')}`;
  const d = new Date(`${iso}T12:00:00Z`);
  return d.getUTCDate() === g && d.getUTCMonth() === m - 1 ? iso : null;
}

/**
 * Le date di nascita e decesso nel database sono testo ("1 dicembre 2026").
 * Riconosce: "1 dicembre 2026", "Lunedì 1 dicembre 2026", "01/12/2026", "1-12-2026", "2026-12-01".
 * Se non è sicuro restituisce '' (mai una data inventata).
 */
export function testoAIso(testo: string | null | undefined): string {
  const t = String(testo ?? '').trim().toLowerCase();
  if (!t) return '';
  let m = t.match(RE_ISO);
  if (m) return isoValido(+m[1], +m[2], +m[3]) ?? '';
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) return isoValido(+m[3], +m[2], +m[1]) ?? '';
  m = t.match(/(\d{1,2})\s+([a-zàèéìòù]+)\s+(\d{4})/);
  if (m) {
    const mese = MESI.indexOf(m[2]);
    return mese >= 0 ? isoValido(+m[3], mese + 1, +m[1]) ?? '' : '';
  }
  return '';
}

/** "2026-12-01" → "1 dicembre 2026" (formato salvato nel database per nascita e decesso). */
export function isoATesto(iso: string): string {
  const m = RE_ISO.exec(iso);
  if (!m || !isoValido(+m[1], +m[2], +m[3])) return '';
  return `${+m[3]} ${MESI[+m[2] - 1]} ${m[1]}`;
}

/** Età in anni compiuti alla data del decesso (o di oggi). '' se mancano o sono incoerenti. */
export function calcolaEta(nascitaIso: string, finePerIso: string = oggiRoma()): string {
  const n = RE_ISO.exec(nascitaIso);
  const f = RE_ISO.exec(finePerIso);
  if (!n || !f) return '';
  let anni = +f[1] - +n[1];
  if (+f[2] < +n[2] || (+f[2] === +n[2] && +f[3] < +n[3])) anni -= 1;
  return anni >= 0 && anni <= 125 ? String(anni) : '';
}

/* ---------------- scorciatoie di data ---------------- */

export const chipDecesso = {
  ieri: (oggi: string = oggiRoma()) => aggiungiGiorni(oggi, -1),
  oggi: (oggi: string = oggiRoma()) => oggi,
};
export const chipCerimonia = {
  oggi: (oggi: string = oggiRoma()) => oggi,
  piu1: (oggi: string = oggiRoma()) => aggiungiGiorni(oggi, 1),
  piu2: (oggi: string = oggiRoma()) => aggiungiGiorni(oggi, 2),
};

/* ---------------- Google Maps ---------------- */

/** Link di ricerca Google Maps per un luogo (formato ufficiale "Maps URLs"). '' se manca il testo. */
export function linkMaps(...pezzi: (string | null | undefined)[]): string {
  const q = pezzi.map((p) => String(p ?? '').trim()).filter(Boolean).join(', ');
  return q ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}` : '';
}

/** Un link Maps incollato a mano è ammesso solo se è https (lo impone anche il database). */
export function linkMapsValido(url: string): boolean {
  const u = url.trim();
  if (!u) return true;
  if (u.length > 500 || /\s/.test(u)) return false;
  try {
    return new URL(u).protocol === 'https:';
  } catch {
    return false;
  }
}

/* ---------------- testo formattato (grassetto, corsivo, a capo) ---------------- */

export type Pezzo = { tipo: 'testo' | 'grassetto' | 'corsivo'; testo: string } | { tipo: 'acapo' };
export type Paragrafo = Pezzo[];

/**
 * Formattazione sobria e sicura: **grassetto**, *corsivo*; un a capo semplice va a capo,
 * una riga vuota apre un nuovo paragrafo. Restituisce dati, non HTML: chi mostra il testo
 * lo disegna con React, quindi nessun codice incollato può essere eseguito.
 */
export function formattaTesto(testo: string): Paragrafo[] {
  const blocchi = testo.replace(/\r/g, '').trim().split(/\n{2,}/).filter((b) => b.trim());
  return blocchi.map((blocco) => {
    const pezzi: Pezzo[] = [];
    blocco.split('\n').forEach((riga, i) => {
      if (i > 0) pezzi.push({ tipo: 'acapo' });
      const re = /\*\*([^*\n]+)\*\*|\*([^*\n]+)\*/g;
      let ultimo = 0;
      for (const m of riga.matchAll(re)) {
        const inizio = m.index ?? 0;
        if (inizio > ultimo) pezzi.push({ tipo: 'testo', testo: riga.slice(ultimo, inizio) });
        pezzi.push(m[1] !== undefined ? { tipo: 'grassetto', testo: m[1] } : { tipo: 'corsivo', testo: m[2] });
        ultimo = inizio + m[0].length;
      }
      if (ultimo < riga.length) pezzi.push({ tipo: 'testo', testo: riga.slice(ultimo) });
    });
    return pezzi;
  });
}

/* ---------------- "Migliora forma con AI": il testo corretto non può aggiungere fatti ---------------- */

const parole = (t: string): string[] => (t.toLowerCase().match(/[\p{L}\p{N}'’]+/gu) ?? []);
/** Numeri e nomi propri (parola con la maiuscola non a inizio frase) del testo. */
const fatti = (t: string): string[] => [
  ...(t.match(/\d+/g) ?? []),
  ...(t.match(/(?<![.!?]\s)(?<!^)\b\p{Lu}[\p{L}'’]+/gu) ?? []).map((x) => x.toLowerCase()),
];

/**
 * Il testo migliorato è accettabile solo se non contiene numeri né nomi propri assenti
 * dall'originale e se non è molto più lungo: la correzione tocca grammatica e punteggiatura,
 * non aggiunge date, luoghi, parenti.
 */
export function correzioneSicura(originale: string, proposto: string): boolean {
  const p = proposto.trim();
  if (!p || p.length > originale.length * 1.25 + 40) return false;
  // Una maiuscola corretta ("modena" → "Modena") è ammessa: conta solo che la parola già ci fosse.
  const base = new Set([...parole(originale), ...(originale.match(/\d+/g) ?? [])]);
  return fatti(p).every((x) => base.has(x));
}

/* ---------------- bozza locale (localStorage) ---------------- */

export interface ArchivioMinimo {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

export const chiaveBozza = (agenziaId: string, manifestoId: string | null) =>
  `vicini:bozza-editor:${agenziaId}:${manifestoId ?? 'nuovo'}`;

/** Campi che NON vanno mai nel browser: recapiti della famiglia e operatori. */
const CAMPI_NON_LOCALI: (keyof DatiEditor)[] = ['email_famiglia', 'telefono_famiglia', 'operatori'];

export function salvaBozzaLocale(arch: ArchivioMinimo, chiave: string, dati: DatiEditor, adesso: number = Date.now()): void {
  const copia: Partial<DatiEditor> = { ...dati };
  for (const c of CAMPI_NON_LOCALI) delete copia[c];
  try {
    arch.setItem(chiave, JSON.stringify({ salvata: adesso, dati: copia }));
  } catch {
    /* archivio pieno o disattivato: la bozza locale è solo una comodità */
  }
}

export function leggiBozzaLocale(
  arch: ArchivioMinimo,
  chiave: string,
): { salvata: number; dati: Partial<DatiEditor> } | null {
  try {
    const g = JSON.parse(arch.getItem(chiave) ?? 'null');
    if (!g || typeof g !== 'object' || typeof g.salvata !== 'number' || typeof g.dati !== 'object' || !g.dati) return null;
    const dati: Partial<DatiEditor> = {};
    for (const k of Object.keys(DATI_VUOTI) as (keyof DatiEditor)[]) {
      if (CAMPI_NON_LOCALI.includes(k) || !(k in g.dati)) continue;
      // si accettano solo valori del tipo giusto: una bozza rovinata non deve rompere il modulo
      if (typeof g.dati[k] === typeof DATI_VUOTI[k] && Array.isArray(g.dati[k]) === Array.isArray(DATI_VUOTI[k])) {
        (dati as Record<string, unknown>)[k] = g.dati[k];
      }
    }
    return { salvata: g.salvata, dati };
  } catch {
    return null;
  }
}

export function scartaBozzaLocale(arch: ArchivioMinimo, chiave: string): void {
  try {
    arch.removeItem(chiave);
  } catch {
    /* nulla da fare */
  }
}

/** La bozza locale vale la pena di essere proposta solo se differisce dai dati salvati. */
export function bozzaDiversa(base: DatiEditor, bozza: Partial<DatiEditor>): boolean {
  return (Object.keys(bozza) as (keyof DatiEditor)[]).some(
    (k) => !CAMPI_NON_LOCALI.includes(k) && JSON.stringify(bozza[k]) !== JSON.stringify(base[k]),
  );
}

/* ---------------- da riga del database al modulo, e ritorno ---------------- */

const s = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function datiDaRiga(m: any, riservati?: { email_famiglia?: string[]; telefono_famiglia?: string[]; operatori?: string[] } | null): DatiEditor {
  const d: DatiEditor = { ...DATI_VUOTI };
  for (const k of Object.keys(DATI_VUOTI) as (keyof DatiEditor)[]) {
    const v = m?.[k];
    if (typeof DATI_VUOTI[k] === 'boolean') (d as unknown as Record<string, unknown>)[k] = v === true;
    else if (Array.isArray(DATI_VUOTI[k])) (d as unknown as Record<string, unknown>)[k] = Array.isArray(v) ? v.map(String) : [];
    else (d as unknown as Record<string, unknown>)[k] = s(v);
  }
  // Date di nascita/decesso: nel database sono testo, nel modulo sono date.
  d.data_nascita = testoAIso(m?.data_nascita);
  d.data_morte = testoAIso(m?.data_morte);
  d.data_nascita_testo = d.data_nascita ? '' : s(m?.data_nascita);
  d.data_morte_testo = d.data_morte ? '' : s(m?.data_morte);
  d.anni = m?.anni == null ? '' : String(m.anni);
  d.tipo_avviso = (TIPI_AVVISO as readonly string[]).includes(m?.tipo_avviso) ? m.tipo_avviso : 'Annuncio';
  // Manifesti vecchi: nome unico. Il nome visualizzato è quello di sempre, nome/cognome restano vuoti.
  if (!d.nome_visualizzato) d.nome_visualizzato = s(m?.nome_defunto);
  d.email_famiglia = riservati?.email_famiglia ?? [];
  d.telefono_famiglia = riservati?.telefono_famiglia ?? [];
  d.operatori = riservati?.operatori ?? [];
  return d;
}

const nullo = (v: string): string | null => (v.trim() === '' ? null : v.trim());

/**
 * Colonne di `manifesti` da scrivere. NON contiene recapiti della famiglia né operatori
 * (quelli vanno in manifesti_riservati). Un nuovo manifesto è sempre una bozza: lo decide
 * chi chiama (nessun campo `pubblicato` qui).
 */
export function rigaDaDati(d: DatiEditor): Record<string, unknown> {
  const nomeVis = d.nome_visualizzato.trim() || componiNome(d.nome, d.cognome);
  const funeraleData = nullo(d.funerale_data);
  return {
    nome_defunto: nomeVis,
    nome_visualizzato: nullo(d.nome_visualizzato),
    nome: nullo(d.nome),
    cognome: nullo(d.cognome),
    tipo_avviso: d.tipo_avviso,
    sede_nome: nullo(d.sede_nome),
    anni: d.anni.trim() ? Number.parseInt(d.anni, 10) : null,
    data_nascita: nullo(isoATesto(d.data_nascita) || d.data_nascita_testo),
    data_morte: nullo(isoATesto(d.data_morte) || d.data_morte_testo),
    titolo: nullo(d.titolo),
    seconda_riga: nullo(d.seconda_riga),
    terza_riga: nullo(d.terza_riga),
    comune: d.comune.trim(),
    localita: nullo(d.localita),
    altri_comuni: d.altri_comuni.map((c) => c.trim()).filter(Boolean).slice(0, 10),
    rito: nullo(d.rito),
    scadenza_visibilita: nullo(d.scadenza_visibilita),
    citazione: nullo(d.citazione),
    apertura: nullo(d.apertura),
    corpo_testo: nullo(d.corpo_testo),
    firma_impresa: nullo(d.firma_impresa),
    chiusura_feretro_ora: nullo(d.chiusura_feretro_ora),
    partenza_data: nullo(d.partenza_data),
    partenza_ora: nullo(d.partenza_ora),
    partenza_luogo: nullo(d.partenza_luogo),
    partenza_maps_url: nullo(d.partenza_maps_url),
    funerale_data: funeraleData,
    // Con la data il database riscrive il testo; senza data il testo vecchio non vale più.
    ...(funeraleData ? {} : { funerale_giorno: null }),
    funerale_ora: nullo(d.funerale_ora),
    funerale_luogo: nullo(d.funerale_luogo),
    funerale_indirizzo: nullo(d.funerale_indirizzo),
    funerale_maps_url: nullo(d.funerale_maps_url),
    funerale_dettagli: nullo(d.funerale_dettagli),
    rosario_data: nullo(d.rosario_data),
    rosario_ora: nullo(d.rosario_ora),
    rosario_luogo: nullo(d.rosario_luogo),
    rosario_maps_url: nullo(d.rosario_maps_url),
    commiato_tipo: nullo(d.commiato_tipo),
    commiato_data: nullo(d.commiato_data),
    commiato_ora: nullo(d.commiato_ora),
    commiato_luogo: nullo(d.commiato_luogo),
    commiato_cimitero: nullo(d.commiato_cimitero),
    commiato_maps_url: nullo(d.commiato_maps_url),
    commiato_posizione: nullo(d.commiato_posizione),
    commiato_accompagnamento: nullo(d.commiato_accompagnamento),
    camera_ardente_luogo: nullo(d.camera_ardente_luogo),
    camera_ardente_indirizzo: nullo(d.camera_ardente_indirizzo),
    camera_ardente_orari: nullo(d.camera_ardente_orari),
    camera_ardente_indicazioni: nullo(d.camera_ardente_indicazioni),
    camera_ardente_maps_url: nullo(d.camera_ardente_maps_url),
    foto_url: nullo(d.foto_url),
    immagine_manifesto_url: nullo(d.immagine_manifesto_url),
    // l'epigrafe si mostra solo se c'è davvero l'immagine (lo verifica anche il database)
    mostra_epigrafe: d.mostra_epigrafe && d.immagine_manifesto_url.trim() !== '',
    cordogli_nascosti: d.cordogli_nascosti,
    omaggi_nascosti: d.omaggi_nascosti,
  };
}

/** Recapiti e operatori: vanno SOLO in manifesti_riservati. */
export function riservatiDaDati(d: DatiEditor) {
  const pulisci = (l: string[]) => [...new Set(l.map((x) => x.trim()).filter(Boolean))];
  return {
    email_famiglia: pulisci(d.email_famiglia),
    telefono_famiglia: pulisci(d.telefono_famiglia),
    operatori: pulisci(d.operatori),
  };
}

export const emailValida = (e: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e.trim()) && e.trim().length <= 120;
export const telefonoValido = (t: string) => /^\+?[0-9 ()./-]{6,24}$/.test(t.trim());

/** Errori da mostrare prima di salvare (anche una bozza). Vuoto = si può salvare. */
export function erroriSalvataggio(d: DatiEditor): string[] {
  const e: string[] = [];
  if (!d.nome_visualizzato.trim() && !componiNome(d.nome, d.cognome)) e.push('Per salvare la bozza serve almeno il nome.');
  for (const [campo, etichetta] of [
    ['partenza_maps_url', 'Partenza'], ['funerale_maps_url', 'Funerale'], ['rosario_maps_url', 'Rosario'],
    ['commiato_maps_url', 'Sepoltura/Cremazione'], ['camera_ardente_maps_url', 'Camera ardente'],
  ] as const) {
    if (!linkMapsValido(d[campo])) e.push(`Link Maps non valido (${etichetta}): deve iniziare con https://.`);
  }
  if (d.email_famiglia.some((x) => x.trim() && !emailValida(x))) e.push('Una email della famiglia non è valida.');
  if (d.telefono_famiglia.some((x) => x.trim() && !telefonoValido(x))) e.push('Un telefono della famiglia non è valido.');
  if (d.mostra_epigrafe && !d.immagine_manifesto_url.trim()) e.push("Carica l'immagine dell'epigrafe prima di mostrarla.");
  return e;
}

/** Messaggio chiaro per l'agenzia, a partire dallo stato HTTP della funzione migliora-testo. */
export function messaggioErroreMiglioramento(stato: number | null, errore?: string | null): string {
  if (stato === 503) return 'La correzione automatica non è ancora attiva su Vicini. Il tuo testo è intatto.';
  if (stato === 429) return errore || 'Troppe correzioni in questa ora. Riprova più tardi.';
  if (stato === 403) return 'La correzione automatica è riservata alle agenzie approvate.';
  if (stato === 400 && errore) return errore;
  if (stato === 404) return 'Il servizio di correzione non è disponibile in questo momento.';
  return errore || 'Il servizio di correzione non risponde. Riprova tra poco.';
}
