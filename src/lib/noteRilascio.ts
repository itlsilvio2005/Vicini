/**
 * Note di rilascio di Vicini, dalla più recente. Si aggiorna aggiungendo una voce IN CIMA a questo elenco
 * (file versionato nel repository: ogni voce è un rilascio reale, identificato dal numero del blocco).
 */
export type TagRilascio = 'Novità' | 'Miglioramento' | 'Sicurezza' | 'Correzione';

export interface NotaRilascio {
  versione: string;
  data: string; // AAAA-MM-GG
  titolo: string;
  tag: TagRilascio[];
  punti: string[];
}

export const NOTE_RILASCIO: NotaRilascio[] = [
  {
    versione: 'Blocco 18',
    data: '2026-12-07',
    titolo: 'Dashboard più rapida da usare',
    tag: ['Miglioramento', 'Novità', 'Correzione'],
    punti: [
      'Dashboard con «Da fare»: cerimonie di oggi e domani, bozze da pubblicare, cordogli da approvare e ricorrenze della settimana.',
      'Numeri del periodo confrontati con il periodo precedente, e guida «Per partire bene» per le imprese appena entrate.',
      'Manifesti divisi per stato (bozze, pubblicati, archiviati) con conteggi, ricerca per nome o comune e ordinamento per data del funerale.',
      'Scorciatoie da tastiera: N nuovo manifesto, E da epigrafe, Q codice QR, G e una lettera per cambiare sezione, ? per l’elenco.',
      'Accordo sul trattamento dei dati (DPA) da leggere e stampare dai Dati aziendali.',
      'Un manifesto pubblicato si ritira prima di poterlo eliminare; conferme nella pagina al posto delle finestre del browser.',
    ],
  },
  {
    versione: 'Blocco 17',
    data: '2026-12-07',
    titolo: 'Cordogli potenziati e area Azienda',
    tag: ['Novità', 'Sicurezza'],
    punti: [
      'Cordogli privati, respinti e modificabili, con ricerca e stampa della raccolta.',
      'Dati aziendali in tre schede, con i dati fiscali salvati a parte e visibili solo a titolare e amministratori.',
      'Sedi con apertura in Maps, utenti invitati con ruolo e operatori con telefono.',
    ],
  },
  {
    versione: 'Blocco 16',
    data: '2026-12-07',
    titolo: 'Dashboard agenzia completa',
    tag: ['Novità', 'Miglioramento'],
    punti: [
      'Report con visite, cordogli e omaggi, andamento degli ultimi 12 mesi e classifica dei manifesti più seguiti.',
      'Prossimi anniversari: i decessi che ricorrono nei prossimi 30 giorni e la bozza del manifesto di anniversario in un clic.',
      'Servizi digitali attivabili: cosa includono e richiesta di attivazione che arriva subito a Vicini.',
      'Assistenza con urgenza, storico delle richieste e risposte di Vicini nella stessa pagina.',
    ],
  },
  {
    versione: 'Blocco 15',
    data: '2026-12-07',
    titolo: 'Nuovo editor dei manifesti',
    tag: ['Novità', 'Sicurezza'],
    punti: [
      'Editor a 6 schede con bozza salvata sul dispositivo, anteprima fedele alla pagina pubblica e conferma prima di pubblicare.',
      'Lettura da foto (OCR) sempre in bozza: i campi non letti restano vuoti e vengono evidenziati.',
      'Email e telefono della famiglia e operatori assegnati restano riservati: non compaiono mai nelle pagine pubbliche.',
      'Cordogli e omaggi si possono nascondere per singolo manifesto, anche a livello di database.',
    ],
  },
  {
    versione: 'Blocco 14',
    data: '2026-12-07',
    titolo: 'Nuova area agenzia e area Super-Admin',
    tag: ['Novità'],
    punti: [
      'Menu laterale con tutte le sezioni, ricerca rapida (Ctrl+K o ⌘K) e campanella dei cordogli in attesa.',
      'Generatore di QR code in PNG e SVG per manifesti e pagina dell’agenzia.',
      'Area /admin riservata al Super-Admin: agenzie, moduli, moderazione, richieste e registro delle azioni.',
    ],
  },
  {
    versione: 'Blocco 12',
    data: '2026-12-07',
    titolo: 'La famiglia ringrazia e libro dei pensieri',
    tag: ['Novità'],
    punti: [
      'La famiglia può pubblicare un ringraziamento sul manifesto con un link personale.',
      'Libro dei pensieri da stampare o salvare in PDF.',
    ],
  },
  {
    versione: 'Blocco 11',
    data: '2026-12-07',
    titolo: 'Statistiche per l’agenzia',
    tag: ['Novità'],
    punti: [
      'Numero di aperture di ogni manifesto, anche da QR di carta e da notifica.',
      'Guida ai primi passi per le nuove agenzie.',
    ],
  },
  {
    versione: 'Blocco 10',
    data: '2026-12-07',
    titolo: 'Avvisi per comune',
    tag: ['Novità'],
    punti: ['Notifiche sul telefono per comune, senza installare nessuna app.'],
  },
  {
    versione: 'Blocco 9',
    data: '2026-12-07',
    titolo: 'Funerali di oggi, diretta e QR di carta',
    tag: ['Novità'],
    punti: [
      'Pagina «Funerali di oggi» con filtro per comune.',
      'Link alla diretta del funerale e QR da stampare sul manifesto di carta.',
      'Icone per aggiungere Vicini alla schermata Home del telefono.',
    ],
  },
  {
    versione: 'Blocco 8',
    data: '2026-12-07',
    titolo: 'Privacy del Nucleo e avvisi più precisi',
    tag: ['Sicurezza', 'Correzione'],
    punti: [
      'Il codice del Nucleo non contiene più indirizzi email.',
      'I dati di collegamento delle agenzie non sono più leggibili dal sito.',
      'Gli avvisi di corrispondenza dei nomi richiedono parole intere.',
      'Le pagine dei manifesti non vengono indicizzate dai motori di ricerca.',
    ],
  },
  {
    versione: 'Blocco 7',
    data: '2026-12-07',
    titolo: 'Profilo e pagina pubblica dell’agenzia',
    tag: ['Novità'],
    punti: [
      'Profilo dell’impresa con logo e contatti, e scheda pubblica dell’agenzia.',
      'I manifesti archiviati restano raggiungibili dal link per 12 mesi.',
    ],
  },
  {
    versione: 'Blocco 6',
    data: '2026-12-06',
    titolo: 'Permessi minimi e scadenza dei manifesti',
    tag: ['Sicurezza'],
    punti: [
      'Permessi del database ridotti al minimo necessario.',
      'Data del funerale e archiviazione automatica notturna dei manifesti scaduti.',
    ],
  },
];

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Filtra per testo (versione, titolo, punti, tag) e per tag. */
export function filtraNote(note: NotaRilascio[], cerca: string, tag: TagRilascio | null): NotaRilascio[] {
  const q = norm(cerca.trim());
  return note.filter((n) => {
    if (tag && !n.tag.includes(tag)) return false;
    if (!q) return true;
    return norm([n.versione, n.titolo, ...n.tag, ...n.punti].join(' ')).includes(q);
  });
}

/** Versione più recente (la prima dell'elenco). */
export const VERSIONE_CORRENTE = NOTE_RILASCIO[0].versione;
