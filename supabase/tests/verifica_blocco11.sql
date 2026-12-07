-- VERIFICA BLOCCO 11 — da eseguire nel SQL Editor DOPO applica_blocco11.sql.
-- Non lascia dati: il test finale annulla tutto con un errore voluto.

-- 1) Stato strutturale: deve risultare
--    rls_attiva        = 1  (manifesti_visite)
--    grant_tabella     = 0  (anon e authenticated non toccano la tabella)
--    visita_anon       = 1  (registra_visita_manifesto eseguibile da anon)
--    statistiche_anon  = 0  (agenzia_statistiche_manifesti e agenzia_andamento NON eseguibili da anon)
select
  (select count(*) from pg_class where oid = 'public.manifesti_visite'::regclass and relrowsecurity)            as rls_attiva,
  (select count(*) from information_schema.role_table_grants where table_schema = 'public'
    and table_name = 'manifesti_visite' and grantee in ('anon', 'authenticated'))                               as grant_tabella,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'registra_visita_manifesto'
      and has_function_privilege('anon', p.oid, 'EXECUTE'))                                                     as visita_anon,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('agenzia_statistiche_manifesti', 'agenzia_andamento')
      and has_function_privilege('anon', p.oid, 'EXECUTE'))                                                     as statistiche_anon;

-- 2) Test funzionale simulato. Deve finire con
--    ERROR: TUTTI I TEST BLOCCO 11 OK (annullato)
do $$
declare
  v_a    uuid := 'b11b11b1-0000-4000-8000-0000000000a1';
  v_b    uuid := 'b11b11b1-0000-4000-8000-0000000000b1';
  v_ua   uuid := 'b11b11b1-0000-4000-8000-000000000001';
  v_ub   uuid := 'b11b11b1-0000-4000-8000-000000000002';
  v_oggi date := (now() at time zone 'Europe/Rome')::date;
  v_m1   uuid;
  v_m2   uuid;
  v_mb   uuid;
  v_n    bigint;
  v_ok   boolean;
  v_r    record;
begin
  insert into auth.users (id, email, raw_user_meta_data) values
    (v_ua, 'test-a-b11@example.invalid', '{}'), (v_ub, 'test-b-b11@example.invalid', '{}');
  update public.profilo_utenti set ruolo = 'agenzia' where id in (v_ua, v_ub);
  insert into public.agenzie (id, user_id, nome, indirizzo, telefono, email) values
    (v_a, v_ua, 'Agenzia Test B11', 'Via Prova 11, Carpi', '059 000011', 'b11@example.invalid'),
    (v_b, v_ub, 'Altra Agenzia B11', 'Via Prova 12, Modena', '059 000012', 'b11b@example.invalid');
  insert into public.manifesti (agenzia_id, nome_defunto, comune, rito, data_morte, funerale_data, pubblicato)
    values (v_a, 'Visite Uno', 'Carpi', 'Civile', 'x', v_oggi + 1, true) returning id into v_m1;
  insert into public.manifesti (agenzia_id, nome_defunto, comune, rito, data_morte, funerale_data, pubblicato)
    values (v_a, 'Bozza Visite', 'Carpi', 'Civile', 'x', v_oggi + 1, false) returning id into v_m2;
  insert into public.manifesti (agenzia_id, nome_defunto, comune, rito, data_morte, funerale_data, pubblicato)
    values (v_b, 'Altra Visite', 'Modena', 'Civile', 'x', v_oggi + 1, true) returning id into v_mb;

  -- ANONIMO ------------------------------------------------------------------
  perform set_config('role', 'anon', true);
  perform set_config('request.headers', '{"x-forwarded-for": "198.51.100.11"}', true);
  if not public.registra_visita_manifesto(v_m1, 'qr') then raise exception 'FALLITO: prima visita non contata'; end if;
  if public.registra_visita_manifesto(v_m1, 'qr') then raise exception 'FALLITO: ricarica contata due volte'; end if;
  if public.registra_visita_manifesto(v_m2, 'link') then raise exception 'FALLITO: contata la visita a una bozza'; end if;
  if public.registra_visita_manifesto('b11b11b1-0000-4000-8000-00000000dead', 'link') then raise exception 'FALLITO: manifesto inesistente'; end if;

  perform set_config('request.headers', '{"x-forwarded-for": "198.51.100.12"}', true);
  if not public.registra_visita_manifesto(v_m1, 'avviso') then raise exception 'FALLITO: seconda persona non contata'; end if;
  perform set_config('request.headers', '{"x-forwarded-for": "198.51.100.13"}', true);
  if not public.registra_visita_manifesto(v_m1, 'qualsiasi') then raise exception 'FALLITO: origine sconosciuta non contata come link'; end if;
  if not public.registra_visita_manifesto(v_mb, 'link') then raise exception 'FALLITO: visita all''altra agenzia'; end if;
  -- senza IP (richiesta anomala): non contata
  perform set_config('request.headers', '{}', true);
  if public.registra_visita_manifesto(v_m1, 'link') then raise exception 'FALLITO: contata una visita senza IP'; end if;

  v_ok := false;
  begin
    perform count(*) from public.manifesti_visite;
  exception when insufficient_privilege then v_ok := true;
  end;
  if not v_ok then raise exception 'FALLITO: anon legge manifesti_visite'; end if;
  v_ok := false;
  begin
    perform * from public.agenzia_statistiche_manifesti();
  exception when insufficient_privilege then v_ok := true;
  end;
  if not v_ok then raise exception 'FALLITO: anon legge le statistiche'; end if;

  -- AGENZIA A ----------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_ua, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', '{"x-forwarded-for": "198.51.100.14"}', true);
  if public.registra_visita_manifesto(v_m1, 'link') then raise exception 'FALLITO: contata la visita dell''agenzia stessa'; end if;

  select * into v_r from public.agenzia_statistiche_manifesti() s where s.manifesto_id = v_m1;
  if v_r.aperture <> 3 or v_r.dal_qr <> 1 or v_r.da_avviso <> 1 then
    raise exception 'FALLITO: statistiche del manifesto (aperture %, qr %, avviso %)', v_r.aperture, v_r.dal_qr, v_r.da_avviso;
  end if;
  select count(*) into v_n from public.agenzia_statistiche_manifesti() s where s.manifesto_id = v_mb;
  if v_n <> 0 then raise exception 'FALLITO: l''agenzia vede i manifesti di un''altra'; end if;
  select count(*) into v_n from public.agenzia_statistiche_manifesti();
  if v_n <> 2 then raise exception 'FALLITO: righe statistiche (%)', v_n; end if;

  select * into v_r from public.agenzia_andamento(30);
  if v_r.nome <> 'Agenzia Test B11' or v_r.manifesti_totali <> 2 or v_r.pubblicati_ora <> 1
     or v_r.aperture_periodo <> 3 or v_r.dal_qr_periodo <> 1 or v_r.da_avviso_periodo <> 1 then
    raise exception 'FALLITO: andamento (%)', row_to_json(v_r);
  end if;

  -- utente privato: niente statistiche
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
  update public.profilo_utenti set ruolo = 'privato' where id = v_ua;
  perform set_config('request.jwt.claims', json_build_object('sub', v_ua, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  select count(*) into v_n from public.agenzia_statistiche_manifesti();
  if v_n <> 0 then raise exception 'FALLITO: un utente non approvato vede statistiche'; end if;
  v_ok := false;
  begin
    perform * from public.agenzia_andamento(30);
  exception when insufficient_privilege then v_ok := true;
  end;
  if not v_ok then raise exception 'FALLITO: andamento per un utente non approvato'; end if;

  perform set_config('role', 'postgres', true);
  raise exception 'TUTTI I TEST BLOCCO 11 OK (annullato)';
end $$;
