import { Link, useLocation } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { CalendarClock, ScrollText, Search } from "lucide-react";
import { PageMast } from "./lib";

/**
 * Indirizzo inesistente: prima si tornava in silenzio alla bacheca, e chi aveva un link
 * sbagliato (es. copiato male da WhatsApp) non capiva perché. Qui lo si dice e si offre la ricerca.
 */
export function NonTrovata() {
  const { pathname } = useLocation();
  return (
    <div>
      <Helmet>
        <title>Pagina non trovata · Vicini</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      <PageMast
        kicker="Pagina non trovata"
        title={<>Questo indirizzo <em className="italic text-bronze-300">non esiste</em></>}
        sub="Il link potrebbe essere incompleto o copiato male. Se cercavi un necrologio, puoi cercarlo per nome."
      />
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6" data-testid="pagina-non-trovata">
        <p className="break-all text-[13px] text-ink-faint">Indirizzo richiesto: {pathname}</p>
        <form action="/bacheca" method="get" className="mt-5 flex gap-2" role="search">
          <label htmlFor="cerca-404" className="sr-only">Cerca per nome o cognome</label>
          <input
            id="cerca-404"
            name="q"
            type="search"
            placeholder="Cerca per nome o cognome…"
            className="min-h-[44px] min-w-0 flex-1 rounded-md border border-line bg-white px-3 text-[15px] text-ink focus:border-bronze-500 focus:outline-none"
          />
          <button type="submit" className="inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap gap-2 rounded-md bg-night-800 px-4 text-[14px] font-semibold text-paper">
            <Search size={16} aria-hidden /> Cerca
          </button>
        </form>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link to="/bacheca" className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-line bg-card px-4 text-[14px] font-semibold text-ink hover:border-bronze-500">
            <ScrollText size={16} aria-hidden /> Vai ai necrologi
          </Link>
          <Link to="/oggi" className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-line bg-card px-4 text-[14px] font-semibold text-ink hover:border-bronze-500">
            <CalendarClock size={16} aria-hidden /> Funerali di oggi
          </Link>
        </div>
      </div>
    </div>
  );
}
