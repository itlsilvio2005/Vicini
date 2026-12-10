import { useEffect, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "./lib/auth";
import { CheckCircle2, Loader2, LogIn, Mail, ShieldCheck } from "lucide-react";
import { Field, PageMast, inputCls } from "./lib";
import { COMUNI, EMAIL_CONTATTO } from "./data";
import { CampoTrappola, bersaglioBot } from "./components/CampoTrappola";
import { supabase, isSupabaseConfigured } from "./lib/supabase";
import { validaEmail, validaTelefono, ERRORE_EMAIL, ERRORE_TELEFONO } from "./lib/validazione";

const LIMITE_MESSAGGIO = 1500;

/** Messaggi del database che si possono mostrare così come sono. */
const MESSAGGI_SERVER = /Indica|valido|troppo lung|troppi link|informativa|Hai già inviato|non riusciamo/;

/**
 * Richiesta di accreditamento di un'impresa funebre (Blocco 20).
 * Nessun account: l'impresa lascia i contatti e Vicini la ricontatta di persona.
 * Le richieste finiscono in /admin/accreditamenti.
 */
export function Accreditamento() {
  const [params] = useSearchParams();
  const { utente } = useAuth();
  // Arrivo dall'area agenzia con un account non ancora accreditato (o in attesa di approvazione).
  const daAreaAgenzia = params.get("da") === "area-agenzia";
  const [nomeAgenzia, setNomeAgenzia] = useState("");
  const [referente, setReferente] = useState("");
  const [email, setEmail] = useState(() => (daAreaAgenzia ? utente?.email ?? "" : ""));
  useEffect(() => {
    if (daAreaAgenzia && utente?.email) setEmail((e) => e || utente.email);
  }, [daAreaAgenzia, utente?.email]);
  const [telefono, setTelefono] = useState("");
  const [comune, setComune] = useState("");
  const [messaggio, setMessaggio] = useState("");
  const [informativa, setInformativa] = useState(false);
  const [err, setErr] = useState<Record<string, string>>({});
  const [erroreInvio, setErroreInvio] = useState("");
  const [invio, setInvio] = useState(false);
  const [inviata, setInviata] = useState<string | null>(null);

  const invia = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErroreInvio("");
    const trappola = bersaglioBot(e.currentTarget) ? "1" : null;
    const errs: Record<string, string> = {};
    if (nomeAgenzia.trim().length < 2) errs.nomeAgenzia = "Indica il nome dell’impresa.";
    if (referente.trim().length < 2) errs.referente = "Indica il nome della persona da contattare.";
    if (!validaEmail(email)) errs.email = ERRORE_EMAIL;
    if (telefono.trim() && !validaTelefono(telefono)) errs.telefono = ERRORE_TELEFONO;
    if (messaggio.length > LIMITE_MESSAGGIO) errs.messaggio = `Massimo ${LIMITE_MESSAGGIO} caratteri.`;
    if (!informativa) errs.informativa = "Conferma di aver letto l’informativa privacy.";
    setErr(errs);
    if (Object.keys(errs).length > 0) return;

    if (!isSupabaseConfigured()) {
      setErroreInvio(`Il modulo non è disponibile in questo momento. Scrivici a ${EMAIL_CONTATTO}.`);
      return;
    }
    setInvio(true);
    const { error } = await supabase.rpc("invia_richiesta_accreditamento", {
      p_nome_agenzia: nomeAgenzia.trim(),
      p_referente: referente.trim(),
      p_email: email.trim(),
      p_telefono: telefono.trim() || null,
      p_comune: comune.trim() || null,
      p_messaggio: messaggio.trim() || null,
      p_informativa: informativa,
      p_trappola: trappola,
    });
    setInvio(false);
    if (error) {
      const m = String(error.message || "");
      setErroreInvio(MESSAGGI_SERVER.test(m) ? m : `Invio non riuscito. Riprova tra poco o scrivici a ${EMAIL_CONTATTO}.`);
      return;
    }
    setInviata(email.trim());
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div>
      <Helmet>
        <title>Richiedi l’accreditamento dell’agenzia | Vicini</title>
        <meta
          name="description"
          content="Sei un’impresa di onoranze funebri della provincia di Modena? Lascia i tuoi contatti: ti ricontattiamo per attivare l’area agenzia di Vicini."
        />
        <link rel="canonical" href={`${window.location.origin}/accreditamento`} />
      </Helmet>
      <PageMast
        kicker="Per le imprese di onoranze funebri"
        title={<>Richiedi <em className="italic text-bronze-300">l’accreditamento</em></>}
        sub="Lascia i tuoi contatti: ti richiamiamo noi per conoscerci, verificare l’impresa e attivare l’area agenzia. Non serve creare un account adesso."
      />
      <div className="mx-auto grid max-w-5xl gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[1fr_300px]">
        {daAreaAgenzia && !inviata && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-[13.5px] leading-relaxed text-amber-900 lg:col-span-2" role="status" data-testid="avviso-non-accreditato">
            <strong>Il tuo account non è ancora abilitato come agenzia.</strong> Se non ci hai ancora contattato, lascia qui i
            tuoi dati e ti richiamiamo. Se ti sei registrato con il link che ti abbiamo mandato, l’account è in attesa della
            nostra verifica: non serve rifare la richiesta. Se un’impresa ti ha invitato come collaboratore, accedi con l’email
            usata per l’invito.
          </div>
        )}
        {inviata ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-6 sm:p-8" role="status" data-testid="accreditamento-inviato">
            <CheckCircle2 className="h-8 w-8 text-emerald-700" aria-hidden="true" />
            <h2 className="mt-3 font-display text-2xl font-semibold text-ink">Richiesta ricevuta</h2>
            <p className="mt-2 text-[14.5px] leading-relaxed text-ink-soft">
              Grazie. Ti ricontattiamo di persona all’indirizzo <strong className="text-ink">{inviata}</strong>
              {telefono.trim() ? " o al numero che hai indicato" : ""}. Se hai bisogno di aggiungere qualcosa scrivi a{" "}
              <a href={`mailto:${EMAIL_CONTATTO}`} className="font-semibold text-bronze-700 underline">
                {EMAIL_CONTATTO}
              </a>
              .
            </p>
            <Link to="/bacheca" className="mt-5 inline-flex min-h-[44px] items-center font-semibold text-bronze-700 link-rule">
              Torna alla bacheca
            </Link>
          </div>
        ) : (
          <form onSubmit={invia} className="relative space-y-5 rounded-xl border border-line bg-card p-5 sm:p-7" noValidate>
            <CampoTrappola />
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Nome dell’impresa" required error={err.nomeAgenzia}>
                <input
                  value={nomeAgenzia}
                  onChange={(e) => setNomeAgenzia(e.target.value)}
                  maxLength={150}
                  autoComplete="organization"
                  className={inputCls(!!err.nomeAgenzia)}
                  placeholder="Onoranze funebri…"
                />
              </Field>
              <Field label="Persona da contattare" required error={err.referente}>
                <input
                  value={referente}
                  onChange={(e) => setReferente(e.target.value)}
                  maxLength={120}
                  autoComplete="name"
                  className={inputCls(!!err.referente)}
                  placeholder="Nome e cognome"
                />
              </Field>
              <Field label="Email" required error={err.email}>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  maxLength={254}
                  autoComplete="email"
                  inputMode="email"
                  className={inputCls(!!err.email)}
                  placeholder="nome@impresa.it"
                />
              </Field>
              <Field label="Telefono" hint="facoltativo" error={err.telefono}>
                <input
                  type="tel"
                  value={telefono}
                  onChange={(e) => setTelefono(e.target.value)}
                  maxLength={30}
                  autoComplete="tel"
                  inputMode="tel"
                  className={inputCls(!!err.telefono)}
                  placeholder="059 123456"
                />
              </Field>
              <Field label="Comune della sede" hint="facoltativo">
                <input
                  value={comune}
                  onChange={(e) => setComune(e.target.value)}
                  maxLength={80}
                  list="accreditamento-comuni"
                  autoComplete="address-level2"
                  className={inputCls(false)}
                  placeholder="Modena"
                />
                <datalist id="accreditamento-comuni">
                  {COMUNI.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </Field>
            </div>
            <Field label="Messaggio" hint={`facoltativo · ${messaggio.length}/${LIMITE_MESSAGGIO}`} error={err.messaggio}>
              <textarea
                value={messaggio}
                onChange={(e) => setMessaggio(e.target.value)}
                rows={4}
                maxLength={LIMITE_MESSAGGIO}
                className={inputCls(!!err.messaggio)}
                placeholder="Orari in cui preferisci essere richiamato, numero di sedi, domande…"
              />
            </Field>
            <div>
              <label className="flex items-start gap-3 text-[13.5px] leading-relaxed text-ink-soft">
                <input
                  type="checkbox"
                  checked={informativa}
                  onChange={(e) => setInformativa(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-bronze-600"
                />
                <span>
                  Ho letto l’
                  <a href="/privacy#accreditamento" target="_blank" rel="noopener" className="font-semibold text-bronze-700 underline">
                    informativa privacy
                  </a>
                  . I dati servono solo per ricontattarmi su questa richiesta e sono conservati al massimo 24 mesi.
                </span>
              </label>
              {err.informativa && <span className="mt-1 block text-xs font-medium text-[#9a3b2e]">{err.informativa}</span>}
            </div>
            {erroreInvio && (
              <p className="rounded-md border border-red-200 bg-red-50 p-3 text-[13.5px] text-red-700" role="alert">
                {erroreInvio}
              </p>
            )}
            <button
              type="submit"
              disabled={invio}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md bg-bronze-500 px-5 font-bold text-night-950 shadow-md transition hover:bg-bronze-400 disabled:opacity-60 sm:w-auto"
            >
              {invio && <Loader2 className="h-5 w-5 animate-spin" />}
              {invio ? "Invio in corso…" : "Invia la richiesta"}
            </button>
          </form>
        )}

        <aside className="space-y-4 text-[13.5px] leading-relaxed text-ink-soft">
          <div className="rounded-xl border border-line bg-card p-5">
            <h2 className="font-display text-lg font-semibold text-ink">Come funziona</h2>
            <ol className="mt-3 list-decimal space-y-2 pl-5">
              <li>Lasci i contatti con questo modulo.</li>
              <li>Ti chiamiamo o ti scriviamo per conoscerci e verificare l’impresa.</li>
              <li>Ti mandiamo il link per creare l’accesso all’area agenzia e lo attiviamo.</li>
            </ol>
            <p className="mt-3 flex items-center gap-2 text-[12.5px] text-ink-faint">
              <ShieldCheck size={14} aria-hidden="true" /> Programma pilota gratuito.
            </p>
          </div>
          <div className="rounded-xl border border-line bg-card p-5">
            <h2 className="font-display text-lg font-semibold text-ink">Preferisci scriverci?</h2>
            <a href={`mailto:${EMAIL_CONTATTO}`} className="mt-2 flex items-center gap-2 font-semibold text-bronze-700 underline">
              <Mail size={14} aria-hidden="true" /> {EMAIL_CONTATTO}
            </a>
            <p className="mt-3 flex items-center gap-2">
              <LogIn size={14} aria-hidden="true" /> Sei già accreditato?{" "}
              <Link to="/login" className="font-semibold text-bronze-700 underline">
                Accedi
              </Link>
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
