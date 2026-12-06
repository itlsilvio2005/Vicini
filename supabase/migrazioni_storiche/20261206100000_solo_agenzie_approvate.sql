-- =============================================================================
-- Blocco 1 · P0.3 — Solo le agenzie approvate creano e gestiscono contenuti.
--
-- "Agenzia approvata" = profilo_utenti.ruolo = 'agenzia'. Il ruolo lo assegna
-- solo un admin con admin_approva_agenzia(); handle_new_user crea sempre
-- 'privato' e trg_blocca_cambio_ruolo impedisce all'utente di cambiarlo.
--
-- Prima: chiunque fosse registrato poteva inserire una riga in `agenzie` e poi
-- pubblicare manifesti, perché le policy controllavano solo user_id = auth.uid().
-- =============================================================================

-- 1. Funzioni di supporto (SECURITY DEFINER: leggono profilo_utenti/agenzie senza
--    passare dalle loro RLS, così le policy non si richiamano a vicenda).

create or replace function public.e_agenzia_approvata()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profilo_utenti
     where id = auth.uid() and ruolo = 'agenzia'
  );
$$;

create or replace function public.gestisce_agenzia(p_agenzia uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
     and public.e_agenzia_approvata()
     and exists (
       select 1 from public.agenzie
        where id = p_agenzia and user_id = auth.uid()
     );
$$;

revoke all on function public.e_agenzia_approvata() from public, anon;
revoke all on function public.gestisce_agenzia(uuid) from public, anon;
grant execute on function public.e_agenzia_approvata() to authenticated;
grant execute on function public.gestisce_agenzia(uuid) to authenticated;

-- 2. Nessuno si auto-assegna un ruolo inserendo il proprio profilo.
--    (L'UPDATE è già bloccato da trg_blocca_cambio_ruolo.)
create or replace function public.forza_ruolo_privato_su_insert()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    new.ruolo := 'privato';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_forza_ruolo_privato on public.profilo_utenti;
create trigger trg_forza_ruolo_privato
  before insert on public.profilo_utenti
  for each row execute function public.forza_ruolo_privato_su_insert();

revoke all on function public.forza_ruolo_privato_su_insert() from public, anon, authenticated;

-- 3. Agenzie: crea/modifica/elimina solo chi è approvato, e solo la propria.
drop policy if exists "Utente crea solo la propria agenzia" on public.agenzie;
drop policy if exists "Utente aggiorna solo la propria agenzia" on public.agenzie;
drop policy if exists "Utente elimina solo la propria agenzia" on public.agenzie;
drop policy if exists "Agenzia approvata crea la propria agenzia" on public.agenzie;
drop policy if exists "Agenzia approvata aggiorna la propria agenzia" on public.agenzie;
drop policy if exists "Agenzia approvata elimina la propria agenzia" on public.agenzie;
drop policy if exists "Admin gestisce tutte le agenzie" on public.agenzie;

create policy "Agenzia approvata crea la propria agenzia"
  on public.agenzie for insert to authenticated
  with check (user_id = auth.uid() and public.e_agenzia_approvata());

create policy "Agenzia approvata aggiorna la propria agenzia"
  on public.agenzie for update to authenticated
  using (user_id = auth.uid() and public.e_agenzia_approvata())
  with check (user_id = auth.uid() and public.e_agenzia_approvata());

create policy "Agenzia approvata elimina la propria agenzia"
  on public.agenzie for delete to authenticated
  using (user_id = auth.uid() and public.e_agenzia_approvata());

create policy "Admin gestisce tutte le agenzie"
  on public.agenzie for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Una sola agenzia per account (il pannello usa .single() su user_id).
create unique index if not exists agenzie_user_id_unico
  on public.agenzie (user_id) where user_id is not null;

-- 4. Manifesti: scrive solo un'agenzia approvata, sui manifesti della propria
--    agenzia; WITH CHECK impedisce di spostarli su un'altra agenzia.
drop policy if exists "Solo il proprietario può creare manifesti" on public.manifesti;
drop policy if exists "Solo il proprietario può aggiornare i propri manifesti" on public.manifesti;
drop policy if exists "Solo il proprietario può eliminare i propri manifesti" on public.manifesti;
drop policy if exists "Agenzia approvata vede i propri manifesti" on public.manifesti;
drop policy if exists "Agenzia approvata crea manifesti" on public.manifesti;
drop policy if exists "Agenzia approvata aggiorna i propri manifesti" on public.manifesti;
drop policy if exists "Agenzia approvata elimina i propri manifesti" on public.manifesti;

-- Serve anche per le bozze (pubblicato = false): senza, l'agenzia non le vede
-- e non può aggiornarle.
create policy "Agenzia approvata vede i propri manifesti"
  on public.manifesti for select to authenticated
  using (public.gestisce_agenzia(agenzia_id));

create policy "Agenzia approvata crea manifesti"
  on public.manifesti for insert to authenticated
  with check (public.gestisce_agenzia(agenzia_id));

create policy "Agenzia approvata aggiorna i propri manifesti"
  on public.manifesti for update to authenticated
  using (public.gestisce_agenzia(agenzia_id))
  with check (public.gestisce_agenzia(agenzia_id));

create policy "Agenzia approvata elimina i propri manifesti"
  on public.manifesti for delete to authenticated
  using (public.gestisce_agenzia(agenzia_id));

-- 5. Grant: gli anonimi non scrivono mai su queste tabelle; nessuno usa
--    TRUNCATE/TRIGGER/REFERENCES dal client (TRUNCATE salta le RLS).
revoke insert, update, delete, truncate, references, trigger on public.agenzie, public.manifesti from anon;
revoke truncate, references, trigger on public.agenzie, public.manifesti from authenticated;
