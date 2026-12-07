import { Fragment } from 'react';
import { formattaTesto } from '../lib/editorManifesto';
import type { Manifesto } from '../data';

/** Testo scritto dall'agenzia: grassetto, corsivo e a capo. Si disegna con React, mai come HTML. */
export function TestoFormattato({ testo, className = '' }: { testo: string; className?: string }) {
  const paragrafi = formattaTesto(testo);
  return (
    <div className={className}>
      {paragrafi.map((p, i) => (
        <p key={i} className={i > 0 ? 'mt-3' : ''}>
          {p.map((x, j) =>
            x.tipo === 'acapo' ? (
              <br key={j} />
            ) : x.tipo === 'grassetto' ? (
              <strong key={j}>{x.testo}</strong>
            ) : x.tipo === 'corsivo' ? (
              <em key={j}>{x.testo}</em>
            ) : (
              <Fragment key={j}>{x.testo}</Fragment>
            ),
          )}
        </p>
      ))}
    </div>
  );
}

/** Citazione, apertura, corpo del testo e firma dell'impresa (campi facoltativi dell'editor). */
export function AvvisoTestuale({ m }: { m: Manifesto }) {
  if (!m.citazione && !m.apertura && !m.corpo && !m.firma) return null;
  return (
    <section aria-label="Testo del manifesto" className="mb-6 rounded-xl border border-line bg-card px-6 py-6 text-center sm:px-8">
      {m.citazione && <p className="whitespace-pre-line font-display text-[18px] italic leading-relaxed text-ink-soft">«{m.citazione}»</p>}
      {m.apertura && <p className={`font-display text-[19px] leading-relaxed text-ink ${m.citazione ? 'mt-4' : ''}`}>{m.apertura}</p>}
      {m.corpo && <TestoFormattato testo={m.corpo} className="mt-4 text-[14.5px] leading-relaxed text-ink" />}
      {m.firma && <p className="mt-5 text-[12px] font-bold uppercase tracking-[0.16em] text-bronze-700">{m.firma}</p>}
    </section>
  );
}

/** Immagine dell'epigrafe originale, solo se l'impresa ha scelto di mostrarla. */
export function EpigrafeOriginale({ url }: { url: string }) {
  return (
    <section aria-label="Epigrafe" className="mt-6 rounded-xl border border-line bg-card p-4">
      <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-bronze-700">Epigrafe</p>
      <img src={url} alt="Epigrafe del manifesto" className="mx-auto mt-3 max-h-[640px] w-auto max-w-full rounded-md border border-line-soft" loading="lazy" />
    </section>
  );
}
