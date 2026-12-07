-- VERIFICA BLOCCO 14 — da eseguire nel SQL Editor DOPO applica_blocco14.sql.
-- Non lascia dati: il test finale annulla tutto con un errore voluto.

-- 1) Stato strutturale: deve risultare
--    super_admin       >= 1   (gli account che avevano ruolo 'admin')
--    tabelle_rls       = 5    (tabelle nuove in "riservato", tutte con RLS)
--    client_su_riservato = false (anon/authenticated non vedono lo schema)
--    funzioni_auth     = 16   (eseguibili solo da utenti registrati)
--    funzioni_anon     = 0
select
  (select count(*) from riservato.super_admin) as super_admin,
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'riservato' and c.relrowsecurity
      and c.relname in ('super_admin', 'stato_agenzie', 'moduli_agenzia', 'richieste_agenzie', 'log_admin')) as tabelle_rls,
  (has_schema_privilege('anon', 'riservato', 'USAGE') or has_schema_privilege('authenticated', 'riservato', 'USAGE')) as client_su_riservato,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'sono_super_admin', 'mia_configurazione_agenzia', 'agenzia_invia_richiesta', 'agenzia_mie_richieste',
      'admin_panoramica', 'admin_agenzie', 'admin_imposta_stato_agenzia', 'admin_imposta_moduli',
      'admin_manifesti', 'admin_modera_manifesto', 'admin_cordogli', 'admin_modera_cordoglio',
      'admin_richieste_servizi', 'admin_aggiorna_richiesta', 'admin_log_azioni', 'admin_richieste_agenzia')
      and has_function_privilege('authenticated', p.oid, 'EXECUTE')) as funzioni_auth,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'sono_super_admin', 'mia_configurazione_agenzia', 'agenzia_invia_richiesta', 'agenzia_mie_richieste',
      'admin_panoramica', 'admin_agenzie', 'admin_imposta_stato_agenzia', 'admin_imposta_moduli',
      'admin_manifesti', 'admin_modera_manifesto', 'admin_cordogli', 'admin_modera_cordoglio',
      'admin_richieste_servizi', 'admin_aggiorna_richiesta', 'admin_log_azioni', 'admin_richieste_agenzia')
      and has_function_privilege('anon', p.oid, 'EXECUTE')) as funzioni_anon;

-- 2) Test funzionale simulato. Deve finire con
--    ERROR: TUTTI I TEST BLOCCO 14 OK (annullato)
do $$
declare
  v_a     uuid := 'b14b14b1-0000-4000-8000-0000000000a1';
  v_ua    uuid := 'b14b14b1-0000-4000-8000-000000000001';  -- agenzia approvata
  v_uadm  uuid := 'b14b14b1-0000-4000-8000-000000000002';  -- super-admin
  v_ufin  uuid := 'b14b14b1-0000-4000-8000-000000000003';  -- ruolo 'admin' ma NON super-admin
  v_ureq  uuid := 'b14b14b1-0000-4000-8000-000000000004';  -- richiesta agenzia in attesa
  v_ureq2 uuid := 'b14b14b1-0000-4000-8000-000000000005';  -- richiesta da rifiutare
  v_oggi  date := (now() at time zone 'Europe/Rome')::date;
  v_m     uuid;
  v_m2    uuid;
  v_pens  uuid;
  v_ok    boolean;
  v_j     jsonb;
  v_n     bigint;
  v_rich  bigint;
  v_txt   text;
begin
  insert into auth.users (id, email, raw_user_meta_data) values
    (v_ua,    'test-a-b14@example.invalid',   '{}'),
    (v_uadm,  'test-adm-b14@example.invalid', '{}'),
    (v_ufin,  'test-fin-b14@example.invalid', '{}'),
    (v_ureq,  'test-req-b14@example.invalid', '{"ruolo": "agenzia"}'),
    (v_ureq2, 'test-rq2-b14@example.invalid', '{"ruolo": "agenzia"}');
  update public.profilo_utenti set ruolo = 'agenzia' where id = v_ua;
  update public.profilo_utenti set ruolo = 'admin' where id in (v_uadm, v_ufin);
  insert into riservato.super_admin (utente_id, nota) values (v_uadm, 'test');
  insert into public.agenzie (id, user_id, nome, indirizzo, telefono, email)
    values (v_a, v_ua, 'Agenzia Test B14', 'Via Prova 14, Modena', '059 000014', 'b14@example.invalid');
  insert into public.manifesti (agenzia_id, nome_defunto, comune, rito, data_morte, funerale_data, funerale_ora, funerale_luogo, pubblicato)
    values (v_a, 'Gestionale Uno', 'Modena', 'Civile', 'x', v_oggi + 1, '10:00', 'Chiesa', true) returning id into v_m;
  insert into public.manifesti (agenzia_id, nome_defunto, comune, rito, data_morte, funerale_data, funerale_ora, funerale_luogo, pubblicato)
    values (v_a, 'Gestionale Due', 'Modena', 'Civile', 'x', v_oggi + 1, '11:00', 'Chiesa', true) returning id into v_m2;
  insert into public.pensieri (manifesto_id, nome, testo, approvato) values (v_m, 'Mario', 'Condoglianze sentite', false)
    returning id into v_pens;

  -- ANONIMO: nessuna funzione nuova eseguibile -------------------------------
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '', true);
  v_ok := false;
  begin perform public.admin_panoramica(); exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: admin_panoramica eseguibile da anon'; end if;
  v_ok := false;
  begin perform public.sono_super_admin(); exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: sono_super_admin eseguibile da anon'; end if;
  v_ok := false;
  begin perform count(*) from riservato.super_admin; exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: anon legge riservato.super_admin'; end if;

  -- RUOLO 'admin' SENZA RIGA IN super_admin: nessun accesso ---------------------
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_ufin, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  if public.sono_super_admin() then raise exception 'FALLITO: ruolo admin senza super_admin vale come super-admin'; end if;
  v_ok := false;
  begin perform public.admin_panoramica(); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: admin_panoramica aperta a ruolo admin non super-admin'; end if;
  v_ok := false;
  begin perform * from public.admin_andamento(30); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: admin_andamento (blocco 13) aperta a non super-admin'; end if;
  if exists (select 1 from public.manifesti where id = v_m and false) then null; end if;
  -- Non vede le bozze altrui tramite la regola admin
  update public.manifesti set pubblicato = false where id = v_m2;  -- nessun effetto: non è sua
  v_ok := false;
  begin perform count(*) from riservato.super_admin; exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: authenticated legge riservato.super_admin'; end if;

  -- AGENZIA APPROVATA ----------------------------------------------------------
  perform set_config('role', 'postgres', true);
  if not (select pubblicato from public.manifesti where id = v_m2) then
    raise exception 'FALLITO: un admin finto ha ritirato un manifesto altrui';
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v_ua, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  if public.sono_super_admin() then raise exception 'FALLITO: agenzia vale come super-admin'; end if;
  v_j := public.mia_configurazione_agenzia();
  if v_j->>'stato' <> 'attiva' or (v_j->'moduli'->>'whatsapp')::boolean then
    raise exception 'FALLITO: mia_configurazione_agenzia iniziale (%)', v_j;
  end if;
  v_ok := false;
  begin perform public.admin_agenzie(); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: admin_agenzie aperta a un''agenzia'; end if;
  v_ok := false;
  begin perform public.admin_imposta_moduli(v_a, '{"whatsapp": true}'); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: l''agenzia si accende da sola un modulo'; end if;

  v_rich := public.agenzia_invia_richiesta('modulo', 'Vorrei WhatsApp', 'Grazie', 'whatsapp');
  v_ok := false;
  begin perform public.agenzia_invia_richiesta('modulo', 'Ancora WhatsApp', null, 'whatsapp'); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: doppia richiesta aperta per lo stesso modulo'; end if;
  v_ok := false;
  begin perform public.agenzia_invia_richiesta('modulo', 'Modulo finto', null, 'inesistente'); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: richiesta per un modulo inesistente'; end if;
  perform public.agenzia_invia_richiesta('assistenza', 'Non riesco a caricare la foto', 'Dettagli');
  select count(*) into v_n from public.agenzia_mie_richieste();
  if v_n <> 2 then raise exception 'FALLITO: agenzia_mie_richieste = %', v_n; end if;

  -- SUPER-ADMIN ----------------------------------------------------------------
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_uadm, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  if not public.sono_super_admin() then raise exception 'FALLITO: super-admin non riconosciuto'; end if;

  v_j := public.admin_panoramica();
  if (v_j->>'agenzie_in_attesa')::int < 2 or (v_j->>'richieste_aperte')::int < 2 or (v_j->>'cordogli_in_attesa')::int < 1 then
    raise exception 'FALLITO: admin_panoramica (%)', v_j;
  end if;
  select stato into v_txt from public.admin_agenzie() where utente_id = v_ureq;
  if v_txt <> 'in_attesa' then raise exception 'FALLITO: stato richiesta in attesa = %', v_txt; end if;

  -- approva / rifiuta (nota obbligatoria)
  perform public.admin_imposta_stato_agenzia(v_ureq, 'approva', null);
  if (select ruolo from public.profilo_utenti where id = v_ureq) <> 'agenzia' then
    raise exception 'FALLITO: approvazione';
  end if;
  v_ok := false;
  begin perform public.admin_imposta_stato_agenzia(v_ureq2, 'rifiuta', ''); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: rifiuto senza nota accettato'; end if;
  perform public.admin_imposta_stato_agenzia(v_ureq2, 'rifiuta', 'Non è un''impresa del territorio');
  if exists (select 1 from public.admin_richieste_agenzia() where utente_id = v_ureq2) then
    raise exception 'FALLITO: la rifiutata resta nella coda';
  end if;

  -- moduli
  v_ok := false;
  begin perform public.admin_imposta_moduli(v_a, '{"finto": true}'); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: modulo sconosciuto accettato'; end if;
  v_j := public.admin_imposta_moduli(v_a, '{"whatsapp": true}');
  if not (v_j->>'whatsapp')::boolean or (v_j->>'fiori')::boolean then raise exception 'FALLITO: moduli (%)', v_j; end if;

  -- richieste
  perform public.admin_aggiorna_richiesta(v_rich, 'in_lavorazione', 'Attivazione in corso');
  perform public.admin_aggiorna_richiesta(v_rich, 'chiusa', null);
  if (select stato from public.admin_richieste_servizi(null) where id = v_rich) <> 'chiusa' then
    raise exception 'FALLITO: stato richiesta';
  end if;

  -- moderazione: vede anche bozze di tutte le agenzie, interviene con nota
  select count(*) into v_n from public.admin_manifesti(v_a, null, 100);
  if v_n <> 2 then raise exception 'FALLITO: admin_manifesti = %', v_n; end if;
  select count(*) into v_n from public.admin_cordogli(v_a, true, 100);
  if v_n <> 1 then raise exception 'FALLITO: admin_cordogli = %', v_n; end if;
  v_ok := false;
  begin perform public.admin_modera_manifesto(v_m2, 'ritira', ' '); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: ritiro senza nota accettato'; end if;
  perform public.admin_modera_manifesto(v_m2, 'ritira', 'Richiesta della famiglia');
  perform public.admin_modera_cordoglio(v_pens, 'approva', null);

  -- sospensione: l'agenzia non scrive più, i suoi manifesti online restano
  perform public.admin_imposta_stato_agenzia(v_ua, 'sospendi', 'Verifica documenti');
  select count(*) into v_n from public.admin_log_azioni(50);
  if v_n < 7 then raise exception 'FALLITO: registro azioni admin = %', v_n; end if;

  perform set_config('role', 'postgres', true);
  if (select pubblicato from public.manifesti where id = v_m2) then raise exception 'FALLITO: ritiro admin'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v_ua, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  if public.e_agenzia_approvata() then raise exception 'FALLITO: agenzia sospesa ancora approvata'; end if;
  if (public.mia_configurazione_agenzia())->>'stato' <> 'sospesa' then raise exception 'FALLITO: stato sospesa non visibile'; end if;
  update public.manifesti set nome_defunto = 'Modificato' where id = v_m;
  v_ok := false;
  begin
    insert into public.manifesti (agenzia_id, nome_defunto, comune) values (v_a, 'Nuovo', 'Modena');
  exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: agenzia sospesa crea manifesti'; end if;
  v_ok := false;
  begin perform public.agenzia_invia_richiesta('assistenza', 'Sospesa scrive', null); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: agenzia sospesa invia richieste'; end if;

  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '', true);
  if not exists (select 1 from public.manifesti where id = v_m) then
    raise exception 'FALLITO: manifesto pubblicato di un''agenzia sospesa sparito dalla bacheca';
  end if;
  perform set_config('role', 'postgres', true);
  if (select nome_defunto from public.manifesti where id = v_m) <> 'Gestionale Uno' then
    raise exception 'FALLITO: agenzia sospesa modifica manifesti';
  end if;

  -- riattivazione
  perform set_config('request.jwt.claims', json_build_object('sub', v_uadm, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  perform public.admin_imposta_stato_agenzia(v_ua, 'riattiva', null);
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_ua, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  if not public.e_agenzia_approvata() then raise exception 'FALLITO: riattivazione'; end if;

  raise exception 'TUTTI I TEST BLOCCO 14 OK (annullato)';
end $$;
