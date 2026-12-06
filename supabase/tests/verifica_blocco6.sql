-- VERIFICA BLOCCO 6 — da eseguire nel SQL Editor DOPO applica_blocco6.sql.
-- Non lascia dati: il test finale annulla tutto con un errore voluto.

-- 1) Stato strutturale: deve risultare
--    anon_tabelle     = agenzie, manifesti   (solo colonne, nessun permesso su tabella intera)
--    anon_truncate    = 0
--    funzioni_anon    = 9
--    job_archivia     = 30 2 * * * select public.archivia_manifesti_scaduti()
--    trigger_notifica = 0      (set_data_creazione rimosso)
--    colonne_nuove    = 2      (funerale_data, archiviato_il)
select
  (select string_agg(distinct table_name, ', ' order by table_name) from information_schema.column_privileges
    where table_schema = 'public' and grantee = 'anon')                                   as anon_tabelle,
  (select count(*) from information_schema.role_table_grants
    where table_schema = 'public' and grantee in ('anon', 'authenticated') and privilege_type = 'TRUNCATE') as anon_truncate,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'EXECUTE'))      as funzioni_anon,
  (select schedule || ' ' || command from cron.job where jobname = 'vicini-archivia-manifesti') as job_archivia,
  (select count(*) from pg_trigger where tgname = 'set_data_creazione')                    as trigger_notifica,
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'manifesti'
    and column_name in ('funerale_data', 'archiviato_il'))                                 as colonne_nuove;

-- 2) Test funzionale simulato. Deve finire con
--    ERROR: TUTTI I TEST BLOCCO 6 OK (annullato)
do $$
declare
  v_ag_user uuid := 'b6b6b6b6-0000-4000-8000-000000000001';
  v_priv    uuid := 'b6b6b6b6-0000-4000-8000-000000000002';
  v_ag      uuid := 'b6b6b6b6-0000-4000-8000-0000000000a1';
  v_m       uuid;
  v_vecchio uuid;
  v_recente uuid;
  v_oggi    date := (now() at time zone 'Europe/Rome')::date;
  v_n       int;
  v_ok      boolean;
  v_testo   text;
begin
  -- Dati di prova (tutti annullati alla fine)
  insert into auth.users (id, email, raw_user_meta_data) values
    (v_ag_user, 'test-agenzia-b6@example.invalid', '{}'::jsonb),
    (v_priv,    'test-privato-b6@example.invalid', '{}'::jsonb);
  update public.profilo_utenti set ruolo = 'agenzia' where id = v_ag_user;
  insert into public.agenzie (id, user_id, nome, indirizzo, telefono, email)
    values (v_ag, v_ag_user, 'Agenzia Test B6', 'Via Prova 1', '059 000000', 'test-agenzia-b6@example.invalid');
  insert into public.nucleo (user_id, nome, relazione, comune, contatto)
    values (v_priv, 'Zeffirino Testbloccosei', 'zio', 'Modena', 'x');

  -- Lettura della data dai testi vecchi
  if riservato.data_da_testo('Giovedì 12 febbraio 2026') <> date '2026-02-12' then raise exception 'FALLITO: data_da_testo lettere'; end if;
  if riservato.data_da_testo('12/02/26') <> date '2026-02-12' then raise exception 'FALLITO: data_da_testo numeri'; end if;
  if riservato.data_da_testo('21 Novembre') is not null then raise exception 'FALLITO: data senza anno non deve essere letta'; end if;

  -- ANONIMO ------------------------------------------------------------------
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('role', 'anon', true);
  perform count(*) from public.manifesti where pubblicato;
  perform id, funerale_data from public.manifesti limit 1;
  perform * from public.pensieri_pubblici();
  perform * from public.omaggi_conteggi();

  v_ok := false; begin perform * from public.manifesti limit 1; exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: anon legge tutte le colonne dei manifesti'; end if;
  v_ok := false; begin perform count(*) from public.pensieri; exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: anon legge la tabella pensieri'; end if;
  v_ok := false; begin perform count(*) from public.prezzi_fiori; exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: anon legge prezzi_fiori'; end if;
  v_ok := false; begin perform count(*) from public.profilo_utenti; exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: anon legge profilo_utenti'; end if;
  v_ok := false; begin perform count(*) from public.volonta; exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: anon legge volonta'; end if;
  v_ok := false; begin perform public.is_admin(); exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: anon esegue is_admin'; end if;
  v_ok := false; begin perform public.archivia_manifesti_scaduti(); exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: anon esegue archivia_manifesti_scaduti'; end if;
  v_ok := false; begin perform public.puo_moderare_manifesto(v_ag); exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: anon esegue puo_moderare_manifesto'; end if;

  -- AGENZIA ------------------------------------------------------------------
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_ag_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  insert into public.manifesti (agenzia_id, nome_defunto, comune, rito, data_morte, funerale_data, funerale_ora, funerale_luogo)
    values (v_ag, 'Zeffirino Testbloccosei', 'Modena', 'Civile', '1 dicembre 2026', v_oggi + 1, '10:00', 'Chiesa di prova')
    returning id into v_m;
  select funerale_giorno into v_testo from public.manifesti where id = v_m;
  if v_testo is null or v_testo !~ '^[A-Z][a-zì]+ [0-9]{1,2} [a-z]+ [0-9]{4}$' then
    raise exception 'FALLITO: funerale_giorno non generato dalla data (%)', v_testo;
  end if;

  update public.manifesti set pubblicato = true where id = v_m;   -- pubblica: scatta la notifica Nucleo

  v_ok := false;
  begin update public.manifesti set pubblicato = false where id = v_m;
        update public.manifesti set funerale_data = v_oggi - 40, pubblicato = true where id = v_m;
  exception when raise_exception then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: pubblicato un manifesto con funerale di 40 giorni fa'; end if;

  v_ok := false;
  begin update public.manifesti set pubblicato = false where id = v_m;
        update public.manifesti set funerale_data = null, pubblicato = true where id = v_m;
  exception when raise_exception then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: pubblicato un manifesto senza data della cerimonia'; end if;

  perform * from public.agenzia_pensieri();
  select count(*) into v_n from public.pratiche;
  select count(*) into v_n from public.ordini_fiori;

  -- PRIVATO ------------------------------------------------------------------
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_priv, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  select count(*) into v_n from public.notifiche_nucleo where manifesto_id = v_m;
  if v_n <> 1 then raise exception 'FALLITO: notifica Nucleo non creata alla pubblicazione (trovate %)', v_n; end if;
  update public.notifiche_nucleo set letta = true where manifesto_id = v_m;
  v_ok := false; begin update public.notifiche_nucleo set titolo = 'x' where manifesto_id = v_m; exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: il privato modifica il testo della notifica'; end if;
  v_ok := false;
  begin insert into public.notifiche_nucleo (user_id, titolo, messaggio, manifesto_id, defunto_nome, comune)
        values (v_priv, 'falsa', 'falsa', v_m, 'x', 'Modena');
  exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: il privato si crea una notifica'; end if;

  perform * from public.profilo_utenti where id = v_priv;
  v_ok := false; begin update public.profilo_utenti set nome_completo = 'x' where id = v_priv; exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: il privato aggiorna profilo_utenti (non serve al sito)'; end if;

  insert into public.nucleo (user_id, nome, relazione, comune, contatto) values (v_priv, 'Altra Persona', 'zia', 'Modena', 'y');
  delete from public.nucleo where user_id = v_priv and nome = 'Altra Persona';
  insert into public.volonta (user_id, rito) values (v_priv, 'Civile')
    on conflict (user_id) do update set rito = excluded.rito;
  perform public.ottieni_mio_codice_nucleo('Test');

  v_ok := false; begin execute 'truncate public.volonta'; exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: authenticated può fare TRUNCATE'; end if;
  v_ok := false; begin insert into public.manifesti (agenzia_id, nome_defunto, comune) values (v_ag, 'x', 'Modena'); exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: il privato crea un manifesto'; end if;

  -- ARCHIVIAZIONE ------------------------------------------------------------
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
  insert into public.manifesti (agenzia_id, nome_defunto, comune, funerale_data, pubblicato)
    values (v_ag, 'Test Vecchio', 'Modena', v_oggi - 31, true) returning id into v_vecchio;
  insert into public.manifesti (agenzia_id, nome_defunto, comune, funerale_data, pubblicato)
    values (v_ag, 'Test Recente', 'Modena', v_oggi - 29, true) returning id into v_recente;
  perform public.archivia_manifesti_scaduti();
  if (select pubblicato or archiviato_il is null from public.manifesti where id = v_vecchio) then
    raise exception 'FALLITO: manifesto con funerale di 31 giorni fa non archiviato';
  end if;
  if (select not pubblicato from public.manifesti where id = v_recente) then
    raise exception 'FALLITO: archiviato un manifesto con funerale di 29 giorni fa';
  end if;
  if (select not pubblicato from public.manifesti where id = v_m) then
    raise exception 'FALLITO: archiviato il manifesto con funerale domani';
  end if;

  -- OGGETTI FUTURI: una tabella o funzione nuova non è aperta ad anon/authenticated
  create table public.zz_prova_blocco6 (id int);
  create function public.zz_prova_blocco6_f() returns int language sql as 'select 1';
  if has_table_privilege('anon', 'public.zz_prova_blocco6', 'select')
     or has_table_privilege('authenticated', 'public.zz_prova_blocco6', 'insert') then
    raise exception 'FALLITO: una tabella nuova nasce aperta ad anon/authenticated';
  end if;
  if has_function_privilege('anon', 'public.zz_prova_blocco6_f()', 'execute') then
    raise exception 'FALLITO: una funzione nuova nasce eseguibile da anon';
  end if;

  raise exception 'TUTTI I TEST BLOCCO 6 OK (annullato)';
end $$;
