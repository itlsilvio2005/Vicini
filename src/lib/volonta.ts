/** Basta id e nome: così il modulo non dipende da data.ts (che usa import.meta.env) ed è testabile con node. */
export type VoceElenco = { id: string; nome: string };

/*
 * Agenzia di fiducia nelle volontà.
 * L'elenco delle imprese è statico (id come "pecorari"), mentre volonta.agenzia_id nel database è un uuid
 * collegato ad agenzie(id). Finché le imprese dell'elenco non sono agenzie registrate, l'agenzia scelta si
 * salva come riga di dettaglio con questo prefisso e agenzia_id resta vuoto (null).
 */
export const PREFISSO_AGENZIA = "Agenzia di fiducia: ";
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Dalla riga salvata (agenzia_id + dettagli) all'id dell'elenco e ai dettagli del rito, senza la riga dell'agenzia. */
export function leggiAgenziaVolonta(
  agenziaId: string | null,
  dettagli: unknown,
  elenco: VoceElenco[],
): { agenzia: string; dettagli: string[] } {
  const righe = (Array.isArray(dettagli) ? dettagli : dettagli && typeof dettagli === "object" ? Object.values(dettagli) : [])
    .filter((d): d is string => typeof d === "string");
  const rigaAgenzia = righe.find((d) => d.startsWith(PREFISSO_AGENZIA));
  const nomeSalvato = rigaAgenzia ? rigaAgenzia.slice(PREFISSO_AGENZIA.length).trim() : "";
  const dallElenco = elenco.find((a) => a.nome === nomeSalvato)?.id ?? "";
  return {
    agenzia: dallElenco || (agenziaId && elenco.some((a) => a.id === agenziaId) ? agenziaId : ""),
    dettagli: righe.filter((d) => !d.startsWith(PREFISSO_AGENZIA)),
  };
}

/** Nome leggibile dell'agenzia scelta; mai un'agenzia "a caso" se l'id non è nell'elenco. */
export const nomeAgenzia = (id: string, elenco: VoceElenco[]): string => elenco.find((a) => a.id === id)?.nome ?? "non indicata";
