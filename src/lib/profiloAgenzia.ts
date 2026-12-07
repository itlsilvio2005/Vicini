// Logica pura del profilo agenzia (dashboard e scheda pubblica).
// Nessun import: il modulo è testato direttamente con `npm test` (tests/profiloAgenzia.test.mjs).

/** Dati del form, tutti come testo (come nei campi di input). */
export interface DatiProfilo {
  nome: string;
  descrizione: string;
  telefono: string; // reperibilità H24
  telefono_secondario: string;
  email: string; // email pubblica
  sito_web: string;
  indirizzo: string;
  comune: string;
  aree_coperte: string; // separate da virgola
  servizi_offerti: string; // separati da virgola
  orari_apertura: string;
  lat: number | null;
  lng: number | null;
  scheda_pubblica: boolean;
}

/** Riga di `agenzie` così come arriva dal database (campi opzionali tollerati). */
export interface RigaAgenzia {
  nome?: string | null;
  descrizione?: string | null;
  telefono?: string | null;
  telefono_secondario?: string | null;
  email?: string | null;
  sito_web?: string | null;
  indirizzo?: string | null;
  comune?: string | null;
  aree_coperte?: string[] | null;
  servizi_offerti?: string[] | null;
  orari_apertura?: string | null;
  lat?: number | null;
  lng?: number | null;
  scheda_pubblica?: boolean | null;
  logo_url?: string | null;
  foto_sede_url?: string | null;
}

/**
 * Colonne che il client può scrivere. Deve restare allineato al GRANT UPDATE
 * in supabase/migrations/20261207100000_blocco7_profilo_agenzia.sql.
 * Mai: id, user_id, created_at, updated_at, ruolo/accreditamento.
 */
export const COLONNE_MODIFICABILI = [
  'nome', 'indirizzo', 'descrizione', 'telefono', 'telefono_secondario', 'email', 'sito_web',
  'comune', 'lat', 'lng', 'logo_url', 'foto_sede_url', 'orari_apertura', 'servizi_offerti',
  'aree_coperte', 'scheda_pubblica',
] as const;

/** Colonne leggibili da chiunque (GRANT SELECT ad anon nella stessa migrazione). */
export const COLONNE_PUBBLICHE_AGENZIA = [
  'id', 'nome', 'indirizzo', 'telefono', 'email', 'descrizione', 'logo_url', 'foto_sede_url',
  'orari_apertura', 'servizi_offerti', 'aree_coperte', 'telefono_secondario', 'sito_web',
  'comune', 'lat', 'lng', 'scheda_pubblica',
] as const;

/**
 * Colonne che l'agenzia rilegge dopo un salvataggio (Blocco 8): tutte tranne user_id,
 * che gli utenti autenticati non possono leggere.
 */
export const COLONNE_AGENZIA_PROPRIA = [...COLONNE_PUBBLICHE_AGENZIA, 'created_at', 'updated_at'] as const;

export const LIMITI = { nome: 120, descrizione: 1500, indirizzo: 200, comune: 80, orari: 300, sito: 200 } as const;

const lista = (v: unknown): string =>
  Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()).join(', ') : '';

export function daAgenzia(a: RigaAgenzia): DatiProfilo {
  return {
    nome: a.nome ?? '',
    descrizione: a.descrizione ?? '',
    telefono: a.telefono ?? '',
    telefono_secondario: a.telefono_secondario ?? '',
    email: a.email ?? '',
    sito_web: a.sito_web ?? '',
    indirizzo: a.indirizzo ?? '',
    comune: a.comune ?? '',
    aree_coperte: lista(a.aree_coperte),
    servizi_offerti: lista(a.servizi_offerti),
    orari_apertura: a.orari_apertura ?? '',
    lat: typeof a.lat === 'number' ? a.lat : null,
    lng: typeof a.lng === 'number' ? a.lng : null,
    scheda_pubblica: a.scheda_pubblica === true,
  };
}

// ---------------------------------------------------------------------------
// Telefono
// ---------------------------------------------------------------------------

/** Solo cifre, senza prefisso internazionale italiano. */
function cifreNazionali(t: string): string {
  let c = (t || '').replace(/[^\d+]/g, '');
  if (c.startsWith('+39')) c = c.slice(3);
  else if (c.startsWith('0039')) c = c.slice(4);
  return c.replace(/\D/g, '');
}

/** Numero italiano plausibile: fisso (0…), mobile (3…), numero verde (80…). */
export function telefonoValido(t: string): boolean {
  const grezzo = (t || '').trim();
  if (!grezzo) return false;
  if (!/^\+?[0-9][0-9 ./-]{5,24}$/.test(grezzo)) return false;
  const c = cifreNazionali(grezzo);
  if (/^0\d{5,10}$/.test(c)) return true;
  if (/^3\d{8,9}$/.test(c)) return true;
  if (/^80[0-3]\d{3,7}$/.test(c)) return true;
  return false;
}

// Prefissi a 3 cifre (tutti gli altri, salvo 02 e 06, sono a 4: es. 0535 Mirandola, 0536 Sassuolo).
const PREFISSI_3 = new Set(['010', '011', '015', '019', '030', '031', '035', '039', '040', '041', '045', '049', '050',
  '051', '055', '059', '070', '071', '075', '079', '080', '081', '085', '089', '090', '091', '095', '099']);

function prefissoFisso(c: string): number {
  if (/^0[26]/.test(c)) return 2; // Milano, Roma
  return PREFISSI_3.has(c.slice(0, 3)) ? 3 : 4; // es. 059 Modena
}

/** Formato leggibile: "059 364 218", "333 123 4567", "+39 …" se scritto col prefisso. */
export function formattaTelefono(t: string): string {
  const grezzo = (t || '').trim();
  if (!telefonoValido(grezzo)) return grezzo;
  const internazionale = /^(\+39|0039)/.test(grezzo.replace(/\s/g, ''));
  const c = cifreNazionali(grezzo);
  let parti: string[];
  if (c.startsWith('3')) {
    parti = [c.slice(0, 3), c.slice(3, 6), c.slice(6)];
  } else if (c.startsWith('80')) {
    parti = [c.slice(0, 3), c.slice(3, 6), c.slice(6)];
  } else {
    const p = prefissoFisso(c);
    const resto = c.slice(p);
    parti = resto.length > 5 ? [c.slice(0, p), resto.slice(0, 3), resto.slice(3)] : [c.slice(0, p), resto];
  }
  const testo = parti.filter(Boolean).join(' ');
  return internazionale ? `+39 ${testo}` : testo;
}

/** Valore per href="tel:…": sempre con +39, solo cifre. */
export function hrefTelefono(t: string): string {
  const c = cifreNazionali(t);
  return c ? `tel:+39${c}` : '';
}

// ---------------------------------------------------------------------------
// Email e sito
// ---------------------------------------------------------------------------

export function emailValida(e: string): boolean {
  const v = (e || '').trim();
  return v.length <= 254 && /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(v);
}

/** Aggiunge https:// se manca; restituisce '' se il testo non è un indirizzo web valido. */
export function normalizzaSito(s: string): string {
  let v = (s || '').trim();
  if (!v) return '';
  if (!/^https?:\/\//i.test(v)) v = `https://${v}`;
  try {
    const u = new URL(v);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname)) return '';
    if (u.username || u.password) return '';
    const pulito = u.toString();
    // URL aggiunge "/" finale al solo dominio: lo togliamo per leggibilità.
    const finale = u.pathname === '/' && !u.search && !u.hash ? pulito.replace(/\/$/, '') : pulito;
    return finale.length <= LIMITI.sito ? finale : '';
  } catch {
    return '';
  }
}

// ---------------------------------------------------------------------------
// Validazione del form
// ---------------------------------------------------------------------------

export type ErroriProfilo = Partial<Record<keyof DatiProfilo, string>>;

export function validaProfilo(d: DatiProfilo): ErroriProfilo {
  const e: ErroriProfilo = {};
  const nome = d.nome.trim();
  if (nome.length < 2) e.nome = 'Inserisci il nome o la ragione sociale.';
  else if (nome.length > LIMITI.nome) e.nome = `Massimo ${LIMITI.nome} caratteri.`;

  if (d.descrizione.length > LIMITI.descrizione) e.descrizione = `Massimo ${LIMITI.descrizione} caratteri.`;

  if (!d.telefono.trim()) e.telefono = 'Il numero di reperibilità H24 è obbligatorio.';
  else if (!telefonoValido(d.telefono)) e.telefono = 'Numero non valido (es. 059 123 4567 o 333 123 4567).';

  if (d.telefono_secondario.trim() && !telefonoValido(d.telefono_secondario))
    e.telefono_secondario = 'Numero non valido.';

  if (!d.email.trim()) e.email = "L'email pubblica è obbligatoria.";
  else if (!emailValida(d.email)) e.email = 'Email non valida (es. info@agenzia.it).';

  if (d.sito_web.trim() && !normalizzaSito(d.sito_web)) e.sito_web = 'Indirizzo web non valido (es. www.agenzia.it).';

  const ind = d.indirizzo.trim();
  if (ind.length < 5) e.indirizzo = "Inserisci l'indirizzo della sede (via e numero civico).";
  else if (ind.length > LIMITI.indirizzo) e.indirizzo = `Massimo ${LIMITI.indirizzo} caratteri.`;

  if (d.comune.length > LIMITI.comune) e.comune = `Massimo ${LIMITI.comune} caratteri.`;
  if (d.orari_apertura.length > LIMITI.orari) e.orari_apertura = `Massimo ${LIMITI.orari} caratteri.`;

  if ((d.lat === null) !== (d.lng === null) || (d.lat !== null && !coordinateInItalia(d.lat, d.lng!)))
    e.lat = 'Coordinate non valide: verifica di nuovo l\'indirizzo sulla mappa.';
  return e;
}

export function coordinateInItalia(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= 35.4 && lat <= 47.2 && lng >= 6.6 && lng <= 18.6;
}

const dividi = (s: string) =>
  Array.from(new Set(s.split(',').map((x) => x.trim()).filter(Boolean))).slice(0, 40);

/** Oggetto da mandare a `update`: SOLO colonne modificabili, testi ripuliti. */
export function payloadProfilo(d: DatiProfilo): Record<string, unknown> {
  const sito = normalizzaSito(d.sito_web);
  const vuotoNull = (s: string) => (s.trim() ? s.trim() : null);
  return {
    nome: d.nome.trim(),
    descrizione: vuotoNull(d.descrizione),
    telefono: formattaTelefono(d.telefono),
    telefono_secondario: d.telefono_secondario.trim() ? formattaTelefono(d.telefono_secondario) : null,
    email: d.email.trim().toLowerCase(),
    sito_web: sito || null,
    indirizzo: d.indirizzo.trim(),
    comune: vuotoNull(d.comune),
    aree_coperte: dividi(d.aree_coperte),
    servizi_offerti: dividi(d.servizi_offerti),
    orari_apertura: vuotoNull(d.orari_apertura),
    lat: d.lat,
    lng: d.lng,
    scheda_pubblica: d.scheda_pubblica,
  };
}

/** true se il form è diverso da quanto salvato (stato "modifiche non salvate"). */
export function profiloModificato(attuale: DatiProfilo, salvato: DatiProfilo): boolean {
  return JSON.stringify(payloadConfronto(attuale)) !== JSON.stringify(payloadConfronto(salvato));
}
function payloadConfronto(d: DatiProfilo) {
  return { ...d, aree_coperte: dividi(d.aree_coperte), servizi_offerti: dividi(d.servizi_offerti),
    nome: d.nome.trim(), descrizione: d.descrizione.trim(), telefono: d.telefono.trim(),
    telefono_secondario: d.telefono_secondario.trim(), email: d.email.trim().toLowerCase(),
    sito_web: d.sito_web.trim(), indirizzo: d.indirizzo.trim(), comune: d.comune.trim(),
    orari_apertura: d.orari_apertura.trim() };
}

// ---------------------------------------------------------------------------
// Completezza della scheda
// ---------------------------------------------------------------------------

export interface Completezza {
  percentuale: number;
  mancanti: string[];
}

export function completezzaProfilo(d: DatiProfilo, logoUrl: string | null | undefined): Completezza {
  const voci: [boolean, string][] = [
    [!!logoUrl, 'il logo'],
    [telefonoValido(d.telefono), 'il numero H24'],
    [d.descrizione.trim().length >= 40, 'una breve descrizione'],
    [d.lat !== null && d.lng !== null, "la posizione della sede sulla mappa"],
    [emailValida(d.email), "l'email pubblica"],
    [dividi(d.aree_coperte).length > 0, 'i comuni serviti'],
    [d.scheda_pubblica, 'la pubblicazione della scheda'],
  ];
  const fatte = voci.filter(([ok]) => ok).length;
  return {
    percentuale: Math.round((fatte / voci.length) * 100),
    mancanti: voci.filter(([ok]) => !ok).map(([, t]) => t),
  };
}

/** "Aggiungi il logo e il numero H24 per completare la scheda." */
export function fraseCompletezza(c: Completezza): string {
  if (c.mancanti.length === 0) return 'La scheda è completa.';
  const primi = c.mancanti.slice(0, 2);
  const testo = primi.length === 2 ? `${primi[0]} e ${primi[1]}` : primi[0];
  const verbo = primi[0] === 'la pubblicazione della scheda' ? 'Attiva' : 'Aggiungi';
  return `${verbo} ${testo} per completare la scheda.`;
}

// ---------------------------------------------------------------------------
// Immagini e mappe
// ---------------------------------------------------------------------------

export const TIPI_IMMAGINE: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
export const MAX_BYTE = { logo: 2 * 1024 * 1024, sede: 5 * 1024 * 1024 } as const;

/** Messaggio d'errore, oppure null se il file va bene. */
export function erroreFileImmagine(f: { type: string; size: number; name?: string }, tipo: 'logo' | 'sede'): string | null {
  const est = TIPI_IMMAGINE[f.type];
  if (!est) return 'Formato non supportato: usa JPG, PNG o WebP.';
  if (f.name && !/\.(jpe?g|png|webp)$/i.test(f.name)) return 'Il nome del file deve finire con .jpg, .png o .webp.';
  if (f.size <= 0) return 'Il file è vuoto.';
  const max = MAX_BYTE[tipo];
  if (f.size > max) return `Il file supera ${Math.round(max / 1024 / 1024)} MB.`;
  return null;
}

/** Percorso nel bucket: sempre dentro la cartella dell'agenzia (regole Storage). */
export function percorsoImmagine(agenziaId: string, tipo: 'logo' | 'sede', mime: string, ora = Date.now()): string {
  return `${agenziaId}/${tipo}-${ora}.${TIPI_IMMAGINE[mime] ?? 'jpg'}`;
}

/** Dato l'URL pubblico di un file, il percorso nel bucket (solo se è nella cartella dell'agenzia). */
export function percorsoDaUrl(url: string | null | undefined, bucket: string, agenziaId: string): string | null {
  if (!url) return null;
  const segno = `/storage/v1/object/public/${bucket}/`;
  const i = url.indexOf(segno);
  if (i < 0) return null;
  const percorso = decodeURIComponent(url.slice(i + segno.length).split('?')[0]);
  return percorso.startsWith(`${agenziaId}/`) && !percorso.includes('..') ? percorso : null;
}

/** Link "Apri in Google Maps": coordinate se verificate, altrimenti nome + indirizzo. */
export function linkGoogleMaps(a: { nome?: string | null; indirizzo?: string | null; comune?: string | null; lat?: number | null; lng?: number | null }): string {
  if (typeof a.lat === 'number' && typeof a.lng === 'number') {
    return `https://www.google.com/maps/search/?api=1&query=${a.lat.toFixed(6)},${a.lng.toFixed(6)}`;
  }
  const q = [a.nome, a.indirizzo, a.comune].filter((x) => x && String(x).trim()).join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

/** Il manifesto archiviato è ancora leggibile? Stessa regola del database (12 mesi dal funerale). */
export function archiviatoLeggibile(funeraleData: string | null | undefined, archiviatoIl: string | null | undefined, oggi: string): boolean {
  if (!archiviatoIl) return false;
  const base = funeraleData || sottraiGiorni(archiviatoIl.slice(0, 10), 30);
  const [a, m, g] = oggi.split('-').map(Number);
  const limite = new Date(Date.UTC(a - 1, m - 1, g)).toISOString().slice(0, 10);
  return base >= limite;
}
function sottraiGiorni(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

/** Link a Google Maps: coordinate verificate se ci sono, altrimenti l'indirizzo. */
export function urlApriMaps(indirizzo: string, comune: string, lat: number | null | undefined, lng: number | null | undefined): string | null {
  if (lat != null && lng != null) return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  const q = [indirizzo, comune].filter((x) => x && x.trim()).join(', ');
  return q ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}` : null;
}

