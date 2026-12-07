-- VERIFICA BLOCCO 13 — da eseguire nel SQL Editor DOPO applica_blocco13.sql.
-- Non lascia dati: il test finale annulla tutto con un errore voluto.

-- 1) Stato strutturale: deve risultare
--    funzioni_auth = 2  (admin_andamento e admin_iscritti_avvisi, solo utenti registrati)
--    funzioni_anon = 0
select
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('admin_andamento', 'admin_iscritti_avvisi')
      and has_function_privilege('authenticated', p.oid, 'EXECUTE')) as funzioni_auth,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('admin_andamento', 'admin_iscritti_avvisi')
      and has_function_privilege('anon', p.oid, 'EXECUTE'))          as funzioni_anon;

-- 2) Test funzionale simulato. Deve finire con
--    ERROR: TUTTI I TEST BLOCCO 13 OK (annullato)
do $$
declare
  v_a     uuid := 'b13b13b1-0000-4000-8000-0000000000a1';
  v_ua    uuid := 'b13b13b1-0000-4000-8000-000000000001';
  v_uadm  uuid := 'b13b13b1-0000-4000-8000-000000000002';
  v_oggi  date := (now() at time zone 'Europe/Rome')::date;
  v_m     uuid;
  v_ok    boolean;
  v_r     record;
  v_j     jsonb;
begin
  insert into auth.users (id, email, raw_user_meta_data) values
    (v_ua, 'test-a-b13@example.invalid', '{}'),
    (v_uadm, 'test-adm-b13@example.invalid', '{}');
  update public.profilo_utenti set ruolo = 'agenzia' where id = v_ua;
  update public.profilo_utenti set ruolo = 'admin' where id = v_uadm;
  -- Dal blocco 14 conta solo riservato.super_admin.
  if to_regclass('riservato.super_admin') is not null then
    execute 'insert into riservato.super_admin (utente_id) values ($1)' using v_uadm;
  end if;
  insert into public.agenzie (id, user_id, nome, indirizzo, telefono, email)
    values (v_a, v_ua, 'Agenzia Test B13', 'Via Prova 13, Modena', '059 000013', 'b13@example.invalid');
  insert into public.manifesti (agenzia_id, nome_defunto, comune, rito, data_morte, funerale_data, pubblicato)
    values (v_a, 'Cruscotto Uno', 'Modena', 'Civile', 'x', v_oggi + 1, true) returning id into v_m;
  insert into public.manifesti_visite (manifesto_id, giorno, origine, conteggio) values
    (v_m, v_oggi, 'link', 5), (v_m, v_oggi, 'qr', 3), (v_m, v_oggi, 'avviso', 2),
    (v_m, v_oggi - 60, 'qr', 100);
  insert into public.avvisi_iscrizioni (endpoint, p256dh, auth, comuni) values
    ('https://push.example.invalid/b13-1', repeat('A', 87), repeat('B', 22), array['ZZB13 Uno', 'ZZB13 Due']),
    ('https://push.example.invalid/b13-2', repeat('C', 87), repeat('D', 22), array['ZZB13 Uno']);

  -- AGENZIA (non admin): rifiutata ------------------------------------------
  perform set_config('request.jwt.claims', json_build_object('sub', v_ua, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  v_ok := false;
  begin perform * from public.admin_andamento(30); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: admin_andamento aperta a un non admin'; end if;
  v_ok := false;
  begin perform public.admin_iscritti_avvisi(); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: admin_iscritti_avvisi aperta a un non admin'; end if;

  -- ANONIMO: nessun permesso --------------------------------------------------
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '', true);
  v_ok := false;
  begin perform * from public.admin_andamento(30); exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: admin_andamento eseguibile da anon'; end if;

  -- ADMIN ----------------------------------------------------------------------
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_uadm, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  select * into v_r from public.admin_andamento(30) where agenzia_id = v_a;
  if v_r.manifesti_periodo <> 1 or v_r.aperture_periodo <> 10 or v_r.aperture_qr <> 3 or v_r.aperture_avviso <> 2 then
    raise exception 'FALLITO: admin_andamento 30 giorni (%)', row_to_json(v_r);
  end if;
  select * into v_r from public.admin_andamento(365) where agenzia_id = v_a;
  if v_r.aperture_periodo <> 110 or v_r.aperture_qr <> 103 then
    raise exception 'FALLITO: admin_andamento 365 giorni (%)', row_to_json(v_r);
  end if;

  v_j := public.admin_iscritti_avvisi();
  if (v_j->>'totale')::int < 2
     or not (v_j->'per_comune' @> '[{"comune": "ZZB13 Uno", "iscritti": 2}]'::jsonb)
     or not (v_j->'per_comune' @> '[{"comune": "ZZB13 Due", "iscritti": 1}]'::jsonb) then
    raise exception 'FALLITO: admin_iscritti_avvisi (%)', v_j;
  end if;

  raise exception 'TUTTI I TEST BLOCCO 13 OK (annullato)';
end $$;
