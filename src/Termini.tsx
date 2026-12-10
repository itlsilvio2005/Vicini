import { useEffect } from "react";
import { Helmet } from "react-helmet-async";
import { useLocation } from "react-router-dom";
import { PageMast } from "./lib";
import { EMAIL_CONTATTO as EMAIL, TITOLARE } from "./data";
import { identitaTitolare } from "./lib/titolare";
import { Sezione } from "./Privacy";

const Mail = () => (
  <a href={`mailto:${EMAIL}`} className="font-semibold text-bronze-700 underline">{EMAIL}</a>
);

export function Termini() {
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);

  return (
    <div>
      <Helmet>
        <title>Termini d’uso | Vicini</title>
        <meta name="description" content="Condizioni d’uso di Vicini per visitatori, famiglie e agenzie funebri." />
        <link rel="canonical" href={`${window.location.origin}/termini`} />
      </Helmet>
      <PageMast
        kicker="Condizioni d’uso del servizio"
        title={<>Termini <em className="italic text-bronze-300">d’uso</em></>}
        sub="Le regole per usare Vicini: cosa offriamo, chi è responsabile di cosa e come segnalare un problema."
      />
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <p className="text-[12.5px] text-ink-faint">Ultimo aggiornamento: 10 dicembre 2026</p>

        <Sezione titolo="Cos’è Vicini">
          <p>
            Vicini è una piattaforma per la provincia di Modena che raccoglie i manifesti funebri pubblicati dalle agenzie,
            permette di lasciare un pensiero alla famiglia e offre informazioni su luoghi e servizi. Per i visitatori è gratuita.
            Usando il sito accetti queste condizioni. Il trattamento dei dati personali è descritto nell’
            <a href="/privacy" className="font-semibold text-bronze-700 underline">informativa privacy</a>.
          </p>
          <p data-testid="termini-gestore">
            Vicini è gestito da <strong className="text-ink">{identitaTitolare(TITOLARE)}</strong>, come progetto pilota gratuito.
            Contatti: <Mail />.
          </p>
        </Sezione>

        <Sezione titolo="I manifesti">
          <p>
            I manifesti sono scritti e pubblicati dalle agenzie funebri, che ne sono responsabili. Vicini non verifica orari,
            luoghi e dati della cerimonia: in caso di dubbio fa fede l’agenzia indicata sul manifesto. Se trovi un errore o vuoi
            chiedere la rimozione di un manifesto rivolgiti prima all’agenzia, che ne è responsabile. Se l’agenzia non risponde
            puoi scrivere a <Mail />: dopo aver verificato che sei un familiare, sospendiamo il manifesto e avvisiamo l’agenzia.
          </p>
        </Sezione>

        <Sezione titolo="Pensieri di cordoglio">
          <ul className="list-disc space-y-2 pl-5">
            <li>Ogni pensiero viene letto dall’agenzia o dalla famiglia prima di comparire sul manifesto e può non essere pubblicato.</li>
            <li>
              Scrivi con rispetto. Non sono ammessi offese, pubblicità, link, contenuti falsi o dati personali di altre persone
              (numeri di telefono, indirizzi, informazioni sulla salute).
            </li>
            <li>
              Sei responsabile di ciò che scrivi. Inviando un pensiero ne permetti la pubblicazione gratuita sul manifesto finché
              questo resta online. Puoi chiederne la rimozione in qualsiasi momento a <Mail />.
            </li>
            <li>Vicini, l’agenzia e la famiglia possono rimuovere un pensiero in qualsiasi momento.</li>
          </ul>
        </Sezione>

        <Sezione titolo="Omaggi virtuali">
          <p>
            Fiori e candele deposti sul manifesto sono simbolici e gratuiti: nessun fiore viene consegnato. La famiglia vede
            quante persone hanno partecipato.
          </p>
        </Sezione>

        <Sezione titolo="L’assistente">
          <p>
            L’assistente dà informazioni generali e può sbagliare. Non è una consulenza legale, medica o fiscale: per le pratiche
            concrete rivolgiti all’agenzia scelta dalla famiglia o al tuo comune.
          </p>
        </Sezione>

        <Sezione titolo="Volontà e Nucleo">
          <p>
            Le volontà che scrivi su Vicini sono un promemoria per te e per le persone che scegli. Non hanno valore di testamento
            né di disposizione con effetti legali.
          </p>
          <p>
            Gli avvisi del Nucleo si basano su nome, cognome e comune dei manifesti pubblicati su Vicini: compaiono nella tua area
            riservata, non arrivano via email o SMS, possono riguardare un omonimo e non coprono i manifesti pubblicati altrove.
          </p>
        </Sezione>

        <Sezione titolo="Account">
          <p>
            Le credenziali sono personali: non condividerle. Possiamo sospendere un account usato per inviare contenuti offensivi,
            falsi o per aggirare i limiti del sito. Puoi cancellare il tuo account in qualsiasi momento con «Elimina il mio
            account» nella tua area privata. Gli account privati non usati per 24 mesi vengono cancellati, dopo un avviso via
            email 30 giorni prima.
          </p>
        </Sezione>

        <section id="agenzie" className="mt-8 scroll-mt-24">
          <h2 className="font-display text-2xl font-semibold text-ink">Condizioni per le agenzie funebri</h2>
          <div className="mt-3 space-y-3 text-[14.5px] leading-relaxed text-ink-soft">
            <ul className="list-disc space-y-2 pl-5">
              <li>Ogni agenzia viene approvata da Vicini prima di poter pubblicare. Possiamo chiedere documenti che attestino l’attività.</li>
              <li>
                L’agenzia pubblica solo manifesti di funerali che sta curando, con il consenso della famiglia, e garantisce che i
                dati inseriti siano corretti. Per i dati che inserisce per le famiglie (manifesti, foto, informazioni della
                cerimonia, cordogli da moderare, link per la famiglia) l’agenzia è titolare del trattamento e Vicini ne è
                responsabile ai sensi dell’art. 28 GDPR, secondo l’
                <a href="/dpa" className="font-semibold text-bronze-700 underline">accordo sul trattamento dei dati</a>.
              </li>
              <li>
                L’agenzia corregge o ritira subito un manifesto quando la famiglia lo chiede o quando un dato cambia. Le anteprime
                già condivise sui social possono restare in memoria per alcuni minuti.
              </li>
              <li>
                L’agenzia modera i pensieri dei propri manifesti con attenzione e rispetto e non usa i dati di chi li scrive per
                altri scopi.
              </li>
              <li>
                Vicini può sospendere un manifesto o un account in caso di segnalazioni fondate, dati falsi o uso non conforme a
                queste condizioni, avvisando l’agenzia appena possibile.
              </li>
              <li>Il logo e le foto caricate devono essere dell’agenzia o usati con permesso.</li>
            </ul>
          </div>
        </section>

        <Sezione titolo="Responsabilità e disponibilità">
          <p>
            Facciamo il possibile perché il sito sia sempre disponibile e corretto, ma non possiamo garantirlo: possono esserci
            interruzioni per manutenzione o problemi dei fornitori. Vicini non risponde di errori contenuti nei manifesti o nei
            pensieri scritti da altri, salvo i casi previsti dalla legge.
          </p>
        </Sezione>

        <Sezione titolo="Modifiche e legge applicabile">
          <p>
            Possiamo aggiornare queste condizioni: la data in alto indica l’ultima versione. Si applica la legge italiana; per
            i consumatori resta competente il foro del luogo di residenza.
          </p>
        </Sezione>

        <Sezione titolo="Segnalazioni e contatti">
          <p>
            Per segnalare un contenuto, chiedere una rettifica o una rimozione scrivi a <Mail />. Rispondiamo il prima
            possibile; per le rettifiche urgenti di un manifesto contatta direttamente l’agenzia.
          </p>
        </Sezione>
      </div>
    </div>
  );
}
