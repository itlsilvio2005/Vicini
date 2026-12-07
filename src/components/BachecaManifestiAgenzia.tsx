import { useState, useEffect, useRef } from 'react';
import { supabase, Manifesto, isSupabaseConfigured } from '../lib/supabase';
import { Plus, Edit2, Trash2, Loader2, AlertCircle, Sparkles, Camera, Upload, Zap, Image as ImageIcon, CheckCircle2, X } from 'lucide-react';
import { COMUNI, RITI } from '../data';
import { normalizzaLinkDiretta } from '../lib/funerali';
import { segnalaPubblicazione } from '../lib/avvisi';
import { comprimiImmagine } from '../lib/immagini';
import { KitFamiglia } from './KitFamiglia';
import { aggiungiGiorni, cerimoniaSvolta, dataDaTestoOcr, dataInLettere, oggiRoma } from '../lib/dataFunerale';

interface Props {
  agenziaId: string;
}

export interface OpzioneAgenzia {
  id: string;
  nome: string;
}

// Scorciatoie: compilano solo nome e indirizzo della struttura, mai gli orari
// (cambiano caso per caso e vanno letti sul manifesto).
const CAMERE_ARDENTI_RAPIDE = [
  { etichetta: 'Terracielo Modena', luogo: 'Terracielo Funeral Home', indirizzo: 'Via Emilia Est 1320, Modena' },
  { etichetta: 'Policlinico Modena', luogo: 'Camere Ardenti Policlinico di Modena', indirizzo: 'Via del Pozzo 71, Modena' },
  { etichetta: 'Osp. Baggiovara', luogo: 'Ospedale Civile di Baggiovara', indirizzo: 'Via Pietro Giardini 1355, Modena' },
  { etichetta: 'Osp. Carpi', luogo: 'Camere Ardenti Ospedale Ramazzini', indirizzo: 'Via Guido Molinari 2, Carpi' },
  { etichetta: 'Osp. Sassuolo', luogo: 'Ospedale di Sassuolo', indirizzo: 'Via Francesco Ruini 2, Sassuolo' },
  { etichetta: 'Abitazione', luogo: 'Abitazione privata', indirizzo: '' },
];

type TipoCommiato = 'Tumulazione' | 'Cremazione' | 'Inumazione';
const CIMITERI_RAPIDI: { etichetta: string; tipo: TipoCommiato; luogo: string; cimitero: string }[] = [
  { etichetta: 'Crematorio Modena', tipo: 'Cremazione', luogo: 'Tempio Crematorio di Modena', cimitero: 'Cimitero di San Cataldo (Modena)' },
  { etichetta: 'San Cataldo (Tumulazione)', tipo: 'Tumulazione', luogo: 'Cimitero Monumentale di San Cataldo', cimitero: 'San Cataldo, Modena' },
  { etichetta: 'Cimitero locale', tipo: 'Tumulazione', luogo: 'Cimitero cittadino', cimitero: 'Cimitero comunale' },
];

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
const NOMI_OBBLIGATORI = new Set(CAMPI_OBBLIGATORI.map((c) => c.campo));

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

interface StatisticheManifesto {
  manifesto_id: string;
  aperture: number;
  dal_qr: number;
  da_avviso: number;
  pensieri: number;
  omaggi: number;
  avvisati: number | null;
}

/** Numeri di un manifesto: solo conteggi, nessuna persona. */
function RigaStatistiche({ s, pubblicato }: { s?: StatisticheManifesto; pubblicato: boolean }) {
  if (!s) return null;
  if (!pubblicato && !s.aperture) return null;
  const voci = [
    `${s.aperture} ${s.aperture === 1 ? 'apertura' : 'aperture'}`,
    s.dal_qr ? `${s.dal_qr} dal QR` : '',
    s.da_avviso ? `${s.da_avviso} da notifica` : '',
    `${s.pensieri} ${s.pensieri === 1 ? 'pensiero' : 'pensieri'}`,
    s.omaggi ? `${s.omaggi} ${s.omaggi === 1 ? 'omaggio' : 'omaggi'}` : '',
    s.avvisati ? `avvisate ${s.avvisati} persone` : '',
  ].filter(Boolean);
  return (
    <p className="mt-3 rounded-lg bg-stone-50 px-3 py-2 text-sm text-gray-600" data-testid="statistiche-manifesto">
      <span className="font-semibold text-gray-800">Visite:</span> {voci.join(' · ')}
    </p>
  );
}

/** Guida per l'agenzia che non ha ancora nessun manifesto. */
function PrimiPassi({ onCrea }: { onCrea: () => void }) {
  const passi = [
    ['Completa il profilo', 'Nella scheda Profilo: telefono H24, indirizzo e foto della sede. Compaiono nella scheda pubblica dell\'agenzia.'],
    ['Crea il manifesto da una foto', 'Fotografa il manifesto di carta: il sito legge i dati e li propone, tu controlli e correggi. Resta bozza finché non lo pubblichi.'],
    ['Pubblica e invia il kit alla famiglia', 'Con un tocco la famiglia riceve il link su WhatsApp. Chi ha attivato gli avvisi nel comune riceve la notifica.'],
    ['Metti il QR sul manifesto di carta', 'Scarica il QR dal kit: chi lo inquadra lascia un pensiero senza cercare niente. Qui vedrai quante persone lo usano.'],
  ];
  return (
    <div className="bg-white rounded-xl shadow-sm p-6 sm:p-8" data-testid="primi-passi">
      <h3 className="font-display text-xl font-semibold text-gray-900">Il primo manifesto in 10 minuti</h3>
      <p className="mt-1 text-sm text-gray-600">Nessun manifesto creato. Quattro passi, nell'ordine:</p>
      <ol className="mt-4 space-y-3">
        {passi.map(([titolo, testo], i) => (
          <li key={titolo} className="flex gap-3">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-bronze-100 text-sm font-bold text-bronze-700">{i + 1}</span>
            <span className="text-sm text-gray-600">
              <strong className="block text-gray-900">{titolo}</strong>
              {testo}
            </span>
          </li>
        ))}
      </ol>
      <button onClick={onCrea} className="mt-6 px-6 py-3 bg-bronze-500 text-white rounded-lg font-medium hover:bg-bronze-600">
        Crea il primo manifesto
      </button>
    </div>
  );
}

export function BachecaManifestiAgenzia({ agenziaId }: Props) {
  const [manifesti, setManifesti] = useState<Manifesto[]>([]);
  const [caricamento, setCaricamento] = useState(true);
  const [errore, setErrore] = useState<string | null>(null);
  const [mostraForm, setMostraForm] = useState(false);
  const [manifestoEdit, setManifestoEdit] = useState<Manifesto | null>(null);
  const [daPubblicare, setDaPubblicare] = useState<Manifesto | null>(null);
  const [statistiche, setStatistiche] = useState<Record<string, StatisticheManifesto>>({});

  useEffect(() => {
    caricaManifesti();
  }, [agenziaId]);

  const caricaManifesti = async () => {
    setErrore(null);
    if (!isSupabaseConfigured()) {
      setCaricamento(false);
      return;
    }

    try {
      const { data, error } = await supabase
        .from('manifesti')
        .select('*')
        .eq('agenzia_id', agenziaId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setManifesti(data || []);
      // Numeri di aperture: se la funzione non c'è ancora (SQL non applicato) la lista funziona lo stesso.
      const { data: righe } = await supabase.rpc('agenzia_statistiche_manifesti');
      if (Array.isArray(righe)) {
        setStatistiche(Object.fromEntries((righe as StatisticheManifesto[]).map((r) => [r.manifesto_id, r])));
      }
    } catch (err) {
      console.error('Errore caricamento bacheca:', err);
      setErrore('Impossibile caricare i manifesti. Riprova più tardi.');
    } finally {
      setCaricamento(false);
    }
  };

  const handleElimina = async (id: string) => {
    if (!confirm('Sei sicuro di voler eliminare questo manifesto?')) return;
    const { error } = await supabase.from('manifesti').delete().eq('id', id);
    if (error) {
      alert('Errore durante l\'eliminazione');
    } else {
      setManifesti(manifesti.filter((m) => m.id !== id));
    }
  };

  // Pubblicazione: solo da azione esplicita + finestra di conferma (DialogoPubblicazione).
  const handlePubblicato = (aggiornato: Manifesto) => {
    setManifesti((prev) => prev.map((m) => (m.id === aggiornato.id ? aggiornato : m)));
    setDaPubblicare(null);
  };

  const handleRitira = async (manifesto: Manifesto) => {
    if (!confirm(`Ritirare il manifesto di ${manifesto.nome_defunto}? Tornerà in bozza e non sarà più visibile al pubblico.`)) return;
    const { error } = await supabase.from('manifesti').update({ pubblicato: false }).eq('id', manifesto.id);
    if (error) {
      alert('Errore durante il ritiro: ' + error.message);
    } else {
      setManifesti((prev) => prev.map((m) => (m.id === manifesto.id ? { ...m, pubblicato: false } : m)));
    }
  };

  // Archiviato: il link resta leggibile per 12 mesi dal funerale. Su richiesta della famiglia
  // l'agenzia lo toglie anche dal link (archiviato_il torna vuoto: diventa una bozza invisibile).
  const handleTogliDalLink = async (manifesto: Manifesto) => {
    if (!confirm(`Togliere il manifesto di ${manifesto.nome_defunto} anche dal link pubblico? Chi apre il link vedrà «Manifesto non più disponibile».`)) return;
    const { error } = await supabase.from('manifesti').update({ archiviato_il: null }).eq('id', manifesto.id);
    if (error) {
      alert('Operazione non riuscita: ' + error.message);
    } else {
      setManifesti((prev) => prev.map((m) => (m.id === manifesto.id ? { ...m, archiviato_il: null } : m)));
    }
  };

  if (caricamento) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="animate-spin w-8 h-8 text-bronze-500" />
      </div>
    );
  }

  if (errore) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="max-w-md w-full bg-red-50 border border-red-200 rounded-lg p-6">
          <div className="flex items-center gap-3 mb-3">
            <AlertCircle className="w-6 h-6 text-red-600" />
            <h3 className="text-lg font-semibold text-red-900">Errore</h3>
          </div>
          <p className="text-red-700 mb-4">{errore}</p>
          <button
            onClick={caricaManifesti}
            className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors"
          >
            Riprova
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Bacheca Manifesti</h2>
          <p className="text-sm text-gray-500">Carica un manifesto compilando i campi rapidi oppure scansionando una foto.</p>
        </div>
        <button
          onClick={() => {
            setManifestoEdit(null);
            setMostraForm(true);
          }}
          className="flex items-center gap-2 px-4 py-2.5 bg-bronze-500 text-white rounded-lg font-medium hover:bg-bronze-600 shadow-sm"
        >
          <Plus className="w-5 h-5" />
          Nuovo Manifesto Rapido
        </button>
      </div>

      {manifesti.length === 0 ? (
        <PrimiPassi onCrea={() => setMostraForm(true)} />
      ) : (
        <div className="grid gap-4">
          {manifesti.map((manifesto) => (
            <div key={manifesto.id} className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
              <div className="flex justify-between items-start gap-4 mb-4">
                <div className="flex items-center gap-4">
                  {(manifesto as any).foto_url ? (
                    <img
                      src={(manifesto as any).foto_url}
                      alt={manifesto.nome_defunto}
                      className="w-16 h-20 object-cover rounded-lg border border-bronze-300 shadow-sm shrink-0"
                    />
                  ) : (
                    <div className="w-16 h-20 rounded-lg bg-stone-100 border border-stone-200 flex items-center justify-center text-stone-400 shrink-0">
                      <ImageIcon className="w-6 h-6" />
                    </div>
                  )}
                  <div>
                    <h3 className="text-xl font-bold text-gray-900">{manifesto.nome_defunto}</h3>
                    <p className="text-gray-600">
                      {manifesto.anni ? `${manifesto.anni} anni · ` : ''}{manifesto.comune} · {manifesto.rito}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <span
                    className={`px-3 py-1 rounded-lg text-sm font-semibold ${
                      manifesto.pubblicato ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {manifesto.pubblicato
                      ? 'Pubblicato'
                      : manifesto.archiviato_il
                        ? `Archiviato il ${new Date(manifesto.archiviato_il).toLocaleDateString('it-IT')} · link attivo per 12 mesi dal funerale`
                        : 'Bozza'}
                  </span>
                  {manifesto.pubblicato ? (
                    <button
                      onClick={() => void handleRitira(manifesto)}
                      className="px-3 py-1 rounded-lg text-sm font-medium border border-gray-300 text-gray-700 hover:bg-gray-50"
                    >
                      Ritira
                    </button>
                  ) : manifesto.archiviato_il ? (
                    <button
                      onClick={() => void handleTogliDalLink(manifesto)}
                      className="px-3 py-1 rounded-lg text-sm font-medium border border-gray-300 text-gray-700 hover:bg-gray-50"
                    >
                      Togli dal link
                    </button>
                  ) : (
                    <button
                      onClick={() => setDaPubblicare(manifesto)}
                      className="px-3 py-1.5 rounded-lg text-sm font-bold bg-night-800 text-paper hover:bg-night-700"
                    >
                      Pubblica manifesto
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setManifestoEdit(manifesto);
                      setMostraForm(true);
                    }}
                    className="p-2 text-gray-600 hover:text-bronze-600"
                    title="Modifica"
                  >
                    <Edit2 className="w-5 h-5" />
                  </button>
                  <button
                    onClick={() => handleElimina(manifesto.id)}
                    className="p-2 text-gray-600 hover:text-red-600"
                    title="Elimina"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
                <div>
                  <p className="text-gray-500">Data Morte</p>
                  <p className="font-medium">{manifesto.data_morte || 'Non specificata'}</p>
                </div>
                <div>
                  <p className="text-gray-500">Funerale</p>
                  <p className="font-medium">
                    {manifesto.funerale_giorno
                      ? `${manifesto.funerale_giorno}${manifesto.funerale_ora ? ` ore ${manifesto.funerale_ora}` : ''}`
                      : 'Non programmato'}
                  </p>
                </div>
                <div>
                  <p className="text-gray-500">Commiato</p>
                  <p className="font-medium">{manifesto.commiato_tipo || 'Non specificato'}</p>
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-gray-100 flex gap-4 text-sm text-gray-500">
                <span>Creato: {new Date(manifesto.created_at).toLocaleDateString('it-IT')}</span>
                <span>Aggiornato: {new Date(manifesto.updated_at).toLocaleDateString('it-IT')}</span>
              </div>

              <RigaStatistiche s={statistiche[manifesto.id]} pubblicato={!!manifesto.pubblicato} />

              <KitFamiglia
                manifestoId={manifesto.id}
                nomeDefunto={manifesto.nome_defunto}
                pubblicato={manifesto.pubblicato}
              />
            </div>
          ))}
        </div>
      )}

      {daPubblicare && (
        <DialogoPubblicazione
          manifesto={daPubblicare}
          onPubblicato={handlePubblicato}
          onAnnulla={() => setDaPubblicare(null)}
        />
      )}

      {mostraForm && (
        <FormManifesto
          agenziaId={agenziaId}
          manifesto={manifestoEdit}
          onSalvato={() => {
            setMostraForm(false);
            setManifestoEdit(null);
            caricaManifesti();
          }}
          onAnnullato={() => {
            setMostraForm(false);
            setManifestoEdit(null);
          }}
        />
      )}
    </div>
  );
}

/** Finestra di conferma: unico punto da cui un manifesto passa da bozza a pubblicato. */
export function DialogoPubblicazione({
  manifesto,
  onPubblicato,
  onAnnulla,
}: {
  manifesto: Manifesto;
  onPubblicato: (m: Manifesto) => void;
  onAnnulla: () => void;
}) {
  const [confermato, setConfermato] = useState(false);
  const [invio, setInvio] = useState(false);
  const [errore, setErrore] = useState('');
  const mancanti = campiMancanti(manifesto as unknown as Record<string, unknown>);
  const oggi = oggiRoma();
  const svolta = cerimoniaSvolta(manifesto.funerale_data, oggi);
  const fuoriBacheca = svolta && !!manifesto.funerale_data && manifesto.funerale_data < aggiungiGiorni(oggi, -1);

  const righe: [string, string | null | undefined][] = [
    ['Nome', manifesto.nome_defunto],
    ['Comune · Rito', [manifesto.comune, manifesto.rito].filter(Boolean).join(' · ')],
    ['Data di morte', manifesto.data_morte],
    ['Cerimonia', [manifesto.funerale_giorno, manifesto.funerale_ora && `ore ${manifesto.funerale_ora}`].filter(Boolean).join(' — ')],
    ['Luogo cerimonia', manifesto.funerale_luogo],
    ['Camera ardente', [manifesto.camera_ardente_luogo, manifesto.camera_ardente_orari].filter(Boolean).join(' · ')],
    ['Commiato', [manifesto.commiato_tipo, manifesto.commiato_cimitero].filter(Boolean).join(' · ')],
  ];

  const pubblica = async () => {
    setInvio(true);
    setErrore('');
    const { data, error } = await supabase
      .from('manifesti')
      .update({ pubblicato: true })
      .eq('id', manifesto.id)
      .select('*')
      .single();
    setInvio(false);
    if (error || !data) {
      setErrore(error?.message || 'Pubblicazione non riuscita.');
      return;
    }
    // Avvisi a chi segue il comune (Blocco 10): non blocca e non mostra errori all'agenzia.
    segnalaPubblicazione();
    onPubblicato(data as Manifesto);
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-labelledby="pubblica-titolo">
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl">
        <div className="border-b border-gray-200 px-6 py-4">
          <h3 id="pubblica-titolo" className="text-xl font-bold text-gray-900">Pubblica manifesto</h3>
          <p className="text-sm text-gray-500">Dopo la pubblicazione il manifesto è visibile a tutti sulla bacheca.</p>
        </div>
        <div className="space-y-4 px-6 py-5">
          <dl className="divide-y divide-gray-100 rounded-lg border border-gray-200 text-sm">
            {righe.map(([etichetta, valore]) => (
              <div key={etichetta} className="flex gap-3 px-3 py-2">
                <dt className="w-32 shrink-0 text-gray-500">{etichetta}</dt>
                <dd className={valore ? 'font-medium text-gray-900' : 'italic text-amber-700'}>{valore || 'non compilato'}</dd>
              </div>
            ))}
          </dl>

          {mancanti.length > 0 ? (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Non si può pubblicare: mancano <strong>{mancanti.join(', ')}</strong>. Apri la bozza con «Modifica» e compila i campi.
              </span>
            </div>
          ) : (
            <label className="flex cursor-pointer items-start gap-2 text-sm text-gray-800">
              <input type="checkbox" checked={confermato} onChange={(e) => setConfermato(e.target.checked)} className="mt-1" />
              <span>Ho confrontato tutti i dati con il manifesto originale e sono corretti.</span>
            </label>
          )}
          {svolta && mancanti.length === 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                <strong>La data della cerimonia è già passata.</strong> Controlla che sia giusta: il manifesto mostrerà
                «Cerimonia già svolta»
                {fuoriBacheca ? ' e non comparirà in bacheca, sarà raggiungibile solo dal link.' : '.'}
              </span>
            </div>
          )}
          {errore && <p className="text-sm font-medium text-red-700">{errore}</p>}
        </div>
        <div className="flex justify-end gap-3 border-t border-gray-200 bg-stone-50 px-6 py-4">
          <button type="button" onClick={onAnnulla} className="px-4 py-2 text-sm font-bold text-gray-600 hover:text-gray-900">
            Annulla
          </button>
          <button
            type="button"
            onClick={() => void pubblica()}
            disabled={mancanti.length > 0 || !confermato || invio}
            className="flex items-center gap-2 rounded-lg bg-night-800 px-5 py-2 text-sm font-bold text-paper hover:bg-night-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {invio && <Loader2 className="h-4 w-4 animate-spin" />} Pubblica manifesto
          </button>
        </div>
      </div>
    </div>
  );
}

export function FormManifesto({
  agenziaId,
  agenzieDisponibili,
  manifesto,
  onSalvato,
  onAnnullato,
  avviaScansione = false,
}: {
  agenziaId: string;
  agenzieDisponibili?: OpzioneAgenzia[];
  manifesto: Manifesto | null;
  onSalvato: () => void;
  onAnnullato: () => void;
  /** "Crea da epigrafe": apre subito la scelta della foto da leggere con l'OCR (il risultato resta una bozza). */
  avviaScansione?: boolean;
}) {
  const [caricamento, setCaricamento] = useState(false);
  const [errore, setErrore] = useState('');
  const [agenziaSelezionata, setAgenziaSelezionata] = useState(
    manifesto?.agenzia_id || agenziaId || (agenzieDisponibili?.[0]?.id ?? '')
  );

  // Stato per OCR e analisi automatica da foto/testo
  const [scansioneInCorso, setScansioneInCorso] = useState(false);
  const [progressoOcr, setProgressoOcr] = useState(0);
  const [messaggioSmart, setMessaggioSmart] = useState<string | null>(null);

  // Stato per la foto del defunto
  const [caricamentoFoto, setCaricamentoFoto] = useState(false);
  const inputFotoRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (avviaScansione && !manifesto) inputFotoRef.current?.click();
    // solo all'apertura del modulo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [formData, setFormData] = useState({
    nome_defunto: manifesto?.nome_defunto || '',
    anni: manifesto?.anni || '',
    data_nascita: manifesto?.data_nascita || '',
    // Nessun valore precompilato: un campo vuoto si vede e si compila, un
    // default sbagliato finisce online senza che nessuno se ne accorga.
    data_morte: manifesto?.data_morte || '',
    comune: manifesto?.comune || '',
    rito: manifesto?.rito || '',
    camera_ardente_luogo: manifesto?.camera_ardente_luogo || '',
    camera_ardente_indirizzo: manifesto?.camera_ardente_indirizzo || '',
    camera_ardente_orari: manifesto?.camera_ardente_orari || '',
    camera_ardente_indicazioni: manifesto?.camera_ardente_indicazioni || '',
    // Data vera (AAAA-MM-GG): il testo "Giovedì 12 febbraio 2026" lo genera il database.
    funerale_data: manifesto?.funerale_data || '',
    funerale_ora: manifesto?.funerale_ora || '',
    funerale_luogo: manifesto?.funerale_luogo || '',
    funerale_indirizzo: manifesto?.funerale_indirizzo || '',
    funerale_dettagli: manifesto?.funerale_dettagli || '',
    diretta_url: manifesto?.diretta_url || '',
    commiato_tipo: manifesto?.commiato_tipo || '',
    commiato_luogo: manifesto?.commiato_luogo || '',
    commiato_cimitero: manifesto?.commiato_cimitero || '',
    foto_url: (manifesto as any)?.foto_url || '',
  });

  // Stato OCR per l'evidenziazione: campi compilati dall'OCR (da verificare)
  // e se una scansione è stata fatta (allora i campi vuoti sono "non letti").
  const [campiDaOcr, setCampiDaOcr] = useState<Set<string>>(new Set());
  const [ocrEseguito, setOcrEseguito] = useState(false);
  const mancanti = campiMancanti(formData);

  const aggiorna = (campo: keyof typeof formData, valore: string) => {
    setFormData((prev) => ({ ...prev, [campo]: valore }));
  };

  /** Classi del bordo: rosso = obbligatorio vuoto, ambra = non letto / letto dall'OCR da verificare. */
  const bordo = (campo: string) => {
    const v = String((formData as Record<string, unknown>)[campo] ?? '').trim();
    if (!v && NOMI_OBBLIGATORI.has(campo)) return 'border-red-400 bg-red-50/60';
    if (!v && ocrEseguito) return 'border-amber-400 border-dashed bg-amber-50/60';
    if (campiDaOcr.has(campo)) return 'border-amber-500 ring-1 ring-amber-200 bg-amber-50/30';
    return 'border-gray-300 bg-white';
  };

  /** Piccola nota sotto il campo che spiega l'evidenziazione. */
  const notaCampo = (campo: string) => {
    const v = String((formData as Record<string, unknown>)[campo] ?? '').trim();
    if (!v && NOMI_OBBLIGATORI.has(campo)) return <p className="mt-1 text-[11px] font-semibold text-red-700">Obbligatorio per pubblicare</p>;
    if (!v && ocrEseguito) return <p className="mt-1 text-[11px] text-amber-800">Non letto dall’OCR: compila se presente sul manifesto</p>;
    if (campiDaOcr.has(campo)) return <p className="mt-1 text-[11px] text-amber-800">Letto dall’OCR: verifica con l’originale</p>;
    return null;
  };

  // Carica la foto del defunto e avvia l'OCR se necessario
  const handleCaricaFotoDefunto = async (file: File) => {
    setCaricamentoFoto(true);
    setErrore('');
    try {
      const { blob, dataUrl } = await comprimiImmagine(file, 600, 0.84);
      const nomeFile = `${agenziaSelezionata || 'admin'}/${Date.now()}-${file.name.replace(/[^a-zA-Z0-9.]/g, '_')}`;
      
      if (isSupabaseConfigured()) {
          const { error: uploadErr } = await supabase.storage
            .from('manifesti-foto')
            .upload(nomeFile, blob, { contentType: 'image/jpeg', upsert: true });

          if (!uploadErr) {
            const { data: pubUrl } = supabase.storage.from('manifesti-foto').getPublicUrl(nomeFile);
            setFormData((prev) => ({ ...prev, foto_url: pubUrl.publicUrl }));
          } else {
            // Mai salvare l'immagine come base64 nel database: si segnala l'errore e la foto resta quella di prima.
            console.error('Upload foto manifesto non riuscito:', uploadErr);
            setErrore('Caricamento della foto non riuscito. Il manifesto si può salvare anche senza foto; riprova più tardi.');
          }
      } else {
        // Solo modalità demo locale senza Supabase.
          setFormData((prev) => ({ ...prev, foto_url: dataUrl }));
      }
    } catch (e: any) {
      setErrore('Impossibile elaborare la foto selezionata.');
    } finally {
      setCaricamentoFoto(false);
    }
  };

  // Esegue il riconoscimento OCR (ora richiamato quando viene caricata un'immagine da elaborare)
  const handleScansionaManifesto = async (file: File) => {
    setScansioneInCorso(true);
    setProgressoOcr(10);
    setMessaggioSmart(null);
    setErrore('');

    try {
      const { dataUrl } = await comprimiImmagine(file, 1400, 0.9);

      // OCR locale: worker, motore e lingua italiana vengono da /tesseract/ (copiati dal build),
      // nessun script esterno: così funziona con la CSP del sito.
      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker('ita', 1, {
        workerPath: '/tesseract/worker.min.js',
        corePath: '/tesseract/',
        langPath: '/tesseract/lang/',
        workerBlobURL: false,
        logger: (m: { status: string; progress: number }) => {
          if (m.status === 'recognizing text' && typeof m.progress === 'number') {
            setProgressoOcr(Math.round(m.progress * 100));
          }
        },
      });
      let result;
      try {
        result = await worker.recognize(dataUrl);
      } finally {
        await worker.terminate();
      }

      const testoEstratto: string = result?.data?.text || '';
      if (!testoEstratto.trim()) {
        throw new Error('Nessun testo leggibile trovato nell\'immagine.');
      }

      const estratti = analizzaTestoManifesto(testoEstratto);
      // Solo i campi letti con certezza sovrascrivono il form; gli altri restano
      // come sono (vuoti in un nuovo manifesto) ed evidenziati.
      const letti = (Object.entries(estratti) as [CampoOcr, string | null][]).filter(([, v]) => v !== null && v !== '');
      setFormData((prev) => ({ ...prev, ...Object.fromEntries(letti) }));
      setCampiDaOcr(new Set(letti.map(([k]) => k)));
      setOcrEseguito(true);

      const nonLetti = CAMPI_OCR.length - letti.length;
      setMessaggioSmart(
        `Letti ${letti.length} campi (bordo ambra: da verificare). ${nonLetti} campi non letti con certezza sono rimasti vuoti: compilali guardando il manifesto. Il salvataggio crea una bozza.`
      );
    } catch (err: any) {
      console.error('Errore OCR:', err);
      setErrore(err.message || 'Errore durante la lettura della foto del manifesto.');
    } finally {
      setScansioneInCorso(false);
      setProgressoOcr(0);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agenziaSelezionata) {
      setErrore('Seleziona un\'agenzia a cui associare il manifesto.');
      return;
    }
    if (!formData.nome_defunto.trim()) {
      setErrore('Per salvare la bozza serve almeno il nome e cognome.');
      return;
    }
    // Un manifesto già pubblicato resta pubblicato: non si può svuotare un campo obbligatorio.
    if (manifesto?.pubblicato && mancanti.length > 0) {
      setErrore(`Il manifesto è pubblicato: compila ${mancanti.join(', ')} oppure ritiralo prima.`);
      return;
    }
    const diretta = normalizzaLinkDiretta(formData.diretta_url);
    if (diretta === 'errore') {
      setErrore('Il link alla diretta deve iniziare con https:// ed essere copiato per intero (senza spazi).');
      return;
    }
    setCaricamento(true);
    setErrore('');

    const testoONull = (v: unknown) => {
      const t = String(v ?? '').trim();
      return t === '' ? null : t;
    };
    // Nessun campo "pubblicato": il nuovo manifesto è sempre una bozza (lo
    // impone anche il database); pubblica solo il pulsante «Pubblica manifesto».
    const datiBase: Record<string, any> = {
      nome_defunto: formData.nome_defunto.trim(),
      anni: formData.anni ? parseInt(formData.anni as string) : null,
      data_nascita: testoONull(formData.data_nascita),
      data_morte: testoONull(formData.data_morte),
      comune: formData.comune.trim(), // NOT NULL nel DB: '' finché non si sceglie
      rito: testoONull(formData.rito), // facoltativo in bozza: obbligatorio solo per pubblicare
      camera_ardente_luogo: testoONull(formData.camera_ardente_luogo),
      camera_ardente_indirizzo: testoONull(formData.camera_ardente_indirizzo),
      camera_ardente_orari: testoONull(formData.camera_ardente_orari),
      camera_ardente_indicazioni: testoONull(formData.camera_ardente_indicazioni),
      funerale_data: testoONull(formData.funerale_data),
      // Con la data il database riscrive il testo; senza data il testo vecchio non vale più.
      ...(testoONull(formData.funerale_data) ? {} : { funerale_giorno: null }),
      funerale_ora: testoONull(formData.funerale_ora),
      funerale_luogo: testoONull(formData.funerale_luogo),
      funerale_indirizzo: testoONull(formData.funerale_indirizzo),
      funerale_dettagli: testoONull(formData.funerale_dettagli),
      diretta_url: diretta,
      commiato_tipo: testoONull(formData.commiato_tipo),
      commiato_luogo: testoONull(formData.commiato_luogo),
      commiato_cimitero: testoONull(formData.commiato_cimitero),
      agenzia_id: agenziaSelezionata,
    };
    if (!manifesto) datiBase.pubblicato = false;

    const datiConFoto = formData.foto_url ? { ...datiBase, foto_url: formData.foto_url } : datiBase;

    let error;
    if (isSupabaseConfigured()) {
        if (manifesto) {
        let res = await supabase.from('manifesti').update(datiConFoto).eq('id', manifesto.id);
        if (res.error && res.error.message?.includes('foto_url')) {
            res = await supabase.from('manifesti').update(datiBase).eq('id', manifesto.id);
        }
        error = res.error;
        } else {
        let res = await supabase.from('manifesti').insert([datiConFoto]);
        if (res.error && res.error.message?.includes('foto_url')) {
            res = await supabase.from('manifesti').insert([datiBase]);
        }
        error = res.error;
        }
    } else {
        console.warn("Supabase non è configurato. Simulazione salvataggio completata.");
    }

    if (error) {
      setErrore('Errore durante il salvataggio: ' + error.message);
    } else {
      onSalvato();
    }
    setCaricamento(false);
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-2xl shadow-2xl max-w-6xl w-full max-h-[92dvh] flex flex-col overflow-hidden">
        
        {/* Header fisso */}
        <div className="flex-none bg-white border-b border-gray-200 px-6 py-4 flex justify-between items-center z-20">
          <div>
            <h3 className="text-2xl font-bold text-gray-900">
              {manifesto ? 'Modifica Manifesto' : 'Inserimento Rapido Manifesto'}
            </h3>
            <p className="text-xs text-gray-500">
              Compila manualmente o carica la foto di un manifesto per l'estrazione automatica OCR
            </p>
          </div>
          <button
            onClick={onAnnullato}
            className="p-2 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Corpo a due colonne su schermi larghi per l'OCR Split-Screen */}
        <div className="flex flex-col lg:flex-row flex-1 overflow-hidden">
          
          {/* COLONNA SINISTRA: Foto OCR Sticky */}
          <div className="flex-none lg:w-[35%] bg-stone-50 border-r border-gray-200 p-6 flex flex-col gap-6 overflow-y-auto lg:overflow-visible">
            <div className="flex flex-col items-center flex-1">
              <label className="block text-xs font-bold uppercase tracking-wider text-gray-600 mb-3 w-full text-center">
                Immagine del Manifesto (OCR)
              </label>
              
              <div
                onClick={() => inputFotoRef.current?.click()}
                className="group relative w-full aspect-[2/3] max-w-[280px] rounded-xl border-2 border-dashed border-bronze-300 hover:border-bronze-500 bg-white flex flex-col items-center justify-center cursor-pointer overflow-hidden transition shadow-sm"
              >
                {formData.foto_url ? (
                  <>
                    <img
                      src={formData.foto_url}
                      alt="Anteprima manifesto"
                      className="w-full h-full object-contain"
                    />
                    <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white text-sm font-semibold transition">
                      Sostituisci foto
                    </div>
                  </>
                ) : caricamentoFoto ? (
                  <Loader2 className="w-8 h-8 animate-spin text-bronze-500" />
                ) : (
                  <div className="text-center p-4">
                    <Upload className="w-8 h-8 text-bronze-400 mx-auto mb-2 group-hover:text-bronze-600 transition-colors" />
                    <span className="text-sm font-bold text-gray-700 block">Carica locandina</span>
                    <span className="text-xs text-gray-500 mt-1 block">JPG o PNG per OCR</span>
                  </div>
                )}
              </div>
              
              <input
                ref={inputFotoRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    handleCaricaFotoDefunto(f);
                    handleScansionaManifesto(f); // Esegue OCR sull'immagine
                  }
                }}
              />
              
              {formData.foto_url && (
                <button
                  type="button"
                  onClick={() => setFormData({ ...formData, foto_url: '' })}
                  className="mt-3 text-xs font-semibold text-red-600 hover:text-red-700"
                >
                  Rimuovi immagine
                </button>
              )}

              <div className="w-full max-w-[280px] mt-6">
                <button
                  type="button"
                  disabled={scansioneInCorso || !formData.foto_url}
                  onClick={() => setScansioneInCorso(true)}
                  className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-night-900 text-bronze-400 text-xs font-bold uppercase tracking-wider hover:bg-night-800 disabled:opacity-50 transition"
                >
                  {scansioneInCorso ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" /> Lettura dati OCR...
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" /> Carica un'altra foto per OCR
                    </>
                  )}
                </button>

                {messaggioSmart && (
                  <div className="mt-3 flex items-start gap-2 text-[11px] leading-tight font-medium text-green-800 bg-green-100/60 border border-green-200 rounded-lg p-3">
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-green-600 mt-0.5" />
                    <span>{messaggioSmart}</span>
                  </div>
                )}
                {errore && (
                  <div className="mt-3 flex items-start gap-2 text-[11px] leading-tight font-medium text-red-800 bg-red-100/60 border border-red-200 rounded-lg p-3">
                    <AlertCircle className="w-4 h-4 shrink-0 text-red-600 mt-0.5" />
                    <span>{errore}</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* COLONNA DESTRA: Modulo scorrevole con i dati estratti */}
          <div className="flex-1 overflow-y-auto bg-white p-6 md:p-8">
            <form id="manifesto-form" onSubmit={handleSubmit} className="space-y-8 max-w-2xl">
              <div
                className={`rounded-xl border p-4 text-sm ${
                  mancanti.length > 0 ? 'border-red-200 bg-red-50 text-red-900' : 'border-green-200 bg-green-50 text-green-900'
                }`}
                role="status"
              >
                {mancanti.length > 0 ? (
                  <>
                    <strong>Da compilare prima di pubblicare:</strong> {mancanti.join(', ')}.
                  </>
                ) : (
                  <strong>Campi obbligatori compilati.</strong>
                )}
                {campiDaOcr.size > 0 && (
                  <span className="mt-1 block text-amber-900">
                    {campiDaOcr.size} campi letti dall’OCR (bordo ambra): verificali uno per uno con il manifesto originale.
                  </span>
                )}
                <span className="mt-1 block text-gray-600">
                  Il salvataggio crea una <strong>bozza</strong> non visibile al pubblico. Per pubblicarla usa «Pubblica manifesto» nella bacheca.
                </span>
              </div>
              
              {agenzieDisponibili && agenzieDisponibili.length > 0 && (
                <div className="rounded-xl border border-bronze-200 bg-orange-50/30 p-4">
                  <label className="block text-sm font-semibold text-gray-900 mb-2">
                    Assegna all'Agenzia Funebre *
                  </label>
                  <select aria-label="Agenzia funebre"
                    value={agenziaSelezionata}
                    onChange={(e) => setAgenziaSelezionata(e.target.value)}
                    className="w-full px-4 py-2 border border-bronze-300 rounded-lg bg-white focus:ring-2 focus:ring-bronze-500 shadow-sm"
                    required
                  >
                    {agenzieDisponibili.map((a) => (
                      <option key={a.id} value={a.id}>{a.nome}</option>
                    ))}
                  </select>
                </div>
              )}

              <section>
                <h4 className="text-sm font-bold uppercase tracking-widest text-bronze-600 mb-4 flex items-center gap-2">
                  <span className="w-6 h-px bg-bronze-300" /> Dati Anagrafici
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-4">
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-semibold text-gray-800 mb-1">Nome e Cognome *</label>
                    <input
                      type="text"
                      value={formData.nome_defunto}
                      onChange={(e) => aggiorna('nome_defunto', e.target.value)}
                      className={`w-full px-4 py-2.5 border ${bordo('nome_defunto')} rounded-lg focus:ring-2 focus:ring-bronze-500 text-lg font-medium`}
                      required
                    />
                    {notaCampo('nome_defunto')}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Età</label>
                    <input
                      type="number"
                      value={formData.anni}
                      onChange={(e) => aggiorna('anni', e.target.value)}
                      className={`w-full px-4 py-2 border ${bordo('anni')} rounded-lg focus:ring-2 focus:ring-bronze-500`}
                    />
                    {notaCampo('anni')}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Data Morte * <span className="font-normal text-gray-400">(per pubblicare)</span></label>
                    <input
                      type="text"
                      value={formData.data_morte}
                      onChange={(e) => aggiorna('data_morte', e.target.value)}
                      className={`w-full px-4 py-2 border ${bordo('data_morte')} rounded-lg focus:ring-2 focus:ring-bronze-500 font-semibold text-gray-900`}
                    />
                    {notaCampo('data_morte')}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Comune *</label>
                    <select aria-label="Comune"
                      value={formData.comune}
                      onChange={(e) => aggiorna('comune', e.target.value)}
                      className={`w-full px-3 py-2 border ${bordo('comune')} rounded-lg focus:ring-2 focus:ring-bronze-500`}
                    >
                      <option value="">— Seleziona il comune —</option>
                      {COMUNI.map((c) => (<option key={c} value={c}>{c}</option>))}
                    </select>
                    {notaCampo('comune')}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Rito *</label>
                    <select aria-label="Rito"
                      value={formData.rito}
                      onChange={(e) => aggiorna('rito', e.target.value)}
                      className={`w-full px-3 py-2 border ${bordo('rito')} rounded-lg focus:ring-2 focus:ring-bronze-500`}
                    >
                      <option value="">— Seleziona il rito —</option>
                      {RITI.map((r) => (<option key={r} value={r}>{r}</option>))}
                    </select>
                    {notaCampo('rito')}
                  </div>
                </div>
              </section>

              <section className="p-5 rounded-xl border border-gray-100 bg-gray-50/60">
                <div className="flex flex-wrap items-center justify-between mb-4">
                  <h4 className="text-sm font-bold uppercase tracking-widest text-gray-800">Camera Ardente</h4>
                  <div className="flex gap-1">
                    {CAMERE_ARDENTI_RAPIDE.slice(0,3).map((ca) => (
                      <button
                        key={ca.etichetta}
                        type="button"
                        onClick={() => setFormData({ ...formData, camera_ardente_luogo: ca.luogo, camera_ardente_indirizzo: ca.indirizzo || formData.camera_ardente_indirizzo })}
                        className="px-2 py-1 text-[10px] font-semibold rounded bg-white border border-gray-200 text-gray-600 hover:border-bronze-400 hover:text-bronze-700"
                      >
                        {ca.etichetta}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Luogo / Struttura</label>
                    <input
                      type="text"
                      value={formData.camera_ardente_luogo}
                      onChange={(e) => aggiorna('camera_ardente_luogo', e.target.value)}
                      className={`w-full px-3 py-2 border ${bordo('camera_ardente_luogo')} rounded-md text-sm focus:ring-1 focus:ring-bronze-500`}
                    />
                    {notaCampo('camera_ardente_luogo')}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Indirizzo</label>
                    <input
                      type="text"
                      value={formData.camera_ardente_indirizzo}
                      onChange={(e) => aggiorna('camera_ardente_indirizzo', e.target.value)}
                      className={`w-full px-3 py-2 border ${bordo('camera_ardente_indirizzo')} rounded-md text-sm`}
                    />
                    {notaCampo('camera_ardente_indirizzo')}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Orari visite</label>
                    <input
                      type="text"
                      value={formData.camera_ardente_orari}
                      onChange={(e) => aggiorna('camera_ardente_orari', e.target.value)}
                      className={`w-full px-3 py-2 border ${bordo('camera_ardente_orari')} rounded-md text-sm`}
                    />
                    {notaCampo('camera_ardente_orari')}
                  </div>
                </div>
              </section>

              <section className="p-5 rounded-xl border border-gray-100 bg-gray-50/60">
                <h4 className="text-sm font-bold uppercase tracking-widest text-gray-800 mb-4">Cerimonia Funebre</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Data Cerimonia *</label>
                    <input
                      type="date"
                      value={formData.funerale_data}
                      onChange={(e) => aggiorna('funerale_data', e.target.value)}
                      className={`w-full px-3 py-2 border ${bordo('funerale_data')} rounded-md text-sm font-medium`}
                    />
                    {formData.funerale_data && (
                      <p className="mt-1 text-[11px] text-gray-600">Sul manifesto: {dataInLettere(formData.funerale_data)}</p>
                    )}
                    {!formData.funerale_data && manifesto?.funerale_giorno && (
                      <p className="mt-1 text-[11px] text-amber-800">Scritto prima: «{manifesto.funerale_giorno}». Scegli la data nel calendario.</p>
                    )}
                    {notaCampo('funerale_data')}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Ora esatta *</label>
                    <input
                      type="text"
                      value={formData.funerale_ora}
                      onChange={(e) => aggiorna('funerale_ora', e.target.value)}
                      className={`w-full px-3 py-2 border ${bordo('funerale_ora')} rounded-md text-sm font-medium`}
                    />
                    {notaCampo('funerale_ora')}
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Chiesa / Sala del Commiato *</label>
                    <input
                      type="text"
                      value={formData.funerale_luogo}
                      onChange={(e) => aggiorna('funerale_luogo', e.target.value)}
                      className={`w-full px-3 py-2 border ${bordo('funerale_luogo')} rounded-md text-sm focus:ring-1 focus:ring-bronze-500`}
                    />
                    {notaCampo('funerale_luogo')}
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="diretta_url" className="block text-xs font-semibold text-gray-600 mb-1">
                      Link alla diretta della cerimonia (facoltativo)
                    </label>
                    <input
                      id="diretta_url"
                      type="url"
                      inputMode="url"
                      placeholder="https://www.youtube.com/live/…"
                      value={formData.diretta_url}
                      onChange={(e) => aggiorna('diretta_url', e.target.value)}
                      className={`w-full px-3 py-2 border ${
                        normalizzaLinkDiretta(formData.diretta_url) === 'errore' ? 'border-red-400 bg-red-50/60' : 'border-gray-300 bg-white'
                      } rounded-md text-sm`}
                    />
                    <p className="mt-1 text-[11px] text-gray-600">
                      Solo se la famiglia lo desidera. Sul manifesto comparirà un pulsante «Segui la diretta»: il video resta su YouTube, Facebook o Zoom.
                    </p>
                    {normalizzaLinkDiretta(formData.diretta_url) === 'errore' && (
                      <p className="mt-1 text-[11px] font-semibold text-red-700">Serve un link completo che inizi con https://</p>
                    )}
                  </div>
                </div>
              </section>

              <section className="p-5 rounded-xl border border-gray-100 bg-gray-50/60">
                <div className="flex flex-wrap items-center justify-between mb-4">
                  <h4 className="text-sm font-bold uppercase tracking-widest text-gray-800">Commiato</h4>
                  <div className="flex gap-1">
                    {CIMITERI_RAPIDI.slice(0,2).map((ci) => (
                      <button
                        key={ci.etichetta}
                        type="button"
                        onClick={() => setFormData({ ...formData, commiato_tipo: ci.tipo, commiato_luogo: ci.luogo, commiato_cimitero: ci.cimitero })}
                        className="px-2 py-1 text-[10px] font-semibold rounded bg-white border border-gray-200 text-gray-600 hover:border-bronze-400"
                      >
                        {ci.etichetta}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Tipo</label>
                    <select aria-label="Tipo"
                      value={formData.commiato_tipo}
                      onChange={(e) => aggiorna('commiato_tipo', e.target.value)}
                      className={`w-full px-3 py-2 border ${bordo('commiato_tipo')} rounded-md text-sm`}
                    >
                      <option value="">— Non indicato —</option>
                      <option value="Tumulazione">Tumulazione</option>
                      <option value="Cremazione">Cremazione</option>
                      <option value="Inumazione">Inumazione</option>
                    </select>
                    {notaCampo('commiato_tipo')}
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Cimitero / Tempio</label>
                    <input
                      type="text"
                      value={formData.commiato_cimitero}
                      onChange={(e) => aggiorna('commiato_cimitero', e.target.value)}
                      className={`w-full px-3 py-2 border ${bordo('commiato_cimitero')} rounded-md text-sm`}
                    />
                    {notaCampo('commiato_cimitero')}
                  </div>
                </div>
              </section>

            </form>
          </div>
        </div>

        {/* Footer Fisso per il Salvataggio */}
        <div className="flex-none bg-stone-50 border-t border-gray-200 px-6 py-4 flex items-center justify-between z-20">
          <p className="text-xs text-gray-600 max-w-sm">
            {manifesto?.pubblicato
              ? 'Manifesto già pubblicato: le modifiche saranno subito visibili.'
              : 'Salvataggio come bozza: non visibile al pubblico finché non premi «Pubblica manifesto».'}
          </p>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onAnnullato}
              className="px-5 py-2.5 text-sm font-bold text-gray-600 hover:text-gray-900 transition-colors"
            >
              Annulla
            </button>
            <button
              type="submit"
              form="manifesto-form"
              disabled={caricamento}
              className="px-6 py-2.5 bg-bronze-500 text-white rounded-lg font-bold hover:bg-bronze-600 disabled:opacity-50 flex items-center gap-2 shadow-md transition-all active:scale-95"
            >
              {caricamento ? (
                <>
                  <Loader2 className="animate-spin w-5 h-5" />
                  Salvataggio...
                </>
              ) : (
                manifesto?.pubblicato ? 'Salva modifiche' : 'Salva bozza'
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}