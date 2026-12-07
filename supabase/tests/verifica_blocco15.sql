-- VERIFICA BLOCCO 15 — da eseguire nel SQL Editor DOPO applica_blocco15.sql.
-- Non lascia dati: il test finale annulla tutto con un errore voluto.

-- 1) Stato strutturale: deve risultare
--    colonne_anon     = 34  (nuovi campi pubblici leggibili da anon)
--    tabelle_rls      = 3   (sedi, operatori, recapiti famiglia: tutte con RLS)
--    anon_su_riservate = 0  (anon non ha NESSUN privilegio sulle 3 tabelle)
--    anon_su_manifesti_privati = 0 (nessuna colonna riservata in manifesti)
select
  (select count(*) from information_schema.column_privileges where table_schema = 'public' and table_name = 'manifesti'
    and grantee = 'anon' and privilege_type = 'SELECT'
    and column_name in ('tipo_avviso','sede_nome','nome','cognome','nome_visualizzato','titolo','seconda_riga','terza_riga','localita',
      'altri_comuni','scadenza_visibilita','citazione','apertura','corpo_testo','firma_impresa','chiusura_feretro_ora',
      'partenza_data','partenza_ora','partenza_luogo','partenza_maps_url','funerale_maps_url','rosario_data','rosario_ora',
      'rosario_luogo','rosario_maps_url','commiato_data','commiato_ora','commiato_maps_url','commiato_posizione',
      'commiato_accompagnamento','camera_ardente_maps_url','mostra_epigrafe','cordogli_nascosti','omaggi_nascosti')) as colonne_anon,
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relrowsecurity
      and c.relname in ('agenzia_sedi', 'agenzia_operatori', 'manifesti_riservati')) as tabelle_rls,
  (select count(*) from information_schema.role_table_grants where table_schema = 'public'
    and table_name in ('agenzia_sedi', 'agenzia_operatori', 'manifesti_riservati') and grantee in ('anon', 'PUBLIC')) as anon_su_riservate,
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'manifesti'
    and column_name ilike any (array['%email%', '%telefono%', '%operator%', '%whatsapp%'])) as anon_su_manifesti_privati;

-- 2) Test funzionale simulato. Deve finire con
--    ERROR: TUTTI I TEST BLOCCO 15 OK (annullato)
do $$
declare
  v_a   uuid := 'b15b15b1-0000-4000-8000-0000000000a1';
  v_ua  uuid := 'b15b15b1-0000-4000-8000-000000000001';
  v_b   uuid := 'b15b15b1-0000-4000-8000-0000000000a2';
  v_ub  uuid := 'b15b15b1-0000-4000-8000-000000000002';
  v_uc  uuid := 'b15b15b1-0000-4000-8000-000000000003';
  v_oggi date := (now() at time zone 'Europe/Rome')::date;
  v_m   uuid;
  v_m2  uuid;
  v_op  uuid;
  v_opb uuid;
  v_n   integer;
  v_ok  boolean;
  v_t   text;
begin
  insert into auth.users (id, email, raw_user_meta_data) values
    (v_ua, 'test-a-b15@example.invalid', '{}'), (v_ub, 'test-b-b15@example.invalid', '{}'), (v_uc, 'test-c-b15@example.invalid', '{}');
  update public.profilo_utenti set ruolo = 'agenzia' where id in (v_ua, v_ub);
  insert into public.agenzie (id, user_id, nome, indirizzo, telefono, email) values
    (v_a, v_ua, 'Agenzia Test B15 A', 'Via Prova 15, Modena', '059 000015', 'b15a@example.invalid'),
    (v_b, v_ub, 'Agenzia Test B15 B', 'Via Prova 16, Modena', '059 000016', 'b15b@example.invalid');

  -- AGENZIA A: crea bozza, sede, operatore, recapiti ---------------------------
  perform set_config('request.jwt.claims', json_build_object('sub', v_ua, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  insert into public.manifesti (agenzia_id, nome_defunto, nome, cognome, nome_visualizzato, comune, rito, tipo_avviso,
      data_morte, funerale_data, funerale_ora, funerale_luogo, citazione, corpo_testo, funerale_maps_url, rosario_data, altri_comuni)
    values (v_a, 'Mario Rossi', 'Mario', 'Rossi', 'Mario Rossi', 'Modena', 'Civile', 'Annuncio',
      '1 dicembre 2026', v_oggi + 1, '10:00', 'Chiesa di Prova', 'Riposa in pace', E'Riga uno\n\nRiga due',
      'https://www.google.com/maps/search/?api=1&query=Chiesa', v_oggi, array['Carpi', 'Formigine'])
    returning id into v_m;
  select pubblicato into v_ok from public.manifesti where id = v_m;
  if v_ok then raise exception 'FALLITO: un manifesto nuovo deve nascere in bozza'; end if;

  insert into public.agenzia_sedi (agenzia_id, nome, indirizzo, comune) values (v_a, 'Sede centrale', 'Via Prova 15', 'Modena');
  insert into public.agenzia_operatori (agenzia_id, nome) values (v_a, 'Operatore Uno') returning id into v_op;
  insert into public.manifesti_riservati (manifesto_id, email_famiglia, telefono_famiglia, operatori)
    values (v_m, array['famiglia@example.invalid'], array['+39 333 1234567'], array[v_op]);

  -- validazioni
  v_ok := false;
  begin insert into public.manifesti_riservati (manifesto_id, email_famiglia) values (v_m, array['non-una-email']);
  exception when others then v_ok := true; end;
  -- (la chiave primaria o il formato devono comunque impedire l'inserimento)
  if not v_ok then raise exception 'FALLITO: email non valida accettata'; end if;
  v_ok := false;
  begin update public.manifesti_riservati set telefono_famiglia = array['abc'] where manifesto_id = v_m;
  exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: telefono non valido accettato'; end if;
  v_ok := false;
  begin update public.manifesti_riservati set operatori = array[gen_random_uuid()] where manifesto_id = v_m;
  exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: operatore inesistente accettato'; end if;
  v_ok := false;
  begin update public.manifesti set funerale_maps_url = 'javascript:alert(1)' where id = v_m;
  exception when check_violation then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: link Maps non https accettato'; end if;
  v_ok := false;
  begin update public.manifesti set tipo_avviso = 'Boh' where id = v_m;
  exception when check_violation then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: tipo avviso non valido accettato'; end if;
  v_ok := false;
  begin update public.manifesti set mostra_epigrafe = true where id = v_m;
  exception when check_violation then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: epigrafe attivata senza immagine'; end if;

  -- la pubblicazione resta bloccata se mancano campi obbligatori (rito/luogo ecc. ci sono, manca nulla): pubblico
  update public.manifesti set pubblicato = true where id = v_m;

  -- AGENZIA B: non vede né scrive nulla di A -----------------------------------
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_ub, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  select count(*) into v_n from public.manifesti_riservati;
  if v_n <> 0 then raise exception 'FALLITO: agenzia B vede i recapiti di A (%)', v_n; end if;
  select count(*) into v_n from public.agenzia_operatori;
  if v_n <> 0 then raise exception 'FALLITO: agenzia B vede gli operatori di A'; end if;
  select count(*) into v_n from public.agenzia_sedi;
  if v_n <> 0 then raise exception 'FALLITO: agenzia B vede le sedi di A'; end if;
  v_ok := false;
  begin insert into public.manifesti_riservati (manifesto_id, email_famiglia) values (v_m, array['intruso@example.invalid']);
  exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: agenzia B scrive recapiti su un manifesto di A'; end if;
  insert into public.agenzia_operatori (agenzia_id, nome) values (v_b, 'Operatore B') returning id into v_opb;
  -- non si può associare un operatore di un'altra agenzia a un proprio manifesto
  perform set_config('role', 'postgres', true);
  insert into public.manifesti (agenzia_id, nome_defunto, comune, rito) values (v_b, 'Luigi Bianchi', 'Modena', 'Civile') returning id into v_m2;
  perform set_config('request.jwt.claims', json_build_object('sub', v_ub, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  v_ok := false;
  begin insert into public.manifesti_riservati (manifesto_id, operatori) values (v_m2, array[v_op]);
  exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: operatore di un''altra agenzia associato'; end if;

  -- UTENTE LOGGATO QUALUNQUE (non agenzia): nessun accesso ----------------------
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_uc, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  select count(*) into v_n from public.manifesti_riservati;
  if v_n <> 0 then raise exception 'FALLITO: utente generico vede i recapiti'; end if;
  select count(*) into v_n from public.manifesti where id = v_m;
  if v_n <> 1 then raise exception 'FALLITO: il manifesto pubblicato non è leggibile'; end if;

  -- ANONIMO ---------------------------------------------------------------------
  perform set_config('role', 'postgres', true);
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '', true);

  select nome_visualizzato into v_t from public.manifesti where id = v_m;
  if v_t <> 'Mario Rossi' then raise exception 'FALLITO: anon non legge i nuovi campi pubblici'; end if;
  select corpo_testo into v_t from public.manifesti where id = v_m;
  if v_t not like 'Riga uno%' then raise exception 'FALLITO: anon non legge il corpo del testo'; end if;

  foreach v_t in array array['public.manifesti_riservati', 'public.agenzia_operatori', 'public.agenzia_sedi'] loop
    v_ok := false;
    begin execute format('select count(*) from %s', v_t);
    exception when insufficient_privilege then v_ok := true; end;
    if not v_ok then raise exception 'FALLITO: anon legge %', v_t; end if;
  end loop;
  v_ok := false;
  begin perform * from public.manifesti_riservati where manifesto_id = v_m;
  exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: anon filtra i recapiti famiglia'; end if;
  v_ok := false;
  begin execute 'select * from public.manifesti where id = $1' using v_m;
  exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: anon fa select * su manifesti'; end if;

  -- CORDOGLI E OMAGGI NASCOSTI ---------------------------------------------------
  perform set_config('role', 'postgres', true);
  insert into public.pensieri (manifesto_id, nome, testo, approvato) values (v_m, 'Ospite', 'Un pensiero di prova', false);
  update public.pensieri set approvato = true where manifesto_id = v_m;
  insert into public.omaggi_virtuali (manifesto_id, tipo, nome, dispositivo) values (v_m::text, 'rosa', 'Ospite', repeat('a', 20));

  perform set_config('role', 'anon', true);
  select count(*) into v_n from public.pensieri_pubblici() where manifesto_id = v_m;
  if v_n <> 1 then raise exception 'FALLITO: pensiero approvato non visibile (%)', v_n; end if;
  select coalesce(sum(totale), 0) into v_n from public.omaggi_conteggi() where omaggi_conteggi.manifesto_id = v_m::text;
  if v_n <> 1 then raise exception 'FALLITO: omaggio non conteggiato (%)', v_n; end if;

  perform set_config('role', 'postgres', true);
  update public.manifesti set cordogli_nascosti = true, omaggi_nascosti = true where id = v_m;
  perform set_config('role', 'anon', true);
  select count(*) into v_n from public.pensieri_pubblici() where manifesto_id = v_m;
  if v_n <> 0 then raise exception 'FALLITO: pensieri ancora esposti con cordogli nascosti'; end if;
  begin
    select count(*) into v_n from public.pensieri where manifesto_id = v_m;
    if v_n <> 0 then raise exception 'FALLITO: la tabella pensieri espone i cordogli nascosti ad anon'; end if;
  exception when insufficient_privilege then null;
  end;
  select coalesce(sum(totale), 0) into v_n from public.omaggi_conteggi() where omaggi_conteggi.manifesto_id = v_m::text;
  if v_n <> 0 then raise exception 'FALLITO: omaggi ancora conteggiati con omaggi nascosti'; end if;

  perform set_config('role', 'postgres', true);
  v_ok := false;
  begin insert into public.pensieri (manifesto_id, nome, testo) values (v_m, 'Altro', 'Nuovo pensiero');
  exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: nuovo pensiero accettato con cordogli nascosti'; end if;
  v_ok := false;
  begin insert into public.omaggi_virtuali (manifesto_id, tipo, nome, dispositivo) values (v_m::text, 'fiore', 'Altro', repeat('b', 20));
  exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: nuovo omaggio accettato con omaggi nascosti'; end if;

  -- SCADENZA PERSONALIZZATA --------------------------------------------------------
  update public.manifesti set cordogli_nascosti = false, omaggi_nascosti = false, funerale_data = v_oggi + 1,
         scadenza_visibilita = v_oggi - 1 where id = v_m;
  perform public.archivia_manifesti_scaduti();
  select pubblicato into v_ok from public.manifesti where id = v_m;
  if v_ok then raise exception 'FALLITO: scadenza personalizzata passata ma manifesto ancora pubblicato'; end if;
  update public.manifesti set pubblicato = true, archiviato_il = null, scadenza_visibilita = v_oggi + 5 where id = v_m;
  perform public.archivia_manifesti_scaduti();
  select pubblicato into v_ok from public.manifesti where id = v_m;
  if not v_ok then raise exception 'FALLITO: manifesto con scadenza futura ritirato'; end if;
  -- senza scadenza resta la regola standard (30 giorni dopo il funerale)
  update public.manifesti set scadenza_visibilita = null where id = v_m;
  perform public.archivia_manifesti_scaduti();
  select pubblicato into v_ok from public.manifesti where id = v_m;
  if not v_ok then raise exception 'FALLITO: la regola standard ritira troppo presto'; end if;

  -- la cancellazione del manifesto porta via anche i recapiti
  delete from public.manifesti where id = v_m;
  select count(*) into v_n from public.manifesti_riservati where manifesto_id = v_m;
  if v_n <> 0 then raise exception 'FALLITO: recapiti rimasti dopo la cancellazione'; end if;

  raise exception 'TUTTI I TEST BLOCCO 15 OK (annullato)';
end $$;
