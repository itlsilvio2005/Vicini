-- VERIFICA BLOCCO 19 — privacy e conservazione. Da eseguire nel SQL Editor DOPO applica_blocco19.sql.
-- Non lascia dati: il test finale annulla tutto con un errore voluto.

-- 1) Stato strutturale: deve risultare
--    tabelle_tolte   = 0  (ordini_fiori, pratiche)
--    colonne_tolte   = 0  (profilo_utenti.telefono, nucleo.contatto, recapiti famiglia, omaggi.nome)
--    funzioni_nuove  = 9
--    anon_esegue     = 0  (nessuna funzione nuova eseguibile da anon)
--    auth_esegue     = 1  (solo elimina_mio_account per gli utenti autenticati)
--    job             = 2  (vicini-pulizia-oraria, vicini-pulizia-conservazione; + vicini-pulizia-file se c'è pg_net)
--    segreto         = 1
select
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname in ('ordini_fiori', 'pratiche')) as tabelle_tolte,
  (select count(*) from information_schema.columns where table_schema = 'public'
    and (table_name, column_name) in (('profilo_utenti', 'telefono'), ('nucleo', 'contatto'),
         ('manifesti_riservati', 'email_famiglia'), ('manifesti_riservati', 'telefono_famiglia'), ('omaggi_virtuali', 'nome'))) as colonne_tolte,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
    and p.proname in ('elimina_mio_account', 'pulizia_oraria', 'pulizia_conservazione', 'pulizia_segreto_valido',
                      'pulizia_file_in_coda', 'pulizia_file_esito', 'pulizia_account_da_avvisare', 'pulizia_segna_avviso')) +
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'riservato'
    and p.proname = 'accoda_file_orfani') as funzioni_nuove,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
    and (p.proname like 'pulizia\_%' or p.proname = 'elimina_mio_account')
    and has_function_privilege('anon', p.oid, 'execute')) as anon_esegue,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
    and (p.proname like 'pulizia\_%' or p.proname = 'elimina_mio_account')
    and has_function_privilege('authenticated', p.oid, 'execute')) as auth_esegue,
  (select count(*) from cron.job where jobname in ('vicini-pulizia-oraria', 'vicini-pulizia-conservazione')) as job,
  (select count(*) from riservato.segreti where chiave = 'pulizia') as segreto;

-- 2) Test funzionale simulato. Deve finire con
--    ERROR: TUTTI I TEST BLOCCO 19 OK (annullato)
do $$
declare
  v_priv   uuid := 'b19b19b1-0000-4000-8000-000000000001';  -- privato che elimina l'account
  v_inatt  uuid := 'b19b19b1-0000-4000-8000-000000000002';  -- privato inattivo, avvisato da 31 giorni
  v_rient  uuid := 'b19b19b1-0000-4000-8000-000000000003';  -- privato avvisato ma rientrato
  v_ua     uuid := 'b19b19b1-0000-4000-8000-000000000004';  -- agenzia attiva
  v_uchiu  uuid := 'b19b19b1-0000-4000-8000-000000000005';  -- agenzia sospesa da 13 mesi
  v_vecchio uuid := 'b19b19b1-0000-4000-8000-000000000006'; -- privato inattivo da 23 mesi, da avvisare
  v_a      uuid := 'b19b19b1-0000-4000-8000-0000000000a1';
  v_achiu  uuid := 'b19b19b1-0000-4000-8000-0000000000a2';
  v_oggi   date := (now() at time zone 'Europe/Rome')::date;
  v_mvecchio uuid;
  v_mrecente uuid;
  v_n      int;
  v_ok     boolean;
  v_r      jsonb;
begin
  insert into auth.users (id, email, raw_user_meta_data, created_at, last_sign_in_at) values
    (v_priv,  'b19-priv@example.invalid',  '{}', now(), now()),
    (v_inatt, 'b19-inatt@example.invalid', '{}', now() - interval '30 months', now() - interval '25 months'),
    (v_rient, 'b19-rient@example.invalid', '{}', now() - interval '30 months', now() - interval '1 day'),
    (v_ua,    'b19-ag@example.invalid',    '{}', now(), now()),
    (v_uchiu, 'b19-chiusa@example.invalid','{}', now() - interval '20 months', now() - interval '14 months'),
    (v_vecchio, 'b19-vecchio@example.invalid', '{}', now() - interval '30 months', now() - interval '23 months 5 days');
  update public.profilo_utenti set ruolo = 'agenzia' where id in (v_ua, v_uchiu);
  insert into public.agenzie (id, user_id, nome, indirizzo, telefono, email) values
    (v_a, v_ua, 'Agenzia B19', 'Via Prova 19, Modena', '059 000019', 'b19a@example.invalid'),
    (v_achiu, v_uchiu, 'Agenzia Chiusa B19', 'Via Chiusa 19, Modena', '059 000020', 'b19c@example.invalid');
  insert into riservato.stato_agenzie (utente_id, stato, aggiornato_il) values (v_uchiu, 'sospesa', now() - interval '13 months');

  -- dati del privato da eliminare
  insert into public.volonta (user_id, rito) values (v_priv, 'Civile');
  insert into public.nucleo (user_id, nome, relazione, comune) values (v_priv, 'Persona Cara B19', 'zia', 'Modena');

  -- manifesti: uno archiviato da 13 mesi, uno da 6 mesi
  insert into public.manifesti (agenzia_id, nome_defunto, comune, rito, data_morte, funerale_data, funerale_ora, funerale_luogo, pubblicato, archiviato_il)
    values (v_a, 'Archiviato Vecchio', 'Modena', 'Civile', 'x', v_oggi - 430, '10:00', 'Chiesa', false, now() - interval '13 months')
    returning id into v_mvecchio;
  insert into public.manifesti (agenzia_id, nome_defunto, comune, rito, data_morte, funerale_data, funerale_ora, funerale_luogo, pubblicato, archiviato_il)
    values (v_a, 'Archiviato Recente', 'Modena', 'Civile', 'x', v_oggi - 200, '10:00', 'Chiesa', false, now() - interval '6 months')
    returning id into v_mrecente;
  insert into public.pensieri (manifesto_id, user_id, nome, testo, approvato) values
    (v_mvecchio, null, 'Ospite', 'Pensiero vecchio', true),
    (v_mrecente, v_priv, 'Privato', 'Pensiero del privato', true);
  insert into public.omaggi_virtuali (manifesto_id, tipo, dispositivo) values
    (v_mvecchio::text, 'fiore', 'dispositivo-b19-0000000001'),
    (v_mrecente::text, 'rosa', 'dispositivo-b19-0000000002');

  -- registri
  insert into riservato.invii_anonimi (ip_hash, azione, manifesto_id, creato_il) values
    ('h-vecchio', 'pensiero', 'x', now() - interval '3 hours'),
    ('h-nuovo', 'pensiero', 'x', now() - interval '10 minutes');
  insert into public.errori_client (messaggio, creato_il) values ('vecchio', now() - interval '31 days'), ('nuovo', now());
  insert into public.notifiche_nucleo (user_id, titolo, messaggio, manifesto_id, defunto_nome, comune, letta, data_creazione) values
    (v_priv, 't', 'm', v_mrecente, 'd', 'Modena', true, now() - interval '100 days');
  insert into riservato.log_admin (creato_il, azione, oggetto_tipo) values
    (now() - interval '25 months', 'vecchia', 'test'), (now(), 'nuova', 'test');
  insert into riservato.richieste_agenzie (agenzia_id, utente_id, tipo, oggetto, creata_il) values
    (v_a, v_ua, 'assistenza', 'Vecchia richiesta', now() - interval '25 months'),
    (v_a, v_ua, 'assistenza', 'Richiesta recente', now());

  -- avvisi di inattività
  insert into riservato.avvisi_inattivita (utente_id, avvisato_il) values
    (v_inatt, now() - interval '31 days'),
    (v_rient, now() - interval '31 days');

  -- Storage: un file orfano vecchio, uno usato, uno orfano appena caricato
  insert into storage.buckets (id, name, public) values ('manifesti-foto', 'manifesti-foto', true) on conflict do nothing;
  insert into storage.objects (bucket_id, name, created_at) values
    ('manifesti-foto', v_a || '/orfano.jpg', now() - interval '5 days'),
    ('manifesti-foto', v_a || '/usato.jpg', now() - interval '5 days'),
    ('manifesti-foto', v_a || '/appena.jpg', now());
  update public.manifesti set foto_url = 'https://x.supabase.co/storage/v1/object/public/manifesti-foto/' || v_a || '/usato.jpg'
   where id = v_mrecente;

  -- ANONIMO: niente --------------------------------------------------------------
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '', true);
  v_ok := false;
  begin perform public.elimina_mio_account(); exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: elimina_mio_account eseguibile da anon'; end if;

  -- AGENZIA: non può eliminarsi da sola né lanciare la pulizia ---------------------
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_ua, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  v_ok := false;
  begin perform public.elimina_mio_account(); exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: un account agenzia si elimina da solo'; end if;
  v_ok := false;
  begin perform public.pulizia_conservazione(); exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: pulizia_conservazione eseguibile da un utente'; end if;
  v_ok := false;
  begin perform public.pulizia_account_da_avvisare(10); exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'FALLITO: elenco account da avvisare leggibile da un utente'; end if;

  -- PRIVATO: elimina il proprio account --------------------------------------------
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_priv, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  perform public.elimina_mio_account();
  perform set_config('role', 'postgres', true);
  if exists (select 1 from auth.users where id = v_priv) then raise exception 'FALLITO: account non eliminato'; end if;
  if exists (select 1 from public.profilo_utenti where id = v_priv) then raise exception 'FALLITO: profilo rimasto'; end if;
  if exists (select 1 from public.volonta where user_id = v_priv) then raise exception 'FALLITO: volontà rimaste'; end if;
  if exists (select 1 from public.nucleo where user_id = v_priv) then raise exception 'FALLITO: nucleo rimasto'; end if;
  if exists (select 1 from public.notifiche_nucleo where user_id = v_priv) then raise exception 'FALLITO: notifiche rimaste'; end if;
  select count(*) into v_n from public.pensieri where testo = 'Pensiero del privato' and user_id is null;
  if v_n <> 1 then raise exception 'FALLITO: il pensiero pubblicato doveva restare senza collegamento all''account'; end if;

  -- Avvisi da inviare: solo l'inattivo da 23 mesi non ancora avvisato ------------------
  select count(*) into v_n from public.pulizia_account_da_avvisare(50) where utente_id = v_vecchio;
  if v_n <> 1 then raise exception 'FALLITO: account inattivo da 23 mesi non proposto per l''avviso'; end if;
  select count(*) into v_n from public.pulizia_account_da_avvisare(50) where utente_id in (v_inatt, v_rient, v_ua, v_uchiu);
  if v_n <> 0 then raise exception 'FALLITO: proposto un account già avvisato o di agenzia'; end if;

  -- PULIZIA NOTTURNA -------------------------------------------------------------
  v_r := public.pulizia_conservazione();

  if exists (select 1 from riservato.invii_anonimi where ip_hash = 'h-vecchio') then raise exception 'FALLITO: invio anonimo oltre 2 ore rimasto'; end if;
  if not exists (select 1 from riservato.invii_anonimi where ip_hash = 'h-nuovo') then raise exception 'FALLITO: invio anonimo recente cancellato'; end if;
  if exists (select 1 from public.errori_client where messaggio = 'vecchio') then raise exception 'FALLITO: errore oltre 30 giorni rimasto'; end if;
  if not exists (select 1 from public.errori_client where messaggio = 'nuovo') then raise exception 'FALLITO: errore recente cancellato'; end if;

  if exists (select 1 from public.manifesti where id = v_mvecchio) then raise exception 'FALLITO: manifesto archiviato da 13 mesi rimasto'; end if;
  if exists (select 1 from public.pensieri where manifesto_id = v_mvecchio) then raise exception 'FALLITO: pensieri del manifesto cancellato rimasti'; end if;
  if exists (select 1 from public.omaggi_virtuali where manifesto_id = v_mvecchio::text) then raise exception 'FALLITO: omaggi del manifesto cancellato rimasti'; end if;
  if not exists (select 1 from public.manifesti where id = v_mrecente) then raise exception 'FALLITO: manifesto archiviato da 6 mesi cancellato'; end if;
  if not exists (select 1 from public.omaggi_virtuali where manifesto_id = v_mrecente::text) then raise exception 'FALLITO: omaggi di un manifesto valido cancellati'; end if;

  if exists (select 1 from riservato.log_admin where azione = 'vecchia') then raise exception 'FALLITO: log admin oltre 24 mesi rimasto'; end if;
  if not exists (select 1 from riservato.log_admin where azione = 'nuova') then raise exception 'FALLITO: log admin recente cancellato'; end if;
  if exists (select 1 from riservato.richieste_agenzie where oggetto = 'Vecchia richiesta') then raise exception 'FALLITO: richiesta oltre 24 mesi rimasta'; end if;
  if not exists (select 1 from riservato.richieste_agenzie where oggetto = 'Richiesta recente') then raise exception 'FALLITO: richiesta recente cancellata'; end if;

  if exists (select 1 from auth.users where id = v_uchiu) then raise exception 'FALLITO: agenzia sospesa da 13 mesi rimasta'; end if;
  if exists (select 1 from public.agenzie where id = v_achiu) then raise exception 'FALLITO: scheda dell''agenzia chiusa rimasta'; end if;
  if not exists (select 1 from public.agenzie where id = v_a) then raise exception 'FALLITO: agenzia attiva cancellata'; end if;

  if exists (select 1 from auth.users where id = v_inatt) then raise exception 'FALLITO: account inattivo avvisato da 31 giorni rimasto'; end if;
  if not exists (select 1 from auth.users where id = v_rient) then raise exception 'FALLITO: cancellato un account rientrato dopo l''avviso'; end if;
  if exists (select 1 from riservato.avvisi_inattivita where utente_id = v_rient) then raise exception 'FALLITO: avviso di chi è rientrato non tolto'; end if;
  if not exists (select 1 from auth.users where id = v_vecchio) then raise exception 'FALLITO: cancellato un account mai avvisato'; end if;

  select count(*) into v_n from riservato.file_da_eliminare where percorso = v_a || '/orfano.jpg';
  if v_n <> 1 then raise exception 'FALLITO: file orfano non messo in coda'; end if;
  select count(*) into v_n from riservato.file_da_eliminare where percorso in (v_a || '/usato.jpg', v_a || '/appena.jpg');
  if v_n <> 0 then raise exception 'FALLITO: in coda un file usato o appena caricato'; end if;

  -- esito della funzione edge
  perform public.pulizia_file_esito(array(select id from riservato.file_da_eliminare where percorso = v_a || '/orfano.jpg'));
  if exists (select 1 from riservato.file_da_eliminare where percorso = v_a || '/orfano.jpg') then raise exception 'FALLITO: file eliminato rimasto in coda'; end if;

  -- segreto della funzione edge
  if public.pulizia_segreto_valido('sbagliato') or public.pulizia_segreto_valido(null) or public.pulizia_segreto_valido('') then
    raise exception 'FALLITO: segreto sbagliato accettato';
  end if;
  if not public.pulizia_segreto_valido((select valore from riservato.segreti where chiave = 'pulizia')) then
    raise exception 'FALLITO: segreto giusto rifiutato';
  end if;

  -- omaggio senza nome
  perform set_config('request.headers', json_build_object('cf-connecting-ip', '203.0.113.19')::text, true);
  update public.manifesti set pubblicato = true, archiviato_il = null where id = v_mrecente;
  perform public.deponi_omaggio(v_mrecente::text, 'candela', null, 'Nome Ignorato', null);
  select count(*) into v_n from public.omaggi_virtuali where manifesto_id = v_mrecente::text and tipo = 'candela';
  if v_n <> 1 then raise exception 'FALLITO: omaggio non registrato'; end if;

  raise exception 'TUTTI I TEST BLOCCO 19 OK (annullato)';
end $$;
