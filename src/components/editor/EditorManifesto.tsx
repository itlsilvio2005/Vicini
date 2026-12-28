import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, ChevronDown, Eye, FileScan, Loader2, RotateCcw, Trash2, X } from 'lucide-react';
import { isSupabaseConfigured, supabase, type Manifesto } from '../../lib/supabase';
import { useToast } from '../../lib';
import { normalizzaLinkDiretta } from '../../lib/funerali';
import { manifestiCambiati } from '../../lib/manifesti';
import { comprimiImmagine } from '../../lib/immagini';
import { CAMPI_OCR, analizzaTestoManifesto, type CampoOcr } from '../../lib/ocrManifesto';
import {
  DATI_VUOTI, OBBLIGATORI_PUBBLICAZIONE, bozzaDiversa, calcolaEta, chiaveBozza, componiNome, datiDaRiga,
  erroriSalvataggio, leggiBozzaLocale, mancantiPubblicazione, riservatiDaDati, rigaDaDati, salvaBozzaLocale,
  scartaBozzaLocale, testoAIso, type DatiEditor,
} from '../../lib/editorManifesto';
import { DialogoPubblicazione } from './DialogoPubblicazione';
import { AnteprimaEditor, type AgenziaAnteprima } from './AnteprimaEditor';
import { SchedaDati, type Sede } from './SchedaDati';
import { SchedaTesti } from './SchedaTesti';
import { SchedaCerimonia } from './SchedaCerimonia';
import { SchedaImmagini } from './SchedaImmagini';
import { SchedaOpzioni, SchedaOperatori, type Operatore } from './SchedaOpzioniOperatori';
import type { PropsScheda } from './campi';
import { useSfumaBordi } from '../../lib/sfumaBordi';

export interface OpzioneAgenzia {
  id: string;
  nome: string;
}

const SCHEDE = [
  { id: 'dati', etichetta: 'Dati' },
  { id: 'testi', etichetta: 'Testi' },
  { id: 'cerimonia', etichetta: 'Cerimonia e Luoghi' },
  { id: 'immagini', etichetta: 'Immagini' },
  { id: 'opzioni', etichetta: 'Opzioni' },
  { id: 'operatori', etichetta: 'Operatori' },
] as const;
type IdScheda = (typeof SCHEDE)[number]['id'];

const OBBLIGATORI = new Set<string>(OBBLIGATORI_PUBBLICAZIONE.map((c) => c.campo));

/** Modulo del manifesto: 6 schede, bozza locale, OCR (sempre in bozza), anteprima fedele e pubblicazione protetta. */
export function FormManifesto({
  agenziaId,
  agenzieDisponibili,
  manifesto,
  onSalvato,
  onAnnullato,
  avviaScansione = false,
  iniziale,
}: {
  agenziaId: string;
  agenzieDisponibili?: OpzioneAgenzia[];
  manifesto: Manifesto | null;
  onSalvato: () => void;
  onAnnullato: () => void;
  /** "Crea da epigrafe": apre subito la scelta della foto da leggere con l'OCR (il risultato resta una bozza). */
  avviaScansione?: boolean;
  /** Bozza precompilata per un manifesto NUOVO (es. anniversario). Ignorata se si modifica un manifesto esistente. */
  iniziale?: DatiEditor;
}) {
  const toast = useToast();
  const [agenziaCorrente, setAgenziaCorrente] = useState(manifesto?.agenzia_id || agenziaId || (agenzieDisponibili?.[0]?.id ?? ''));
  const [idSalvato, setIdSalvato] = useState<string | null>(manifesto?.id ?? null);
  const [pubblicato, setPubblicato] = useState(!!manifesto?.pubblicato);

  const iniziali = useMemo(() => (manifesto ? datiDaRiga(manifesto) : (iniziale ?? datiDaRiga(null))), [manifesto, iniziale]);
  const base = useRef<DatiEditor>(iniziali);
  const [d, setD] = useState<DatiEditor>(iniziali);
  // Rosso sui campi obbligatori solo per un manifesto esistente o dopo aver provato a pubblicare: un modulo nuovo non parte tutto rosso.
  const sfumaSchede = useSfumaBordi();
  const [mostraObbligatori, setMostraObbligatori] = useState(!!manifesto?.id);
  const [infoAperta, setInfoAperta] = useState(false);
  const [scheda, setScheda] = useState<IdScheda>('dati');

  // Compilazioni automatiche: valgono finché chi scrive non modifica a mano il campo.
  const [nomeAuto, setNomeAuto] = useState(
    !manifesto || (!!(iniziali.nome || iniziali.cognome) && iniziali.nome_visualizzato === componiNome(iniziali.nome, iniziali.cognome)),
  );
  const [etaAuto, setEtaAuto] = useState(!iniziali.anni || iniziali.anni === calcolaEta(iniziali.data_nascita, iniziali.data_morte));

  // OCR: campi riempiti dalla lettura (da verificare) e se una lettura è stata fatta.
  const [campiDaOcr, setCampiDaOcr] = useState<Set<keyof DatiEditor>>(new Set());
  const [ocrEseguito, setOcrEseguito] = useState(false);
  const [ocrInCorso, setOcrInCorso] = useState(false);
  const [progressoOcr, setProgressoOcr] = useState(0);
  const [messaggioOcr, setMessaggioOcr] = useState('');
  const inputOcr = useRef<HTMLInputElement | null>(null);

  const [errore, setErrore] = useState('');
  const [salvataggio, setSalvataggio] = useState<'no' | 'bozza' | 'pubblica'>('no');
  const [anteprima, setAnteprima] = useState(false);
  const [bloccoPubblica, setBloccoPubblica] = useState(false);
  const [daPubblicare, setDaPubblicare] = useState<Manifesto | null>(null);
  const [confermaChiusura, setConfermaChiusura] = useState(false);

  // Dati dell'agenzia: sedi, operatori, profilo (firma e anteprima).
  const [sedi, setSedi] = useState<Sede[]>([]);
  const [operatori, setOperatori] = useState<Operatore[]>([]);
  const [agenzia, setAgenzia] = useState<AgenziaAnteprima | null>(null);
  const haRecapiti = useRef(false);
  // Vero appena qualcosa è stato scritto nel database: chiudendo, l'elenco dietro va ricaricato.
  const scritto = useRef(false);

  const modificato = JSON.stringify(d) !== JSON.stringify(base.current);

  /* ---------- caricamenti ---------- */
  useEffect(() => {
    if (!isSupabaseConfigured() || !agenziaCorrente) return;
    let annullato = false;
    void (async () => {
      const [s, o, a] = await Promise.all([
        supabase.from('agenzia_sedi').select('id, nome').eq('agenzia_id', agenziaCorrente).order('nome'),
        supabase.from('agenzia_operatori').select('id, nome').eq('agenzia_id', agenziaCorrente).eq('attivo', true).order('nome'),
        supabase.from('agenzie').select('id, nome, indirizzo, telefono, email, logo_url').eq('id', agenziaCorrente).maybeSingle(),
      ]);
      if (annullato) return;
      setSedi((s.data as Sede[]) ?? []);
      setOperatori((o.data as Operatore[]) ?? []);
      const ag = (a.data as AgenziaAnteprima | null) ?? null;
      setAgenzia(ag);
      // Firma dell'impresa precompilata dal profilo, solo per un manifesto nuovo e finché è vuota.
      if (ag && !manifesto) {
        setD((p) => (p.firma_impresa ? p : { ...p, firma_impresa: ag.nome }));
        base.current = base.current.firma_impresa ? base.current : { ...base.current, firma_impresa: ag.nome };
      }
    })();
    return () => {
      annullato = true;
    };
    // il manifesto di partenza non cambia mentre il modulo è aperto
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agenziaCorrente]);

  // Operatori assegnati: tabella riservata, letta solo dall'agenzia proprietaria.
  useEffect(() => {
    if (!manifesto?.id || !isSupabaseConfigured()) return;
    let annullato = false;
    void supabase
      .from('manifesti_riservati')
      .select('operatori')
      .eq('manifesto_id', manifesto.id)
      .maybeSingle()
      .then(({ data }) => {
        if (annullato || !data) return;
        haRecapiti.current = true;
        const r = { operatori: data.operatori ?? [] };
        base.current = { ...base.current, ...r };
        setD((p) => ({ ...p, ...r }));
      });
    return () => {
      annullato = true;
    };
  }, [manifesto?.id]);

  /* ---------- bozza locale ---------- */
  const chiave = chiaveBozza(agenziaCorrente || 'agenzia', idSalvato);
  const [bozzaLocale, setBozzaLocale] = useState<{ salvata: number; dati: Partial<DatiEditor> } | null>(null);
  useEffect(() => {
    try {
      const b = leggiBozzaLocale(localStorage, chiave);
      if (b && bozzaDiversa(base.current, b.dati)) setBozzaLocale(b);
    } catch {
      /* localStorage non disponibile */
    }
    // solo all'apertura
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!modificato || bozzaLocale) return; // finché il banner è aperto non si sovrascrive la bozza trovata
    const t = setTimeout(() => {
      try {
        salvaBozzaLocale(localStorage, chiave, d);
      } catch {
        /* nulla */
      }
    }, 700);
    return () => clearTimeout(t);
  }, [d, modificato, bozzaLocale, chiave]);

  const ripristinaBozza = () => {
    if (!bozzaLocale) return;
    setD((p) => ({ ...p, ...bozzaLocale.dati }));
    if (bozzaLocale.dati.nome_visualizzato !== undefined) setNomeAuto(false);
    if (bozzaLocale.dati.anni !== undefined) setEtaAuto(false);
    setBozzaLocale(null);
  };
  const scartaBozza = () => {
    try {
      scartaBozzaLocale(localStorage, chiave);
    } catch {
      /* nulla */
    }
    setBozzaLocale(null);
  };

  /* ---------- modifica dei campi ---------- */
  const set = useCallback(
    <K extends keyof DatiEditor>(campo: K, valore: DatiEditor[K]) => {
      if (campo === 'nome_visualizzato') setNomeAuto(false);
      if (campo === 'anni') setEtaAuto(false);
      setD((prev) => {
        const n: DatiEditor = { ...prev, [campo]: valore };
        if ((campo === 'nome' || campo === 'cognome') && nomeAuto) n.nome_visualizzato = componiNome(n.nome, n.cognome);
        if ((campo === 'data_nascita' || campo === 'data_morte') && etaAuto) {
          const e = calcolaEta(n.data_nascita, n.data_morte);
          if (e) n.anni = e;
        }
        if (campo === 'data_morte' && valore) n.data_morte_testo = '';
        if (campo === 'data_nascita' && valore) n.data_nascita_testo = '';
        return n;
      });
    },
    [nomeAuto, etaAuto],
  );

  const vuoto = (campo: keyof DatiEditor) =>
    campo === 'data_morte' ? !d.data_morte && !d.data_morte_testo.trim() : String(d[campo] ?? '').trim() === '';

  /** Rosso = obbligatorio vuoto; ambra = letto dall'OCR (da verificare) o non letto. */
  const bordo = (campo: keyof DatiEditor) => {
    if (mostraObbligatori && vuoto(campo) && OBBLIGATORI.has(campo)) return 'border-red-400 bg-red-50/60';
    if (vuoto(campo) && ocrEseguito && (CAMPI_OCR as readonly string[]).includes(campo === 'nome_visualizzato' ? 'nome_defunto' : campo)) {
      return 'border-amber-400 border-dashed bg-amber-50/60';
    }
    if (campiDaOcr.has(campo)) return 'border-amber-500 ring-1 ring-amber-200 bg-amber-50/30';
    return 'border-gray-300 bg-white';
  };
  const nota = (campo: keyof DatiEditor): ReactNode => {
    if (vuoto(campo) && OBBLIGATORI.has(campo)) {
      return mostraObbligatori
        ? <p className="mt-1 text-[11px] font-semibold text-red-700">Obbligatorio per pubblicare</p>
        : <p className="mt-1 text-[11px] text-gray-500">Serve per pubblicare</p>;
    }
    if (vuoto(campo) && ocrEseguito && (CAMPI_OCR as readonly string[]).includes(campo === 'nome_visualizzato' ? 'nome_defunto' : campo)) {
      return <p className="mt-1 text-[11px] text-amber-800">Non letto dall’OCR: compila se presente sul manifesto</p>;
    }
    if (campiDaOcr.has(campo)) return <p className="mt-1 text-[11px] text-amber-800">Letto dall’OCR: verifica con l’originale</p>;
    return null;
  };
  const propsScheda: PropsScheda = { d, set, bordo, nota };

  const mancanti = mancantiPubblicazione(d);
  const mancantiPerScheda = (id: string) => mancanti.filter((m) => m.scheda === id).length;

  /* ---------- caricamento immagini ---------- */
  const caricaFile = async (blob: Blob, nome: string): Promise<string | null> => {
    if (!isSupabaseConfigured()) return URL.createObjectURL(blob);
    const percorso = `${agenziaCorrente || 'admin'}/${Date.now()}-${nome.replace(/[^a-zA-Z0-9.]/g, '_')}`;
    const { error } = await supabase.storage.from('manifesti-foto').upload(percorso, blob, { contentType: 'image/jpeg', upsert: true });
    if (error) {
      console.error('Upload immagine non riuscito:', error);
      return null;
    }
    return supabase.storage.from('manifesti-foto').getPublicUrl(percorso).data.publicUrl;
  };

  /* ---------- OCR: legge solo ciò che è univoco, il risultato è sempre una bozza ---------- */
  const importaDaEpigrafe = async (file: File) => {
    setOcrInCorso(true);
    setProgressoOcr(10);
    setMessaggioOcr('');
    setErrore('');
    try {
      const { blob, dataUrl } = await comprimiImmagine(file, 1400, 0.9);
      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker('ita', 1, {
        workerPath: '/tesseract/worker.min.js',
        corePath: '/tesseract/',
        langPath: '/tesseract/lang/',
        workerBlobURL: false,
        logger: (m: { status: string; progress: number }) => {
          if (m.status === 'recognizing text' && typeof m.progress === 'number') setProgressoOcr(Math.round(m.progress * 100));
        },
      });
      let result;
      try {
        result = await worker.recognize(dataUrl);
      } finally {
        await worker.terminate();
      }
      const testo: string = result?.data?.text || '';
      if (!testo.trim()) throw new Error("Nessun testo leggibile trovato nell'immagine.");

      const estratti = analizzaTestoManifesto(testo);
      const letti = (Object.entries(estratti) as [CampoOcr, string | null][]).filter(([, v]) => v !== null && v !== '');
      const patch: Partial<DatiEditor> = {};
      const toccati = new Set<keyof DatiEditor>();
      for (const [k, v] of letti) {
        const val = v as string;
        if (k === 'nome_defunto') {
          patch.nome_visualizzato = val;
          toccati.add('nome_visualizzato');
          setNomeAuto(false);
        } else if (k === 'data_morte') {
          const iso = testoAIso(val);
          if (iso) { patch.data_morte = iso; patch.data_morte_testo = ''; } else { patch.data_morte_testo = val; }
          toccati.add('data_morte');
        } else if (k === 'anni') {
          patch.anni = val;
          toccati.add('anni');
          setEtaAuto(false);
        } else {
          (patch as Record<string, string>)[k] = val;
          toccati.add(k);
        }
      }
      setD((p) => ({ ...p, ...patch }));
      setCampiDaOcr(toccati);
      setOcrEseguito(true);
      setScheda('dati');
      const nonLetti = CAMPI_OCR.length - letti.length;
      setMessaggioOcr(
        `Letti ${letti.length} campi (bordo ambra: da verificare). ${nonLetti} campi non letti con certezza sono rimasti vuoti: compilali guardando l'epigrafe. Il salvataggio crea una bozza.`,
      );
      // L'immagine originale resta allegata per il confronto (non è pubblica finché non si accende l'interruttore).
      void caricaFile(blob, 'epigrafe.jpg').then((url) => {
        if (url) setD((p) => ({ ...p, immagine_manifesto_url: url }));
      });
    } catch (e) {
      console.error('Errore OCR:', e);
      setErrore(e instanceof Error ? e.message : "Errore durante la lettura dell'epigrafe.");
    } finally {
      setOcrInCorso(false);
      setProgressoOcr(0);
    }
  };
  useEffect(() => {
    if (avviaScansione && !manifesto) inputOcr.current?.click();
    // solo all'apertura del modulo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------- sedi e operatori ---------- */
  const nuovaSede = async (nome: string): Promise<string | null> => {
    if (!isSupabaseConfigured()) return null;
    const { data, error } = await supabase.from('agenzia_sedi').insert({ agenzia_id: agenziaCorrente, nome }).select('id, nome').single();
    if (error || !data) return error?.message ?? 'Sede non salvata.';
    setSedi((s) => [...s, data as Sede].sort((a, b) => a.nome.localeCompare(b.nome)));
    return null;
  };
  const nuovoOperatore = async (nome: string): Promise<{ id?: string; errore?: string }> => {
    if (!isSupabaseConfigured()) return { errore: 'Non disponibile in questa versione.' };
    const { data, error } = await supabase.from('agenzia_operatori').insert({ agenzia_id: agenziaCorrente, nome }).select('id, nome').single();
    if (error || !data) return { errore: error?.message ?? 'Operatore non salvato.' };
    setOperatori((o) => [...o, data as Operatore].sort((a, b) => a.nome.localeCompare(b.nome)));
    return { id: (data as Operatore).id };
  };

  /* ---------- salvataggio ---------- */
  /** Scrive il manifesto (sempre in bozza se nuovo) e i recapiti riservati. Ritorna la riga salvata. */
  const salva = async (): Promise<Manifesto | null> => {
    setErrore('');
    if (!agenziaCorrente) {
      setErrore("Seleziona un'agenzia a cui associare il manifesto.");
      return null;
    }
    const errori = erroriSalvataggio(d);
    if (errori.length) {
      setErrore(errori.join(' '));
      return null;
    }
    if (pubblicato && mancanti.length) {
      setErrore(`Il manifesto è pubblicato: compila ${mancanti.map((m) => m.etichetta).join(', ')} oppure ritiralo prima.`);
      return null;
    }
    const diretta = normalizzaLinkDiretta(d.diretta_url);
    if (diretta === 'errore') {
      setErrore('Il link alla diretta deve iniziare con https:// ed essere copiato per intero (senza spazi).');
      setScheda('cerimonia');
      return null;
    }
    const riga: Record<string, unknown> = { ...rigaDaDati(d), diretta_url: diretta, agenzia_id: agenziaCorrente };

    if (!isSupabaseConfigured()) {
      console.warn('Supabase non è configurato. Simulazione salvataggio completata.');
      return { ...(riga as unknown as Manifesto), id: idSalvato ?? 'demo', pubblicato } as Manifesto;
    }

    let salvata: Manifesto | null = null;
    if (idSalvato) {
      const r = await supabase.from('manifesti').update(riga).eq('id', idSalvato).select('*').single();
      if (r.error) {
        setErrore('Errore durante il salvataggio: ' + r.error.message);
        return null;
      }
      salvata = r.data as Manifesto;
    } else {
      // Un nuovo manifesto è SEMPRE una bozza (lo impone anche il database).
      const r = await supabase.from('manifesti').insert([{ ...riga, pubblicato: false }]).select('*').single();
      if (r.error) {
        setErrore('Errore durante il salvataggio: ' + r.error.message);
        return null;
      }
      salvata = r.data as Manifesto;
      setIdSalvato(salvata.id);
    }

    scritto.current = true;
    if (pubblicato) manifestiCambiati();

    // Operatori assegnati: tabella riservata, mai nella riga pubblica.
    const riservati = riservatiDaDati(d);
    const haDati = riservati.operatori.length > 0;
    if (haDati || haRecapiti.current) {
      const r = await supabase.from('manifesti_riservati').upsert({ manifesto_id: salvata.id, ...riservati }, { onConflict: 'manifesto_id' });
      if (r.error) {
        setErrore(`Il manifesto è salvato, ma gli operatori assegnati no: ${r.error.message}`);
        return null;
      }
      haRecapiti.current = true;
    }

    base.current = { ...d };
    try {
      scartaBozzaLocale(localStorage, chiave);
      scartaBozzaLocale(localStorage, chiaveBozza(agenziaCorrente, null));
    } catch {
      /* nulla */
    }
    setBozzaLocale(null);
    return salvata;
  };

  const salvaBozza = async () => {
    setSalvataggio('bozza');
    const s = await salva();
    setSalvataggio('no');
    if (s) {
      toast(pubblicato ? 'Modifiche salvate' : 'Bozza salvata');
      onSalvato();
    }
  };

  const pubblica = async () => {
    if (mancanti.length) {
      setMostraObbligatori(true);
      setBloccoPubblica(true);
      return;
    }
    setSalvataggio('pubblica');
    const s = await salva();
    setSalvataggio('no');
    if (s) setDaPubblicare(s);
  };

  // «Pubblica» salva prima di chiedere conferma: chi poi chiude deve ritrovare la bozza nell'elenco.
  const esci = () => (scritto.current ? onSalvato() : onAnnullato());
  const chiudi = () => {
    if (modificato) setConfermaChiusura(true);
    else esci();
  };

  /* ---------- schermata ---------- */
  const contenuto = (() => {
    switch (scheda) {
      case 'dati':
        return (
          <SchedaDati
            {...propsScheda}
            sedi={sedi}
            onNuovaSede={nuovaSede}
            nomeAuto={nomeAuto}
            onNomeAuto={() => { setNomeAuto(true); setD((p) => ({ ...p, nome_visualizzato: componiNome(p.nome, p.cognome) })); }}
            etaAuto={etaAuto}
            onEtaAuto={() => { setEtaAuto(true); setD((p) => ({ ...p, anni: calcolaEta(p.data_nascita, p.data_morte) || p.anni })); }}
            agenzie={agenzieDisponibili}
            agenziaId={agenziaCorrente}
            onAgenzia={(id) => { setAgenziaCorrente(id); set('operatori', []); }}
          />
        );
      case 'testi':
        return <SchedaTesti {...propsScheda} firmaPredefinita={agenzia?.nome ?? ''} />;
      case 'cerimonia':
        return <SchedaCerimonia {...propsScheda} />;
      case 'immagini':
        return <SchedaImmagini {...propsScheda} caricaFile={caricaFile} />;
      case 'opzioni':
        return <SchedaOpzioni {...propsScheda} />;
      case 'operatori':
        return <SchedaOperatori {...propsScheda} operatori={operatori} onNuovo={nuovoOperatore} />;
    }
  })();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2 backdrop-blur-xs sm:p-4">
      <div className="flex max-h-[96dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="editor-titolo">
        {/* 1. Intestazione fissa con le azioni */}
        <div className="z-20 flex flex-none flex-wrap items-center justify-between gap-3 border-b border-gray-200 bg-white px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <h3 id="editor-titolo" className="truncate text-xl font-bold text-gray-900 sm:text-2xl">
              {idSalvato ? 'Modifica manifesto' : 'Nuovo manifesto'}
            </h3>
            <p className="text-xs text-gray-500">
              <span className={`mr-1.5 rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${pubblicato ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>
                {pubblicato ? 'Pubblicato' : 'Bozza'}
              </span>
              {modificato ? 'Modifiche non salvate' : 'Tutto salvato'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={chiudi} className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-bold text-gray-600 hover:bg-gray-100 hover:text-gray-900">
              <X className="h-4 w-4" /> Chiudi
            </button>
            <button
              type="button"
              onClick={() => void salvaBozza()}
              disabled={salvataggio !== 'no'}
              className="flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-bold text-gray-800 hover:border-bronze-500 disabled:opacity-50"
            >
              {salvataggio === 'bozza' && <Loader2 className="h-4 w-4 animate-spin" />} {pubblicato ? 'Salva modifiche' : 'Salva bozza'}
            </button>
            {!pubblicato && (
              <button
                type="button"
                onClick={() => void pubblica()}
                disabled={salvataggio !== 'no'}
                className="flex items-center gap-2 rounded-lg bg-night-800 px-5 py-2 text-sm font-bold text-paper hover:bg-night-700 disabled:opacity-50"
              >
                {salvataggio === 'pubblica' && <Loader2 className="h-4 w-4 animate-spin" />} Pubblica
              </button>
            )}
          </div>
        </div>

        {/* 2. Barra rapida */}
        <div className="flex flex-none items-center gap-2 border-b border-gray-200 bg-stone-50 px-4 py-2.5 sm:px-6">
          <button
            type="button"
            onClick={() => inputOcr.current?.click()}
            disabled={ocrInCorso}
            aria-label={ocrInCorso ? undefined : "Importa da epigrafe (AI OCR)"}
            className="flex min-h-[40px] min-w-0 items-center gap-2 whitespace-nowrap rounded-lg bg-night-900 px-3 text-[12.5px] font-bold text-bronze-300 hover:bg-night-800 disabled:opacity-60"
          >
            {ocrInCorso ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <FileScan className="h-4 w-4 shrink-0" />}
            {ocrInCorso ? `Lettura in corso… ${progressoOcr}%` : (<><span className="sm:hidden">Da epigrafe (OCR)</span><span className="hidden sm:inline">Importa da epigrafe (AI OCR)</span></>)}
          </button>
          <input
            ref={inputOcr}
            type="file"
            accept="image/*"
            className="hidden"
            data-testid="input-ocr-epigrafe"
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importaDaEpigrafe(f); }}
          />
          <button
            type="button"
            onClick={() => setAnteprima(true)}
            aria-label="Anteprima pubblicazione"
            className="flex min-h-[40px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-gray-300 bg-white px-3 text-[12.5px] font-bold text-gray-800 hover:border-bronze-500"
          >
            <Eye className="h-4 w-4" aria-hidden /> Anteprima
          </button>
          <span className="ml-auto hidden text-[11.5px] text-gray-500 lg:block">L&apos;OCR compila solo ciò che legge con certezza e salva sempre una bozza.</span>
        </div>

        {/* 3. Banner bozza locale */}
        {bozzaLocale && (
          <div className="flex flex-none flex-wrap items-center gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 sm:px-6" role="status">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span className="min-w-0 flex-1">
              <strong>Bozza locale disponibile</strong> — modifiche non salvate del {new Date(bozzaLocale.salvata).toLocaleString('it-IT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.
            </span>
            <button type="button" onClick={ripristinaBozza} className="flex items-center gap-1.5 rounded-md bg-night-800 px-3 py-1 text-[12.5px] font-bold text-paper hover:bg-night-700">
              <RotateCcw className="h-3.5 w-3.5" /> Ripristina
            </button>
            <button type="button" onClick={scartaBozza} className="flex items-center gap-1.5 rounded-md border border-amber-300 bg-white px-3 py-1 text-[12.5px] font-bold text-amber-900 hover:bg-amber-100">
              <Trash2 className="h-3.5 w-3.5" /> Scarta
            </button>
          </div>
        )}

        {/* Schede */}
        <div className="flex-none border-b border-gray-200 bg-white">
          <div ref={sfumaSchede} role="tablist" aria-label="Sezioni del manifesto" className="sfuma-bordi flex gap-1 overflow-x-auto px-3 pt-2 sm:px-5">
            {SCHEDE.map((s) => {
              const attiva = scheda === s.id;
              const n = mancantiPerScheda(s.id);
              return (
                <button
                  key={s.id}
                  role="tab"
                  id={`scheda-${s.id}`}
                  aria-selected={attiva}
                  aria-controls="pannello-scheda"
                  type="button"
                  onClick={() => setScheda(s.id)}
                  className={`relative whitespace-nowrap rounded-t-lg border-x border-t px-4 py-2 text-sm font-semibold ${
                    attiva ? 'border-gray-200 bg-white text-night-900 shadow-[0_2px_0_0_white]' : 'border-transparent text-gray-500 hover:text-gray-800'
                  }`}
                >
                  {s.etichetta}
                  {n > 0 && <span className={`ml-1.5 inline-grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] font-bold ${mostraObbligatori ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-600'}`} title={`${n} campi obbligatori da compilare`}>{n}</span>}
                </button>
              );
            })}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto bg-white p-4 sm:p-6" role="tabpanel" id="pannello-scheda" aria-labelledby={`scheda-${scheda}`}>
          {errore && (
            <div className="mb-5 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{errore}</span>
            </div>
          )}
          {messaggioOcr && (
            <div className="mb-5 flex items-start gap-2 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-900" role="status">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-600" /> <span>{messaggioOcr}</span>
            </div>
          )}
          <div className={`mb-5 rounded-lg border px-3 py-2 text-[12.5px] ${mostraObbligatori && mancanti.length ? 'border-red-200 bg-red-50 text-red-900' : 'border-gray-200 bg-gray-50 text-gray-700'}`} role="status">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="min-w-0 flex-1">
                {mostraObbligatori && mancanti.length ? (
                  <><strong>Mancano per pubblicare:</strong> {mancanti.map((m) => m.etichetta).join(', ')}.</>
                ) : !mancanti.length ? (
                  <span className="text-green-800">Campi obbligatori compilati.</span>
                ) : (
                  <>Campi obbligatori contrassegnati con <strong>*</strong></>
                )}
              </span>
              <button
                type="button"
                onClick={() => setInfoAperta((v) => !v)}
                aria-expanded={infoAperta}
                className="inline-flex min-h-[32px] items-center gap-1 font-semibold text-gray-600 hover:text-gray-900"
              >
                {infoAperta ? 'Meno' : 'Dettagli'}
                <ChevronDown className={`h-3.5 w-3.5 transition-transform ${infoAperta ? 'rotate-180' : ''}`} aria-hidden />
              </button>
            </div>
            {infoAperta && (
              <div className="mt-1.5 space-y-1 border-t border-gray-200 pt-1.5 text-gray-600">
                {mancanti.length > 0 && !mostraObbligatori && <p>Da compilare prima di pubblicare: {mancanti.map((m) => m.etichetta).join(', ')}.</p>}
                <p>«Salva bozza» non rende nulla pubblico. Il manifesto diventa visibile solo con «Pubblica» e la tua conferma.</p>
              </div>
            )}
          </div>
          {contenuto}
        </div>
      </div>

      {anteprima && <AnteprimaEditor dati={d} agenzia={agenzia} onChiudi={() => setAnteprima(false)} />}

      {daPubblicare && (
        <DialogoPubblicazione
          manifesto={daPubblicare}
          onPubblicato={() => {
            setDaPubblicare(null);
            setPubblicato(true);
            toast('Manifesto pubblicato');
            onSalvato();
          }}
          onAnnulla={() => {
            // La bozza è già salvata: si resta nell'editor.
            setPubblicato(false);
            setDaPubblicare(null);
          }}
        />
      )}

      {bloccoPubblica && (
        <div className="fixed inset-0 z-[68] flex items-center justify-center bg-black/60 p-4" role="alertdialog" aria-modal="true" aria-labelledby="blocco-titolo">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h3 id="blocco-titolo" className="flex items-center gap-2 text-lg font-bold text-gray-900">
              <AlertCircle className="h-5 w-5 text-red-600" /> Non si può ancora pubblicare
            </h3>
            <p className="mt-2 text-sm text-gray-700">Mancano questi campi obbligatori:</p>
            <ul className="mt-2 space-y-1.5">
              {mancanti.map((m) => (
                <li key={m.campo} className="flex items-center justify-between gap-3 rounded-lg border border-red-100 bg-red-50 px-3 py-1.5 text-sm text-red-900">
                  {m.etichetta}
                  <button
                    type="button"
                    onClick={() => { setScheda(m.scheda as IdScheda); setBloccoPubblica(false); }}
                    className="text-[12px] font-bold text-red-800 underline"
                  >
                    Vai alla scheda
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-gray-600">Puoi comunque salvare la bozza: resta privata.</p>
            <div className="mt-4 flex justify-end">
              <button type="button" onClick={() => setBloccoPubblica(false)} className="rounded-lg bg-night-800 px-4 py-2 text-sm font-bold text-paper hover:bg-night-700">Ho capito</button>
            </div>
          </div>
        </div>
      )}

      {confermaChiusura && (
        <div className="fixed inset-0 z-[68] flex items-center justify-center bg-black/60 p-4" role="alertdialog" aria-modal="true" aria-labelledby="chiusura-titolo">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
            <h3 id="chiusura-titolo" className="text-lg font-bold text-gray-900">Chiudere senza salvare?</h3>
            <p className="mt-2 text-sm text-gray-700">
              Le modifiche non sono nel database. Una copia resta in questo browser: alla prossima apertura potrai ripristinarla.
            </p>
            <div className="mt-5 flex justify-end gap-3">
              <button type="button" onClick={() => setConfermaChiusura(false)} className="px-3 py-2 text-sm font-bold text-gray-600 hover:text-gray-900">Continua a modificare</button>
              <button type="button" onClick={esci} className="rounded-lg bg-night-800 px-4 py-2 text-sm font-bold text-paper hover:bg-night-700">Chiudi</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
