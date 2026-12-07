-- VERIFICA BLOCCO 7 — da eseguire nel SQL Editor DOPO applica_blocco7.sql.
-- Non lascia dati: il test finale annulla tutto con un errore voluto.

-- 1) Stato strutturale: deve risultare
--    colonne_nuove        = 6
--    anon_colonne_vietate = 0   (user_id, created_at, updated_at di agenzie non leggibili da anon)
--    update_tabella_auth  = 0   (l'agenzia non ha UPDATE su tutta la tabella)
--    regola_elenco_foto   = 0   ("Foto manifesti visibili a tutti" tolta)
--    funzioni_anon        = 9   (come dopo il blocco 6)
--    trigger_nuovi        = 2
--    regole_pubbliche     = Chiunque vede i manifesti archiviati per 12 mesi | Chiunque vede le agenzie approvate
select
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'agenzie'
    and column_name in ('telefono_secondario', 'sito_web', 'comune', 'lat', 'lng', 'scheda_pubblica')) as colonne_nuove,
  (select count(*) from information_schema.column_privileges where table_schema = 'public' and table_name = 'agenzie'
    and grantee = 'anon' and column_name in ('user_id', 'created_at', 'updated_at'))                  as anon_colonne_vietate,
  (select count(*) from information_schema.role_table_grants where table_schema = 'public' and table_name = 'agenzie'
    and grantee = 'authenticated' and privilege_type in ('UPDATE', 'INSERT'))                        as update_tabella_auth,
  (select count(*) from pg_policy where polrelid = 'storage.objects'::regclass
    and polname = 'Foto manifesti visibili a tutti')                                                 as regola_elenco_foto,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'EXECUTE'))                 as funzioni_anon,
  (select count(*) from pg_trigger where tgname in ('trg_agenzie_protezione', 'trg_manifesti_protezione_archivio')) as trigger_nuovi,
  (select string_agg(polname, ' | ' order by polname) from pg_policy
    where polname in ('Chiunque vede le agenzie approvate', 'Chiunque vede i manifesti archiviati per 12 mesi')) as regole_pubbliche;

-- 2) Test funzionale simulato. Deve finire con
--    ERROR: TUTTI I TEST BLOCCO 7 OK (annullato)
do $$
declare
  v_ua   uuid := 'b7b7b7b7-0000-4000-8000-000000000001';  -- titolare agenzia A (approvata)
  v_ub   uuid := 'b7b7b7b7-0000-4000-8000-000000000002';  -- titolare agenzia B (approvata)
  v_uq   uuid := 'b7b7b7b7-0000-4000-8000-000000000003';  -- agenzia in attesa (ruolo privato)
  v_up   uuid := 'b7b7b7b7-0000-4000-8000-000000000004';  -- cittadino
  v_a    uuid := 'b7b7b7b7-0000-4000-8000-0000000000a1';
  v_b    uuid := 'b7b7b7b7-0000-4000-8000-0000000000b1';
  v_q    uuid := 'b7b7b7b7-0000-4000-8000-0000000000c1';
  v_oggi date := (now() at time zone 'Europe/Rome')::date;
  v_base text := 'https://progetto.supabase.co/storage/v1/object/public/';
  v_m_arch uuid; v_m_vecchio uuid; v_m_bozza uuid; v_m_scade uuid;
  v_n int;
  v_ok boolean;
  v_t text;
begin
  -- Dati di prova (annullati alla fine) ---------------------------------------
  insert into auth.users (id, email, raw_user_meta_data) values
    (v_ua, 'test-a-b7@example.invalid', '{}'), (v_ub, 'test-b-b7@example.invalid', '{}'),
    (v_uq, 'test-q-b7@example.invalid', '{}'), (v_up, 'test-p-b7@example.invalid', '{}');
  update public.profilo_utenti set ruolo = 'agenzia' where id in (v_ua, v_ub);
  insert into public.agenzie (id, user_id, nome, indirizzo, telefono, email) values
    (v_a, v_ua, 'Agenzia Test A7', 'Via Prova 1, Modena', '059 000001', 'a7@example.invalid'),
    (v_b, v_ub, 'Agenzia Test B7', 'Via Prova 2, Modena', '059 000002', 'b7@example.invalid'),
    (v_q, v_uq, 'Agenzia Test Q7', 'Via Prova 3, Modena', '059 000003', 'q7@example.invalid');
  update public.agenzie set scheda_pubblica = true where id = v_q;

  insert into public.manifesti (agenzia_id, nome_defunto, comune, rito, data_morte, funerale_data, funerale_ora, funerale_luogo, pubblicato, archiviato_il)
    values (v_b, 'Archiviato Recente', 'Modena', 'Civile', 'x', v_oggi - 40, '10:00', 'Chiesa', false, now() - interval '10 days')
    returning id into v_m_arch;
  insert into public.manifesti (agenzia_id, nome_defunto, comune, rito, data_morte, funerale_data, funerale_ora, funerale_luogo, pubblicato, archiviato_il)
    values (v_b, 'Archiviato Vecchio', 'Modena', 'Civile', 'x', v_oggi - 400, '10:00', 'Chiesa', false, now() - interval '370 days')
    returning id into v_m_vecchio;
  insert into public.manifesti (agenzia_id, nome_defunto, comune, rito, data_morte, funerale_data, funerale_ora, funerale_luogo, pubblicato)
    values (v_a, 'Bozza Test', 'Modena', 'Civile', 'x', v_oggi + 2, '10:00', 'Chiesa', false)
    returning id into v_m_bozza;
  insert into public.manifesti (agenzia_id, nome_defunto, comune, rito, data_morte, funerale_data, funerale_ora, funerale_luogo, pubblicato)
    values (v_a, 'Da Archiviare', 'Modena', 'Civile', 'x', v_oggi - 31, '10:00', 'Chiesa', true)
    returning id into v_m_scade;
  insert into storage.objects (bucket_id, name) values
    ('agenzie-loghi', v_b || '/logo-b.png'), ('manifesti-foto', v_a || '/bozza.jpg');

  -- Il job notturno ritira il manifesto di 31 giorni fa e lo marca archiviato.
  perform public.archivia_manifesti_scaduti();
  select count(*) into v_n from public.manifesti where id = v_m_scade and not pubblicato and archiviato_il is not null;
  if v_n <> 1 then raise exception 'FALLITO: il job non ha archiviato il manifesto scaduto'; end if;

  -- ANONIMO ------------------------------------------------------------------
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('role', 'anon', true);

  -- A: approvata, scheda non attiva, nessun manifesto leggibile -> non visibile... ma ha "Da Archiviare" archiviato da poco -> visibile.
  -- B: approvata, scheda non attiva, archiviato recente -> visibile. Q: in attesa -> mai visibile.
  select count(*) into v_n from public.agenzie where id = v_q;
  if v_n <> 0 then raise exception 'FALLITO: anon vede un''agenzia non approvata'; end if;
  select count(*) into v_n from public.agenzie where id in (v_a, v_b);
  if v_n <> 2 then raise exception 'FALLITO: anon non vede le agenzie approvate con manifesti leggibili (%)', v_n; end if;
  perform id, nome, telefono, telefono_secondario, sito_web, comune, lat, lng, logo_url, descrizione, scheda_pubblica
     from public.agenzie;

  v_ok := false; begin perform user_id from public.agenzie; exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: anon legge user_id delle agenzie'; end if;
  v_ok := false; begin perform created_at from public.agenzie; exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: anon legge created_at delle agenzie'; end if;
  v_ok := false; begin perform * from public.agenzie; exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: anon legge tutte le colonne delle agenzie'; end if;
  v_ok := false; begin update public.agenzie set nome = 'x'; exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: anon modifica le agenzie'; end if;

  -- Manifesti: archiviato recente sì (anche dal link), vecchio no, bozza mai.
  select count(*) into v_n from public.manifesti where id in (v_m_arch, v_m_scade);
  if v_n <> 2 then raise exception 'FALLITO: anon non legge i manifesti archiviati da meno di 12 mesi (%)', v_n; end if;
  perform id, archiviato_il from public.manifesti where id = v_m_arch;
  select count(*) into v_n from public.manifesti where id = v_m_vecchio;
  if v_n <> 0 then raise exception 'FALLITO: anon legge un manifesto archiviato da più di 12 mesi'; end if;
  select count(*) into v_n from public.manifesti where id = v_m_bozza;
  if v_n <> 0 then raise exception 'FALLITO: anon legge una bozza'; end if;

  -- Storage: nessuno elenca le foto (nemmeno quelle delle bozze).
  select count(*) into v_n from storage.objects where bucket_id in ('manifesti-foto', 'agenzie-loghi');
  if v_n <> 0 then raise exception 'FALLITO: anon elenca i file di Storage (%)', v_n; end if;

  -- AGENZIA A ----------------------------------------------------------------
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_ua, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  update public.agenzie
     set nome = 'Agenzia Test A7 srl', telefono = '+39 059 123 4567', telefono_secondario = '333 123 4567',
         sito_web = 'https://www.esempio.it', comune = 'Modena', lat = 44.6471, lng = 10.9252,
         descrizione = 'Descrizione istituzionale.', scheda_pubblica = true,
         logo_url = v_base || 'agenzie-loghi/' || v_a || '/logo-1.png',
         foto_sede_url = v_base || 'agenzie-foto-sede/' || v_a || '/sede-1.webp'
   where id = v_a;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'FALLITO: l''agenzia non aggiorna il proprio profilo'; end if;

  -- Campi protetti: id, titolare, timestamp di sistema.
  v_ok := false; begin update public.agenzie set id = gen_random_uuid() where id = v_a; exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: l''agenzia cambia il proprio id'; end if;
  v_ok := false; begin update public.agenzie set user_id = v_up where id = v_a; exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: l''agenzia cambia il titolare'; end if;
  v_ok := false; begin update public.agenzie set created_at = now() - interval '5 years' where id = v_a; exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: l''agenzia cambia created_at'; end if;
  v_ok := false; begin update public.agenzie set updated_at = now() - interval '5 years' where id = v_a; exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: l''agenzia cambia updated_at'; end if;

  -- Accreditamento (ruolo): nessun permesso di scrittura su profilo_utenti.
  v_ok := false; begin update public.profilo_utenti set ruolo = 'admin' where id = v_ua; exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: l''agenzia modifica il proprio ruolo'; end if;
  v_ok := false; begin perform public.admin_approva_agenzia(v_uq); exception when raise_exception then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: l''agenzia approva un''altra agenzia'; end if;

  -- Profilo di un'altra agenzia: nessuna riga toccata.
  update public.agenzie set nome = 'Dirottata' where id = v_b;
  get diagnostics v_n = row_count;
  if v_n <> 0 then raise exception 'FALLITO: l''agenzia modifica il profilo di un''altra'; end if;
  delete from public.agenzie where id = v_b;
  get diagnostics v_n = row_count;
  if v_n <> 0 then raise exception 'FALLITO: l''agenzia elimina un''altra agenzia'; end if;

  -- Immagini fuori dalla propria cartella o esterne.
  v_ok := false; begin update public.agenzie set logo_url = 'https://sito-esterno.example/logo.png' where id = v_a; exception when invalid_parameter_value then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: logo con indirizzo esterno accettato'; end if;
  v_ok := false; begin update public.agenzie set logo_url = v_base || 'agenzie-loghi/' || v_b || '/logo-b.png' where id = v_a; exception when invalid_parameter_value then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: logo di un''altra agenzia accettato'; end if;
  v_ok := false; begin update public.agenzie set foto_sede_url = v_base || 'agenzie-loghi/' || v_a || '/x.png' where id = v_a; exception when invalid_parameter_value then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: foto sede da un bucket sbagliato accettata'; end if;

  -- Formati.
  v_ok := false; begin update public.agenzie set sito_web = 'javascript:alert(1)' where id = v_a; exception when check_violation then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: sito web non valido accettato'; end if;
  v_ok := false; begin update public.agenzie set telefono = 'chiamaci' where id = v_a; exception when check_violation then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: telefono non valido accettato'; end if;
  v_ok := false; begin update public.agenzie set email = 'non-una-email' where id = v_a; exception when check_violation then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: email non valida accettata'; end if;
  v_ok := false; begin update public.agenzie set lat = 0, lng = 0 where id = v_a; exception when check_violation then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: coordinate fuori dall''Italia accettate'; end if;
  v_ok := false; begin update public.agenzie set lat = 44.6, lng = null where id = v_a; exception when check_violation then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: coordinate a metà accettate'; end if;

  -- Seconda agenzia per un altro utente: vietata.
  v_ok := false;
  begin insert into public.agenzie (user_id, nome, indirizzo, telefono, email) values (v_up, 'Finta', 'Via Finta 1', '059 111111', 'f@example.invalid');
  exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: l''agenzia crea un profilo per un altro utente'; end if;

  -- archiviato_il: dal client non si imposta (una bozza non diventa leggibile), si può solo azzerare.
  update public.manifesti set archiviato_il = now() where id = v_m_bozza;
  select count(*) into v_n from public.manifesti where id = v_m_bozza and archiviato_il is null;
  if v_n <> 1 then raise exception 'FALLITO: l''agenzia rende leggibile una bozza impostando archiviato_il'; end if;
  update public.manifesti set archiviato_il = null where id = v_m_scade;
  select count(*) into v_n from public.manifesti where id = v_m_scade and archiviato_il is null;
  if v_n <> 1 then raise exception 'FALLITO: l''agenzia non riesce a togliere un archiviato dal link'; end if;

  -- Storage: solo nella propria cartella, solo estensioni immagine.
  insert into storage.objects (bucket_id, name) values ('agenzie-loghi', v_a || '/logo-2.PNG');
  insert into storage.objects (bucket_id, name) values ('agenzie-foto-sede', v_a || '/sede-2.webp');
  v_ok := false; begin insert into storage.objects (bucket_id, name) values ('agenzie-loghi', v_b || '/intruso.png');
  exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: caricamento nella cartella di un''altra agenzia'; end if;
  v_ok := false; begin insert into storage.objects (bucket_id, name) values ('agenzie-loghi', v_a || '/logo.svg');
  exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: file .svg accettato'; end if;
  v_ok := false; begin insert into storage.objects (bucket_id, name) values ('agenzie-loghi', v_a || '/pagina.html');
  exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: file .html accettato'; end if;
  v_ok := false; begin insert into storage.objects (bucket_id, name) values ('agenzie-loghi', 'logo-senza-cartella.png');
  exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: file fuori da ogni cartella accettato'; end if;
  -- Su Supabase un trigger blocca ogni DELETE diretto se non è impostato storage.allow_delete_query
  -- (lo imposta la Storage API): lo si imposta qui per verificare le regole come farebbe l'API.
  perform set_config('storage.allow_delete_query', 'true', true);
  update storage.objects set name = v_a || '/rubato.png' where name = v_b || '/logo-b.png';
  get diagnostics v_n = row_count;
  if v_n <> 0 then raise exception 'FALLITO: l''agenzia sposta un file di un''altra'; end if;
  delete from storage.objects where name = v_b || '/logo-b.png';
  get diagnostics v_n = row_count;
  if v_n <> 0 then raise exception 'FALLITO: l''agenzia elimina un file di un''altra'; end if;
  delete from storage.objects where name = v_a || '/logo-2.PNG';
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'FALLITO: l''agenzia non elimina un proprio file'; end if;

  -- CITTADINO (privato) ------------------------------------------------------
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_up, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  v_ok := false;
  begin insert into public.agenzie (user_id, nome, indirizzo, telefono, email) values (v_up, 'Abusiva', 'Via Abusiva 1', '059 222222', 'ab@example.invalid');
  exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: un privato crea un''agenzia'; end if;
  v_ok := false; begin insert into storage.objects (bucket_id, name) values ('agenzie-loghi', v_a || '/x.png');
  exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: un privato carica file nella cartella di un''agenzia'; end if;
  select count(*) into v_n from public.agenzie where id = v_q;
  if v_n <> 0 then raise exception 'FALLITO: un privato vede un''agenzia non approvata'; end if;

  perform set_config('role', 'postgres', true);
  raise exception 'TUTTI I TEST BLOCCO 7 OK (annullato)';
end $$;
