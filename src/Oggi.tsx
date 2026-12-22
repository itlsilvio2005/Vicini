import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { ArrowRight, CalendarClock, Loader2, MapPin, Navigation, Video } from "lucide-react";
import { COMUNI, urlPubblico, type Manifesto } from "./data";
import { PageMast } from "./lib";
import { ricaricaManifesti, useManifesti } from "./lib/manifesti";
import { aggiungiGiorni, dataInLettere, oggiRoma } from "./lib/dataFunerale";
import { funeraliDelGiorno } from "./lib/funerali";
import { AvvisiComune } from "./components/AvvisiComune";

/**
 * Blocco 9: "Funerali di oggi e domani". Stessi manifesti della bacheca, ordinati
 * per giorno e ora della cerimonia invece che per data di pubblicazione.
 */
export function Oggi() {
  const { tutti, stato } = useManifesti();
  const [params, setParams] = useSearchParams();
  const giornoScelto = params.get("giorno") === "domani" ? "domani" : "oggi";
  const comuneScelto = COMUNI.find((c) => c === params.get("comune")) ?? null;
  const [oggi] = useState(() => oggiRoma());
  const domani = aggiungiGiorni(oggi, 1);
  const giorno = giornoScelto === "domani" ? domani : oggi;

  const delGiorno = useMemo(() => funeraliDelGiorno(tutti, giorno), [tutti, giorno]);
  const conteggi = useMemo(() => {
    const n = new Map<string, number>();
    delGiorno.forEach((m) => n.set(m.comune, (n.get(m.comune) ?? 0) + 1));
    return n;
  }, [delGiorno]);
  const visibili = comuneScelto ? delGiorno.filter((m) => m.comune === comuneScelto) : delGiorno;
  const nOggi = useMemo(() => funeraliDelGiorno(tutti, oggi).length, [tutti, oggi]);
  const nDomani = useMemo(() => funeraliDelGiorno(tutti, domani).length, [tutti, domani]);

  const imposta = (chiave: "giorno" | "comune", valore: string | null) => {
    const nuovi = new URLSearchParams(params);
    if (valore) nuovi.set(chiave, valore);
    else nuovi.delete(chiave);
    if (chiave === "giorno") nuovi.delete("comune");
    setParams(nuovi, { replace: true });
  };

  const chip = (attivo: boolean) =>
    `rounded-full border px-4 py-2 text-[13px] font-semibold transition-colors duration-200 ${
      attivo
        ? "border-night-800 bg-night-800 text-paper shadow-md"
        : "border-line bg-card text-ink-soft hover:border-bronze-500 hover:text-bronze-600"
    }`;

  return (
    <div>
      <Helmet>
        <title>Funerali di oggi e domani · Provincia di Modena · Vicini</title>
        <meta
          name="description"
          content="Gli orari dei funerali di oggi e di domani nella provincia di Modena, comune per comune, con luogo e indicazioni."
        />
        <link rel="canonical" href={`${urlPubblico()}/oggi`} />
      </Helmet>
      <PageMast
        kicker="Orari delle cerimonie"
        title={
          <>
            Funerali di <em className="italic text-bronze-300">{giornoScelto}</em>
          </>
        }
        sub="Le cerimonie in programma nella provincia di Modena, in ordine di orario. Per ogni funerale trovi il luogo, le indicazioni e il manifesto."
        meta={<span>{dataInLettere(giorno)}</span>}
      />

      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Giorno">
          <button onClick={() => imposta("giorno", null)} aria-pressed={giornoScelto === "oggi"} className={chip(giornoScelto === "oggi")}>
            Oggi <span className="ml-1 opacity-70">{nOggi}</span>
          </button>
          <button onClick={() => imposta("giorno", "domani")} aria-pressed={giornoScelto === "domani"} className={chip(giornoScelto === "domani")}>
            Domani <span className="ml-1 opacity-70">{nDomani}</span>
          </button>
        </div>

        {delGiorno.length > 0 && (
          <div className="mb-8 flex flex-wrap gap-2" role="group" aria-label="Comune">
            <button onClick={() => imposta("comune", null)} aria-pressed={!comuneScelto} className={chip(!comuneScelto)}>
              Tutti i comuni
            </button>
            {COMUNI.filter((c) => conteggi.get(c)).map((c) => (
              <button key={c} onClick={() => imposta("comune", c)} aria-pressed={comuneScelto === c} className={chip(comuneScelto === c)}>
                {c} <span className="ml-1 opacity-70">{conteggi.get(c)}</span>
              </button>
            ))}
          </div>
        )}

        {stato === "caricamento" && (
          <p className="py-16 text-center text-sm text-ink-faint" role="status">
            <Loader2 className="mx-auto mb-3 animate-spin" size={22} />
            Caricamento…
          </p>
        )}

        {stato === "errore" && (
          <div role="alert" className="rounded-lg border border-dashed border-line bg-card p-10 text-center text-sm text-ink-faint">
            Non riusciamo a caricare i funerali in questo momento. Riprova tra poco.
            <button
              type="button"
              onClick={() => void ricaricaManifesti()}
              className="mx-auto mt-4 flex min-h-[44px] items-center rounded-md border border-line bg-paper px-5 font-semibold text-ink transition hover:border-bronze-500"
            >
              Riprova
            </button>
          </div>
        )}

        {stato === "ok" && visibili.length === 0 && (
          <div className="rounded-lg border border-dashed border-line bg-card p-10 text-center text-sm text-ink-faint">
            <p>
              Nessun funerale pubblicato per {giornoScelto}
              {comuneScelto ? ` a ${comuneScelto}` : ""}.
            </p>
            <Link to="/bacheca" className="mt-3 inline-flex items-center gap-1.5 font-semibold text-bronze-700 hover:underline">
              Vedi tutti i manifesti <ArrowRight size={13} />
            </Link>
          </div>
        )}

        {stato === "ok" && visibili.length > 0 && (
          <ol className="space-y-3">
            {visibili.map((m) => (
              <RigaFunerale key={m.id} m={m} />
            ))}
          </ol>
        )}

        <div className="mt-8">
          <AvvisiComune comuneIniziale={comuneScelto} />
        </div>

        <p className="mt-4 text-[12px] leading-relaxed text-ink-faint">
          Sono elencati solo i funerali pubblicati su Vicini dalle imprese funebri. Per conferme sull&apos;orario fa fede
          il manifesto affisso o l&apos;impresa che cura la cerimonia.
        </p>
      </div>
    </div>
  );
}

function RigaFunerale({ m }: { m: Manifesto }) {
  const destinazione = [m.funerale.luogo, m.funerale.indirizzo, m.comune].filter(Boolean).join(", ");
  const mappa = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destinazione)}`;
  return (
    <li className="flex gap-4 rounded-xl border border-line bg-card p-4 sm:p-5">
      <div className="w-16 shrink-0 text-center">
        <p className="font-display text-2xl font-semibold leading-none text-ink">{m.funerale.ora || "—"}</p>
        <p className="mt-1 text-[11px] font-bold uppercase tracking-[0.16em] text-bronze-700">ore</p>
      </div>
      <div className="min-w-0 flex-1 border-l border-line-soft pl-4">
        <Link to={`/manifesto/${m.id}`} className="link-rule font-display text-[20px] font-semibold leading-tight text-ink hover:text-bronze-700">
          {m.nome}
        </Link>
        <p className="mt-1 flex items-start gap-1.5 text-[13px] text-ink-soft">
          <MapPin size={13} className="mt-0.5 shrink-0 text-bronze-600" />
          <span>
            {m.funerale.luogo || "Luogo da confermare"}
            {m.funerale.indirizzo ? ` · ${m.funerale.indirizzo}` : ""} · {m.comune}
          </span>
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link
            to={`/manifesto/${m.id}`}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-night-700 bg-night-800 px-3 text-[12.5px] font-semibold text-paper hover:border-bronze-500 hover:text-bronze-300"
          >
            <CalendarClock size={13} /> Manifesto
          </Link>
          {m.funerale.luogo && (
            <a
              href={mappa}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-line bg-paper px-3 text-[12.5px] font-semibold text-ink-soft hover:border-bronze-500 hover:text-bronze-600"
            >
              <Navigation size={13} /> Indicazioni
            </a>
          )}
          {m.diretta && (
            <a
              href={m.diretta}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-line bg-paper px-3 text-[12.5px] font-semibold text-ink-soft hover:border-bronze-500 hover:text-bronze-600"
            >
              <Video size={13} /> Diretta
            </a>
          )}
        </div>
      </div>
    </li>
  );
}
