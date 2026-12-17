import { Helmet } from "react-helmet-async";
import { useState } from 'react';
import { useAuth } from '../lib/auth';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { User, Building2, Mail, Lock, AlertCircle, Loader2 } from 'lucide-react';
import { LOGO_SCURO, ViciniLogoPeople } from './icone';
import { validaEmail, validaFormRegistrazione, validaFormLogin } from '../lib/validazione';

type TipoUtente = 'privato' | 'agenzia';

export function LoginUnificato() {
  // /login?agenzia=1[&email=...]: link che Vicini manda all'impresa dopo averla sentita
  // (sezione admin «Accreditamenti»): apre la registrazione agenzia con l'email già scritta.
  // Dalla home il pulsante «Richiedi l'accreditamento» porta invece al modulo /accreditamento.
  const [params] = useSearchParams();
  const richiestaAgenzia = params.get('agenzia') === '1';
  // Le agenzie non si iscrivono da sole: prima lasciano i contatti in /accreditamento.
  // La registrazione agenzia si apre solo dal link che Vicini manda dopo il contatto
  // (/login?agenzia=1&email=..., sezione admin «Accreditamenti»).
  const invitoAgenzia = richiestaAgenzia && (params.get('email') ?? '').trim() !== '';
  const [tipoUtente, setTipoUtente] = useState<TipoUtente>(richiestaAgenzia ? 'agenzia' : 'privato');
  const [email, setEmail] = useState(() => (params.get('email') ?? '').slice(0, 254));
  const [password, setPassword] = useState('');
  const [nome, setNome] = useState('');
  const [registrazioneScelta, setIsRegistrazione] = useState(invitoAgenzia);
  const registrazioneAmmessa = tipoUtente === 'privato' || invitoAgenzia;
  const isRegistrazione = registrazioneScelta && registrazioneAmmessa;
  const [errore, setErrore] = useState('');
  const [infoRichiestaAgenzia, setInfoRichiestaAgenzia] = useState(false);
  const [caricamento, setCaricamento] = useState(false);
  
  const { login, signup } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrore('');
    setInfoRichiestaAgenzia(false);
    setCaricamento(true);

    try {
      if (isRegistrazione) {
        // Validazione avanzata per registrazione
        const validazione = validaFormRegistrazione({
          nome,
          email,
          password,
          confermaPassword: password, // Per ora non abbiamo campo conferma
        });
        
        if (!validazione.valido) {
          setErrore(Object.values(validazione.errori).join('. '));
          setCaricamento(false);
          return;
        }
        
        const result = await signup(email, password, tipoUtente, nome);
        if (result.error) {
          setErrore(result.error);
        } else if (tipoUtente === 'agenzia') {
          // Le agenzie del territorio vengono abilitate solo dopo verifica manuale:
          // l'account nasce come "privato" e non si entra nell'area agenzia da soli.
          setInfoRichiestaAgenzia(true);
          setIsRegistrazione(false);
          setPassword('');
        } else {
          navigate('/area-privata');
        }
      } else {
        // Validazione avanzata per login
        const validazione = validaFormLogin({ email, password });
        
        if (!validazione.valido) {
          setErrore(Object.values(validazione.errori).join('. '));
          setCaricamento(false);
          return;
        }
        
        const result = await login(email, password);
        if (result.error) {
          setErrore(result.error);
        } else {
          navigate(tipoUtente === 'agenzia' ? '/area-riservata?agenzia=1' : '/area-privata');
        }
      }
    } catch (err) {
      setErrore('Si è verificato un errore. Riprova.');
    } finally {
      setCaricamento(false);
    }
  };

  return (
    <div className="min-h-screen bg-paper flex items-center justify-center p-4">
      <Helmet>
        <title>Accedi | Vicini</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      <div className="max-w-md w-full">
        {/* Header con logo */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-[#0F1B2D] mb-4">
            <ViciniLogoPeople className="h-9 w-9" {...LOGO_SCURO} />
          </div>
          <h1 className="font-display text-4xl font-bold text-[#0F1B2D] mb-2">Vicini</h1>
          <p className="text-ink-faint text-sm">Area Riservata · Provincia di Modena</p>
        </div>

        {/* Card Login */}
        <div className="bg-card rounded-xl border border-line shadow-lg p-8">
          {/* Selettore Tipo Utente */}
          <div className="flex gap-2 mb-6">
            <button
              type="button"
              onClick={() => setTipoUtente('privato')}
              className={`flex-1 py-3 px-4 rounded-md font-semibold transition-colors ${
                tipoUtente === 'privato'
                  ? 'bg-night-800 text-bronze-300 border-2 border-bronze-500 shadow-md'
                  : 'bg-paper border border-line text-ink-soft hover:border-bronze-500 hover:text-bronze-600'
              }`}
            >
              <User className="inline-block w-5 h-5 mr-2" />
              Privato
            </button>
            <button
              type="button"
              onClick={() => setTipoUtente('agenzia')}
              className={`flex-1 py-3 px-4 rounded-md font-semibold transition-colors ${
                tipoUtente === 'agenzia'
                  ? 'bg-night-800 text-bronze-300 border-2 border-bronze-500 shadow-md'
                  : 'bg-paper border border-line text-ink-soft hover:border-bronze-500 hover:text-bronze-600'
              }`}
            >
              <Building2 className="inline-block w-5 h-5 mr-2" />
              Agenzia
            </button>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {isRegistrazione && (
              <div>
                <label htmlFor="login-nome" className="block text-xs font-bold uppercase tracking-wider text-ink-faint mb-2">
                  Nome Completo
                </label>
                <input
                  id="login-nome"
                  autoComplete="name"
                  type="text"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  className="w-full px-4 py-3 border border-line bg-paper rounded-md text-ink focus:ring-2 focus:ring-bronze-500 focus:border-bronze-500 transition"
                  placeholder="Mario Rossi"
                  required
                />
              </div>
            )}

            <div>
              <label htmlFor="login-email" className="block text-xs font-bold uppercase tracking-wider text-ink-faint mb-2">
                <Mail className="inline-block w-4 h-4 mr-2 text-bronze-600" />
                Email
              </label>
              <input
                id="login-email"
                autoComplete="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-4 py-3 border border-line bg-paper rounded-md text-ink focus:ring-2 focus:ring-bronze-500 focus:border-bronze-500 transition"
                placeholder="mario.rossi@email.it"
                required
              />
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-bold uppercase tracking-wider text-ink-faint mb-2">
                <Lock className="inline-block w-4 h-4 mr-2 text-bronze-600" />
                Password
              </label>
              <input
                id="login-password"
                autoComplete={isRegistrazione ? "new-password" : "current-password"}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-4 py-3 border border-line bg-paper rounded-md text-ink focus:ring-2 focus:ring-bronze-500 focus:border-bronze-500 transition"
                placeholder="••••••••"
                required
                minLength={8}
              />
            </div>

            {infoRichiestaAgenzia && (
              <div
                role="status"
                className="p-3 bg-amber-50 border border-amber-200 rounded-md text-amber-900 text-sm"
              >
                <strong>Richiesta ricevuta.</strong> Il tuo account agenzia sarà attivato dopo la
                verifica da parte di Vicini. Finché non ti avvisiamo puoi accedere come utente
                privato.
              </div>
            )}

            {errore && (
              <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-md text-red-700 text-sm">
                <AlertCircle className="w-5 h-5 flex-shrink-0" />
                <span>{errore}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={caricamento}
              className="w-full py-3 px-4 bg-bronze-500 text-night-950 rounded-md font-bold hover:bg-bronze-400 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center shadow-md"
            >
              {caricamento ? (
                <>
                  <Loader2 className="animate-spin w-5 h-5 mr-2" />
                  Caricamento...
                </>
              ) : isRegistrazione ? (
                'Registrati'
              ) : (
                'Accedi'
              )}
            </button>
            {isRegistrazione && (
              <p className="text-xs leading-relaxed text-ink-faint">
                Registrandoti accetti i{' '}
                <a href={tipoUtente === 'agenzia' ? '/termini#agenzie' : '/termini'} target="_blank" rel="noopener" className="underline">
                  {tipoUtente === 'agenzia' ? 'termini d’uso e le condizioni per le agenzie' : 'termini d’uso'}
                </a>{' '}
                e dichiari di aver letto l’<a href="/privacy" target="_blank" rel="noopener" className="underline">informativa privacy</a>.
              </p>
            )}
          </form>

          {/* Toggle Login/Registrazione. Per le agenzie senza invito: rimando all'accreditamento. */}
          <div className="mt-6 text-center">
            {!registrazioneAmmessa ? (
              <Link
                to="/accreditamento"
                className="inline-flex min-h-[44px] items-center font-semibold text-bronze-600 hover:text-bronze-700 link-rule"
                data-testid="login-vai-accreditamento"
              >
                Non siete ancora accreditati? Richiedi l&apos;accreditamento
              </Link>
            ) : (
            <button
              onClick={() => {
                setIsRegistrazione(!isRegistrazione);
                setErrore('');
              }}
              className="text-bronze-600 hover:text-bronze-700 font-semibold link-rule"
            >
              {isRegistrazione
                ? 'Hai già un account? Accedi'
                : 'Non hai un account? Registrati'}
            </button>
            )}
          </div>

          {/* Info Tipo Utente */}
          <div className="mt-6 p-4 bg-paper border border-line-soft rounded-md">
            <p className="text-sm text-ink-soft">
              {tipoUtente === 'privato' ? (
                <>
                  <strong className="text-ink">Utente Privato:</strong> Accedi per gestire le tue volontà funebri e il tuo nucleo familiare.
                  <button
                    type="button"
                    onClick={() => setTipoUtente('agenzia')}
                    className="mt-2 block font-semibold text-bronze-700 link-rule"
                  >
                    Sei un&apos;impresa funebre? Scopri l&apos;area agenzie
                  </button>
                </>
              ) : (
                <>
                  <strong className="text-ink">Agenzia Funebre:</strong>{' '}
                  {invitoAgenzia
                    ? 'Crea l’accesso con il link che ti abbiamo mandato. Lo attiviamo appena ti registri.'
                    : 'Accedi per gestire i manifesti e la moderazione dei pensieri. L’accesso si crea solo dopo l’accreditamento.'}
                </>
              )}
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="text-center mt-6 text-ink-faint text-xs">
          <p>Necrologi · Provincia di Modena</p>
        </div>
      </div>
    </div>
  );
}
