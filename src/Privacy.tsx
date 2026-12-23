import { useEffect } from "react";
import { Helmet } from "react-helmet-async";
import { useLocation } from "react-router-dom";
import { PageMast } from "./lib";
import { TITOLARE } from "./data";
import { identitaTitolare, vociLegali } from "./lib/titolare";

/** Data dell'ultima modifica sostanziale dell'informativa. */
export const AGGIORNAMENTO_PRIVACY = "10 dicembre 2026";

export function Sezione({ titolo, id, children }: { titolo: string; id?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mt-8 scroll-mt-24">
      <h2 className="font-display text-2xl font-semibold text-ink">{titolo}</h2>
      <div className="mt-3 space-y-3 text-[14.5px] leading-relaxed text-ink-soft">{children}</div>
    </section>
  );
}

const Email = () => (
  <a href={`mailto:${TITOLARE.email}`} className="font-semibold text-bronze-700 underline">
    {TITOLARE.email}
  </a>
);

const B = ({ children }: { children: React.ReactNode }) => <strong className="text-ink">{children}</strong>;

export function Privacy() {
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);
  const legali = vociLegali(TITOLARE);

  return (
    <div>
      <Helmet>
        <title>Privacy e dati personali | Vicini</title>
        <meta name="description" content="Informativa sul trattamento dei dati personali di Vicini: chi li tratta, cosa raccogliamo, perché, per quanto tempo e come chiederne la cancellazione." />
        <link rel="canonical" href={`${window.location.origin}/privacy`} />
      </Helmet>
      <PageMast
        kicker="Informativa sul trattamento dei dati"
        title={<>Privacy e <em className="italic text-bronze-300">dati personali</em></>}
        sub="Chi tratta i dati, cosa raccogliamo, perché, per quanto tempo e come puoi chiederne la modifica o la cancellazione. In parole semplici."
      />
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <p className="text-[12.5px] text-ink-faint">Ultimo aggiornamento: {AGGIORNAMENTO_PRIVACY}</p>

        <Sezione titolo="Chi tratta i tuoi dati" id="titolare">
          <p data-testid="privacy-titolare">
            Vicini è gestito da <B>{identitaTitolare(TITOLARE)}</B>
            {legali.length > 0 && <> ({legali.join(", ")})</>}. Vicini è un progetto in fase pilota gratuita: oggi non
            svolge attività commerciale e non emette fatture. Per qualsiasi richiesta sui tuoi dati scrivi a <Email />. Non è
            stato nominato un responsabile della protezione dei dati (DPO), perché non è obbligatorio per un servizio di
            queste dimensioni.
          </p>
          <p>Vicini ha due ruoli diversi, a seconda dei dati:</p>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <B>Titolare del trattamento</B> per i dati di chi usa il sito in prima persona: account dei privati, volontà,
              Nucleo, avvisi per comune, assistente, statistiche e sicurezza, dati di contatto e amministrativi delle agenzie.
            </li>
            <li id="ruolo-agenzie">
              <B>Responsabile del trattamento</B> (art. 28 GDPR) per i dati che le agenzie funebri caricano per conto delle
              famiglie: manifesti, foto, informazioni della cerimonia, pensieri di cordoglio lasciati sui manifesti e pagina
              riservata della famiglia. Per questi dati il titolare è l’agenzia indicata sul manifesto; Vicini li tratta solo
              secondo le sue istruzioni, come descritto nell’
              <a href="/dpa" className="font-semibold text-bronze-700 underline">accordo sul trattamento dei dati (DPA)</a>.
            </li>
          </ul>
        </Sezione>

        <Sezione titolo="Quali dati raccogliamo" id="dati">
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <B>Se navighi senza registrarti:</B> contiamo in forma anonima quante volte vengono aperte le pagine, senza
              collegare il conteggio a una persona e senza cookie. I fornitori che ospitano il sito (Vercel e Supabase)
              ricevono, come ogni server, indirizzo IP e tipo di browser per far funzionare e proteggere il servizio.
            </li>
            <li id="pensieri">
              <B>Pensieri di cordoglio:</B> nome, legame con la persona (facoltativo), testo ed eventualmente un recapito
              (facoltativo) che vede solo l’agenzia. Il pensiero diventa pubblico sul manifesto solo dopo la verifica
              dell’agenzia o della famiglia, a meno che tu scelga «Invia solo alla famiglia». Se l’agenzia corregge il testo
              prima di pubblicarlo, conserviamo anche il testo originale. Per limitare gli invii ripetuti salviamo per poche
              ore un’impronta cifrata e non reversibile del tuo indirizzo IP. Non scrivere dati che non vuoi rendere visibili.
            </li>
            <li>
              <B>Omaggi virtuali:</B> solo il tipo di omaggio e l’impronta cifrata dell’indirizzo IP, anonimizzata dopo 30
              giorni. Non chiediamo il nome.
            </li>
            <li id="avvisi">
              <B>Avvisi per comune (notifiche):</B> se li attivi, salviamo l’indirizzo tecnico che il tuo browser crea presso
              il proprio servizio di notifiche (Google, Apple, Mozilla o Microsoft), due chiavi pubbliche per cifrare il
              messaggio e i comuni scelti. Nessun nome, email, telefono o indirizzo IP.
            </li>
            <li id="visite">
              <B>Numero di aperture dei manifesti:</B> per ogni manifesto contiamo quante volte viene aperto al giorno e se si
              arriva dal link, dal QR del manifesto di carta o da una notifica. Sono solo numeri, mostrati all’agenzia. Per
              non contare due volte la stessa persona si usa per 30 minuti l’impronta cifrata dell’indirizzo IP.
            </li>
            <li>
              <B>Account dei privati:</B> email, nome e password. La password è conservata in forma protetta dal servizio di
              accesso e non è leggibile da noi.
            </li>
            <li>
              <B>Volontà e Nucleo:</B> rito, destinazione, note e agenzia di fiducia; per le persone del Nucleo nome, legame,
              comune e, se lo indichi, anno di nascita. Sono visibili solo a te. Il rito può rivelare convinzioni religiose:
              li trattiamo solo con il tuo consenso esplicito, che puoi ritirare quando vuoi.
            </li>
            <li>
              <B>Agenzie funebri:</B> dati dell’impresa e della sede, email e ruolo delle persone che usano l’area agenzia,
              nome e telefono (facoltativo) degli operatori, dati fiscali facoltativi (ragione sociale, partita IVA, codice
              fiscale, referenti), richieste di assistenza e registro delle azioni dell’amministrazione di Vicini.
            </li>
            <li id="accreditamento">
              <B>Richieste di accreditamento delle imprese funebri:</B> nome dell’impresa, nome della persona da contattare,
              email e, se li indicate, telefono, comune della sede e messaggio. Servono solo per ricontattarvi sulla richiesta e
              li vede solo l’amministrazione di Vicini, con una nota interna sullo stato del contatto. Contro gli invii
              ripetuti usiamo per poche ore l’impronta cifrata dell’indirizzo IP, che non viene salvata con la richiesta.
            </li>
            <li>
              <B>Manifesti (per conto delle agenzie):</B> nome, età, date, comune, foto, testo e rito della persona defunta,
              informazioni sulla cerimonia, operatori assegnati e ringraziamento della famiglia. Non chiediamo né conserviamo
              recapiti della famiglia.
            </li>
            <li>
              <B>Errori tecnici del sito:</B> se una pagina va in errore registriamo il messaggio tecnico, la pagina, il tipo
              di browser e la versione del sito, senza nome, email o indirizzo IP.
            </li>
          </ul>
        </Sezione>

        <Sezione titolo="Perché li usiamo e su quale base" id="basi">
          <ul className="list-disc space-y-2 pl-5">
            <li>Account, pensieri, omaggi e area agenzia: per fornire il servizio che hai chiesto (art. 6.1.b GDPR).</li>
            <li>
              Richieste di accreditamento: per rispondere a una vostra richiesta prima di un eventuale accordo (misure
              precontrattuali, art. 6.1.b GDPR).
            </li>
            <li>
              Volontà e Nucleo: il tuo <B>consenso esplicito</B> (art. 9.2.a GDPR), che dai quando le salvi e ritiri
              cancellandole o eliminando l’account.
            </li>
            <li>Assistente con intelligenza artificiale e avvisi per comune: il tuo consenso, che dai attivandoli e ritiri disattivandoli.</li>
            <li>
              Sicurezza contro gli abusi, correzione degli errori e conteggi anonimi: interesse legittimo a far funzionare il
              sito in modo sicuro (art. 6.1.f GDPR).
            </li>
            <li>Manifesti e pensieri sui manifesti: per conto dell’agenzia, che ne decide finalità e base giuridica.</li>
            <li>Non vendiamo i dati, non li usiamo per pubblicità e non facciamo profilazione.</li>
          </ul>
        </Sezione>

        <Sezione id="cookie" titolo="Cookie e dati salvati sul tuo dispositivo">
          <p>
            Vicini <B>non usa cookie</B>, né di profilazione né di statistica né pubblicitari, e non contiene strumenti di
            tracciamento di terzi. Per questo non serve un banner. Se in futuro ne aggiungessimo, te lo chiederemo prima.
          </p>
          <p>Il sito usa solo memoria tecnica del browser, necessaria al funzionamento:</p>
          <ul className="list-disc space-y-2 pl-5">
            <li>la sessione di accesso, se entri con un account;</li>
            <li>
              le volontà e il Nucleo compilati <B>senza account</B>: restano solo nel tuo browser (non arrivano a noi) finché
              non li cancelli. Su un dispositivo condiviso accedi con un account o svuota i dati del sito;
            </li>
            <li>la scelta di mostrare le mappe, solo per la scheda aperta;</li>
            <li>per le agenzie: bozze dell’editor e preferenze dell’area agenzia.</li>
          </ul>
          <p id="mappe">
            Le mappe vengono da OpenFreeMap (basato su OpenStreetMap), un servizio esterno che riceve il tuo indirizzo IP e il
            tipo di browser. Per questo la mappa <B>si carica solo quando premi «Mostra la mappa»</B>; prima non parte nessuna
            richiesta. Quando un’agenzia verifica l’indirizzo della propria sede, il suo browser invia quell’indirizzo a
            Nominatim (servizio di ricerca di OpenStreetMap) per ricavare le coordinate.
          </p>
        </Sezione>

        <Sezione titolo="L’assistente e le correzioni con intelligenza artificiale" id="ia">
          <p>
            Le domande libere all’assistente partono solo dopo che lo attivi. Il testo viene inviato a un fornitore di
            intelligenza artificiale: <B>Google (Gemini)</B> e, come alternativa tecnica, <B>Anthropic (Claude)</B>. Prima
            dell’invio togliamo numeri di telefono, email e codici fiscali, ma il filtro può non trovarli tutti:{" "}
            <B>non scrivere nomi, indirizzi o altri dati personali</B>. Vicini non salva il testo delle domande: conta solo
            quante richieste arrivano ogni giorno. Per i servizi usati dallo Spazio economico europeo, Google applica anche
            alla quota gratuita le condizioni dei servizi a pagamento: le domande non vengono usate per addestrare i suoi
            modelli. Anthropic non usa per l’addestramento i dati ricevuti tramite le sue API commerciali.
          </p>
          <p>
            <B>Per le agenzie:</B> il pulsante «Migliora forma con AI» dell’editor invia allo stesso fornitore solo il testo
            del campo scelto (citazione, apertura o corpo del manifesto), solo quando l’agenzia lo preme, per correggere
            ortografia e punteggiatura. La correzione non cambia nulla finché l’agenzia non la accetta.
          </p>
        </Sezione>

        <Sezione titolo="Per quanto tempo li conserviamo" id="conservazione">
          <ul className="list-disc space-y-2 pl-5">
            <li><B>Entro 2 ore:</B> l’impronta cifrata dell’IP usata contro gli invii ripetuti (cancellata ogni ora).</li>
            <li><B>30 minuti:</B> l’impronta usata per non contare due volte la stessa visita.</li>
            <li><B>24 ore:</B> i tentativi di ricerca di un codice Nucleo, usati per limitare gli abusi.</li>
            <li><B>30 giorni:</B> il registro degli errori tecnici; l’impronta dell’IP collegata agli omaggi (poi resta solo il conteggio).</li>
            <li><B>90 giorni:</B> le notifiche del Nucleo già lette.</li>
            <li>
              <B>Manifesti, foto, pensieri e relativi recapiti:</B> il manifesto esce dalla bacheca dopo il funerale e resta
              leggibile dal suo link; <B>12 mesi dopo l’archiviazione</B> viene cancellato con foto, pensieri, recapiti dei
              pensieri e pagina della famiglia. Le foto non più usate vengono tolte dall’archivio entro pochi giorni.
            </li>
            <li>
              <B>Account dei privati, volontà e Nucleo:</B> finché non elimini l’account. Se non accedi per <B>24 mesi</B>,
              l’account viene cancellato; 30 giorni prima ti avvisiamo via email e basta un accesso per tenerlo.
            </li>
            <li><B>Avvisi per comune:</B> finché non li disattivi, o finché il servizio di notifiche non li dichiara scaduti.</li>
            <li>
              <B>Agenzie:</B> per tutta la durata del rapporto e per <B>12 mesi</B> dalla sua chiusura. Se in futuro Vicini
              emetterà fatture, i soli dati fiscali saranno conservati per i 10 anni previsti dalla legge.
            </li>
            <li><B>Richieste di assistenza e registro delle azioni dell’amministrazione:</B> 24 mesi.</li>
            <li>
              <B>Richieste di accreditamento:</B> 24 mesi dall’invio, poi cancellate in automatico, o prima se ce lo
              chiedete.
            </li>
            <li>I fornitori tecnici possono tenere per un periodo limitato registri di sicurezza, come l’indirizzo IP.</li>
          </ul>
        </Sezione>

        <Sezione titolo="Chi può vedere i dati" id="fornitori">
          <p>Usiamo questi fornitori, che trattano i dati per nostro conto e solo per il servizio:</p>
          <ul className="list-disc space-y-2 pl-5">
            <li><B>Supabase:</B> database, accesso, foto e funzioni del server, con server nell’Unione europea (Irlanda). Invia anche le email di accesso (conferma dell’indirizzo e recupero della password).</li>
            <li><B>Vercel:</B> pubblicazione del sito (funzioni a Francoforte, rete di distribuzione globale).</li>
            <li><B>OpenFreeMap</B> e <B>Nominatim/OpenStreetMap:</B> mappe (solo dopo il tuo clic) e coordinate delle sedi delle agenzie.</li>
            <li><B>Google</B> e <B>Anthropic:</B> solo per l’assistente e le correzioni con intelligenza artificiale, con il tuo consenso o su richiesta dell’agenzia.</li>
            <li><B>Google Calendar</B> (telefoni Android): solo se tocchi «Aggiungi al calendario»; riceve nome, orario e luogo della cerimonia.</li>
            <li><B>Servizi di notifica del browser</B> (Google, Apple, Mozilla, Microsoft): solo se attivi gli avvisi; il messaggio passa cifrato.</li>
            <li><B>Resend:</B> solo per l’email di avviso prima della cancellazione di un account inattivo.</li>
          </ul>
          <p>
            Le agenzie vedono i dati dei propri manifesti e i pensieri lasciati su di essi. Non comunichiamo i dati ad altri,
            salvo obbligo di legge. Alcuni fornitori hanno sede negli Stati Uniti e possono trattare dati fuori dall’Unione
            europea: i trasferimenti avvengono sulla base del Data Privacy Framework UE-USA o delle clausole contrattuali
            standard approvate dalla Commissione europea.
          </p>
        </Sezione>

        <Sezione titolo="I tuoi diritti e come cancellare i dati" id="diritti">
          <p>
            Puoi chiedere di accedere ai tuoi dati, correggerli, cancellarli, limitarne l’uso, riceverne una copia o opporti
            al trattamento, e ritirare un consenso in ogni momento. Scrivi a <Email />: <B>rispondiamo entro 30 giorni</B>.
          </p>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <B>Account dei privati:</B> nella tua area privata trovi il pulsante <B>«Elimina il mio account»</B>, che
              cancella subito account, volontà, Nucleo, codice personale e avvisi. I pensieri già pubblicati restano senza
              collegamento all’account: per toglierli scrivici.
            </li>
            <li>
              <B>Un tuo pensiero:</B> scrivi a <Email /> indicando il manifesto; lo togliamo o chiediamo all’agenzia di farlo.
            </li>
            <li id="defunti">
              <B>Dati di una persona defunta:</B> secondo l’art. 2-terdecies del Codice privacy (d.lgs. 196/2003) i diritti
              sui dati di una persona deceduta possono essere esercitati da chi ha un interesse proprio, agisce per proteggerla
              o per ragioni familiari meritevoli. La richiesta di correggere o togliere un manifesto si fa all’
              <B>agenzia che lo ha pubblicato</B>, che ne è titolare. In alternativa puoi scrivere a <Email />: dopo aver
              verificato la tua identità e il legame con la persona, sospendiamo il manifesto e informiamo l’agenzia.
            </li>
            <li>
              <B>Agenzie:</B> per chiudere l’account e cancellare i dati, anche di una richiesta di accreditamento, scrivete a{" "}
              <Email />.
            </li>
          </ul>
          <p>
            Se ritieni che i tuoi diritti non siano rispettati puoi rivolgerti al Garante per la protezione dei dati
            personali (garanteprivacy.it).
          </p>
        </Sezione>

        <section id="contatti" className="mt-8">
          <h2 className="font-display text-2xl font-semibold text-ink">Contatti</h2>
          <div className="mt-3 space-y-3 text-[14.5px] leading-relaxed text-ink-soft">
            <p>
              Per richieste sui dati, segnalazioni o la rimozione di un contenuto scrivi a <Email />.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
