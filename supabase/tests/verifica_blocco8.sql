-- VERIFICA BLOCCO 8 — da eseguire nel SQL Editor DOPO applica_blocco8.sql.
-- Non lascia dati: il test finale annulla tutto con un errore voluto.

-- 1) Stato strutturale: deve risultare
--    auth_legge_user_id   = 0   (gli autenticati non leggono agenzie.user_id)
--    auth_select_tabella  = 0   (niente SELECT su tutta la tabella agenzie)
--    codici_con_email     = 0
--    contatto_facoltativo = YES
--    funzioni_anon        = 9   (come dopo il blocco 7)
--    mia_agenzia_auth     = true
--    regole_su_user_id    = 0   (nessuna regola di pratiche/ordini_fiori legge agenzie.user_id)
select
  (select count(*) from information_schema.column_privileges where table_schema = 'public' and table_name = 'agenzie'
    and grantee = 'authenticated' and column_name = 'user_id' and privilege_type = 'SELECT')          as auth_legge_user_id,
  (select count(*) from information_schema.role_table_grants where table_schema = 'public' and table_name = 'agenzie'
    and grantee = 'authenticated' and privilege_type = 'SELECT')                                     as auth_select_tabella,
  (select count(*) from public.codici_nucleo where position('@' in nome_completo) > 0)              as codici_con_email,
  (select is_nullable from information_schema.columns where table_schema = 'public' and table_name = 'nucleo'
    and column_name = 'contatto')                                                                    as contatto_facoltativo,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'EXECUTE'))                 as funzioni_anon,
  has_function_privilege('authenticated', 'public.mia_agenzia()', 'EXECUTE')                          as mia_agenzia_auth,
  -- (blocco 19: pratiche e ordini_fiori eliminate, to_regclass le salta)
  (select count(*) from pg_policy where polrelid in (select to_regclass(x) from unnest(array['public.pratiche', 'public.ordini_fiori']) x)
    and pg_get_expr(polqual, polrelid) || coalesce(pg_get_expr(polwithcheck, polrelid), '') like '%user_id = auth.uid()%'
    and pg_get_expr(polqual, polrelid) || coalesce(pg_get_expr(polwithcheck, polrelid), '') like '%agenzie%') as regole_su_user_id;

-- 2) Test funzionale simulato. Deve finire con
--    ERROR: TUTTI I TEST BLOCCO 8 OK (annullato)
do $$
declare
  v_ua   uuid := 'b8b8b8b8-0000-4000-8000-000000000001';  -- titolare agenzia A (approvata)
  v_up   uuid := 'b8b8b8b8-0000-4000-8000-000000000002';  -- cittadino con Nucleo
  v_uq   uuid := 'b8b8b8b8-0000-4000-8000-000000000003';  -- secondo cittadino (ha un codice)
  v_a    uuid := 'b8b8b8b8-0000-4000-8000-0000000000a1';
  v_cod  text;
  v_r    record;
  v_n    int;
  v_ok   boolean;
  v_m    uuid;
begin
  insert into auth.users (id, email, raw_user_meta_data) values
    (v_ua, 'test-a-b8@example.invalid', '{}'), (v_up, 'test-p-b8@example.invalid', '{}'),
    (v_uq, 'test-q-b8@example.invalid', '{}');
  update public.profilo_utenti set ruolo = 'agenzia' where id = v_ua;
  insert into public.agenzie (id, user_id, nome, indirizzo, telefono, email, scheda_pubblica) values
    (v_a, v_ua, 'Agenzia Test A8', 'Via Prova 1, Modena', '059 000001', 'a8@example.invalid', true);

  -- Confronto dei nomi ---------------------------------------------------------
  if not public.nomi_corrispondono('Mario Rossi', 'ROSSI MARIO') then raise exception 'FALLITO: ordine invertito non trovato'; end if;
  if not public.nomi_corrispondono('Mario Rossi', 'Rossi Mario detto Pino') then raise exception 'FALLITO: soprannome non trovato'; end if;
  if not public.nomi_corrispondono('Niccolò D''Àngelo', 'niccolo d angelo') then raise exception 'FALLITO: accenti/apostrofi'; end if;
  if not public.nomi_corrispondono('Maria Teresa Bianchi', 'Bianchi Maria') then raise exception 'FALLITO: nome più lungo nel Nucleo'; end if;
  if public.nomi_corrispondono('Rossi', 'Rossi Mario') then raise exception 'FALLITO: una sola parola basta'; end if;
  if public.nomi_corrispondono('Mario Rossi', 'Mario Rossini') then raise exception 'FALLITO: parola parziale trovata'; end if;
  if public.nomi_corrispondono('Anna Neri', 'Giovanna Neri') then raise exception 'FALLITO: Anna dentro Giovanna'; end if;

  -- CITTADINO Q: il codice non salva un'email come nome --------------------------
  perform set_config('request.jwt.claims', json_build_object('sub', v_uq, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  v_cod := public.ottieni_mio_codice_nucleo('test-q-b8@example.invalid');
  if v_cod !~ '^VCN-' then raise exception 'FALLITO: codice non generato'; end if;
  perform set_config('role', 'postgres', true);
  select count(*) into v_n from public.codici_nucleo where user_id = v_uq and nome_completo is null;
  if v_n <> 1 then raise exception 'FALLITO: email salvata come nome del codice'; end if;
  -- Il nome vero completa quello mancante, ma non lo sovrascrive dopo.
  perform set_config('role', 'authenticated', true);
  perform public.ottieni_mio_codice_nucleo('Giulia Verdi');
  perform public.ottieni_mio_codice_nucleo('Altro Nome');
  perform set_config('role', 'postgres', true);
  select count(*) into v_n from public.codici_nucleo where user_id = v_uq and nome_completo = 'Giulia Verdi';
  if v_n <> 1 then raise exception 'FALLITO: nome non completato o sovrascritto'; end if;
  -- Anche un valore vecchio con email non esce dalla ricerca.
  update public.codici_nucleo set nome_completo = 'vecchia@example.invalid' where user_id = v_uq;

  -- CITTADINO P ----------------------------------------------------------------
  perform set_config('request.jwt.claims', json_build_object('sub', v_up, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  select * into v_r from public.cerca_codice_nucleo(v_cod);
  if v_r.user_id is distinct from v_uq then raise exception 'FALLITO: codice non trovato'; end if;
  if v_r.nome_completo is not null then raise exception 'FALLITO: la ricerca del codice espone un''email'; end if;
  if v_r.comune is not null then raise exception 'FALLITO: la ricerca inventa il comune'; end if;

  -- Nucleo senza recapito
  insert into public.nucleo (user_id, nome, relazione, comune) values
    (v_up, 'Mario Rossi', 'Genitore', 'Carpi'),
    (v_up, 'Rossi', 'Altro', 'Carpi'),
    (v_up, 'Anna Neri', 'Altro', 'Carpi');

  -- Il cittadino non legge user_id delle agenzie visibili né la funzione mia_agenzia restituisce nulla.
  select count(*) into v_n from public.agenzie where id = v_a;
  if v_n <> 1 then raise exception 'FALLITO: un cittadino non vede un''agenzia con scheda pubblica'; end if;
  perform id, nome, telefono, scheda_pubblica, created_at from public.agenzie where id = v_a;
  v_ok := false; begin perform user_id from public.agenzie; exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: un autenticato legge agenzie.user_id'; end if;
  v_ok := false; begin perform * from public.agenzie; exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: un autenticato legge tutte le colonne di agenzie'; end if;
  select count(*) into v_n from public.mia_agenzia();
  if v_n <> 0 then raise exception 'FALLITO: mia_agenzia restituisce un''agenzia a un cittadino'; end if;

  -- AGENZIA A ----------------------------------------------------------------
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_ua, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  select * into v_r from public.mia_agenzia();
  if v_r.id is distinct from v_a then raise exception 'FALLITO: mia_agenzia non restituisce la propria agenzia'; end if;
  update public.agenzie set descrizione = 'Prova blocco 8' where id = v_a returning id into v_m;
  if v_m is distinct from v_a then raise exception 'FALLITO: l''agenzia non aggiorna il proprio profilo'; end if;
  perform id, nome, descrizione from public.agenzie where id = v_a;

  -- Bozze (il form salva sempre una bozza), poi pubblicazione come dal sito.
  -- Avviso atteso solo per "Mario Rossi" a Carpi (non per "Rossi", "Anna Neri" o un altro comune).
  insert into public.manifesti (agenzia_id, nome_defunto, comune, rito, data_morte, funerale_data, funerale_ora, funerale_luogo)
    values (v_a, 'ROSSI MARIO', 'Carpi', 'Civile', 'x', (now() at time zone 'Europe/Rome')::date + 2, '10:00', 'Chiesa')
    returning id into v_m;
  insert into public.manifesti (agenzia_id, nome_defunto, comune, rito, data_morte, funerale_data, funerale_ora, funerale_luogo) values
    (v_a, 'Giovanna Neri', 'Carpi', 'Civile', 'x', (now() at time zone 'Europe/Rome')::date + 2, '10:00', 'Chiesa'),
    (v_a, 'Mario Rossi', 'Modena', 'Civile', 'x', (now() at time zone 'Europe/Rome')::date + 2, '10:00', 'Chiesa');
  update public.manifesti set pubblicato = true where agenzia_id = v_a;
  select count(*) into v_n from public.manifesti where agenzia_id = v_a and pubblicato;
  if v_n <> 3 then raise exception 'FALLITO: pubblicazione di prova non riuscita (%)', v_n; end if;

  perform set_config('role', 'postgres', true);
  select count(*) into v_n from public.notifiche_nucleo where user_id = v_up;
  if v_n <> 1 then raise exception 'FALLITO: attesi 1 avviso del Nucleo, trovati %', v_n; end if;
  select count(*) into v_n from public.notifiche_nucleo where user_id = v_up and manifesto_id = v_m;
  if v_n <> 1 then raise exception 'FALLITO: l''avviso non è per il manifesto giusto'; end if;

  raise exception 'TUTTI I TEST BLOCCO 8 OK (annullato)';
end $$;
