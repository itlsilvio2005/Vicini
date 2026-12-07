-- VERIFICA BLOCCO 16 — da eseguire nel SQL Editor DOPO applica_blocco16.sql.
-- Non lascia dati: il test finale annulla tutto con un errore voluto.

-- 1) Stato strutturale: deve risultare
--    funzioni_ok = 4  (agenzia_report, agenzia_invia_richiesta a 5 parametri,
--                     agenzia_mie_richieste, admin_richieste_servizi)
--    anon_esegue = 0  (nessuna di queste è eseguibile da anon)
--    moduli      = 8  (chiavi dei servizi attivabili)
--    colonna_urgenza = 1
select
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('agenzia_report', 'agenzia_invia_richiesta', 'agenzia_mie_richieste', 'admin_richieste_servizi')) as funzioni_ok,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('agenzia_report', 'agenzia_invia_richiesta', 'agenzia_mie_richieste', 'admin_richieste_servizi')
      and has_function_privilege('anon', p.oid, 'execute')) as anon_esegue,
  (select array_length(riservato.moduli_validi(), 1)) as moduli,
  (select count(*) from information_schema.columns
    where table_schema = 'riservato' and table_name = 'richieste_agenzie' and column_name = 'urgenza') as colonna_urgenza;

-- 2) Test funzionale simulato. Deve finire con
--    ERROR: TUTTI I TEST BLOCCO 16 OK (annullato)
do $$
declare
  v_a     uuid := 'b16b16b1-0000-4000-8000-0000000000a1';
  v_a2    uuid := 'b16b16b1-0000-4000-8000-0000000000a2';
  v_ua    uuid := 'b16b16b1-0000-4000-8000-000000000001';
  v_ua2   uuid := 'b16b16b1-0000-4000-8000-000000000002';
  v_uadm  uuid := 'b16b16b1-0000-4000-8000-000000000003';
  v_oggi  date := (now() at time zone 'Europe/Rome')::date;
  v_m1    uuid;
  v_m2    uuid;
  v_m3    uuid;
  v_ok    boolean;
  v_j     jsonb;
  v_id    bigint;
  v_txt   text;
begin
  insert into auth.users (id, email, raw_user_meta_data) values
    (v_ua,   'test-a-b16@example.invalid',   '{}'),
    (v_ua2,  'test-a2-b16@example.invalid',  '{}'),
    (v_uadm, 'test-adm-b16@example.invalid', '{}');
  update public.profilo_utenti set ruolo = 'agenzia' where id in (v_ua, v_ua2);
  update public.profilo_utenti set ruolo = 'admin' where id = v_uadm;
  insert into riservato.super_admin (utente_id, nota) values (v_uadm, 'test');
  insert into public.agenzie (id, user_id, nome, indirizzo, telefono, email)
    values (v_a,  v_ua,  'Agenzia Test B16',  'Via Prova 16, Modena', '059 000016', 'b16@example.invalid'),
           (v_a2, v_ua2, 'Altra Agenzia B16', 'Via Altra 16, Modena', '059 000017', 'b16b@example.invalid');
  insert into public.manifesti (agenzia_id, nome_defunto, comune, rito, data_morte, funerale_data, funerale_ora, funerale_luogo, pubblicato)
    values (v_a, 'Report Uno', 'Modena', 'Civile', 'x', v_oggi + 1, '10:00', 'Chiesa', true) returning id into v_m1;
  insert into public.manifesti (agenzia_id, nome_defunto, comune, rito, data_morte, funerale_data, funerale_ora, funerale_luogo, pubblicato)
    values (v_a, 'Report Due', 'Modena', 'Civile', 'x', v_oggi + 1, '11:00', 'Chiesa', true) returning id into v_m2;
  insert into public.manifesti (agenzia_id, nome_defunto, comune, rito, data_morte, funerale_data, funerale_ora, funerale_luogo, pubblicato)
    values (v_a2, 'Di Altri', 'Modena', 'Civile', 'x', v_oggi + 1, '12:00', 'Chiesa', true) returning id into v_m3;
  -- visite: Uno 7 (oggi) + 5 (60 giorni fa), Due 2, Altri 100
  insert into public.manifesti_visite (manifesto_id, giorno, origine, conteggio) values
    (v_m1, v_oggi, 'link', 4), (v_m1, v_oggi, 'qr', 3), (v_m1, v_oggi - 60, 'link', 5),
    (v_m2, v_oggi, 'link', 2), (v_m3, v_oggi, 'link', 100);
  insert into public.pensieri (manifesto_id, nome, testo, approvato) values
    (v_m1, 'Mario', 'Condoglianze sentite', true), (v_m1, 'Luisa', 'Un abbraccio', false), (v_m3, 'Estraneo', 'Altro manifesto', true);
  insert into public.omaggi_virtuali (manifesto_id, tipo, nome, dispositivo) values
    (v_m1::text, 'fiore', 'A', 'dispositivo-test-0000000001'),
    (v_m2::text, 'rosa', 'B', 'dispositivo-test-0000000002'),
    (v_m3::text, 'candela', 'C', 'dispositivo-test-0000000003');

  -- ANONIMO: nessuna funzione eseguibile ---------------------------------------
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '', true);
  v_ok := false;
  begin perform public.agenzia_report(30); exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: agenzia_report eseguibile da anon'; end if;
  v_ok := false;
  begin perform public.agenzia_invia_richiesta('assistenza', 'Anonimo', null, null, 'alta'); exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: invio richiesta eseguibile da anon'; end if;

  -- AGENZIA ------------------------------------------------------------------------
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_ua, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  v_j := public.agenzia_report(30);
  if (v_j->'kpi'->>'manifesti_pubblicati')::int <> 2 then raise exception 'FALLITO: manifesti_pubblicati = %', v_j->'kpi'; end if;
  if (v_j->'kpi'->>'visite_totali')::int <> 9 then raise exception 'FALLITO: visite_totali (30 gg) = %', v_j->'kpi'; end if;
  if (v_j->'kpi'->>'cordogli_ricevuti')::int <> 2 then raise exception 'FALLITO: cordogli_ricevuti = %', v_j->'kpi'; end if;
  if (v_j->'kpi'->>'omaggi_ricevuti')::int <> 2 then raise exception 'FALLITO: omaggi_ricevuti = %', v_j->'kpi'; end if;
  if jsonb_array_length(v_j->'serie') <> 12 then raise exception 'FALLITO: la serie non ha 12 mesi'; end if;
  if (select sum((x->>'visite')::int) from jsonb_array_elements(v_j->'serie') x) <> 14 then
    raise exception 'FALLITO: visite nella serie = %', v_j->'serie';
  end if;
  if (select sum((x->>'manifesti')::int) from jsonb_array_elements(v_j->'serie') x) <> 2 then
    raise exception 'FALLITO: manifesti nella serie';
  end if;
  if jsonb_array_length(v_j->'top') <> 2 or (v_j->'top'->0->>'id')::uuid <> v_m1 or (v_j->'top'->0->>'visite')::int <> 7 then
    raise exception 'FALLITO: classifica = %', v_j->'top';
  end if;
  if v_j::text like '%Di Altri%' then raise exception 'FALLITO: il report mostra manifesti di un''altra agenzia'; end if;
  -- periodo lungo: entrano le visite di 60 giorni fa
  v_j := public.agenzia_report(90);
  if (v_j->'kpi'->>'visite_totali')::int <> 14 then raise exception 'FALLITO: visite_totali (90 gg) = %', v_j->'kpi'; end if;
  -- periodo fuori scala: viene riportato a 365
  if (public.agenzia_report(100000)->>'giorni')::int <> 365 then raise exception 'FALLITO: limite giorni'; end if;

  -- richieste: vecchia chiamata a 4 parametri ancora valida, urgenza di default
  v_id := public.agenzia_invia_richiesta('modulo', 'Attivazione modulo Monitor', null, 'monitor');
  select urgenza into v_txt from public.agenzia_mie_richieste() where id = v_id;
  if v_txt <> 'normale' then raise exception 'FALLITO: urgenza di default = %', v_txt; end if;
  v_id := public.agenzia_invia_richiesta('assistenza', 'Non carica la foto', 'Dettagli', null, 'alta');
  select urgenza into v_txt from public.agenzia_mie_richieste() where id = v_id;
  if v_txt <> 'alta' then raise exception 'FALLITO: urgenza alta = %', v_txt; end if;
  v_ok := false;
  begin perform public.agenzia_invia_richiesta('assistenza', 'Urgenza finta', null, null, 'urgentissima'); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: urgenza non valida accettata'; end if;
  -- i nuovi moduli sono validi, uno inesistente no
  v_ok := false;
  begin perform public.agenzia_invia_richiesta('modulo', 'Finto', null, 'inesistente'); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: modulo inesistente accettato'; end if;
  perform public.agenzia_invia_richiesta('modulo', 'Attivazione modulo Santini', null, 'santini');
  perform public.agenzia_invia_richiesta('modulo', 'Attivazione modulo Streaming', null, 'streaming');
  perform public.agenzia_invia_richiesta('modulo', 'Attivazione modulo Foto cordogli', null, 'foto_cordogli');
  -- l'altra agenzia non vede le richieste della prima
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_ua2, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  if (select count(*) from public.agenzia_mie_richieste()) <> 0 then raise exception 'FALLITO: richieste di un''altra agenzia visibili'; end if;
  if (public.agenzia_report(30)->'kpi'->>'visite_totali')::int <> 100 then raise exception 'FALLITO: report della seconda agenzia'; end if;

  -- SUPER-ADMIN: vede subito le richieste, con urgenza e agenzia ---------------------
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_uadm, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  select urgenza into v_txt from public.admin_richieste_servizi(null) where oggetto = 'Non carica la foto' and nome_agenzia = 'Agenzia Test B16';
  if v_txt is distinct from 'alta' then raise exception 'FALLITO: il super-admin non vede la richiesta urgente (%)', v_txt; end if;
  if (select count(*) from public.admin_richieste_servizi(null) where nome_agenzia = 'Agenzia Test B16' and tipo = 'modulo') <> 4 then
    raise exception 'FALLITO: richieste modulo visibili al super-admin';
  end if;
  -- ordine: tra le "nuove" l'urgenza alta viene per prima
  if (select oggetto from public.admin_richieste_servizi(null) where nome_agenzia = 'Agenzia Test B16' limit 1) <> 'Non carica la foto' then
    raise exception 'FALLITO: ordinamento per urgenza';
  end if;
  v_j := public.admin_imposta_moduli(v_a, '{"santini": true, "monitor": true}');
  if not (v_j->>'santini')::boolean or (v_j->>'streaming')::boolean then raise exception 'FALLITO: moduli impostati'; end if;
  if (select count(*) from jsonb_object_keys(v_j)) <> 8 then raise exception 'FALLITO: moduli completi = %', v_j; end if;
  -- un'agenzia non può usare le funzioni del super-admin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_ua, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  v_ok := false;
  begin perform * from public.admin_richieste_servizi(null); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: agenzia legge le richieste di tutti'; end if;
  -- la configurazione dell'agenzia mostra i nuovi moduli attivati dal super-admin
  v_j := public.mia_configurazione_agenzia();
  if not (v_j->'moduli'->>'santini')::boolean or (v_j->'moduli'->>'streaming')::boolean then
    raise exception 'FALLITO: mia_configurazione_agenzia = %', v_j;
  end if;

  raise exception 'TUTTI I TEST BLOCCO 16 OK (annullato)';
end $$;
