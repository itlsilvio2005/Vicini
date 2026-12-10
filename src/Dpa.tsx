import { Helmet } from "react-helmet-async";
import { Printer } from "lucide-react";
import { PageMast } from "./lib";
import { EMAIL_CONTATTO as EMAIL, TITOLARE } from "./data";
import { identitaTitolare, vociLegali } from "./lib/titolare";
import { Sezione } from "./Privacy";

/** Versione del testo: cambiarla a ogni modifica sostanziale, così l'agenzia sa quale ha letto. */
export const VERSIONE_DPA = "Bozza 2 · 10 dicembre 2026";

const Mail = ({ oggetto }: { oggetto?: string }) => (
  <a href={`mailto:${EMAIL}${oggetto ? `?subject=${encodeURIComponent(oggetto)}` : ""}`} className="font-semibold text-bronze-700 underline">
    {EMAIL}
  </a>
);

/**
 * Accordo sul trattamento dei dati (art. 28 GDPR) tra l'agenzia e Vicini (Blocco 18).
 * Pagina da leggere e stampare: la firma avviene via email. Il testo è una bozza da far rivedere a un legale.
 */
export function Dpa() {
  return (
    <div>
      <Helmet>
        <title>Accordo sul trattamento dei dati (DPA) | Vicini</title>
        <meta name="description" content="Accordo sul trattamento dei dati personali tra le agenzie funebri e Vicini, ai sensi dell’art. 28 del GDPR." />
        {/* Bozza non ancora validata: non va nei motori di ricerca. */}
        <meta name="robots" content="noindex" />
      </Helmet>
      <PageMast
        kicker="Per le agenzie funebri"
        title={<>Accordo sul <em className="italic text-bronze-300">trattamento dei dati</em></>}
        sub="Come Vicini tratta per conto della tua impresa i dati che inserisci: cosa fa, cosa non fa, chi altro li vede e come li protegge."
      />
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <p className="text-[12.5px] text-ink-faint">{VERSIONE_DPA}</p>
          <button
            onClick={() => window.print()}
            className="flex min-h-[44px] items-center gap-2 rounded-md border border-line bg-card px-4 text-[13.5px] font-semibold text-ink hover:border-bronze-500"
          >
            <Printer size={16} /> Stampa o salva in PDF
          </button>
        </div>
        <p className="hidden text-[12px] text-ink-faint print:block">{VERSIONE_DPA}</p>

        <div className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-[13.5px] text-amber-950" role="note" data-testid="dpa-bozza">
          <strong>Bozza in revisione.</strong> Questo testo descrive come funziona oggi Vicini ma non è ancora stato rivisto da un
          legale e non vale come accordo firmato. Per firmarlo, o per proporre modifiche, scrivi a <Mail oggetto="Firma DPA" />.
        </div>

        <Sezione titolo="1. Le parti e i ruoli">
          <p>
            <strong className="text-ink">Titolare del trattamento</strong> è l’impresa di onoranze funebri (di seguito «Agenzia») che
            usa l’area agenzia di Vicini per il servizio che svolge per le famiglie.
          </p>
          <p>
            <strong className="text-ink">Responsabile del trattamento</strong> è {identitaTitolare(TITOLARE)}{vociLegali(TITOLARE).map((v) => `, ${v}`).join("")}, gestore di Vicini (di seguito
            «Vicini»), per i soli trattamenti descritti in questo accordo, svolti per conto dell’Agenzia e secondo le sue istruzioni.
          </p>
          <p>
            Restano fuori da questo accordo i dati che Vicini tratta come titolare autonomo, descritti nell’
            <a href="/privacy" className="font-semibold text-bronze-700 underline">informativa privacy</a>: gli account degli utenti
            privati, le volontà, il Nucleo e gli avvisi, gli omaggi simbolici, i conteggi anonimi delle visite e i dati di contatto,
            amministrativi e fiscali dell’Agenzia.
          </p>
        </Sezione>

        <Sezione titolo="2. Oggetto e durata">
          <p>
            Vicini conserva, organizza e mostra i dati che l’Agenzia inserisce per pubblicare manifesti e avvisi funebri e per
            gestire la relazione con la famiglia. L’accordo vale per tutto il tempo in cui l’Agenzia usa Vicini e termina con la
            chiusura dell’account.
          </p>
        </Sezione>

        <Sezione titolo="3. Quali dati e di chi">
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong className="text-ink">Persona defunta:</strong> nome, età, date, comune, foto, testo del manifesto, rito ed eventuali
              informazioni sulla cerimonia. Il rito può rivelare convinzioni religiose.
            </li>
            <li>
              <strong className="text-ink">Familiari:</strong> nomi presenti nel testo del manifesto e l’uso del link riservato
              che l’Agenzia consegna alla famiglia per leggere i cordogli. Vicini non raccoglie recapiti della famiglia.
            </li>
            <li>
              <strong className="text-ink">Personale dell’Agenzia:</strong> email dei collaboratori invitati e nome e telefono degli
              operatori indicati sui servizi.
            </li>
            <li>
              <strong className="text-ink">Chi scrive un cordoglio:</strong> nome, legame, testo e l’eventuale recapito, che l’Agenzia
              vede per moderare i cordogli dei propri manifesti. I cordogli sono pubblicati solo dopo l’approvazione dell’Agenzia o
              della famiglia.
            </li>
          </ul>
        </Sezione>

        <Sezione titolo="4. Cosa fa Vicini per l’Agenzia">
          <ul className="list-disc space-y-2 pl-5">
            <li>Conserva i dati e li mostra al pubblico solo quando l’Agenzia pubblica il manifesto.</li>
            <li>Mostra ai soli utenti dell’Agenzia i dati riservati (bozze, operatori, cordogli in attesa o privati).</li>
            <li>Toglie il manifesto dalla bacheca dopo il funerale e lo lascia leggibile dal link per 12 mesi, salvo che l’Agenzia lo tolga prima.</li>
            <li>
              Cancella il manifesto archiviato, le sue foto, i cordogli e i dati riservati collegati 12 mesi dopo l’archiviazione.
              Se l’Agenzia cancella prima un manifesto, le foto vengono tolte dall’archivio entro pochi giorni.
            </li>
            <li>Su richiesta dell’Agenzia, corregge, sospende o cancella un contenuto.</li>
          </ul>
          <p>
            Vicini non usa questi dati per scopi propri, non li vende, non li usa per pubblicità e non li comunica ad altri, salvo
            i fornitori del punto 6 o un obbligo di legge.
          </p>
        </Sezione>

        <Sezione titolo="5. Istruzioni e riservatezza">
          <p>
            Vicini tratta i dati solo secondo le istruzioni dell’Agenzia, che corrispondono all’uso dell’area agenzia e alle richieste
            scritte a <Mail />. Se un’istruzione sembra contraria alla legge, Vicini lo segnala all’Agenzia prima di eseguirla. Chi
            lavora su Vicini è tenuto alla riservatezza.
          </p>
        </Sezione>

        <Sezione titolo="6. Fornitori che trattano i dati (sub-responsabili)">
          <ul className="list-disc space-y-2 pl-5">
            <li><strong className="text-ink">Supabase:</strong> database, accesso e foto, con server nell’Unione europea (Irlanda).</li>
            <li><strong className="text-ink">Vercel:</strong> pubblicazione del sito (Stati Uniti, sulla base del Data Privacy Framework UE-USA o delle clausole contrattuali standard).</li>
            <li>
              <strong className="text-ink">Google (Gemini):</strong> solo quando l’Agenzia preme «Migliora forma con AI», riceve il testo
              scritto in quel campo per correggerne ortografia e punteggiatura. Non riceve recapiti, foto né altri dati. Per gli
              utenti dello Spazio economico europeo Google si impegna a non usare questi testi per addestrare i propri modelli.
            </li>
            <li>
              <strong className="text-ink">Anthropic (Claude):</strong> fornitore alternativo per la stessa funzione, usato solo se
              configurato al posto di Google, con gli stessi limiti (Stati Uniti, clausole contrattuali standard).
            </li>
            <li><strong className="text-ink">Nominatim / OpenStreetMap:</strong> riceve solo l’indirizzo della sede quando l’Agenzia ne verifica la posizione.</li>
          </ul>
          <p>
            Prima di aggiungere o cambiare un fornitore che tratta questi dati, Vicini lo comunica all’Agenzia, che può opporsi
            per motivi legati alla protezione dei dati.
          </p>
        </Sezione>

        <Sezione titolo="7. Sicurezza">
          <ul className="list-disc space-y-2 pl-5">
            <li>Collegamenti cifrati (HTTPS) e password gestite dal servizio di accesso in forma protetta, non leggibili da Vicini.</li>
            <li>Ogni Agenzia vede solo i propri dati: lo controlla il database con regole di accesso per riga, non solo il sito.</li>
            <li>Ruoli distinti nell’Agenzia (titolare, amministratore, operatore) e accesso sospendibile da Vicini.</li>
            <li>Operatori e dati fiscali in tabelle separate, mai leggibili dalle pagine pubbliche.</li>
            <li>Gli errori tecnici del sito vengono registrati senza nomi, email o indirizzi IP.</li>
          </ul>
        </Sezione>

        <Sezione titolo="8. Violazioni dei dati">
          <p>
            Se Vicini scopre una violazione che riguarda i dati dell’Agenzia, la avvisa senza ingiustificato ritardo e comunque
            entro 48 ore, con quello che sa su cosa è successo, quali dati sono coinvolti e cosa è stato fatto per limitarne gli
            effetti, così che l’Agenzia possa valutare la notifica al Garante entro i termini di legge.
          </p>
        </Sezione>

        <Sezione titolo="9. Richieste degli interessati e collaborazione">
          <p>
            Se una persona chiede a Vicini di accedere, correggere o cancellare dati di un manifesto, Vicini inoltra la richiesta
            all’Agenzia e la aiuta a rispondere entro 30 giorni. Se l’Agenzia non risponde, Vicini può sospendere il contenuto dopo
            aver verificato l’identità di chi lo chiede. Per i dati della persona defunta i diritti possono essere esercitati da chi
            ha un interesse proprio, agisce a sua tutela o per ragioni familiari meritevoli (art. 2-terdecies del Codice privacy). Vicini fornisce all’Agenzia le informazioni
            necessarie a dimostrare il rispetto di questo accordo.
          </p>
        </Sezione>

        <Sezione titolo="10. Fine del rapporto">
          <p>
            Alla chiusura dell’account Vicini, a scelta dell’Agenzia, restituisce i dati in un formato leggibile oppure li
            cancella. In mancanza di indicazioni, i dati vengono cancellati 12 mesi dopo la chiusura, salvo che la legge ne
            imponga la conservazione. Le copie tecniche dei fornitori vengono
            eliminate secondo i loro tempi di conservazione.
          </p>
        </Sezione>

        <Sezione titolo="Come firmarlo">
          <p>
            Scrivi a <Mail oggetto="Firma DPA" /> indicando ragione sociale, partita IVA dell’Agenzia e nome del legale rappresentante: ti mandiamo
            il testo definitivo da firmare. Puoi stampare questa pagina per leggerla con calma o farla vedere al tuo consulente.
          </p>
        </Sezione>
      </div>
    </div>
  );
}
