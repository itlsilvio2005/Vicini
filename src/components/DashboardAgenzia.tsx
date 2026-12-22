import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import {
  BarChart3, Building2, CalendarHeart, ExternalLink, FilePlus2, FileText, Flower2, HeartHandshake, Home, Images,
  LayoutDashboard, LifeBuoy, Loader2, MapPin, MessageCircle, Newspaper, QrCode, ScrollText, Sparkles, DoorOpen, Users,
} from 'lucide-react';
import { IconaScansione } from './icone';
import { useAuth } from '../lib/auth';
import { supabase, type Agenzia, type Manifesto } from '../lib/supabase';
import { BachecaManifestiAgenzia, FormManifesto } from './BachecaManifestiAgenzia';
import { ProfiloAgenzia } from './ProfiloAgenzia';
import { ModerazionePensieri } from './ModerazionePensieri';
import { COLONNE_AGENZIA_PROPRIA, emailValida, formattaTelefono, telefonoValido } from '../lib/profiloAgenzia';
import { ShellGestionale, type GruppoMenu } from './gestionale/ShellGestionale';
import type { RisultatoRicerca } from './gestionale/RicercaRapida';
import { GeneratoreQr, type ManifestoPerQr } from './gestionale/GeneratoreQr';
import { SediAgenzia } from './agenzia/SediAgenzia';
import { UtentiAgenzia } from './agenzia/UtentiAgenzia';
import { HomeAgenzia } from './agenzia/HomeAgenzia';
import { MODULI_SPENTI, PaginaModulo, ServiziAgenzia, leggiModuli, type Moduli } from './agenzia/ServiziAgenzia';
import { AssistenzaAgenzia, NoteRilascio } from './agenzia/SupportoAgenzia';
import { ReportAgenzia } from './agenzia/ReportAgenzia';
import { AnniversariAgenzia } from './agenzia/AnniversariAgenzia';
import type { DatiEditor } from '../lib/editorManifesto';

/** Sezioni dell'area agenzia (/dashboard-agenzia/:sezione). Una sezione sconosciuta porta alla Dashboard, mai a un 404. */
export const SEZIONI_AGENZIA = [
  'dashboard', 'manifesti', 'anniversari', 'report', 'cordogli', 'foto-cordogli',
  'whatsapp', 'stanze', 'fiori', 'servizi', 'dati-aziendali', 'sedi', 'utenti', 'assistenza', 'novita',
] as const;
export type SezioneAgenzia = (typeof SEZIONI_AGENZIA)[number];

export function sezioneValida(s: string | undefined): SezioneAgenzia {
  return (SEZIONI_AGENZIA as readonly string[]).includes(s ?? '') ? (s as SezioneAgenzia) : 'dashboard';
}

interface PensieroBreve {
  pensiero_id: string;
  nome_defunto: string;
  nome: string;
  testo: string;
  approvato: boolean;
  stato?: string | null;
}

export type RuoloImpresa = 'titolare' | 'agency_admin' | 'agency_staff';

export function DashboardAgenzia() {
  const { utente, logout, caricamento: authInCorso } = useAuth();
  const navigate = useNavigate();
  const [agenzia, setAgenzia] = useState<Agenzia | null>(null);
  const [stato, setStato] = useState<string>('attiva');
  const [moduli, setModuli] = useState<Moduli>(MODULI_SPENTI);
  const [piano, setPiano] = useState<string>('pilota');
  const [ruoloAg, setRuoloAg] = useState<RuoloImpresa>('titolare');
  const [estraneo, setEstraneo] = useState(false);
  const [caricamento, setCaricamento] = useState(true);
  const [erroreCarico, setErroreCarico] = useState(false);

  const caricaAgenzia = useCallback(async () => {
    // Blocco 8: user_id non è leggibile dal client, la propria agenzia arriva da mia_agenzia().
    const [a, c] = await Promise.all([
      supabase.rpc('mia_agenzia').maybeSingle(),
      supabase.rpc('mia_configurazione_agenzia'),
    ]);
    // Rete o server in errore non vuol dire "nessuna agenzia": si tiene quello che c'è già a schermo.
    // PGRST202 = funzione di configurazione assente nel database: si va avanti senza moduli.
    const errore = a.error ?? (c.error && c.error.code !== 'PGRST202' ? c.error : null);
    setErroreCarico(!!errore);
    if (errore) {
      console.error('Errore caricamento agenzia:', errore);
      setCaricamento(false);
      return;
    }
    setAgenzia((a.data as Agenzia | null) ?? null);
    // Blocco 14: stato (attiva/sospesa) e moduli. Se la funzione manca, si resta su "attiva" senza moduli.
    const conf =
      c.data && typeof c.data === 'object' && !Array.isArray(c.data)
        ? (c.data as { stato?: string; moduli?: unknown; piano?: string; ruolo_agenzia?: string | null })
        : null;
    setStato(conf?.stato ?? 'attiva');
    setModuli(leggiModuli(conf?.moduli));
    setPiano(conf?.piano ?? 'pilota');
    setRuoloAg(conf?.ruolo_agenzia === 'agency_staff' || conf?.ruolo_agenzia === 'agency_admin' ? conf.ruolo_agenzia : 'titolare');
    // Un account che non è un'agenzia né un collaboratore non ha nulla da fare qui.
    setEstraneo(conf?.stato === 'non_agenzia');
    setCaricamento(false);
  }, []);

  useEffect(() => {
    // Si aspetta che la sessione sia letta: ricaricando la pagina non si finisce al login.
    if (authInCorso) return;
    if (!utente) {
      navigate('/login');
      return;
    }
    void (async () => {
      // Fase 3: i collaboratori invitati entrano con la loro email; l'invito si accetta qui.
      if (utente.ruolo !== 'agenzia') await supabase.rpc('accetta_inviti_agenzia');
      await caricaAgenzia();
    })();
  }, [utente, authInCorso, navigate, caricaAgenzia]);

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  if (caricamento) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-bronze-500" />
      </div>
    );
  }

  if (stato === 'sospesa') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-paper p-4">
        <div className="w-full max-w-md rounded-2xl border border-line bg-card p-8 text-center" role="alert">
          <h1 className="font-display text-2xl font-semibold text-ink">Account sospeso</h1>
          <p className="mt-2 text-[14px] text-ink-soft">
            L'accesso all'area agenzia è sospeso. I manifesti già pubblicati restano consultabili. Per informazioni contatta Vicini.
          </p>
          <button onClick={() => void handleLogout()} className="mt-6 rounded-md border border-line px-5 py-2.5 text-[14px] font-semibold text-ink">
            Esci
          </button>
        </div>
      </div>
    );
  }

  if (erroreCarico && !agenzia) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-paper p-4">
        <div className="w-full max-w-md rounded-2xl border border-line bg-card p-8 text-center" role="alert">
          <h1 className="font-display text-2xl font-semibold text-ink">Area agenzia non raggiungibile</h1>
          <p className="mt-2 text-[14px] text-ink-soft">
            Non riusciamo a caricare i dati della tua agenzia. Controlla la connessione e riprova: non è andato perso nulla.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <button
              onClick={() => {
                setCaricamento(true);
                void caricaAgenzia();
              }}
              className="rounded-md bg-night-800 px-5 py-2.5 text-[14px] font-semibold text-paper"
            >
              Riprova
            </button>
            <button onClick={() => void handleLogout()} className="rounded-md border border-line px-5 py-2.5 text-[14px] font-semibold text-ink">
              Esci
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Account non accreditato (né agenzia approvata né collaboratore): va alla richiesta di accreditamento.
  if ((estraneo || stato === 'rifiutata') && !agenzia) {
    return <Navigate to="/accreditamento?da=area-agenzia" replace />;
  }

  // Primo accesso dopo l'approvazione: profilo dell'agenzia da compilare con dati veri.
  if (!agenzia) {
    return <PrimoProfiloAgenzia email={utente?.email ?? ''} onCreata={setAgenzia} onEsci={handleLogout} />;
  }

  return <AreaAgenzia agenzia={agenzia} moduli={moduli} piano={piano} ruoloAg={ruoloAg} email={utente?.email ?? ''} onAggiornato={caricaAgenzia} onEsci={handleLogout} />;
}

function AreaAgenzia({
  agenzia,
  moduli,
  piano,
  ruoloAg,
  email,
  onAggiornato,
  onEsci,
}: {
  agenzia: Agenzia;
  moduli: Moduli;
  piano: string;
  ruoloAg: RuoloImpresa;
  email: string;
  onAggiornato: () => void;
  onEsci: () => void;
}) {
  const navigate = useNavigate();
  const { sezione: param } = useParams();
  const sezione = sezioneValida(param);
  const [pensieri, setPensieri] = useState<PensieroBreve[]>([]);
  const [profiloSporco, setProfiloSporco] = useState(false);
  const [form, setForm] = useState<{ manifesto: Manifesto | null; ocr: boolean; iniziale?: DatiEditor } | null>(null);
  const [qr, setQr] = useState<ManifestoPerQr[] | null>(null);
  const [versione, setVersione] = useState(0);

  // Pensieri dei propri manifesti (filtro lato DB): badge, campanella, ricerca.
  const caricaPensieri = useCallback(async () => {
    const { data, error } = await supabase.rpc('agenzia_pensieri');
    if (!error && Array.isArray(data)) setPensieri(data as PensieroBreve[]);
  }, []);
  useEffect(() => {
    void caricaPensieri();
  }, [caricaPensieri, sezione, versione]);
  const inAttesa = useMemo(() => pensieri.filter((p) => (p.stato ? p.stato === 'attesa' : !p.approvato)), [pensieri]);

  const vai = useCallback(
    (s: string) => {
      const prossima = sezioneValida(s);
      if (prossima === sezione) return;
      // Profilo modificato e non salvato: si chiede conferma prima di cambiare sezione.
      if (sezione === 'dati-aziendali' && profiloSporco && !window.confirm('Hai modifiche al profilo non salvate. Uscire senza salvarle?')) return;
      setProfiloSporco(false);
      navigate(prossima === 'dashboard' ? '/dashboard-agenzia' : `/dashboard-agenzia/${prossima}`);
    },
    [sezione, profiloSporco, navigate],
  );

  const apriModifica = useCallback(async (id: string) => {
    const { data } = await supabase.from('manifesti').select('*').eq('id', id).maybeSingle();
    if (data) setForm({ manifesto: data as Manifesto, ocr: false });
  }, []);

  const apriQr = useCallback(async () => {
    const { data } = await supabase
      .from('manifesti')
      .select('id, nome_defunto')
      .eq('agenzia_id', agenzia.id)
      .eq('pubblicato', true)
      .order('pubblicato_il', { ascending: false })
      .limit(100);
    setQr((data ?? []) as ManifestoPerQr[]);
  }, [agenzia.id]);

  const gruppi: GruppoMenu[] = [
    { titolo: 'Principale', voci: [{ id: 'dashboard', etichetta: 'Dashboard', icona: <LayoutDashboard size={18} /> }] },
    {
      titolo: 'Manifesti',
      voci: [
        { id: 'manifesti', etichetta: 'Manifesti', icona: <FileText size={18} /> },
        { id: 'anniversari', etichetta: 'Anniversari', icona: <CalendarHeart size={18} /> },
        { id: 'report', etichetta: 'Report', icona: <BarChart3 size={18} /> },
      ],
    },
    {
      titolo: 'Interazioni',
      voci: [
        { id: 'cordogli', etichetta: 'Cordogli', icona: <HeartHandshake size={18} />, badge: inAttesa.length },
        { id: 'foto-cordogli', etichetta: 'Foto cordogli', icona: <Images size={18} />, nota: moduli.foto_cordogli ? undefined : 'da attivare' },
      ],
    },
    {
      titolo: 'Servizi digitali',
      voci: [
        { id: 'whatsapp', etichetta: 'WhatsApp', icona: <MessageCircle size={18} />, nota: moduli.whatsapp ? undefined : 'da attivare' },
        { id: 'stanze', etichetta: 'Stanze', icona: <DoorOpen size={18} />, nota: moduli.stanze ? undefined : 'da attivare' },
        { id: 'fiori', etichetta: 'Fiori', icona: <Flower2 size={18} />, nota: moduli.fiori ? undefined : 'da attivare' },
        { id: 'servizi', etichetta: 'Altri servizi', icona: <Sparkles size={18} /> },
      ],
    },
    {
      titolo: 'Azienda',
      voci: [
        { id: 'dati-aziendali', etichetta: 'Dati aziendali', icona: <Building2 size={18} /> },
        { id: 'sedi', etichetta: 'Sedi', icona: <MapPin size={18} /> },
        { id: 'utenti', etichetta: 'Utenti e operatori', icona: <Users size={18} /> },
      ],
    },
    {
      titolo: 'Supporto',
      voci: [
        { id: 'assistenza', etichetta: 'Assistenza', icona: <LifeBuoy size={18} /> },
        { id: 'novita', etichetta: 'Note di rilascio', icona: <Newspaper size={18} /> },
      ],
    },
  ];

  const comandi: RisultatoRicerca[] = [
    { id: 'nuovo', gruppo: 'Comandi', titolo: 'Nuovo manifesto', icona: <FilePlus2 size={15} />, azione: () => setForm({ manifesto: null, ocr: false }) },
    { id: 'ocr', gruppo: 'Comandi', titolo: 'Crea da epigrafe (OCR)', dettaglio: 'Foto del manifesto, salvato come bozza', icona: <IconaScansione size={15} />, azione: () => setForm({ manifesto: null, ocr: true }) },
    { id: 'qr', gruppo: 'Comandi', titolo: 'Generatore QR code', icona: <QrCode size={15} />, azione: () => void apriQr() },
    ...gruppi.flatMap((g) =>
      g.voci.map((v) => ({ id: `vai-${v.id}`, gruppo: 'Vai a', titolo: v.etichetta, dettaglio: g.titolo, icona: v.icona, azione: () => vai(v.id) })),
    ),
  ];

  const scorciatoie = [
    { tasti: 'n', descrizione: 'Nuovo manifesto', azione: () => setForm({ manifesto: null, ocr: false }) },
    { tasti: 'e', descrizione: 'Nuovo manifesto da epigrafe (OCR)', azione: () => setForm({ manifesto: null, ocr: true }) },
    { tasti: 'q', descrizione: 'Generatore QR code', azione: () => void apriQr() },
    { tasti: 'g d', descrizione: 'Vai alla Dashboard', azione: () => vai('dashboard') },
    { tasti: 'g m', descrizione: 'Vai ai Manifesti', azione: () => vai('manifesti') },
    { tasti: 'g c', descrizione: 'Vai ai Cordogli', azione: () => vai('cordogli') },
    { tasti: 'g a', descrizione: 'Vai agli Anniversari', azione: () => vai('anniversari') },
    { tasti: 'g r', descrizione: 'Vai ai Report', azione: () => vai('report') },
    { tasti: 'g p', descrizione: 'Vai ai Dati aziendali', azione: () => vai('dati-aziendali') },
  ];

  const caricaRicerca = useCallback(async (): Promise<RisultatoRicerca[]> => {
    const { data } = await supabase
      .from('manifesti')
      .select('id, nome_defunto, comune, pubblicato, archiviato_il')
      .eq('agenzia_id', agenzia.id)
      .order('created_at', { ascending: false })
      .limit(300);
    const manifesti: RisultatoRicerca[] = ((data ?? []) as { id: string; nome_defunto: string; comune: string; pubblicato: boolean | null; archiviato_il: string | null }[]).map((m) => ({
      id: m.id,
      gruppo: 'Defunti e manifesti',
      titolo: m.nome_defunto,
      dettaglio: `${m.comune} · ${m.pubblicato ? 'Pubblicato' : m.archiviato_il ? 'Archiviato' : 'Bozza'}`,
      icona: <ScrollText size={15} />,
      azione: () => void apriModifica(m.id),
    }));
    const cordogli: RisultatoRicerca[] = pensieri.slice(0, 200).map((p) => ({
      id: p.pensiero_id,
      gruppo: 'Cordogli',
      titolo: `${p.nome} per ${p.nome_defunto}`,
      dettaglio: `${p.approvato || p.stato === 'respinto' ? '' : 'In attesa · '}${p.testo}`,
      icona: <HeartHandshake size={15} />,
      azione: () => vai('cordogli'),
    }));
    return [...manifesti, ...cordogli];
  }, [agenzia.id, pensieri, apriModifica, vai]);

  const contenuto = () => {
    switch (sezione) {
      case 'dashboard':
        return (
          <HomeAgenzia
            agenzia={agenzia}
            pensieriInAttesa={inAttesa.length}
            onNuovoManifesto={(ocr) => setForm({ manifesto: null, ocr })}
            onModifica={(id) => void apriModifica(id)}
            onApriQr={() => void apriQr()}
            onNaviga={vai}
            versione={versione}
          />
        );
      case 'manifesti':
        return <BachecaManifestiAgenzia key={versione} agenziaId={agenzia.id} />;
      case 'report':
        return <ReportAgenzia />;
      case 'cordogli':
        return <ModerazionePensieri />;
      case 'dati-aziendali':
        return <ProfiloAgenzia agenzia={agenzia} onAggiornato={onAggiornato} onModificheNonSalvate={setProfiloSporco} piano={piano} ruoloAg={ruoloAg} moduli={moduli} />;
      case 'servizi':
        return <ServiziAgenzia moduli={moduli} />;
      case 'assistenza':
        return <AssistenzaAgenzia />;
      case 'novita':
        return <NoteRilascio />;
      case 'anniversari':
        return <AnniversariAgenzia agenziaId={agenzia.id} onCrea={(iniziale) => setForm({ manifesto: null, ocr: false, iniziale })} />;
      case 'foto-cordogli':
        return <PaginaModulo chiave="foto_cordogli" moduli={moduli} />;
      case 'whatsapp':
        return <PaginaModulo chiave="whatsapp" moduli={moduli} />;
      case 'stanze':
        return <PaginaModulo chiave="stanze" moduli={moduli} />;
      case 'fiori':
        return <PaginaModulo chiave="fiori" moduli={moduli} />;
      case 'sedi':
        return <SediAgenzia agenzia={agenzia} puoModificare={ruoloAg !== 'agency_staff'} onNaviga={vai} />;
      case 'utenti':
        return <UtentiAgenzia agenziaId={agenzia.id} puoModificare={ruoloAg !== 'agency_staff'} />;
    }
  };

  return (
    <ShellGestionale
      marchio={{ nome: agenzia.nome, logoUrl: agenzia.logo_url, nota: agenzia.comune ?? undefined }}
      etichettaArea="Area agenzia"
      gruppi={gruppi}
      attiva={sezione}
      onNaviga={vai}
      comandi={comandi}
      caricaRicerca={caricaRicerca}
      segnapostoRicerca="Cerca defunti, manifesti, cordogli, comandi…"
      campanella={{
        titolo: 'Cordogli in attesa',
        vuoto: 'Nessun cordoglio da approvare.',
        avvisi: inAttesa.slice(0, 20).map((p) => ({
          id: p.pensiero_id,
          testo: `${p.nome} per ${p.nome_defunto}`,
          dettaglio: p.testo,
          azione: () => vai('cordogli'),
        })),
      }}
      email={email}
      vociUtente={[
        { etichetta: 'Dati aziendali', icona: <Building2 size={15} />, azione: () => vai('dati-aziendali') },
        { etichetta: 'Pagina pubblica', icona: <ExternalLink size={15} />, azione: () => window.open(`/agenzia/${agenzia.id}`, '_blank', 'noopener') },
        { etichetta: 'Sito pubblico', icona: <Home size={15} />, azione: () => navigate('/bacheca') },
      ]}
      onEsci={onEsci}
      scorciatoie={scorciatoie}
      ricercaPropria={sezione === 'manifesti' || sezione === 'cordogli'}
    >
      {contenuto()}

      {form && (
        <FormManifesto
          agenziaId={agenzia.id}
          manifesto={form.manifesto}
          avviaScansione={form.ocr}
          iniziale={form.iniziale}
          onSalvato={() => {
            setForm(null);
            setVersione((v) => v + 1);
          }}
          onAnnullato={() => setForm(null)}
        />
      )}
      {qr && <GeneratoreQr aperto onChiudi={() => setQr(null)} manifesti={qr} agenziaId={agenzia.id} />}
    </ShellGestionale>
  );
}

function PrimoProfiloAgenzia({
  email,
  onCreata,
  onEsci,
}: {
  email: string;
  onCreata: (a: Agenzia) => void;
  onEsci: () => void;
}) {
  const { utente } = useAuth();
  const [dati, setDati] = useState({ nome: '', indirizzo: '', telefono: '', email });
  const [salvataggio, setSalvataggio] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);

  const campi: { k: keyof typeof dati; etichetta: string; tipo: string; auto: string }[] = [
    { k: 'nome', etichetta: "Nome dell'agenzia", tipo: 'text', auto: 'organization' },
    { k: 'indirizzo', etichetta: 'Indirizzo della sede', tipo: 'text', auto: 'street-address' },
    { k: 'telefono', etichetta: 'Telefono reperibilità H24', tipo: 'tel', auto: 'tel' },
    { k: 'email', etichetta: 'Email pubblica di contatto', tipo: 'email', auto: 'email' },
  ];

  const salva = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!utente) return;
    const pulito = Object.fromEntries(Object.entries(dati).map(([k, v]) => [k, v.trim()])) as typeof dati;
    if (Object.values(pulito).some((v) => v.length < 2)) {
      setErrore('Compila tutti i campi.');
      return;
    }
    if (pulito.indirizzo.length < 5) {
      setErrore("Inserisci l'indirizzo completo della sede (via e numero civico).");
      return;
    }
    if (!telefonoValido(pulito.telefono)) {
      setErrore('Numero di telefono non valido (es. 059 123 4567 o 333 123 4567).');
      return;
    }
    if (!emailValida(pulito.email)) {
      setErrore('Email non valida (es. info@agenzia.it).');
      return;
    }
    pulito.telefono = formattaTelefono(pulito.telefono);
    pulito.email = pulito.email.toLowerCase();
    setSalvataggio(true);
    setErrore(null);
    const { data, error } = await supabase
      .from('agenzie')
      .insert([{ user_id: utente.id, ...pulito, servizi_offerti: [], aree_coperte: [] }])
      .select(COLONNE_AGENZIA_PROPRIA.join(','))
      .single();
    setSalvataggio(false);
    if (error || !data) {
      console.error('Errore creazione agenzia:', error);
      setErrore(
        error?.message?.includes('row-level security')
          ? "L'account non risulta ancora approvato come agenzia. Contatta Vicini."
          : 'Salvataggio non riuscito. Riprova tra poco.',
      );
      return;
    }
    onCreata(data as unknown as Agenzia);
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
      <form onSubmit={salva} className="w-full max-w-md space-y-4 rounded-2xl bg-white p-8 shadow-xl">
        <h2 className="text-2xl font-bold text-gray-900">Completa il profilo dell'agenzia</h2>
        <p className="text-sm text-gray-600">
          Questi dati compaiono sui manifesti che pubblichi. Potrai modificarli in seguito dalla sezione Profilo.
        </p>
        {campi.map((c) => (
          <label key={c.k} className="block">
            <span className="mb-1 block text-sm font-medium text-gray-700">{c.etichetta}</span>
            <input
              type={c.tipo}
              autoComplete={c.auto}
              required
              value={dati[c.k]}
              onChange={(e) => setDati((d) => ({ ...d, [c.k]: e.target.value }))}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:border-bronze-500 focus:outline-none"
            />
          </label>
        ))}
        {errore && <p role="alert" className="text-sm text-red-700">{errore}</p>}
        <div className="flex gap-3 pt-2">
          <button
            type="submit"
            disabled={salvataggio}
            className="flex-1 rounded-lg bg-bronze-600 px-4 py-3 font-medium text-white hover:bg-bronze-700 disabled:opacity-60"
          >
            {salvataggio ? 'Salvataggio…' : 'Salva e continua'}
          </button>
          <button type="button" onClick={onEsci} className="rounded-lg border border-gray-300 px-4 py-3 text-gray-700">
            Esci
          </button>
        </div>
      </form>
    </div>
  );
}
