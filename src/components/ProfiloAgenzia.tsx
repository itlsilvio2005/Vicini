import { MappaSuRichiesta } from './MappaSuRichiesta';
import { lazyPagina } from "../lib/lazyPagina";
import { createPortal, flushSync } from 'react-dom';
import { Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertCircle, BadgeCheck, Building2, CheckCircle, ExternalLink, FileText, Globe, ImagePlus, KeyRound, Loader2, Lock,
  LogOut, Mail, MapPin, Navigation, Phone, Save, ShieldCheck, Trash2, Undo2,
} from 'lucide-react';
import { MODULI, type Moduli } from './agenzia/ServiziAgenzia';
import {
  FISCALI_VUOTI, fiscaliDaRiga, payloadFiscali, validaFiscali,
  type DatiFiscali, type ErroriFiscali,
} from '../lib/datiFiscali';
import { supabase, type Agenzia } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib';
import { EMAIL_CONTATTO } from '../data';
import { passwordSicura } from '../lib/validazione';
import { comprimiImmagine } from '../lib/immagini';
import {
  COLONNE_AGENZIA_PROPRIA, completezzaProfilo, urlApriMaps, coordinateInItalia, daAgenzia, erroreFileImmagine, fraseCompletezza, LIMITI,
  payloadProfilo, percorsoDaUrl, percorsoImmagine, profiloModificato, validaProfilo,
  type DatiProfilo, type ErroriProfilo,
} from '../lib/profiloAgenzia';
import { useSfumaBordi } from '../lib/sfumaBordi';
import { LogoImpresa } from './LogoImpresa';

const MappaSede = lazyPagina(() => import('./MappaSede'), (m) => m.default);

interface Props {
  agenzia: Agenzia;
  /** Ricarica l'agenzia nel genitore dopo un salvataggio. */
  onAggiornato: () => void;
  /** Avvisa il genitore (cambio scheda della dashboard) se ci sono modifiche non salvate. */
  onModificheNonSalvate?: (sporco: boolean) => void;
  /** Fase 3: piano, ruolo nell'impresa e moduli (per le tre schede). */
  piano?: string;
  ruoloAg?: 'titolare' | 'agency_admin' | 'agency_staff';
  moduli?: Moduli;
}

type Scheda = 'generale' | 'contatti' | 'servizi';
const SCHEDE: { id: Scheda; etichetta: string }[] = [
  { id: 'generale', etichetta: 'Generale' },
  { id: 'contatti', etichetta: 'Contatti' },
  { id: 'servizi', etichetta: 'Servizi & GDPR' },
];
const CAMPI_SCHEDA: Partial<Record<keyof DatiProfilo, Scheda>> = {
  nome: 'generale', descrizione: 'generale', indirizzo: 'generale', comune: 'generale', lat: 'generale', lng: 'generale',
};
const ETICHETTA_PIANO: Record<string, string> = { pilota: 'Pilota', base: 'Base', pro: 'Pro', gruppo: 'Gruppo' };

type Esito = { tipo: 'ok' | 'errore'; testo: string } | null;
type TipoImmagine = 'logo' | 'sede';
const BUCKET: Record<TipoImmagine, string> = { logo: 'agenzie-loghi', sede: 'agenzie-foto-sede' };
const COLONNA: Record<TipoImmagine, 'logo_url' | 'foto_sede_url'> = { logo: 'logo_url', sede: 'foto_sede_url' };

/** Messaggi del database tradotti per l'agenzia (mai il testo tecnico grezzo). */
function messaggioErrore(err: { code?: string; message?: string } | null): string {
  const code = err?.code ?? '';
  const msg = (err?.message ?? '').toLowerCase();
  if (code === '23514') return 'Un campo non è nel formato corretto. Controlla i campi evidenziati.';
  if (code === '42501' || msg.includes('row-level security') || msg.includes('permission')) {
    return 'Operazione non consentita per questo account. Se il problema continua contatta Vicini.';
  }
  if (code === '22023' && err?.message) return err.message;
  if (msg.includes('fetch') || msg.includes('network')) return 'Connessione assente o instabile. Riprova.';
  return 'Salvataggio non riuscito. Riprova tra poco.';
}

export function ProfiloAgenzia({ agenzia, onAggiornato, onModificheNonSalvate, piano = 'pilota', ruoloAg = 'titolare', moduli }: Props) {
  const { utente, logout } = useAuth();
  const toast = useToast();
  const [salvato, setSalvato] = useState<DatiProfilo>(() => daAgenzia(agenzia));
  const [dati, setDati] = useState<DatiProfilo>(() => daAgenzia(agenzia));
  const [immagini, setImmagini] = useState({ logo_url: agenzia.logo_url, foto_sede_url: agenzia.foto_sede_url });
  const [toccati, setToccati] = useState<Set<keyof DatiProfilo>>(new Set());
  const sfumaSchede = useSfumaBordi();
  const [tentato, setTentato] = useState(false);
  const [salvataggio, setSalvataggio] = useState(false);
  const [esito, setEsito] = useState<Esito>(null);
  const [scheda, setScheda] = useState<Scheda>('generale');
  // Dati fiscali: tabella riservata (agenzia_fiscali), la leggono solo titolare e amministratori dell'impresa.
  const puoModificareProfilo = ruoloAg === 'titolare';
  const puoVedereFiscali = ruoloAg !== 'agency_staff';
  const [fiscaliSalvati, setFiscaliSalvati] = useState<DatiFiscali>(FISCALI_VUOTI);
  const [fiscali, setFiscali] = useState<DatiFiscali>(FISCALI_VUOTI);
  const [fiscaliCaricati, setFiscaliCaricati] = useState(!puoVedereFiscali);

  useEffect(() => {
    if (!puoVedereFiscali) return;
    let vivo = true;
    void supabase
      .from('agenzia_fiscali')
      .select('*')
      .eq('agenzia_id', agenzia.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!vivo) return;
        if (error) console.error('Errore lettura dati fiscali:', error);
        const d = fiscaliDaRiga(data as Record<string, unknown> | null);
        setFiscaliSalvati(d);
        setFiscali(d);
        setFiscaliCaricati(true);
      });
    return () => {
      vivo = false;
    };
  }, [agenzia.id, puoVedereFiscali]);

  const fiscaliSporchi = useMemo(
    () => JSON.stringify(payloadFiscali(fiscali)) !== JSON.stringify(payloadFiscali(fiscaliSalvati)),
    [fiscali, fiscaliSalvati],
  );
  const erroriFiscali = useMemo(() => validaFiscali(fiscali), [fiscali]);
  const sporco = useMemo(() => profiloModificato(dati, salvato), [dati, salvato]) || fiscaliSporchi;
  const errori = useMemo(() => validaProfilo(dati), [dati]);
  const completezza = useMemo(() => completezzaProfilo(dati, immagini.logo_url), [dati, immagini.logo_url]);

  // Dati aggiornati dal genitore: si riallinea solo se non ci sono modifiche in corso.
  useEffect(() => {
    setImmagini({ logo_url: agenzia.logo_url, foto_sede_url: agenzia.foto_sede_url });
    if (!sporco) {
      const d = daAgenzia(agenzia);
      setSalvato(d);
      setDati(d);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agenzia]);

  useEffect(() => {
    onModificheNonSalvate?.(sporco);
  }, [sporco, onModificheNonSalvate]);

  // Chiudere o ricaricare la pagina con modifiche aperte: il browser chiede conferma.
  useEffect(() => {
    if (!sporco) return;
    const avvisa = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', avvisa);
    return () => window.removeEventListener('beforeunload', avvisa);
  }, [sporco]);

  const imposta = useCallback(<K extends keyof DatiProfilo>(k: K, v: DatiProfilo[K]) => {
    setDati((d) => ({ ...d, [k]: v }));
    setEsito(null);
  }, []);
  const tocca = useCallback((k: keyof DatiProfilo) => setToccati((s) => (s.has(k) ? s : new Set(s).add(k))), []);
  const erroreDi = (k: keyof DatiProfilo): string | undefined => (tentato || toccati.has(k) ? errori[k] : undefined);

  const annulla = () => {
    setDati(salvato);
    setFiscali(fiscaliSalvati);
    setToccati(new Set());
    setTentato(false);
    setEsito(null);
  };

  const salva = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setTentato(true);
    const errAgenzia = puoModificareProfilo ? errori : {};
    const chiavi = Object.keys(errAgenzia) as (keyof ErroriProfilo)[];
    const chiaviFis = Object.keys(erroriFiscali) as (keyof DatiFiscali)[];
    if (chiavi.length > 0 || (puoVedereFiscali && chiaviFis.length > 0)) {
      const primo = chiavi[0] ?? chiaviFis[0];
      const schedaErrore: Scheda = chiavi[0] ? (CAMPI_SCHEDA[chiavi[0]] ?? 'contatti') : 'generale';
      // Il campo da correggere può stare in un'altra scheda: si mostra subito e ci si va subito.
      // Con un'attesa il cursore si spostava mentre si stava già scrivendo in un altro campo.
      flushSync(() => {
        setEsito({ tipo: 'errore', testo: 'Correggi i campi evidenziati prima di salvare.' });
        setScheda(schedaErrore);
      });
      document.getElementById(chiavi[0] ? `campo-${primo}` : `fiscale-${primo}`)?.focus();
      return;
    }
    setSalvataggio(true);
    setEsito(null);
    if (puoModificareProfilo && profiloModificato(dati, salvato)) {
      const { data, error } = await supabase
        .from('agenzie')
        .update(payloadProfilo(dati))
        .eq('id', agenzia.id)
        .select(COLONNE_AGENZIA_PROPRIA.join(','))
        .single();
      if (error || !data) {
        setSalvataggio(false);
        console.error('Errore salvataggio profilo:', error);
        setEsito({ tipo: 'errore', testo: messaggioErrore(error) });
        return;
      }
      const d = daAgenzia(data as unknown as Agenzia);
      setSalvato(d);
      setDati(d);
    }
    if (puoVedereFiscali && fiscaliSporchi) {
      const { error } = await supabase
        .from('agenzia_fiscali')
        .upsert({ agenzia_id: agenzia.id, ...payloadFiscali(fiscali), aggiornato_il: new Date().toISOString() }, { onConflict: 'agenzia_id' });
      if (error) {
        setSalvataggio(false);
        console.error('Errore salvataggio dati fiscali:', error);
        setEsito({ tipo: 'errore', testo: error.code === '23514' ? 'Un dato fiscale non è nel formato corretto.' : messaggioErrore(error) });
        return;
      }
      setFiscaliSalvati(fiscali);
    }
    setSalvataggio(false);
    setToccati(new Set());
    setTentato(false);
    const ora = new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
    setEsito({ tipo: 'ok', testo: `Dati aziendali salvati alle ${ora}.` });
    toast('Dati aziendali salvati.');
    onAggiornato();
  };

  const sedeLegale = [dati.indirizzo, dati.comune].filter((x) => x.trim()).join(', ');
  const nomeBanner = fiscali.ragione_sociale.trim() || dati.nome;
  const urlMaps = urlApriMaps(dati.indirizzo, dati.comune, dati.lat, dati.lng);
  const campo = (k: keyof DatiFiscali, etichetta: string, extra?: { tipo?: 'text' | 'email'; aiuto?: string; max?: number; segnaposto?: string }) => (
    <CampoFiscale
      k={k} etichetta={etichetta} valore={fiscali[k]} errore={tentato || fiscali[k] ? erroriFiscali[k] : undefined}
      onCambia={(v) => { setFiscali((f) => ({ ...f, [k]: v })); setEsito(null); }}
      disabled={!puoVedereFiscali || !fiscaliCaricati} {...extra}
    />
  );

  return (
    <div className="mx-auto max-w-3xl pb-28">
      {/* Banner di intestazione: sola lettura */}
      <header className="mb-5 flex flex-wrap items-center gap-4 rounded-xl border border-line bg-card p-4 sm:p-5" data-testid="banner-azienda">
        <div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-lg border border-line bg-paper">
          {immagini.logo_url ? <LogoImpresa src={immagini.logo_url} alt="Logo dell'impresa" className="h-full w-full p-1" /> : <Building2 className="h-7 w-7 text-gray-300" aria-hidden="true" />}
        </div>
        <div className="min-w-[11rem] flex-1">
          <h2 className="truncate font-display text-2xl font-semibold text-ink">{nomeBanner || 'Impresa'}</h2>
          <p className="text-[13px] text-ink-soft">
            {sedeLegale || 'Sede non indicata'}
            {puoVedereFiscali && salvatoFiscale(fiscaliSalvati) ? ` · P.IVA ${fiscaliSalvati.partita_iva}` : ''}
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12.5px] font-semibold ${
            utente?.ruolo === 'agenzia' || ruoloAg !== 'titolare' ? 'bg-green-50 text-green-800' : 'bg-amber-50 text-amber-900'
          }`}
        >
          <BadgeCheck className="h-4 w-4" /> {utente?.ruolo === 'agenzia' || ruoloAg !== 'titolare' ? 'Impresa accreditata' : 'In attesa di verifica'}
        </span>
        <a href={`/agenzia/${agenzia.id}`} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 text-sm font-medium text-bronze-700 hover:underline">
          Scheda pubblica <ExternalLink className="h-4 w-4" />
        </a>
      </header>

      <Completezza percentuale={completezza.percentuale} frase={fraseCompletezza(completezza)} />

      <div className="mb-5 overflow-hidden rounded-xl border border-line bg-card">
        <div ref={sfumaSchede} role="tablist" aria-label="Sezioni dei dati aziendali" className="sfuma-bordi angoli-annidati flex gap-1 overflow-x-auto p-1">
          {SCHEDE.map((t) => (
            <button
              key={t.id}
              role="tab"
              id={`scheda-${t.id}`}
              aria-selected={scheda === t.id}
              aria-controls={`pannello-${t.id}`}
              onClick={() => setScheda(t.id)}
              className={`min-h-[44px] flex-1 whitespace-nowrap rounded-md px-4 text-[13.5px] font-semibold transition-colors ${scheda === t.id ? 'bg-night-800 text-paper' : 'text-ink-soft hover:text-ink'}`}
            >
              {t.etichetta}
            </button>
          ))}
        </div>
      </div>

      {!puoModificareProfilo && (
        <p className="mb-5 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" role="status">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" />
          {puoVedereFiscali
            ? 'Il profilo pubblico lo modifica solo il titolare. Come amministratore puoi aggiornare i dati fiscali e i referenti.'
            : 'Stai consultando i dati in sola lettura: li modifica il titolare o un amministratore dell’impresa.'}
        </p>
      )}

      {esito && (
        <div
          role={esito.tipo === 'errore' ? 'alert' : 'status'}
          className={`mb-5 flex items-start gap-2 rounded-lg border p-3 text-sm ${
            esito.tipo === 'ok' ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {esito.tipo === 'ok' ? <CheckCircle className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />}
          <span>{esito.testo}</span>
        </div>
      )}

      <form id="form-profilo-agenzia" onSubmit={salva} noValidate className="space-y-5">
        {scheda === 'generale' && (
          <div role="tabpanel" id="pannello-generale" aria-labelledby="scheda-generale" className="space-y-5">
            <Sezione titolo="Anagrafica" icona={<Building2 className="h-5 w-5" />}>
              <fieldset disabled={!puoModificareProfilo} className="space-y-4 border-0 p-0">
                <Campo
                  k="nome" etichetta="Nome dell'impresa (mostrato ai cittadini)" obbligatorio valore={dati.nome} errore={erroreDi('nome')}
                  onCambia={imposta} onTocca={tocca} autoComplete="organization" max={LIMITI.nome}
                />
              </fieldset>
              {campo('ragione_sociale', 'Ragione sociale', { aiuto: 'Come risulta in visura camerale. Non è pubblica.' })}
              <div className="grid gap-4 sm:grid-cols-2">
                {campo('legale_rappresentante', 'Legale rappresentante')}
                {campo('referente_aziendale', 'Referente aziendale')}
              </div>
              <fieldset disabled={!puoModificareProfilo} className="space-y-4 border-0 p-0">
                <Campo
                  k="descrizione" etichetta="Descrizione pubblica" valore={dati.descrizione} errore={erroreDi('descrizione')}
                  onCambia={imposta} onTocca={tocca} multilinea max={LIMITI.descrizione}
                  aiuto="Poche righe sobrie: storia dell'impresa, servizi principali, zone in cui opera."
                />
              </fieldset>
            </Sezione>

            <Sezione titolo="Sede legale" icona={<MapPin className="h-5 w-5" />}>
              <fieldset disabled={!puoModificareProfilo} className="border-0 p-0">
                <SedeConMappa dati={dati} salvato={salvato} errori={errori} erroreDi={erroreDi} imposta={imposta} tocca={tocca} />
              </fieldset>
              {urlMaps && (
                <a
                  href={urlMaps}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-line px-4 text-sm font-medium text-ink hover:border-bronze-500"
                >
                  <Navigation className="h-4 w-4" /> Apri in Maps
                </a>
              )}
            </Sezione>

            <Sezione titolo="Dati fiscali" icona={<FileText className="h-5 w-5" />}>
              {puoVedereFiscali ? (
                <>
                  <p className="flex items-start gap-2 rounded-lg bg-paper p-3 text-[12.5px] text-ink-soft">
                    <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Riservati: li vedono solo il titolare, gli amministratori dell’impresa e Vicini. Non compaiono mai sulla scheda pubblica.
                  </p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {campo('partita_iva', 'Partita IVA', { segnaposto: '12345678903' })}
                    {campo('codice_fiscale', 'Codice fiscale')}
                    {/* Codice SDI e PEC servono solo per la fatturazione: il servizio è gratuito durante il pilota,
                        quindi non si chiedono (minimizzazione). I valori già salvati restano intatti. */}
                  </div>
                </>
              ) : (
                <p className="text-sm text-ink-soft">I dati fiscali sono riservati al titolare e agli amministratori dell’impresa.</p>
              )}
            </Sezione>

            <Sezione titolo="Stato del servizio" icona={<ShieldCheck className="h-5 w-5" />}>
              <dl className="grid gap-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-gray-500">Piano</dt>
                  <dd className="mt-1 font-semibold text-ink" data-testid="piano">{ETICHETTA_PIANO[piano] ?? piano}{piano === 'pilota' ? ' · gratuito durante la sperimentazione' : ''}</dd>
                </div>
                <div>
                  <dt className="text-gray-500">Stato accreditamento</dt>
                  <dd className="mt-1">
                    {utente?.ruolo === 'agenzia' || ruoloAg !== 'titolare' ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-green-50 px-3 py-1 font-medium text-green-800">
                        <BadgeCheck className="h-4 w-4" /> Impresa accreditata
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 font-medium text-amber-900">In attesa di verifica</span>
                    )}
                  </dd>
                </div>
              </dl>
              <p className="text-xs text-gray-500">Piano e accreditamento sono gestiti solo da Vicini e non si modificano da qui.</p>
            </Sezione>
          </div>
        )}

        {scheda === 'contatti' && (
          <div role="tabpanel" id="pannello-contatti" aria-labelledby="scheda-contatti" className="space-y-5">
            <fieldset disabled={!puoModificareProfilo} className="space-y-5 border-0 p-0">
              <Sezione titolo="Contatti operativi" icona={<Phone className="h-5 w-5" />}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Campo
                    k="telefono" etichetta="Telefono reperibilità H24" obbligatorio tipo="tel" valore={dati.telefono}
                    errore={erroreDi('telefono')} onCambia={imposta} onTocca={tocca} autoComplete="tel"
                    aiuto="Il numero che i cittadini chiamano dal pulsante «Chiama»." segnaposto="059 123 4567"
                  />
                  <Campo
                    k="telefono_secondario" etichetta="Telefono secondario" tipo="tel" valore={dati.telefono_secondario}
                    errore={erroreDi('telefono_secondario')} onCambia={imposta} onTocca={tocca} segnaposto="333 123 4567"
                  />
                  <Campo
                    k="email" etichetta="Email pubblica" obbligatorio tipo="email" valore={dati.email} errore={erroreDi('email')}
                    onCambia={imposta} onTocca={tocca} autoComplete="email" segnaposto="info@agenzia.it"
                    aiuto="Visibile ai cittadini. Non è l'email con cui accedi."
                  />
                  <Campo
                    k="sito_web" etichetta="Sito web" tipo="url" valore={dati.sito_web} errore={erroreDi('sito_web')}
                    onCambia={imposta} onTocca={tocca} autoComplete="url" segnaposto="www.agenzia.it"
                  />
                </div>
                <Campo
                  k="aree_coperte" etichetta="Comuni serviti" valore={dati.aree_coperte} errore={erroreDi('aree_coperte')}
                  onCambia={imposta} onTocca={tocca} segnaposto="Modena, Nonantola, Ravarino" aiuto="Separati da una virgola."
                />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Campo
                    k="orari_apertura" etichetta="Orari dell'ufficio" valore={dati.orari_apertura} errore={erroreDi('orari_apertura')}
                    onCambia={imposta} onTocca={tocca} segnaposto="Lun-Ven 9-12.30 e 15-19" max={LIMITI.orari}
                  />
                  <Campo
                    k="servizi_offerti" etichetta="Servizi offerti" valore={dati.servizi_offerti} errore={erroreDi('servizi_offerti')}
                    onCambia={imposta} onTocca={tocca} segnaposto="Cremazione, Trasporto salma" aiuto="Separati da una virgola."
                  />
                </div>
              </Sezione>
            </fieldset>

            <Sezione titolo="Logo e immagine della sede" icona={<ImagePlus className="h-5 w-5" />}>
              <div className="grid gap-5 sm:grid-cols-2">
                <CaricaImmagine
                  tipo="logo"
                  etichetta="Logo"
                  aiuto="JPG, PNG o WebP, massimo 2 MB. Meglio quadrato, almeno 200×200 px."
                  agenziaId={agenzia.id}
                  url={immagini.logo_url}
                  disabilitato={!puoModificareProfilo}
                  onCambiato={(url) => {
                    setImmagini((i) => ({ ...i, logo_url: url }));
                    onAggiornato();
                  }}
                />
                <CaricaImmagine
                  tipo="sede"
                  etichetta="Foto della sede (copertina)"
                  aiuto="JPG, PNG o WebP, massimo 5 MB. Formato orizzontale."
                  agenziaId={agenzia.id}
                  url={immagini.foto_sede_url}
                  disabilitato={!puoModificareProfilo}
                  onCambiato={(url) => {
                    setImmagini((i) => ({ ...i, foto_sede_url: url }));
                    onAggiornato();
                  }}
                />
              </div>
              <p className="text-xs text-gray-500">I file si caricano nella cartella della tua impresa: nessun’altra agenzia può scriverci.</p>
            </Sezione>

            <fieldset disabled={!puoModificareProfilo} className="border-0 p-0">
              <Sezione titolo="Scheda pubblica" icona={<Globe className="h-5 w-5" />}>
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    checked={dati.scheda_pubblica}
                    onChange={(e) => imposta('scheda_pubblica', e.target.checked)}
                    className="mt-1 h-5 w-5 rounded border-gray-300 accent-bronze-600"
                  />
                  <span className="text-sm text-gray-700">
                    <strong className="block text-gray-900">Rendi visibile la scheda dell'impresa ai cittadini</strong>
                    Logo, nome, descrizione, telefono H24, sito, sedi con mappa e manifesti pubblicati, all'indirizzo
                    <span className="mx-1 break-all font-mono text-xs">/agenzia/{agenzia.id.slice(0, 8)}…</span>.
                    Dati fiscali, PEC e referenti non sono mai pubblici.
                  </span>
                </label>
              </Sezione>
            </fieldset>
          </div>
        )}

        {scheda === 'servizi' && (
          <div role="tabpanel" id="pannello-servizi" aria-labelledby="scheda-servizi" className="space-y-5">
            <Sezione titolo="Servizi attivi" icona={<Globe className="h-5 w-5" />}>
              {moduli ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <h4 className="text-[12px] font-bold uppercase tracking-wider text-green-800">Attivi</h4>
                    <ul className="mt-2 space-y-1 text-sm text-ink" data-testid="moduli-attivi">
                      {MODULI.filter((m) => moduli[m.chiave]).map((m) => <li key={m.chiave}>✓ {m.nome}</li>)}
                      {MODULI.every((m) => !moduli[m.chiave]) && <li className="italic text-ink-faint">Nessun servizio aggiuntivo attivo.</li>}
                    </ul>
                  </div>
                  <div>
                    <h4 className="text-[12px] font-bold uppercase tracking-wider text-ink-faint">Non attivi</h4>
                    <ul className="mt-2 space-y-1 text-sm text-ink-soft" data-testid="moduli-non-attivi">
                      {MODULI.filter((m) => !moduli[m.chiave]).map((m) => <li key={m.chiave}>– {m.nome}</li>)}
                      {MODULI.every((m) => moduli[m.chiave]) && <li className="italic text-ink-faint">Tutti i servizi sono attivi.</li>}
                    </ul>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-ink-soft">Elenco dei servizi non disponibile.</p>
              )}
              <p className="text-xs text-gray-500">Per attivare un servizio usa la pagina «Altri servizi»: lo configura Vicini.</p>
            </Sezione>

            <Sezione titolo="Referente privacy" icona={<ShieldCheck className="h-5 w-5" />}>
              {puoVedereFiscali ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  {campo('referente_privacy', 'Referente privacy dell’agenzia')}
                  {campo('referente_privacy_email', 'Email del referente privacy', { tipo: 'email' })}
                </div>
              ) : (
                <p className="text-sm text-ink-soft">Il referente privacy lo indica il titolare o un amministratore.</p>
              )}
              <p className="text-xs text-gray-500">Serve a Vicini per le richieste degli interessati (accesso, rettifica, cancellazione) sui manifesti dell’impresa.</p>
            </Sezione>

            <Sezione titolo="Documenti e richieste GDPR" icona={<FileText className="h-5 w-5" />}>
              <ul className="space-y-2 text-sm">
                <li><a className="font-medium text-bronze-700 underline" href="/termini" target="_blank" rel="noopener">Termini d’uso</a></li>
                <li><a className="font-medium text-bronze-700 underline" href="/privacy" target="_blank" rel="noopener">Informativa privacy</a></li>
                <li><a className="font-medium text-bronze-700 underline" href="/dpa" target="_blank" rel="noopener">Accordo sul trattamento dei dati (DPA): leggi e stampa</a></li>
                <li>
                  <a
                    className="font-medium text-bronze-700 underline"
                    href={`mailto:${EMAIL_CONTATTO}?subject=${encodeURIComponent(`Firma DPA: ${dati.nome || salvato.nome}`)}`}
                  >
                    Richiedi la firma del DPA
                  </a>
                </li>
                <li>
                  <a
                    className="font-medium text-bronze-700 underline"
                    href={`mailto:${EMAIL_CONTATTO}?subject=${encodeURIComponent(`Richiesta rimozione dati: ${dati.nome || salvato.nome}`)}&body=${encodeURIComponent('Indico di seguito i dati o i manifesti da rimuovere:\n')}`}
                  >
                    Richiedi la rimozione di dati
                  </a>
                </li>
              </ul>
            </Sezione>

            <Sezione titolo="Account e sicurezza" icona={<KeyRound className="h-5 w-5" />}>
              <dl className="text-sm">
                <dt className="text-gray-500">Email di accesso</dt>
                <dd className="mt-1 break-all font-medium text-gray-900">{utente?.email}</dd>
              </dl>
              <CambioPassword email={utente?.email ?? ''} />
              <div className="flex flex-col gap-3 border-t border-gray-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-gray-600">
                  Assistenza o cancellazione dell'account:{' '}
                  <a className="font-medium text-bronze-700 underline" href={`mailto:${EMAIL_CONTATTO}?subject=${encodeURIComponent(`Account agenzia: ${dati.nome || salvato.nome}`)}`}>
                    scrivi a {EMAIL_CONTATTO}
                  </a>
                  . La cancellazione rimuove la scheda e i manifesti dell'impresa.
                </p>
                <button
                  type="button"
                  onClick={() => void logout().then(() => window.location.assign('/login'))}
                  className="flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-lg border border-gray-300 px-4 text-sm text-gray-700 hover:bg-gray-50"
                >
                  <LogOut className="h-4 w-4" /> Esci
                </button>
              </div>
            </Sezione>
          </div>
        )}

        {/* Barra di salvataggio: sempre raggiungibile col pollice da smartphone. In un portale su <body>
            perché il contenuto della pagina sta sotto il pulsante dell'assistente (z-index della shell). */}
        {(sporco || salvataggio) && createPortal(
        <div
          className={`fixed inset-x-0 bottom-0 z-[60] border-t border-gray-200 bg-white/95 px-4 pt-3 shadow-[0_-4px_16px_rgba(0,0,0,0.06)] backdrop-blur`}
          style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
        >
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-sm font-medium text-amber-800" role="status">
              <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
              Modifiche non salvate
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={annulla}
                disabled={salvataggio}
                className="flex min-h-[44px] items-center gap-1.5 rounded-lg border border-gray-300 px-3 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                <Undo2 className="h-4 w-4" /> Annulla
              </button>
              <button
                type="submit"
                form="form-profilo-agenzia"
                disabled={salvataggio}
                className="flex min-h-[44px] items-center gap-1.5 rounded-lg bg-bronze-600 px-4 text-sm font-semibold text-white hover:bg-bronze-700 disabled:opacity-60"
              >
                {salvataggio ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {salvataggio ? 'Salvataggio…' : 'Salva'}
              </button>
            </div>
          </div>
        </div>,
        document.body,
        )}
      </form>
    </div>
  );
}

const salvatoFiscale = (f: DatiFiscali) => f.partita_iva.trim() !== '';

function CampoFiscale({
  k, etichetta, valore, errore, onCambia, tipo = 'text', aiuto, disabled, segnaposto,
}: {
  k: keyof DatiFiscali;
  etichetta: string;
  valore: string;
  errore?: string;
  onCambia: (v: string) => void;
  tipo?: 'text' | 'email';
  aiuto?: string;
  disabled?: boolean;
  segnaposto?: string;
}) {
  const id = `fiscale-${k}`;
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-gray-800">{etichetta}</label>
      <input
        id={id}
        type={tipo}
        value={valore}
        disabled={disabled}
        placeholder={segnaposto}
        onChange={(e) => onCambia(e.target.value)}
        aria-invalid={errore ? true : undefined}
        aria-describedby={errore || aiuto ? `${id}-aiuto` : undefined}
        className={`w-full rounded-lg border px-3 py-2.5 text-base disabled:bg-gray-50 sm:text-sm focus:outline-none focus:ring-2 ${
          errore ? 'border-red-400 bg-red-50/40 focus:ring-red-300' : 'border-gray-300 focus:border-bronze-500 focus:ring-bronze-200'
        }`}
      />
      <p id={`${id}-aiuto`} className={`mt-1 text-xs ${errore ? 'text-red-700' : 'text-gray-500'}`}>{errore ?? aiuto}</p>
    </div>
  );
}

// ============================================================================
// Pezzi della pagina
// ============================================================================

function Sezione({ titolo, icona, children }: { titolo: string; icona: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-6" aria-label={titolo}>
      <h3 className="flex items-center gap-2 text-lg font-semibold text-gray-900">
        <span className="text-bronze-600">{icona}</span>
        {titolo}
      </h3>
      {children}
    </section>
  );
}

function Completezza({ percentuale, frase }: { percentuale: number; frase: string }) {
  const completa = percentuale === 100;
  return (
    <div className="mb-5 rounded-xl border border-gray-200 bg-white p-4" aria-label="Completezza della scheda">
      <div className="mb-2 flex items-center justify-between gap-3 text-sm">
        <p className={completa ? 'font-medium text-green-800' : 'text-gray-700'}>{frase}</p>
        <span className="shrink-0 font-semibold text-gray-900">{percentuale}%</span>
      </div>
      <div
        className="h-1.5 overflow-hidden rounded-full bg-gray-100"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percentuale}
        aria-label="Scheda completata"
      >
        <div
          className={`h-full rounded-full transition-colors ${completa ? 'bg-green-600' : 'bg-bronze-500'}`}
          style={{ width: `${percentuale}%` }}
        />
      </div>
    </div>
  );
}

function Campo({
  k, etichetta, valore, errore, onCambia, onTocca, tipo = 'text', obbligatorio, multilinea, aiuto, segnaposto,
  autoComplete, max,
}: {
  k: keyof DatiProfilo;
  etichetta: string;
  valore: string;
  errore?: string;
  onCambia: (k: keyof DatiProfilo, v: string) => void;
  onTocca: (k: keyof DatiProfilo) => void;
  tipo?: 'text' | 'tel' | 'email' | 'url';
  obbligatorio?: boolean;
  multilinea?: boolean;
  aiuto?: string;
  segnaposto?: string;
  autoComplete?: string;
  max?: number;
}) {
  const id = `campo-${k}`;
  const idAiuto = `${id}-aiuto`;
  const classi = `w-full rounded-lg border px-3 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 ${
    errore ? 'border-red-400 bg-red-50/40 focus:ring-red-300' : 'border-gray-300 focus:border-bronze-500 focus:ring-bronze-200'
  }`;
  const comuni = {
    id,
    value: valore,
    placeholder: segnaposto,
    autoComplete,
    'aria-invalid': errore ? true : undefined,
    'aria-describedby': errore || aiuto ? idAiuto : undefined,
    'aria-required': obbligatorio || undefined,
    onBlur: () => onTocca(k),
    className: classi,
  };
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-gray-800">
        {etichetta}
        {obbligatorio && <><span className="text-red-700" aria-hidden="true"> *</span><span className="sr-only"> (obbligatorio)</span></>}
      </label>
      {multilinea ? (
        <textarea {...comuni} rows={4} onChange={(e) => onCambia(k, e.target.value)} />
      ) : (
        <input
          {...comuni}
          type={tipo}
          inputMode={tipo === 'tel' ? 'tel' : tipo === 'email' ? 'email' : tipo === 'url' ? 'url' : undefined}
          onChange={(e) => onCambia(k, e.target.value)}
        />
      )}
      <div id={idAiuto} className="mt-1 flex justify-between gap-3 text-xs">
        <span className={errore ? 'text-red-700' : 'text-gray-500'}>{errore ?? aiuto}</span>
        {max && multilinea && (
          <span className={valore.length > max ? 'text-red-700' : 'text-gray-400'}>
            {valore.length}/{max}
          </span>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sede e coordinate per la mappa
// ---------------------------------------------------------------------------

function SedeConMappa({
  dati, salvato, errori, erroreDi, imposta, tocca,
}: {
  dati: DatiProfilo;
  salvato: DatiProfilo;
  errori: ErroriProfilo;
  erroreDi: (k: keyof DatiProfilo) => string | undefined;
  imposta: <K extends keyof DatiProfilo>(k: K, v: DatiProfilo[K]) => void;
  tocca: (k: keyof DatiProfilo) => void;
}) {
  const [cerca, setCerca] = useState(false);
  const [avviso, setAvviso] = useState<string | null>(null);
  // Indirizzo a cui si riferiscono le coordinate attuali.
  const [verificatoPer, setVerificatoPer] = useState(() =>
    salvato.lat !== null ? `${salvato.indirizzo}|${salvato.comune}`.trim() : '',
  );
  const chiave = `${dati.indirizzo}|${dati.comune}`.trim();
  const haCoordinate = dati.lat !== null && dati.lng !== null;
  const indirizzoCambiato = haCoordinate && verificatoPer !== '' && verificatoPer !== chiave;

  const verifica = async () => {
    if (errori.indirizzo) {
      tocca('indirizzo');
      return;
    }
    setCerca(true);
    setAvviso(null);
    try {
      const q = [dati.indirizzo, dati.comune].filter((x) => x.trim()).join(', ');
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=it&accept-language=it&q=${encodeURIComponent(q)}`;
      const r = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!r.ok) throw new Error(String(r.status));
      const righe = (await r.json()) as { lat: string; lon: string }[];
      const primo = righe[0];
      const lat = primo ? Number(Number(primo.lat).toFixed(6)) : NaN;
      const lng = primo ? Number(Number(primo.lon).toFixed(6)) : NaN;
      if (!primo || !coordinateInItalia(lat, lng)) {
        setAvviso("Indirizzo non trovato. Controlla via, numero civico e comune, poi riprova.");
        return;
      }
      imposta('lat', lat);
      imposta('lng', lng);
      setVerificatoPer(chiave);
      setAvviso('Controlla il segnaposto: se non è esatto trascinalo sulla sede, poi salva.');
    } catch {
      setAvviso('Servizio mappe non raggiungibile. Riprova tra poco.');
    } finally {
      setCerca(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <Campo
            k="indirizzo" etichetta="Indirizzo" obbligatorio valore={dati.indirizzo} errore={erroreDi('indirizzo')}
            onCambia={imposta} onTocca={tocca} autoComplete="street-address" segnaposto="Via Emilia Est 100"
          />
        </div>
        <Campo
          k="comune" etichetta="Comune" valore={dati.comune} errore={erroreDi('comune')} onCambia={imposta}
          onTocca={tocca} autoComplete="address-level2" segnaposto="Modena"
        />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void verifica()}
          disabled={cerca}
          className="flex min-h-[44px] items-center gap-2 rounded-lg border border-bronze-500 px-4 text-sm font-medium text-bronze-700 hover:bg-paper disabled:opacity-60"
        >
          {cerca ? <Loader2 className="h-4 w-4 animate-spin" /> : <MapPin className="h-4 w-4" />}
          {haCoordinate ? 'Verifica di nuovo sulla mappa' : 'Verifica sulla mappa'}
        </button>
        {haCoordinate && !indirizzoCambiato && (
          <span className="inline-flex items-center gap-1 text-sm text-green-800">
            <CheckCircle className="h-4 w-4" /> Posizione impostata
          </span>
        )}
        {haCoordinate && (
          <button
            type="button"
            onClick={() => {
              imposta('lat', null);
              imposta('lng', null);
              setVerificatoPer('');
              setAvviso(null);
            }}
            className="text-sm text-gray-600 underline hover:text-gray-900"
          >
            Togli la posizione
          </button>
        )}
      </div>

      {indirizzoCambiato && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900" role="status">
          Hai modificato l'indirizzo: verifica di nuovo la posizione, altrimenti la mappa mostra la sede precedente.
        </p>
      )}
      {avviso && <p className="text-sm text-gray-700" role="status">{avviso}</p>}
      {erroreDi('lat') && <p className="text-sm text-red-700">{erroreDi('lat')}</p>}

      {haCoordinate && (
        <MappaSuRichiesta altezza={220}>
        {() => (
        <Suspense fallback={<div className="h-[220px] animate-pulse rounded-lg bg-gray-100" />}>
          <MappaSede
            lat={dati.lat!}
            lng={dati.lng!}
            etichetta="Posizione della sede sulla mappa"
            onSposta={(lat, lng) => {
              imposta('lat', lat);
              imposta('lng', lng);
              setVerificatoPer(chiave);
            }}
          />
        </Suspense>
        )}
        </MappaSuRichiesta>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Logo e foto della sede: caricamento, sostituzione, rimozione
// ---------------------------------------------------------------------------

/** Verifica che il file sia davvero un'immagine leggibile (non solo l'estensione). */
async function dimensioniImmagine(file: File): Promise<{ w: number; h: number } | null> {
  try {
    if ('createImageBitmap' in window) {
      const bmp = await createImageBitmap(file);
      const d = { w: bmp.width, h: bmp.height };
      bmp.close();
      return d;
    }
  } catch {
    return null;
  }
  return { w: 0, h: 0 };
}

function CaricaImmagine({
  tipo, etichetta, aiuto, agenziaId, url, onCambiato, disabilitato,
}: {
  tipo: TipoImmagine;
  etichetta: string;
  aiuto: string;
  agenziaId: string;
  url: string | null;
  onCambiato: (url: string | null) => void;
  disabilitato?: boolean;
}) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [anteprima, setAnteprima] = useState<string | null>(null);
  const [lavoro, setLavoro] = useState(false);
  const [msg, setMsg] = useState<Esito>(null);

  useEffect(() => () => {
    if (anteprima) URL.revokeObjectURL(anteprima);
  }, [anteprima]);

  const scegli = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMsg(null);
    const err = erroreFileImmagine(file, tipo);
    if (err) {
      setMsg({ tipo: 'errore', testo: err });
      return;
    }
    const dim = await dimensioniImmagine(file);
    if (!dim) {
      setMsg({ tipo: 'errore', testo: 'Il file non è un\'immagine leggibile.' });
      return;
    }
    if (tipo === 'logo' && dim.w > 0 && (dim.w < 100 || dim.h < 100)) {
      setMsg({ tipo: 'errore', testo: 'Il logo è troppo piccolo: serve almeno 100×100 px.' });
      return;
    }
    const locale = URL.createObjectURL(file);
    setAnteprima(locale);
    setLavoro(true);
    // La foto della sede si riduce nel browser (lato lungo 1800 px): il logo resta com'è (può avere la trasparenza).
    let daCaricare: Blob = file;
    let mime = file.type;
    if (tipo === 'sede' && (file.size > 700 * 1024 || Math.max(dim.w, dim.h) > 1800)) {
      try {
        daCaricare = (await comprimiImmagine(file, 1800, 0.85)).blob;
        mime = 'image/jpeg';
      } catch {
        /* se la compressione non riesce si carica l'originale (entro i 5 MB già controllati) */
      }
    }
    const percorso = percorsoImmagine(agenziaId, tipo, mime);
    const bucket = supabase.storage.from(BUCKET[tipo]);
    const { error: errUp } = await bucket.upload(percorso, daCaricare, { contentType: mime, cacheControl: '31536000', upsert: false });
    if (errUp) {
      console.error('Errore caricamento immagine:', errUp);
      setLavoro(false);
      setAnteprima(null);
      setMsg({ tipo: 'errore', testo: 'Caricamento non riuscito. Controlla formato e dimensione e riprova.' });
      return;
    }
    const nuovo = bucket.getPublicUrl(percorso).data.publicUrl;
    const { error: errDb } = await supabase.from('agenzie').update({ [COLONNA[tipo]]: nuovo }).eq('id', agenziaId);
    if (errDb) {
      console.error('Errore salvataggio immagine:', errDb);
      await bucket.remove([percorso]);
      setLavoro(false);
      setAnteprima(null);
      setMsg({ tipo: 'errore', testo: messaggioErrore(errDb) });
      return;
    }
    // Il file precedente non serve più: lo si elimina (solo se è nella cartella dell'agenzia).
    const vecchio = percorsoDaUrl(url, BUCKET[tipo], agenziaId);
    if (vecchio && vecchio !== percorso) void bucket.remove([vecchio]);
    setLavoro(false);
    setMsg({ tipo: 'ok', testo: tipo === 'logo' ? 'Logo aggiornato.' : 'Foto aggiornata.' });
    onCambiato(nuovo);
  };

  const rimuovi = async () => {
    if (!url || !window.confirm(tipo === 'logo' ? 'Rimuovere il logo?' : 'Rimuovere la foto della sede?')) return;
    setLavoro(true);
    setMsg(null);
    const { error } = await supabase.from('agenzie').update({ [COLONNA[tipo]]: null }).eq('id', agenziaId);
    if (error) {
      setLavoro(false);
      setMsg({ tipo: 'errore', testo: messaggioErrore(error) });
      return;
    }
    const vecchio = percorsoDaUrl(url, BUCKET[tipo], agenziaId);
    if (vecchio) void supabase.storage.from(BUCKET[tipo]).remove([vecchio]);
    setAnteprima(null);
    setLavoro(false);
    setMsg({ tipo: 'ok', testo: 'Immagine rimossa.' });
    onCambiato(null);
  };

  const mostra = anteprima ?? url;
  return (
    <div>
      <p className="mb-2 text-sm font-medium text-gray-800">{etichetta}</p>
      <div className="flex items-center gap-4">
        <div
          className={`relative grid shrink-0 place-items-center overflow-hidden rounded-lg border border-gray-200 bg-gray-50 ${
            tipo === 'logo' ? 'h-24 w-24' : 'h-24 w-36'
          }`}
        >
          {mostra ? (
            <img src={mostra} alt={etichetta} className={`h-full w-full ${tipo === 'logo' ? 'object-contain p-1' : 'object-cover'}`} />
          ) : (
            <ImagePlus className="h-7 w-7 text-gray-300" aria-hidden="true" />
          )}
          {lavoro && (
            <span className="absolute inset-0 grid place-items-center bg-white/70">
              <Loader2 className="h-6 w-6 animate-spin text-bronze-600" />
            </span>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <input
            ref={inputRef}
            id={inputId}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(e) => void scegli(e)}
            disabled={lavoro || disabilitato}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={lavoro || disabilitato}
            className="flex min-h-[40px] items-center gap-2 rounded-lg bg-night-800 px-3 text-sm font-medium text-paper hover:bg-night-700 disabled:opacity-60"
          >
            <ImagePlus className="h-4 w-4" /> {url ? 'Sostituisci' : 'Carica'}
          </button>
          {url && (
            <button
              type="button"
              onClick={() => void rimuovi()}
              disabled={lavoro || disabilitato}
              className="flex items-center gap-1.5 text-sm text-gray-600 hover:text-red-700 disabled:opacity-60"
            >
              <Trash2 className="h-4 w-4" /> Rimuovi
            </button>
          )}
        </div>
      </div>
      <p className={`mt-2 text-xs ${msg?.tipo === 'errore' ? 'text-red-700' : msg ? 'text-green-800' : 'text-gray-500'}`} role={msg ? 'status' : undefined}>
        {msg?.testo ?? aiuto}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Cambio password
// ---------------------------------------------------------------------------

function CambioPassword({ email }: { email: string }) {
  const [aperto, setAperto] = useState(false);
  const [attuale, setAttuale] = useState('');
  const [nuova, setNuova] = useState('');
  const [conferma, setConferma] = useState('');
  const [lavoro, setLavoro] = useState(false);
  const [msg, setMsg] = useState<Esito>(null);

  const erroreNuova = nuova && !passwordSicura(nuova)
    ? 'Almeno 8 caratteri, con una maiuscola, una minuscola e un numero.'
    : nuova && nuova === attuale ? 'La nuova password deve essere diversa da quella attuale.' : null;
  const erroreConferma = conferma && conferma !== nuova ? 'Le due password non coincidono.' : null;

  const invia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!attuale || !nuova || erroreNuova || erroreConferma || conferma !== nuova) {
      setMsg({ tipo: 'errore', testo: 'Compila i tre campi correttamente.' });
      return;
    }
    setLavoro(true);
    setMsg(null);
    // Si verifica prima la password attuale: chi trova il telefono sbloccato non può cambiarla.
    const { error: errLogin } = await supabase.auth.signInWithPassword({ email, password: attuale });
    if (errLogin) {
      setLavoro(false);
      setMsg({ tipo: 'errore', testo: 'La password attuale non è corretta.' });
      return;
    }
    const { error } = await supabase.auth.updateUser({ password: nuova });
    setLavoro(false);
    if (error) {
      const m = error.message.toLowerCase();
      setMsg({
        tipo: 'errore',
        testo: m.includes('weak') || m.includes('at least') || m.includes('pwned')
          ? 'Password troppo debole o già comparsa in furti di dati: scegline un\'altra.'
          : 'Cambio password non riuscito. Riprova tra poco.',
      });
      return;
    }
    setAttuale('');
    setNuova('');
    setConferma('');
    setAperto(false);
    setMsg({ tipo: 'ok', testo: 'Password aggiornata. Usala dal prossimo accesso.' });
  };

  const classi = 'w-full rounded-lg border border-gray-300 px-3 py-2.5 text-base sm:text-sm focus:border-bronze-500 focus:outline-none focus:ring-2 focus:ring-bronze-200';
  return (
    <div className="border-t border-gray-100 pt-4">
      {!aperto ? (
        <button
          type="button"
          onClick={() => {
            setAperto(true);
            setMsg(null);
          }}
          className="flex min-h-[44px] items-center gap-2 rounded-lg border border-gray-300 px-4 text-sm text-gray-800 hover:bg-gray-50"
        >
          <KeyRound className="h-4 w-4" /> Cambia password
        </button>
      ) : (
        <form onSubmit={invia} className="grid gap-3 sm:grid-cols-3" noValidate>
          <label className="text-sm">
            <span className="mb-1 block font-medium text-gray-800">Password attuale</span>
            <input type="password" autoComplete="current-password" value={attuale} onChange={(e) => setAttuale(e.target.value)} className={classi} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium text-gray-800">Nuova password</span>
            <input
              type="password" autoComplete="new-password" value={nuova} onChange={(e) => setNuova(e.target.value)}
              aria-invalid={erroreNuova ? true : undefined} className={classi}
            />
            {erroreNuova && <span className="mt-1 block text-xs text-red-700">{erroreNuova}</span>}
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium text-gray-800">Ripeti la nuova password</span>
            <input
              type="password" autoComplete="new-password" value={conferma} onChange={(e) => setConferma(e.target.value)}
              aria-invalid={erroreConferma ? true : undefined} className={classi}
            />
            {erroreConferma && <span className="mt-1 block text-xs text-red-700">{erroreConferma}</span>}
          </label>
          <div className="flex gap-2 sm:col-span-3">
            <button
              type="submit"
              disabled={lavoro}
              className="flex min-h-[44px] items-center gap-2 rounded-lg bg-night-800 px-4 text-sm font-medium text-paper hover:bg-night-700 disabled:opacity-60"
            >
              {lavoro && <Loader2 className="h-4 w-4 animate-spin" />} Aggiorna password
            </button>
            <button
              type="button"
              onClick={() => {
                setAperto(false);
                setAttuale('');
                setNuova('');
                setConferma('');
                setMsg(null);
              }}
              className="min-h-[44px] rounded-lg px-3 text-sm text-gray-600 hover:text-gray-900"
            >
              Annulla
            </button>
          </div>
        </form>
      )}
      {msg && (
        <p role={msg.tipo === 'errore' ? 'alert' : 'status'} className={`mt-2 text-sm ${msg.tipo === 'errore' ? 'text-red-700' : 'text-green-800'}`}>
          {msg.testo}
        </p>
      )}
      <p className="mt-2 flex items-center gap-1.5 text-xs text-gray-500">
        <Mail className="h-3.5 w-3.5" /> Password dimenticata? Scrivi all'assistenza dall'indirizzo qui sotto.
      </p>
    </div>
  );
}
