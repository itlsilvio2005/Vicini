-- ============================================================================
-- Manutenzione dopo la valutazione completa del 10/12/2026 (nessun cambio di comportamento)
--
-- 1. riservato.moduli_validi(): search_path fisso (unico avviso WARN di sicurezza
--    dell'advisor Supabase rimasto aperto dal 07/12; la funzione restituisce solo
--    un elenco costante, quindi '' è sicuro).
-- 2. Indici sulle 5 chiavi esterne senza indice segnalate dall'advisor (cancellazioni
--    di account e manifesti più rapide quando le tabelle cresceranno).
--
-- Idempotente: si può rieseguire.
-- ============================================================================

alter function riservato.moduli_validi() set search_path = '';

create index if not exists notifiche_nucleo_manifesto_id_idx on public.notifiche_nucleo (manifesto_id);
create index if not exists nucleo_collegato_user_id_idx on public.nucleo (collegato_user_id);
create index if not exists pensieri_user_id_idx on public.pensieri (user_id);
create index if not exists volonta_agenzia_id_idx on public.volonta (agenzia_id);
create index if not exists richieste_agenzie_agenzia_id_idx on riservato.richieste_agenzie (agenzia_id);
