import { useEffect } from "react";
import { Helmet } from "react-helmet-async";
import { useLocation } from "react-router-dom";
import { PageMast } from "./lib";
import { EMAIL_CONTATTO as EMAIL, REPERIBILITA } from "./data";

export function Sezione({ titolo, id, children }: { titolo: string; id?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mt-8 scroll-mt-24">
      <h2 className="font-display text-2xl font-semibold text-ink">{titolo}</h2>
      <div className="mt-3 space-y-3 text-[14.5px] leading-relaxed text-ink-soft">{children}</div>
    </section>
  );
}

export function Privacy() {
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);

  return (
    <div>
      <Helmet>
        <title>Privacy e dati personali | Vicini</title>
        <meta name="description" content="Informativa sul trattamento dei dati personali di Vicini: cosa raccogliamo, perché e per quanto tempo." />
        <link rel="canonical" href={`${window.location.origin}/privacy`} />
      </Helmet>
      <PageMast
        kicker="Informativa sul trattamento dei dati"
        title={<>Privacy e <em className="italic text-bronze-300">dati personali</em></>}
        sub="Cosa raccogliamo, perché, per quanto tempo e come puoi chiederne la modifica o la cancellazione. In parole semplici."
      />
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <p className="text-[12.5px] text-ink-faint">Ultimo aggiornamento: 6 dicembre 2026</p>

        <Sezione titolo="Chi tratta i tuoi dati">
          <p>
            Il titolare del trattamento è <strong className="text-ink">Silvio Boahene</strong> (Modena), gestore di Vicini, piattaforma dei servizi funebri per la
            provincia di Modena. Per qualsiasi richiesta sui tuoi dati scrivi a{" "}
            <a href={`mailto:${EMAIL}`} className="font-semibold text-bronze-700 underline">{EMAIL}</a>.
          </p>
        </Sezione>

        <Sezione titolo="Quali dati raccogliamo">
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong className="text-ink">Se navighi senza registrarti:</strong> contiamo in forma anonima alcune azioni (per
              esempio quante volte viene aperta una pagina) senza collegarle a una persona. Quando lasci un pensiero o un omaggio
              salviamo un’impronta cifrata e non reversibile del tuo indirizzo IP: serve solo a limitare gli invii ripetuti e non
              ci permette di risalire all’indirizzo.
            </li>
            <li>
              <strong className="text-ink">Pensieri di cordoglio:</strong> nome, legame con la persona (facoltativo) e testo. Sono
              pubblici sul manifesto solo dopo l’approvazione, a meno che tu scelga «Invia solo alla famiglia»: in quel caso li leggono
              solo l’agenzia e la famiglia. Se indichi un recapito (facoltativo) lo vede solo l’agenzia. Non scrivere dati che non vuoi rendere visibili.
            </li>
            <li>
              <strong className="text-ink">Omaggi virtuali:</strong> tipo di omaggio, nome (facoltativo, non viene mostrato) e
              l’impronta cifrata dell’indirizzo IP.
            </li>
            <li id="avvisi">
              <strong className="text-ink">Avvisi per comune (notifiche):</strong> se li attivi, salviamo l’indirizzo tecnico che il
              tuo browser crea presso il proprio servizio di notifiche (Google, Apple, Mozilla o Microsoft), due chiavi pubbliche per
              cifrare il messaggio e i comuni scelti. Nessun nome, email, telefono o indirizzo IP. Il testo della notifica (nome del
              defunto, giorno e luogo del funerale, già pubblici sul manifesto) passa cifrato da quel servizio fino al tuo
              dispositivo.
            </li>
            <li id="visite">
              <strong className="text-ink">Numero di aperture dei manifesti:</strong> per ogni manifesto contiamo quante volte viene
              aperto al giorno e se si arriva dal link, dal QR del manifesto di carta o da una notifica. Sono solo numeri, mostrati
              all’agenzia che lo ha pubblicato. Per non contare due volte la stessa persona si usa per 30 minuti l’impronta cifrata
              dell’indirizzo IP, cancellata dopo due ore. Nessun cookie e nessun dato che ti identifichi.
            </li>
            <li>
              <strong className="text-ink">Account:</strong> email, nome e password. La password è gestita dal servizio di accesso
              in forma protetta e non è leggibile da noi.
            </li>
            <li>
              <strong className="text-ink">Nucleo e volontà:</strong> anno di nascita, comune, codice nucleo e le volontà che scegli
              di scrivere. Sono visibili solo a te. Possono rivelare convinzioni religiose o altre informazioni delicate: li
              trattiamo solo con il tuo consenso, che puoi ritirare quando vuoi.
            </li>
            <li>
              <strong className="text-ink">Agenzie:</strong> dati dell’attività e dell’account di chi gestisce l’agenzia. Vicini
              approva ogni agenzia prima di attivarla.
            </li>
            <li>
              <strong className="text-ink">Errori tecnici del sito:</strong> se una pagina va in errore registriamo il messaggio
              tecnico, la pagina, il tipo di browser e la versione del sito, senza nome, email o indirizzo IP (le email
              eventualmente presenti nel messaggio vengono mascherate). Serve solo a correggere i problemi.
            </li>
          </ul>
        </Sezione>

        <Sezione titolo="Manifesti: chi è responsabile">
          <p>
            I manifesti, le foto e i dati delle cerimonie sono inseriti dalle agenzie funebri, che li trattano come{" "}
            <strong className="text-ink">titolari autonomi</strong> per il servizio che svolgono per la famiglia. Vicini li
            ospita e li mostra. Per correggere o togliere un manifesto puoi rivolgerti all’agenzia indicata oppure scrivere a
            noi: inoltriamo la richiesta e, se serve, sospendiamo il manifesto. Le agenzie vedono anche i pensieri lasciati sui
            propri manifesti, per moderarli.
          </p>
        </Sezione>

        <Sezione id="cookie" titolo="Cookie e dati salvati sul tuo dispositivo">
          <p>
            Non usiamo cookie di profilazione né pubblicità. Se compili le volontà o il Nucleo <strong className="text-ink">senza
            accedere con un account</strong>, quanto scrivi viene tenuto solo nella memoria del tuo browser (non arriva a noi) e
            resta lì finché non lo cancelli: su un dispositivo condiviso, accedi con un account o svuota i dati del sito.
          </p>
          <p>
            Usiamo solo memoria tecnica del browser, necessaria al funzionamento: la sessione di accesso se entri con un account,
            le volontà e il Nucleo compilati senza account. Non servono il tuo consenso né un banner
            perché non ci sono cookie di profilazione, di statistica di terzi o pubblicitari. Se in futuro ne aggiungessimo, te lo
            chiederemo prima.
          </p>
          <p>
            Per mostrare la mappa il tuo browser contatta OpenFreeMap (mappe basate su OpenStreetMap): questo servizio vede il tuo
            indirizzo IP e il tipo di browser. Le foto caricate dalle agenzie sono ospitate da Supabase. Quando un’agenzia verifica
            l’indirizzo della propria sede, il suo browser invia quell’indirizzo a Nominatim (servizio di ricerca di OpenStreetMap)
            per ricavare le coordinate; non vengono inviati altri dati.
          </p>
        </Sezione>

        <Sezione titolo="L’assistente con intelligenza artificiale">
          <p>
            Per le domande libere l’assistente usa un servizio di terzi (Google Gemini, nella versione gratuita). Prima dell’invio
            togliamo numeri di telefono, email e codici fiscali che compaiono nel testo, ma non puoi essere sicuro che il filtro li
            trovi tutti: <strong className="text-ink">non scrivere nomi, indirizzi o altri dati personali</strong>. Nella versione
            gratuita Google può conservare le domande e usarle per migliorare i propri servizi. Vicini non salva il testo delle
            tue domande: conta soltanto quante richieste arrivano ogni giorno. L’assistente non viene mai chiamato senza il tuo
            consenso.
          </p>
          <p>
            <strong className="text-ink">Per le agenzie:</strong> il pulsante «Migliora forma con AI» dell’editor manifesti invia a
            Google Gemini il testo che l’agenzia ha scritto (citazione, apertura o corpo del manifesto) solo quando l’agenzia lo
            preme, per correggere ortografia e punteggiatura. Non viene inviato nient’altro e non ha alcun effetto sul manifesto
            finché l’agenzia non accetta la correzione. I recapiti della famiglia non vengono mai inviati.
          </p>
        </Sezione>

        <Sezione titolo="Perché li usiamo">
          <ul className="list-disc space-y-2 pl-5">
            <li>Per fornire il servizio che hai chiesto (account, pensieri, omaggi): esecuzione del servizio (art. 6.1.b GDPR).</li>
            <li>
              Per le volontà e il Nucleo, che possono rivelare convinzioni religiose (per esempio il rito scelto) o altre
              informazioni delicate: il tuo <strong className="text-ink">consenso esplicito</strong> (art. 9.2.a GDPR), che dai
              quando le salvi e puoi ritirare in ogni momento cancellandole o scrivendoci.
            </li>
            <li>Per l’assistente con intelligenza artificiale: il tuo consenso, che dai attivandolo.</li>
            <li>Per gli avvisi per comune: il tuo consenso, che dai attivandoli e ritiri con «Disattiva» o togliendo il permesso di notifica.</li>
            <li>Per proteggere il sito da abusi, correggere gli errori tecnici e misurare in forma aggregata come viene usato: interesse legittimo del titolare (art. 6.1.f GDPR).</li>
            <li>Non vendiamo i tuoi dati e non li usiamo per pubblicità.</li>
          </ul>
        </Sezione>

        <Sezione titolo="Per quanto tempo li conserviamo">
          <ul className="list-disc space-y-2 pl-5">
            <li><strong className="text-ink">2 ore:</strong> il registro anti-abuso degli invii di pensieri e omaggi (impronta cifrata dell’IP e orario).</li>
            <li><strong className="text-ink">30 giorni:</strong> l’impronta cifrata dell’IP collegata agli omaggi virtuali. Passati 30 giorni resta solo il conteggio.</li>
            <li><strong className="text-ink">30 giorni:</strong> il registro degli errori tecnici del sito.</li>
            <li><strong className="text-ink">24 ore:</strong> i tentativi di ricerca di un codice nucleo, usati per limitare gli abusi.</li>
            <li><strong className="text-ink">Account, nucleo e volontà:</strong> finché non chiedi la cancellazione.</li>
            <li><strong className="text-ink">Avvisi per comune:</strong> finché non li disattivi; l’iscrizione si cancella da sola quando il servizio di notifiche la dichiara scaduta o dopo 5 consegne fallite di fila non riceve più nulla.</li>
            <li><strong className="text-ink">Manifesti e pensieri:</strong> finché l’agenzia mantiene pubblicato il manifesto; puoi chiedere in qualsiasi momento la rimozione di un tuo pensiero.</li>
            <li>I fornitori tecnici (vedi sotto) possono tenere per un periodo limitato registri tecnici di sicurezza, come l’indirizzo IP.</li>
          </ul>
        </Sezione>

        <Sezione titolo="Chi può vedere i dati">
          <p>
            Usiamo fornitori tecnici che trattano i dati per nostro conto: Supabase (database, accesso e foto, con server
            nell’Unione europea, in Irlanda), Vercel (pubblicazione del sito), OpenFreeMap e Nominatim/OpenStreetMap (mappe e coordinate delle sedi) e, solo se usi l’assistente
            con il tuo consenso, Google. Se attivi gli avvisi, le notifiche passano cifrate dal servizio di notifiche del tuo
            browser (Google, Apple, Mozilla o Microsoft). Le agenzie vedono i dati relativi ai propri manifesti. Non comunichiamo i dati ad altri.
          </p>
          <p>
            Vercel e Google hanno sede negli Stati Uniti e possono trattare dati fuori dall’Unione europea. Questi trasferimenti
            avvengono sulla base del Data Privacy Framework UE-USA o delle clausole contrattuali standard approvate dalla
            Commissione europea.
          </p>
        </Sezione>

        <Sezione titolo="I tuoi diritti">
          <p>
            Puoi chiedere di accedere ai tuoi dati, correggerli, cancellarli, limitarne l’uso, riceverne una copia o opporti al
            trattamento; puoi ritirare un consenso in ogni momento. Scrivi a{" "}
            <a href={`mailto:${EMAIL}`} className="font-semibold text-bronze-700 underline">{EMAIL}</a>: rispondiamo di norma entro
            30 giorni. Se ritieni che i tuoi diritti non siano rispettati puoi rivolgerti al Garante per la protezione dei dati
            personali (garanteprivacy.it).
          </p>
        </Sezione>

        <section id="contatti" className="mt-8">
          <h2 className="font-display text-2xl font-semibold text-ink">Contatti</h2>
          <div className="mt-3 space-y-3 text-[14.5px] leading-relaxed text-ink-soft">
            <p>
              Per richieste sui dati, segnalazioni o la rimozione di un contenuto scrivi a{" "}
              <a href={`mailto:${EMAIL}`} className="font-semibold text-bronze-700 underline">{EMAIL}</a>.
              Reperibilità telefonica: <a href={`tel:${REPERIBILITA.replace(/\s/g, "")}`} className="font-semibold text-bronze-700 underline">{REPERIBILITA}</a>.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
