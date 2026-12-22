import { createContext, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import { supabase, isSupabaseConfigured, ProfiloUtente, Ruolo } from './supabase';

// ============================================================================
// TIPI
// ============================================================================

export interface UtenteAutenticato {
  id: string;
  email: string;
  ruolo: Ruolo;
  nome_completo: string | null;
}

interface AuthContextType {
  utente: UtenteAutenticato | null;
  caricamento: boolean;
  login: (email: string, password: string) => Promise<{ error?: string }>;
  signup: (email: string, password: string, ruolo: Ruolo, nome?: string) => Promise<{ error?: string }>;
  logout: () => Promise<void>;
  isSupabaseAttivo: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Le scorciatoie demo (credenziali di prova, sessione finta in localStorage)
// esistono SOLO in sviluppo. Vite sostituisce import.meta.env.DEV con `false`
// nella build di produzione, quindi questo codice non finisce nel bundle.
const DEMO_ABILITATA = import.meta.env.DEV;
/** Messaggi di Supabase Auth (in inglese) tradotti per i visitatori. */
function messaggioAuth(msg: string): string {
  const m = (msg || '').toLowerCase();
  if (m.includes('invalid login credentials')) return 'Email o password non corrette.';
  if (m.includes('email not confirmed')) return "Conferma prima il tuo indirizzo email: ti abbiamo scritto un link.";
  if (m.includes('already registered') || m.includes('already been registered')) return 'Non è stato possibile completare la registrazione. Prova ad accedere o a recuperare la password.';
  if (m.includes('rate limit') || m.includes('too many')) return 'Troppi tentativi. Riprova tra qualche minuto.';
  if (m.includes('password') && (m.includes('weak') || m.includes('at least'))) return 'La password è troppo debole: usa almeno 8 caratteri con lettere e numeri.';
  if (m.includes('network') || m.includes('fetch')) return 'Connessione assente o instabile. Riprova.';
  return 'Operazione non riuscita. Riprova tra poco.';
}

const MSG_NON_CONFIGURATO = 'Servizio non disponibile al momento. Riprova più tardi.';
const MSG_PROFILO = 'Accesso riuscito, ma non riusciamo a caricare il tuo profilo. Riprova tra poco.';

const stessoUtente = (a: UtenteAutenticato | null, b: UtenteAutenticato) =>
  !!a && a.id === b.id && a.email === b.email && a.ruolo === b.ruolo && a.nome_completo === b.nome_completo;

// ============================================================================
// PROVIDER
// ============================================================================

export function AuthProvider({ children }: { children: ReactNode }) {
  const [utente, setUtente] = useState<UtenteAutenticato | null>(null);
  const [caricamento, setCaricamento] = useState(true);
  const supabaseAttivo = isSupabaseConfigured();
  // Utente della sessione attuale: le risposte arrivate dopo un'uscita o un cambio di account si scartano.
  const idSessione = useRef<string | null>(null);
  // Lettura del profilo in corso: chi la chiede nello stesso momento aspetta la stessa risposta.
  const letturaInCorso = useRef<{ id: string; esito: Promise<boolean> } | null>(null);

  useEffect(() => {
    if (!supabaseAttivo) {
      if (DEMO_ABILITATA) {
        // Solo sviluppo: ripristina la sessione mock da localStorage
        const mockSession = localStorage.getItem('vicini_mock_session');
        if (mockSession) {
          try {
            setUtente(JSON.parse(mockSession));
          } catch {
            localStorage.removeItem('vicini_mock_session');
          }
        }
      } else {
        // Produzione: nessuna sessione finta è mai valida; elimina residui
        try { localStorage.removeItem('vicini_mock_session'); } catch { /* ignora */ }
      }
      setCaricamento(false);
      return;
    }

    // Il listener riceve subito la sessione già presente (evento INITIAL_SESSION), poi ogni cambiamento:
    // ingresso, uscita, rinnovo e anche il ritorno sulla scheda del browser.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        const id = session.user.id;
        if (idSessione.current && idSessione.current !== id) {
          setUtente(null);
          setCaricamento(true);
        }
        void caricaProfilo(id);
      } else {
        idSessione.current = null;
        setUtente(null);
        setCaricamento(false);
      }
    });

    return () => subscription.unsubscribe();
  }, [supabaseAttivo]);

  /** Carica il profilo; true se l'utente è pronto. Più richieste insieme per lo stesso utente fanno una sola chiamata. */
  function caricaProfilo(userId: string): Promise<boolean> {
    idSessione.current = userId;
    if (letturaInCorso.current?.id === userId) return letturaInCorso.current.esito;
    const esito = leggiProfilo(userId).finally(() => {
      if (letturaInCorso.current?.esito === esito) letturaInCorso.current = null;
    });
    letturaInCorso.current = { id: userId, esito };
    return esito;
  }

  async function leggiProfilo(userId: string): Promise<boolean> {
    try {
      const { data: profilo, error } = await supabase
        .from('profilo_utenti')
        .select('*')
        .eq('id', userId)
        .single();

      if (idSessione.current !== userId) return false;
      if (error || !profilo) {
        console.error('Errore caricamento profilo:', error);
        return false;
      }

      const nuovo: UtenteAutenticato = {
        id: profilo.id,
        email: profilo.email,
        ruolo: profilo.ruolo,
        nome_completo: profilo.nome_completo,
      };
      // Stesso oggetto se non è cambiato nulla: tornando sulla scheda le pagine non ricaricano
      // i dati sopra a quello che la persona sta scrivendo.
      setUtente((prima) => (stessoUtente(prima, nuovo) ? prima : nuovo));
      return true;
    } catch (err) {
      console.error('Errore caricamento profilo:', err);
      return false;
    } finally {
      if (idSessione.current === userId) setCaricamento(false);
    }
  }

  async function login(email: string, password: string): Promise<{ error?: string }> {
    if (DEMO_ABILITATA) {
      // Solo sviluppo: credenziali di prova
      const credenzialiDemo = {
        'agenzia@vicini.mo': { password: 'test123456', ruolo: 'agenzia' as const, nome: 'Agenzia Demo' },
        'utente@vicini.mo': { password: 'test123456', ruolo: 'privato' as const, nome: 'Utente Demo' },
      };

      if (credenzialiDemo[email as keyof typeof credenzialiDemo]?.password === password) {
        const mockUser: UtenteAutenticato = {
          id: email === 'agenzia@vicini.mo' ? 'eba41f64-3173-4c6a-974c-18069d000dc2' : '9f564219-7250-4077-a50a-ebb2f2353bad',
          email,
          ruolo: credenzialiDemo[email as keyof typeof credenzialiDemo].ruolo,
          nome_completo: credenzialiDemo[email as keyof typeof credenzialiDemo].nome,
        };
        localStorage.setItem('vicini_mock_session', JSON.stringify(mockUser));
        setUtente(mockUser);
        return {};
      }

      if (!supabaseAttivo) {
        // Solo sviluppo, senza Supabase: accesso finto per altre credenziali
        const mockUser: UtenteAutenticato = {
          id: 'mock-user-id',
          email,
          ruolo: email.includes('agenzia') ? 'agenzia' : 'privato',
          nome_completo: 'Utente Demo',
        };
        localStorage.setItem('vicini_mock_session', JSON.stringify(mockUser));
        setUtente(mockUser);
        return {};
      }
    }

    // Produzione senza Supabase configurato: rifiuta, non concedere mai accesso
    if (!supabaseAttivo) return { error: MSG_NON_CONFIGURATO };

    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { error: messaggioAuth(error.message) };
    // Si aspetta il profilo: senza, l'area riservata non vede ancora l'utente e rimanda al login.
    return (await caricaProfilo(data.user.id)) ? {} : { error: MSG_PROFILO };
  }

  async function signup(
    email: string,
    password: string,
    ruolo: Ruolo,
    nome?: string
  ): Promise<{ error?: string }> {
    if (!supabaseAttivo && !DEMO_ABILITATA) return { error: MSG_NON_CONFIGURATO };

    if (!supabaseAttivo) {
      // Solo sviluppo: mock signup per demo
      const mockUser: UtenteAutenticato = {
        id: 'mock-user-id-' + Date.now(),
        email,
        ruolo,
        nome_completo: nome || 'Nuovo Utente',
      };
      localStorage.setItem('vicini_mock_session', JSON.stringify(mockUser));
      setUtente(mockUser);
      return {};
    }

    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { ruolo, nome: (nome || '').trim().slice(0, 120) },
      },
    });

    if (error) return { error: messaggioAuth(error.message) };
    return {};
  }

  async function logout(): Promise<void> {
    if (!supabaseAttivo) {
      localStorage.removeItem('vicini_mock_session');
      setUtente(null);
      return;
    }

    await supabase.auth.signOut();
    setUtente(null);
  }

  return (
    <AuthContext.Provider
      value={{
        utente,
        caricamento,
        login,
        signup,
        logout,
        isSupabaseAttivo: supabaseAttivo,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// ============================================================================
// HOOK
// ============================================================================

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth deve essere usato dentro un AuthProvider');
  }
  return context;
}
