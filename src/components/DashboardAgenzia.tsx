import { useState, useEffect } from 'react';
import { useAuth } from '../lib/auth';
import { useNavigate } from 'react-router-dom';
import { supabase, Agenzia } from '../lib/supabase';
import { LogOut, FileText, User, Archive, BarChart3, Loader2, HeartHandshake } from 'lucide-react';
import { BachecaManifestiAgenzia } from './BachecaManifestiAgenzia';
import { ProfiloAgenzia } from './ProfiloAgenzia';
import { ArchivioAgenzia } from './ArchivioAgenzia';
import { BackofficeAgenzia } from './BackofficeAgenzia';
import { ModerazionePensieri } from './ModerazionePensieri';
import { COLONNE_AGENZIA_PROPRIA, emailValida, formattaTelefono, telefonoValido } from '../lib/profiloAgenzia';

type SezioneDashboard = 'bacheca' | 'pensieri' | 'profilo' | 'archivio' | 'backoffice';

export function DashboardAgenzia() {
  const { utente, logout, caricamento: authInCorso } = useAuth();
  const navigate = useNavigate();
  const [sezioneAttiva, setSezioneAttiva] = useState<SezioneDashboard>('bacheca');
  const [sezioneDemo, setSezioneDemo] = useState<SezioneDashboard>('bacheca');
  const [agenzia, setAgenzia] = useState<Agenzia | null>(null);
  const [caricamento, setCaricamento] = useState(true);

  useEffect(() => {
    // Si aspetta che la sessione sia letta: ricaricando la pagina non si finisce al login.
    if (authInCorso) return;
    if (!utente || utente.ruolo !== 'agenzia') {
      navigate('/login');
      return;
    }
    caricaAgenzia();
  }, [utente, authInCorso, navigate]);

  const caricaAgenzia = async () => {
    if (!utente) return;
    // L'agenzia non viene più creata in automatico con dati segnaposto:
    // se manca, l'agenzia approvata compila il profilo (vedi PrimoProfiloAgenzia).
    // Blocco 8: user_id non è leggibile dal client, la propria agenzia arriva da mia_agenzia().
    const { data, error } = await supabase.rpc('mia_agenzia').maybeSingle();
    if (error) console.error('Errore caricamento agenzia:', error);
    setAgenzia((data as Agenzia | null) ?? null);
    setCaricamento(false);
  };

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  if (caricamento) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="animate-spin w-8 h-8 text-bronze-500" />
      </div>
    );
  }

  // Primo accesso dopo l'approvazione: profilo dell'agenzia da compilare con dati veri.
  if (!agenzia) {
    return <PrimoProfiloAgenzia email={utente?.email ?? ''} onCreata={setAgenzia} onEsci={handleLogout} />;
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header Dashboard */}
      <header className="bg-white shadow-sm border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap justify-between items-center gap-2 py-3 sm:h-16 sm:py-0">
            <div className="flex min-w-0 items-center gap-3">
              {agenzia.logo_url && (
                <img src={agenzia.logo_url} alt="" className="h-9 w-9 shrink-0 rounded-md border border-gray-200 object-contain" />
              )}
              <h1 className="text-xl font-bold text-gray-900 sm:text-2xl">Dashboard Agenzia</h1>
              <span className="truncate rounded-full bg-paper px-3 py-1 text-sm font-medium text-bronze-700">
                {agenzia.nome}
              </span>
            </div>
            <div className="flex items-center gap-2 sm:gap-4">
              <span className="hidden text-sm text-gray-600 sm:inline">{utente?.email}</span>
              <button
                onClick={handleLogout}
                className="flex min-h-[44px] items-center gap-2 px-3 py-2 text-gray-600 hover:text-gray-900 transition-colors"
              >
                <LogOut className="w-5 h-5" />
                Esci
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Content */}
      <DashboardContent agenzia={agenzia} sezioneAttiva={sezioneAttiva} setSezioneAttiva={setSezioneAttiva} onAggiornato={caricaAgenzia} />
    </div>
  );
}

// Componente per il contenuto della dashboard (riutilizzabile)
function DashboardContent({ 
  agenzia, 
  sezioneAttiva, 
  setSezioneAttiva,
  onAggiornato 
}: { 
  agenzia: Agenzia; 
  sezioneAttiva: SezioneDashboard;
  setSezioneAttiva: (s: SezioneDashboard) => void;
  onAggiornato: () => void;
}) {
  const [pensieriInAttesa, setPensieriInAttesa] = useState(0);
  const [profiloSporco, setProfiloSporco] = useState(false);

  // Cambio scheda con il profilo modificato e non salvato: si chiede conferma.
  const vaiA = (s: SezioneDashboard) => {
    if (s === sezioneAttiva) return;
    if (sezioneAttiva === 'profilo' && profiloSporco &&
        !window.confirm('Hai modifiche al profilo non salvate. Uscire senza salvarle?')) return;
    if (sezioneAttiva === 'profilo') setProfiloSporco(false);
    setSezioneAttiva(s);
  };

  // Numero di pensieri in coda di moderazione (solo manifesti di questa agenzia).
  useEffect(() => {
    let annullato = false;
    void supabase.rpc('agenzia_pensieri').then(({ data, error }) => {
      if (annullato || error || !Array.isArray(data)) return;
      setPensieriInAttesa((data as { approvato: boolean }[]).filter((p) => !p.approvato).length);
    });
    return () => {
      annullato = true;
    };
  }, [sezioneAttiva]);
  return (
    <>
      {/* Navigation Tabs */}
      <nav className="bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="nice-scroll -mx-4 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <button
              onClick={() => vaiA('bacheca')}
              className={`flex shrink-0 items-center gap-2 px-4 py-4 font-medium whitespace-nowrap transition-colors border-b-2 sm:px-6 ${
                sezioneAttiva === 'bacheca'
                  ? 'border-bronze-500 text-bronze-600'
                  : 'border-transparent text-gray-600 hover:text-gray-900'
              }`}
            >
              <FileText className="w-5 h-5" />
              Bacheca Manifesti
            </button>
            <button
              onClick={() => vaiA('pensieri')}
              className={`flex shrink-0 items-center gap-2 px-4 py-4 font-medium whitespace-nowrap transition-colors border-b-2 sm:px-6 ${
                sezioneAttiva === 'pensieri'
                  ? 'border-bronze-500 text-bronze-600'
                  : 'border-transparent text-gray-600 hover:text-gray-900'
              }`}
            >
              <HeartHandshake className="w-5 h-5" />
              Pensieri
              {pensieriInAttesa > 0 && (
                <span
                  className="rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-bold text-white"
                  aria-label={`${pensieriInAttesa} pensieri in attesa di verifica`}
                >
                  {pensieriInAttesa}
                </span>
              )}
            </button>
            <button
              onClick={() => vaiA('profilo')}
              className={`flex shrink-0 items-center gap-2 px-4 py-4 font-medium whitespace-nowrap transition-colors border-b-2 sm:px-6 ${
                sezioneAttiva === 'profilo'
                  ? 'border-bronze-500 text-bronze-600'
                  : 'border-transparent text-gray-600 hover:text-gray-900'
              }`}
            >
              <User className="w-5 h-5" />
              Profilo
            </button>
            <button
              onClick={() => vaiA('archivio')}
              className={`flex shrink-0 items-center gap-2 px-4 py-4 font-medium whitespace-nowrap transition-colors border-b-2 sm:px-6 ${
                sezioneAttiva === 'archivio'
                  ? 'border-bronze-500 text-bronze-600'
                  : 'border-transparent text-gray-600 hover:text-gray-900'
              }`}
            >
              <Archive className="w-5 h-5" />
              Archivio
            </button>
            <button
              onClick={() => vaiA('backoffice')}
              className={`flex shrink-0 items-center gap-2 px-4 py-4 font-medium whitespace-nowrap transition-colors border-b-2 sm:px-6 ${
                sezioneAttiva === 'backoffice'
                  ? 'border-bronze-500 text-bronze-600'
                  : 'border-transparent text-gray-600 hover:text-gray-900'
              }`}
            >
              <BarChart3 className="w-5 h-5" />
              Backoffice
            </button>
          </div>
        </div>
      </nav>

      {/* Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {sezioneAttiva === 'bacheca' && (
          <BachecaManifestiAgenzia agenziaId={agenzia.id} />
        )}
        {sezioneAttiva === 'pensieri' && <ModerazionePensieri />}
        {sezioneAttiva === 'profilo' && (
          <ProfiloAgenzia agenzia={agenzia} onAggiornato={onAggiornato} onModificheNonSalvate={setProfiloSporco} />
        )}
        {sezioneAttiva === 'archivio' && (
          <ArchivioAgenzia agenziaId={agenzia.id} />
        )}
        {sezioneAttiva === 'backoffice' && (
          <BackofficeAgenzia agenziaId={agenzia.id} />
        )}
      </main>
    </>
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
            className="flex-1 rounded-lg bg-bronze-500 px-4 py-3 font-medium text-white hover:bg-bronze-600 disabled:opacity-60"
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
