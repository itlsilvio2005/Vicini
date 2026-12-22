-- ============================================================================
-- Avvisi del Nucleo in tempo reale e pensieri filtrati nel database (22/12/2026)
--
-- 1. notifiche_nucleo entra nella pubblicazione supabase_realtime: prima era vuota,
--    quindi la campanella non riceveva mai un avviso a pagina aperta. Chi riceve cosa
--    lo decide la regola già attiva "Utente vede solo le proprie notifiche"; gli
--    anonimi non hanno alcun permesso sulla tabella.
-- 2. pensieri_dei_manifesti(): il sito chiede solo i pensieri dei manifesti che sta
--    mostrando, con il totale. Prima scaricava a ogni visita quelli di TUTTI i manifesti,
--    e oltre i 2000 i più vecchi sparivano. Stesse regole di pensieri_pubblici(): solo
--    approvati, non privati, di manifesti pubblicati e senza cordogli nascosti.
--    pensieri_pubblici() resta: la usa il sito attuale finché non esce la nuova versione.
--
-- Idempotente: si può rieseguire.
-- ============================================================================

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    raise exception 'Manca la pubblicazione supabase_realtime: niente è stato modificato.';
  end if;
  if not exists (select 1 from pg_publication_tables
                  where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifiche_nucleo') then
    alter publication supabase_realtime add table public.notifiche_nucleo;
  end if;
end $$;

create index if not exists pensieri_pubblici_per_manifesto_idx
  on public.pensieri (manifesto_id, creato_il desc) where approvato and not privato;

-- p_massimo: quanti pensieri per manifesto (1 per le card della bacheca, che mostrano l'ultimo e il totale).
create or replace function public.pensieri_dei_manifesti(p_manifesti uuid[], p_massimo integer default 500)
  returns table(manifesto_id uuid, nome text, relazione text, testo text, creato_il timestamp with time zone, totale bigint)
  language sql stable security definer set search_path to 'public'
as $$
  select m.id, u.nome, u.relazione, u.testo, u.creato_il, u.totale
    from public.manifesti m
    cross join lateral (
      select p.nome, p.relazione, p.testo, p.creato_il, count(*) over () as totale
        from public.pensieri p
       where p.manifesto_id = m.id and p.approvato and not p.privato
       order by p.creato_il desc
       limit least(greatest(coalesce(p_massimo, 500), 1), 500)
    ) u
   where m.id = any (p_manifesti[1:100]) and m.pubblicato = true and not m.cordogli_nascosti
   order by m.id, u.creato_il desc;
$$;
revoke all on function public.pensieri_dei_manifesti(uuid[], integer) from public;
grant execute on function public.pensieri_dei_manifesti(uuid[], integer) to anon, authenticated, service_role;
