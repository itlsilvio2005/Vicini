-- VERIFICA BLOCCO 17 — da eseguire nel SQL Editor DOPO applica_blocco17.sql.
-- Non lascia dati: il test finale annulla tutto con un errore voluto.

-- 1) Stato strutturale: deve risultare
--    colonne_pensieri = 4   (privato, respinto_il, approvato_il, modificato_il)
--    tabelle_rls      = 3   (pensieri_riservati, agenzia_fiscali, riservato.agenzia_utenti)
--    anon_su_riservate = 0  (anon non ha NESSUN privilegio su pensieri_riservati e agenzia_fiscali)
--    funzioni_ok      = 9   (nuove funzioni del blocco presenti)
--    anon_esegue      = 2   (solo lascia_pensiero e sedi_pubbliche sono eseguibili da anon)
select
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'pensieri'
    and column_name in ('privato', 'respinto_il', 'approvato_il', 'modificato_il')) as colonne_pensieri,
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relrowsecurity and ((n.nspname = 'public' and c.relname in ('pensieri_riservati', 'agenzia_fiscali'))
       or (n.nspname = 'riservato' and c.relname = 'agenzia_utenti'))) as tabelle_rls,
  (select count(*) from information_schema.role_table_grants where table_schema = 'public'
    and table_name in ('pensieri_riservati', 'agenzia_fiscali') and grantee = 'anon') as anon_su_riservate,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('agenzia_modifica_pensiero', 'admin_agenzia', 'agenzia_utenti_elenco',
      'agenzia_invita_utente', 'agenzia_imposta_utente', 'accetta_inviti_agenzia', 'admin_imposta_piano', 'sedi_pubbliche', 'lascia_pensiero')) as funzioni_ok,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('agenzia_modifica_pensiero', 'admin_agenzia', 'agenzia_utenti_elenco',
      'agenzia_invita_utente', 'agenzia_imposta_utente', 'accetta_inviti_agenzia', 'admin_imposta_piano', 'sedi_pubbliche', 'lascia_pensiero')
      and has_function_privilege('anon', p.oid, 'execute')) as anon_esegue;

-- 2) Test funzionale simulato. Deve finire con
--    ERROR: TUTTI I TEST BLOCCO 17 OK (annullato)
do $$
declare
  v_a    uuid := 'b17b17b1-0000-4000-8000-0000000000a1';
  v_b    uuid := 'b17b17b1-0000-4000-8000-0000000000a2';
  v_ua   uuid := 'b17b17b1-0000-4000-8000-000000000001';  -- titolare A
  v_ub   uuid := 'b17b17b1-0000-4000-8000-000000000002';  -- titolare B
  v_us   uuid := 'b17b17b1-0000-4000-8000-000000000003';  -- collaboratore (staff) di A
  v_uadm uuid := 'b17b17b1-0000-4000-8000-000000000004';  -- super-admin
  v_uag  uuid := 'b17b17b1-0000-4000-8000-000000000005';  -- collaboratore (admin) di A
  v_ux   uuid := 'b17b17b1-0000-4000-8000-000000000006';  -- utente qualunque non invitato
  v_oggi date := (now() at time zone 'Europe/Rome')::date;
  v_m    uuid;
  v_mb   uuid;
  v_p1   uuid;
  v_p2   uuid;
  v_p3   uuid;
  v_pb   uuid;
  v_ok   boolean;
  v_j    jsonb;
  v_n    bigint;
  v_txt  text;
  v_inv  uuid;
  v_invs uuid;
  v_sede uuid;
begin
  insert into auth.users (id, email, raw_user_meta_data) values
    (v_ua,   'titolare-a-b17@example.invalid', '{}'),
    (v_ub,   'titolare-b-b17@example.invalid', '{}'),
    (v_us,   'staff-b17@example.invalid',      '{}'),
    (v_uadm, 'super-b17@example.invalid',      '{}'),
    (v_uag,  'admin2-b17@example.invalid',     '{}'),
    (v_ux,   'estraneo-b17@example.invalid',   '{}');
  update public.profilo_utenti set ruolo = 'agenzia' where id in (v_ua, v_ub);
  update public.profilo_utenti set ruolo = 'admin' where id = v_uadm;
  insert into riservato.super_admin (utente_id, nota) values (v_uadm, 'test');
  insert into public.agenzie (id, user_id, nome, indirizzo, telefono, email, scheda_pubblica)
    values (v_a, v_ua, 'Agenzia A B17', 'Via A 1, Modena', '059 000001', 'a17@example.invalid', true),
           (v_b, v_ub, 'Agenzia B B17', 'Via B 1, Modena', '059 000002', 'b17@example.invalid', true);
  insert into public.manifesti (agenzia_id, nome_defunto, comune, rito, data_morte, funerale_data, funerale_ora, funerale_luogo, pubblicato)
    values (v_a, 'Cordogli Uno', 'Modena', 'Civile', 'x', v_oggi + 1, '10:00', 'Chiesa', true) returning id into v_m;
  insert into public.manifesti (agenzia_id, nome_defunto, comune, rito, data_morte, funerale_data, funerale_ora, funerale_luogo, pubblicato)
    values (v_b, 'Cordogli Altri', 'Modena', 'Civile', 'x', v_oggi + 1, '11:00', 'Chiesa', true) returning id into v_mb;

  -- ANONIMO: invio con "solo famiglia" e recapito -------------------------------------
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.headers', '{"x-forwarded-for": "198.51.100.17"}', true);
  perform public.lascia_pensiero(v_m::text, 'Mario', 'Amico', 'Pensiero pubblico di prova', null, false, null);
  perform public.lascia_pensiero(v_m::text, 'Luisa', 'Cugina', 'Pensiero riservato alla famiglia', null, true, 'luisa@example.invalid');
  v_ok := false;
  begin perform public.lascia_pensiero(v_m::text, 'Pino', null, 'Recapito sbagliato qui', null, false, 'non-un-recapito'); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: recapito non valido accettato'; end if;
  perform set_config('role', 'postgres', true);
  select id into v_p1 from public.pensieri where manifesto_id = v_m and nome = 'Mario';
  select id into v_p2 from public.pensieri where manifesto_id = v_m and nome = 'Luisa';
  if v_p1 is null or v_p2 is null then raise exception 'FALLITO: pensieri non salvati'; end if;
  if (select approvato from public.pensieri where id = v_p2) then raise exception 'FALLITO: pensiero nato approvato'; end if;
  if not (select privato from public.pensieri where id = v_p2) then raise exception 'FALLITO: privato non salvato'; end if;
  if (select recapito from public.pensieri_riservati where pensiero_id = v_p2) <> 'luisa@example.invalid' then
    raise exception 'FALLITO: recapito non salvato';
  end if;
  insert into public.pensieri (manifesto_id, nome, testo) values (v_m, 'Terzo', 'Terzo pensiero di prova') returning id into v_p3;
  insert into public.pensieri (manifesto_id, nome, testo) values (v_mb, 'Altrui', 'Pensiero di un altro manifesto') returning id into v_pb;

  -- ANONIMO: non legge nulla di riservato, né cordogli privati o non approvati --------
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '', true);
  v_ok := false;
  begin perform count(*) from public.pensieri_riservati; exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: anon legge pensieri_riservati'; end if;
  v_ok := false;
  begin perform count(*) from public.agenzia_fiscali; exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: anon legge agenzia_fiscali'; end if;
  v_ok := false;
  begin perform * from public.agenzia_pensieri(); exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: agenzia_pensieri eseguibile da anon'; end if;
  v_ok := false;
  begin perform * from public.agenzia_utenti_elenco(); exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: elenco utenti eseguibile da anon'; end if;
  v_ok := false;
  begin perform public.accetta_inviti_agenzia(); exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: accetta inviti eseguibile da anon'; end if;

  -- AGENZIA A (titolare): moderazione ---------------------------------------------------
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_ua, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  select count(*) into v_n from public.agenzia_pensieri();
  if v_n <> 3 then raise exception 'FALLITO: agenzia_pensieri = % (attesi 3, non quello di B)', v_n; end if;
  select recapito into v_txt from public.agenzia_pensieri() where pensiero_id = v_p2;
  if v_txt <> 'luisa@example.invalid' then raise exception 'FALLITO: il titolare non vede il recapito'; end if;
  if exists (select 1 from public.agenzia_pensieri() where pensiero_id = v_pb) then raise exception 'FALLITO: cordoglio di un altro manifesto visibile'; end if;
  perform public.agenzia_modera_pensiero(v_p1, 'approva');
  perform public.agenzia_modera_pensiero(v_p2, 'approva');
  perform public.agenzia_modera_pensiero(v_p3, 'rifiuta');
  select stato into v_txt from public.agenzia_pensieri() where pensiero_id = v_p3;
  if v_txt <> 'respinto' then raise exception 'FALLITO: stato respinto = %', v_txt; end if;
  select stato into v_txt from public.agenzia_pensieri() where pensiero_id = v_p1;
  if v_txt <> 'approvato' then raise exception 'FALLITO: stato approvato = %', v_txt; end if;
  if (select approvato_il from public.agenzia_pensieri() where pensiero_id = v_p1) is null then raise exception 'FALLITO: data di approvazione mancante'; end if;
  if (select approvato_il from public.agenzia_pensieri() where pensiero_id = v_p3) is not null then raise exception 'FALLITO: data di approvazione su un respinto'; end if;
  -- respinto poi riapprovato: torna approvato e non più respinto
  perform public.agenzia_modera_pensiero(v_p3, 'approva');
  select stato into v_txt from public.agenzia_pensieri() where pensiero_id = v_p3;
  if v_txt <> 'approvato' then raise exception 'FALLITO: respinto riapprovato = %', v_txt; end if;
  perform public.agenzia_modera_pensiero(v_p3, 'rifiuta');
  -- correzione refusi: solo testo, originale conservato e riservato
  perform public.agenzia_modifica_pensiero(v_p1, 'Pensiero pubblico di prova, corretto');
  if (select testo from public.agenzia_pensieri() where pensiero_id = v_p1) <> 'Pensiero pubblico di prova, corretto' then raise exception 'FALLITO: refuso non corretto'; end if;
  if (select modificato_il from public.agenzia_pensieri() where pensiero_id = v_p1) is null then raise exception 'FALLITO: data di modifica mancante'; end if;
  v_ok := false;
  begin perform public.agenzia_modifica_pensiero(v_p1, 'https://spam.example link'); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: la correzione accetta un link'; end if;
  -- l'agenzia B non tocca i cordogli di A
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_ub, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  v_ok := false;
  begin perform public.agenzia_modera_pensiero(v_p1, 'elimina'); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: B elimina un cordoglio di A'; end if;
  v_ok := false;
  begin perform public.agenzia_modifica_pensiero(v_p1, 'Testo manomesso da B'); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: B modifica un cordoglio di A'; end if;
  v_ok := false;
  begin update public.pensieri set respinto_il = null, privato = false where id = v_p2; get diagnostics v_n = row_count; if v_n = 0 then v_ok := true; end if;
  exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: B aggiorna direttamente pensieri'; end if;
  if exists (select 1 from public.agenzia_pensieri() where pensiero_id in (v_p1, v_p2, v_p3)) then raise exception 'FALLITO: B vede i cordogli di A'; end if;

  -- PUBBLICO (autenticato qualunque e anon): solo approvati e non privati, non respinti ----
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_ux, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  v_ok := false;
  begin perform count(*) from public.pensieri; exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: authenticated legge la tabella pensieri'; end if;
  select count(*) into v_n from public.pensieri_pubblici() where manifesto_id = v_m;
  if v_n <> 1 then raise exception 'FALLITO: pensieri_pubblici = %', v_n; end if;
  v_ok := false;
  begin perform count(*) from public.pensieri_riservati; exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: authenticated legge pensieri_riservati'; end if;
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
  perform set_config('role', 'anon', true);
  select count(*) into v_n from public.pensieri_pubblici() where manifesto_id = v_m;
  if v_n <> 1 then raise exception 'FALLITO: anon vede % cordogli (atteso 1)', v_n; end if;
  -- La pagina della famiglia (token) vede i privati ma non i respinti
  perform set_config('role', 'postgres', true);
  insert into public.famiglia_accessi (manifesto_id, token) values (v_m, 'token-b17-test');
  perform set_config('role', 'anon', true);
  select count(*) into v_n from public.famiglia_pensieri('token-b17-test');
  if v_n <> 2 then raise exception 'FALLITO: la famiglia vede % cordogli (attesi 2: pubblico e privato, non il respinto)', v_n; end if;
  perform set_config('role', 'postgres', true);

  -- ADMIN: i respinti non contano come "in attesa" ------------------------------------------
  perform set_config('request.jwt.claims', json_build_object('sub', v_uadm, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  if exists (select 1 from public.admin_cordogli(v_a, true, 50) where pensiero_id = v_p3) then raise exception 'FALLITO: un respinto risulta in attesa per il super-admin'; end if;

  -- DATI FISCALI ------------------------------------------------------------------------------
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_ua, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  insert into public.agenzia_fiscali (agenzia_id, ragione_sociale, partita_iva, codice_fiscale, codice_sdi, pec, legale_rappresentante)
    values (v_a, 'Agenzia A S.r.l.', '12345678901', '12345678901', 'ABC1234', 'a@pec.example.invalid', 'Mario Rossi');
  v_ok := false;
  begin update public.agenzia_fiscali set partita_iva = '123' where agenzia_id = v_a; exception when check_violation then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: partita IVA non valida accettata'; end if;
  v_ok := false;
  begin update public.agenzia_fiscali set codice_sdi = 'TROPPOLUNGO' where agenzia_id = v_a; exception when check_violation then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: codice SDI non valido accettato'; end if;
  v_ok := false;
  begin insert into public.agenzia_fiscali (agenzia_id, ragione_sociale) values (v_b, 'Presa in nome di B'); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: A scrive i dati fiscali di B'; end if;
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_ub, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  select count(*) into v_n from public.agenzia_fiscali;
  if v_n <> 0 then raise exception 'FALLITO: B legge % righe fiscali di A', v_n; end if;
  update public.agenzia_fiscali set pec = 'b@pec.example.invalid' where agenzia_id = v_a;
  perform set_config('role', 'postgres', true);
  if (select pec from public.agenzia_fiscali where agenzia_id = v_a) <> 'a@pec.example.invalid' then raise exception 'FALLITO: B ha modificato i dati fiscali di A'; end if;
  -- il super-admin legge, ma anon e non-admin no (già verificati sopra)
  perform set_config('request.jwt.claims', json_build_object('sub', v_uadm, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  select count(*) into v_n from public.agenzia_fiscali;
  if v_n <> 1 then raise exception 'FALLITO: il super-admin non legge i dati fiscali'; end if;
  -- l'agenzia non può promuoversi di piano né vederlo cambiare da sola
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_ua, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  v_ok := false;
  begin perform public.admin_imposta_piano(v_a, 'gruppo'); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: un''agenzia imposta il proprio piano'; end if;
  if public.mia_configurazione_agenzia()->>'piano' <> 'pilota' then raise exception 'FALLITO: piano predefinito'; end if;
  if public.mia_configurazione_agenzia()->>'ruolo_agenzia' <> 'titolare' then raise exception 'FALLITO: ruolo del titolare'; end if;
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_uadm, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  perform public.admin_imposta_piano(v_a, 'pro');
  v_ok := false;
  begin perform public.admin_imposta_piano(v_a, 'gratis-per-sempre'); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: piano non valido accettato'; end if;

  -- SEDI ---------------------------------------------------------------------------------------
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_ua, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  insert into public.agenzia_sedi (agenzia_id, nome, indirizzo, comune, telefono, email, lat, lng)
    values (v_a, 'Filiale Carpi', 'Via Carpi 5', 'Carpi', '059 111111', 'carpi@example.invalid', 44.78, 10.88) returning id into v_sede;
  insert into public.agenzia_sedi (agenzia_id, nome, indirizzo, pubblica) values (v_a, 'Sede interna', 'Via Segreta 1', false);
  v_ok := false;
  begin insert into public.agenzia_sedi (agenzia_id, nome, lat) values (v_a, 'Coordinata sola', 44.0); exception when check_violation then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: latitudine senza longitudine accettata'; end if;
  v_ok := false;
  begin insert into public.agenzia_sedi (agenzia_id, nome) values (v_b, 'Sede in nome di B'); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: A crea una sede per B'; end if;
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_ub, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  select count(*) into v_n from public.agenzia_sedi;
  if v_n <> 0 then raise exception 'FALLITO: B legge % sedi di A', v_n; end if;
  delete from public.agenzia_sedi where id = v_sede;
  update public.agenzia_sedi set nome = 'Rubata' where id = v_sede;
  perform set_config('role', 'postgres', true);
  if (select nome from public.agenzia_sedi where id = v_sede) <> 'Filiale Carpi' then raise exception 'FALLITO: B ha toccato una sede di A'; end if;
  -- pubblico: solo sedi pubbliche e solo i campi pubblici (niente email)
  perform set_config('request.jwt.claims', '', true);
  perform set_config('role', 'anon', true);
  select count(*) into v_n from public.sedi_pubbliche(v_a);
  if v_n <> 1 then raise exception 'FALLITO: sedi_pubbliche = % (atteso 1)', v_n; end if;
  if (select to_jsonb(s)::text from public.sedi_pubbliche(v_a) s) like '%carpi@example%' then raise exception 'FALLITO: email della sede esposta'; end if;
  v_ok := false;
  begin perform count(*) from public.agenzia_sedi; exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: anon legge agenzia_sedi'; end if;

  -- UTENTI E OPERATORI ---------------------------------------------------------------------------
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_ua, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  v_inv := public.agenzia_invita_utente('Staff-B17@Example.invalid', 'agency_staff');
  v_invs := public.agenzia_invita_utente('admin2-b17@example.invalid', 'agency_admin');
  v_ok := false;
  begin perform public.agenzia_invita_utente('staff-b17@example.invalid', 'agency_staff'); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: doppio invito accettato'; end if;
  v_ok := false;
  begin perform public.agenzia_invita_utente('titolare-a-b17@example.invalid', 'agency_admin'); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: invito al titolare accettato'; end if;
  v_ok := false;
  begin perform public.agenzia_invita_utente('x@example.invalid', 'super_admin'); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: ruolo inesistente accettato'; end if;
  select count(*) into v_n from public.agenzia_utenti_elenco();
  if v_n <> 3 then raise exception 'FALLITO: elenco utenti = % (titolare + 2 inviti)', v_n; end if;
  if not (select proprietario from public.agenzia_utenti_elenco() order by proprietario desc limit 1) then raise exception 'FALLITO: titolare non in testa'; end if;
  -- operatori: titolare crea, l'altra agenzia no
  insert into public.agenzia_operatori (agenzia_id, nome, telefono) values (v_a, 'Operatore Uno', '333 1234567');
  v_ok := false;
  begin insert into public.agenzia_operatori (agenzia_id, nome, telefono) values (v_a, 'Telefono finto', 'abc'); exception when check_violation then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: telefono operatore non valido accettato'; end if;

  -- Un estraneo (non invitato) non entra: nessuna agenzia, nessun invito accettato
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_ux, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  if public.accetta_inviti_agenzia() <> 0 then raise exception 'FALLITO: un estraneo accetta inviti altrui'; end if;
  if public.gestisce_agenzia(v_a) then raise exception 'FALLITO: un estraneo gestisce l''agenzia'; end if;
  v_ok := false;
  begin perform * from public.agenzia_utenti_elenco(); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: un estraneo legge l''elenco utenti'; end if;
  v_ok := false;
  begin perform public.agenzia_invita_utente('io@example.invalid'); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: un estraneo invita utenti'; end if;
  v_ok := false;
  begin perform public.agenzia_imposta_utente(v_inv, 'revoca'); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: un estraneo revoca un utente di A'; end if;
  if (select count(*) from public.mia_agenzia()) <> 0 then raise exception 'FALLITO: un estraneo ha una mia_agenzia'; end if;

  -- Collaboratore STAFF: accetta l'invito, entra nell'area, ma non cambia dati sensibili
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_us, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  if public.gestisce_agenzia(v_a) then raise exception 'FALLITO: lo staff gestisce l''agenzia prima di accettare'; end if;
  if public.accetta_inviti_agenzia() <> 1 then raise exception 'FALLITO: lo staff non accetta l''invito'; end if;
  if not public.gestisce_agenzia(v_a) then raise exception 'FALLITO: lo staff non gestisce l''agenzia dopo l''invito'; end if;
  if public.gestisce_agenzia(v_b) then raise exception 'FALLITO: lo staff gestisce un''altra agenzia'; end if;
  if public.admin_agenzia(v_a) then raise exception 'FALLITO: lo staff è amministratore'; end if;
  if (select id from public.mia_agenzia()) <> v_a then raise exception 'FALLITO: mia_agenzia dello staff'; end if;
  v_j := public.mia_configurazione_agenzia();
  if v_j->>'stato' <> 'attiva' or v_j->>'ruolo_agenzia' <> 'agency_staff' then raise exception 'FALLITO: configurazione dello staff = %', v_j; end if;
  if (public.agenzia_report(30)->'kpi') is null then raise exception 'FALLITO: lo staff non vede il report'; end if;
  if (select count(*) from public.agenzia_pensieri()) <> 3 then raise exception 'FALLITO: lo staff non vede i cordogli di A'; end if;
  perform public.agenzia_modera_pensiero(v_p3, 'attesa');
  v_ok := false;
  begin perform * from public.agenzia_utenti_elenco(); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: lo staff legge l''elenco utenti'; end if;
  v_ok := false;
  begin perform public.agenzia_invita_utente('altro@example.invalid'); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: lo staff invita utenti'; end if;
  v_ok := false;
  begin insert into public.agenzia_sedi (agenzia_id, nome) values (v_a, 'Sede dello staff'); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: lo staff crea sedi'; end if;
  v_ok := false;
  begin insert into public.agenzia_operatori (agenzia_id, nome) values (v_a, 'Operatore dello staff'); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: lo staff crea operatori'; end if;
  select count(*) into v_n from public.agenzia_fiscali;
  if v_n <> 0 then raise exception 'FALLITO: lo staff legge i dati fiscali'; end if;
  if (select count(*) from public.agenzia_sedi) <> 2 or (select count(*) from public.agenzia_operatori) <> 1 then
    raise exception 'FALLITO: lo staff non legge sedi e operatori (servono all''editor)';
  end if;
  -- lo staff non sceglie il proprio ruolo
  v_ok := false;
  begin perform public.agenzia_imposta_utente(v_inv, 'ruolo', 'agency_admin'); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: lo staff si promuove'; end if;
  -- e può pubblicare solo per la sua agenzia
  v_ok := false;
  begin insert into public.manifesti (agenzia_id, nome_defunto, comune, rito, data_morte, pubblicato) values (v_b, 'Intruso', 'Modena', 'Civile', 'x', false); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: lo staff scrive manifesti di B'; end if;
  insert into public.manifesti (agenzia_id, nome_defunto, comune, rito, data_morte, pubblicato) values (v_a, 'Bozza dello staff', 'Modena', 'Civile', 'x', false);

  -- Collaboratore ADMIN: gestisce utenti, sedi, operatori e dati fiscali della propria impresa
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_uag, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  if public.accetta_inviti_agenzia() <> 1 then raise exception 'FALLITO: l''admin non accetta l''invito'; end if;
  if not public.admin_agenzia(v_a) then raise exception 'FALLITO: l''admin non è amministratore'; end if;
  insert into public.agenzia_sedi (agenzia_id, nome) values (v_a, 'Sede creata dall''admin');
  insert into public.agenzia_operatori (agenzia_id, nome) values (v_a, 'Operatore creato dall''admin');
  update public.agenzia_fiscali set referente_aziendale = 'Anna Verdi' where agenzia_id = v_a;
  if (select referente_aziendale from public.agenzia_fiscali where agenzia_id = v_a) <> 'Anna Verdi' then raise exception 'FALLITO: l''admin non modifica i dati fiscali'; end if;
  perform public.agenzia_imposta_utente(v_inv, 'ruolo', 'agency_admin');
  perform public.agenzia_imposta_utente(v_inv, 'ruolo', 'agency_staff');
  if (select count(*) from public.agenzia_utenti_elenco()) <> 3 then raise exception 'FALLITO: elenco utenti dell''admin'; end if;
  -- revoca: lo staff perde subito l'accesso
  perform public.agenzia_imposta_utente(v_inv, 'revoca');
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_us, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  if public.gestisce_agenzia(v_a) then raise exception 'FALLITO: lo staff revocato gestisce ancora l''agenzia'; end if;
  if public.mia_configurazione_agenzia()->>'stato' <> 'non_agenzia' then raise exception 'FALLITO: configurazione dello staff revocato'; end if;
  -- l'invito revocato si può rifare
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_ua, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  perform public.agenzia_invita_utente('staff-b17@example.invalid', 'agency_staff');

  -- SUPER-ADMIN: legge e gestisce sedi/operatori di tutte le imprese
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_uadm, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  if (select count(*) from public.agenzia_sedi) <> 3 then raise exception 'FALLITO: il super-admin non legge le sedi'; end if;
  update public.agenzia_operatori set nome = 'Corretto dal super-admin' where agenzia_id = v_a and nome = 'Operatore Uno';

  -- SOSPENSIONE: se il titolare viene sospeso, anche i collaboratori perdono l'accesso
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_uag, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  if not public.gestisce_agenzia(v_a) then raise exception 'FALLITO: admin collaboratore prima della sospensione'; end if;
  perform set_config('role', 'postgres', true);
  insert into riservato.stato_agenzie (utente_id, stato) values (v_ua, 'sospesa');
  perform set_config('request.jwt.claims', json_build_object('sub', v_uag, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  if public.gestisce_agenzia(v_a) then raise exception 'FALLITO: l''agenzia sospesa è gestita dai collaboratori'; end if;

  raise exception 'TUTTI I TEST BLOCCO 17 OK (annullato)';
end $$;
