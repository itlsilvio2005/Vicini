-- VERIFICA BLOCCO 10 — da eseguire nel SQL Editor DOPO applica_blocco10.sql.
-- Non lascia dati: il test finale annulla tutto con un errore voluto.

-- 1) Stato strutturale: deve risultare
--    rls_attiva          = 2   (avvisi_iscrizioni e avvisi_invii)
--    grant_tabelle_sito  = 0   (anon e authenticated non toccano le tabelle)
--    funzioni_anon_nuove = 3   (avvisi_iscrivi, avvisi_disiscrivi, avvisi_comuni)
--    funzioni_riservate  = 0   (le funzioni della Edge Function non sono eseguibili da anon/authenticated)
select
  (select count(*) from pg_class where oid in ('public.avvisi_iscrizioni'::regclass, 'public.avvisi_invii'::regclass)
    and relrowsecurity)                                                                                     as rls_attiva,
  (select count(*) from information_schema.role_table_grants where table_schema = 'public'
    and table_name in ('avvisi_iscrizioni', 'avvisi_invii') and grantee in ('anon', 'authenticated'))        as grant_tabelle_sito,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('avvisi_iscrivi', 'avvisi_disiscrivi', 'avvisi_comuni')
      and has_function_privilege('anon', p.oid, 'EXECUTE'))                                                 as funzioni_anon_nuove,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('avvisi_chiavi', 'avvisi_salva_chiavi', 'avvisi_prenota', 'avvisi_destinatari', 'avvisi_esito')
      and (has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('authenticated', p.oid, 'EXECUTE'))) as funzioni_riservate;

-- 2) Test funzionale simulato. Deve finire con
--    ERROR: TUTTI I TEST BLOCCO 10 OK (annullato)
do $$
declare
  v_a     uuid := 'b10b10b1-0000-4000-8000-0000000000a1';
  v_ua    uuid := 'b10b10b1-0000-4000-8000-000000000001';
  v_ep1   text := 'https://fcm.googleapis.com/fcm/send/test-b10-uno';
  v_ep2   text := 'https://web.push.apple.com/QAbc-test-b10-due';
  v_ep3   text := 'https://updates.push.services.mozilla.com/wpush/v2/test-b10-tre';
  v_p256  text := 'B' || repeat('A', 86);
  v_auth  text := repeat('x', 22);
  v_oggi  date := (now() at time zone 'Europe/Rome')::date;
  v_m1    uuid;
  v_m2    uuid;
  v_m3    uuid;
  v_c     text[];
  v_n     int;
  v_ok    boolean;
  v_j     json;
begin
  -- dati dell'agenzia (come titolare approvato)
  insert into auth.users (id, email, raw_user_meta_data) values (v_ua, 'test-a-b10@example.invalid', '{}');
  update public.profilo_utenti set ruolo = 'agenzia' where id = v_ua;
  insert into public.agenzie (id, user_id, nome, indirizzo, telefono, email)
    values (v_a, v_ua, 'Agenzia Test B10', 'Via Prova 10, Modena', '059 000010', 'b10@example.invalid');

  -- ANONIMO ------------------------------------------------------------------
  perform set_config('request.headers', '{"x-forwarded-for": "198.51.100.10"}', true);
  perform set_config('role', 'anon', true);

  -- endpoint di un server qualsiasi: rifiutato
  v_ok := false;
  begin
    perform public.avvisi_iscrivi('https://example.com/push/123', v_p256, v_auth, array['Carpi']);
  exception when others then v_ok := true;
  end;
  if not v_ok then raise exception 'FALLITO: accettato un endpoint non di un servizio push'; end if;

  v_ok := false;
  begin
    perform public.avvisi_iscrivi('http://fcm.googleapis.com/fcm/send/x', v_p256, v_auth, array['Carpi']);
  exception when others then v_ok := true;
  end;
  if not v_ok then raise exception 'FALLITO: accettato un endpoint http'; end if;

  -- chiavi sbagliate o nessun comune valido: rifiutato
  v_ok := false;
  begin
    perform public.avvisi_iscrivi(v_ep1, 'corta', v_auth, array['Carpi']);
  exception when others then v_ok := true;
  end;
  if not v_ok then raise exception 'FALLITO: accettata una chiave p256dh non valida'; end if;
  v_ok := false;
  begin
    perform public.avvisi_iscrivi(v_ep1, v_p256, v_auth, array['Bologna']);
  exception when others then v_ok := true;
  end;
  if not v_ok then raise exception 'FALLITO: accettata un''iscrizione senza comuni della provincia'; end if;

  -- iscrizione valida: comuni ripuliti e ordinati
  v_c := public.avvisi_iscrivi(v_ep1, v_p256, v_auth, array['Carpi', 'Bologna', 'Carpi', 'Modena']);
  if v_c <> array['Carpi', 'Modena'] then raise exception 'FALLITO: comuni non ripuliti (%)', v_c; end if;
  if public.avvisi_comuni(v_ep1) <> array['Carpi', 'Modena'] then raise exception 'FALLITO: avvisi_comuni'; end if;
  -- modifica dello stesso browser: aggiorna, non duplica
  v_c := public.avvisi_iscrivi(v_ep1, v_p256, v_auth, array['Carpi']);
  if public.avvisi_comuni(v_ep1) <> array['Carpi'] then raise exception 'FALLITO: modifica dei comuni'; end if;
  -- quarto tentativo in 10 minuti per lo stesso browser: bloccato (i primi tre passano)
  perform public.avvisi_iscrivi(v_ep1, v_p256, v_auth, array['Carpi']);
  v_ok := false;
  begin
    perform public.avvisi_iscrivi(v_ep1, v_p256, v_auth, array['Modena']);
  exception when others then v_ok := true;
  end;
  if not v_ok then raise exception 'FALLITO: nessun limite alle modifiche ripetute'; end if;

  perform public.avvisi_iscrivi(v_ep2, v_p256, v_auth, array['Carpi', 'Sassuolo']);
  perform public.avvisi_iscrivi(v_ep3, v_p256, v_auth, array['Modena']);

  -- l'anonimo non legge la tabella né chiama le funzioni riservate
  v_ok := false;
  begin
    perform count(*) from public.avvisi_iscrizioni;
  exception when insufficient_privilege then v_ok := true;
  end;
  if not v_ok then raise exception 'FALLITO: anon legge avvisi_iscrizioni'; end if;
  v_ok := false;
  begin
    perform * from public.avvisi_prenota();
  exception when insufficient_privilege then v_ok := true;
  end;
  if not v_ok then raise exception 'FALLITO: anon chiama avvisi_prenota'; end if;
  v_ok := false;
  begin
    perform public.avvisi_chiavi();
  exception when insufficient_privilege then v_ok := true;
  end;
  if not v_ok then raise exception 'FALLITO: anon legge le chiavi VAPID'; end if;

  -- disiscrizione
  perform public.avvisi_disiscrivi(v_ep3);
  if public.avvisi_comuni(v_ep3) is not null then raise exception 'FALLITO: disiscrizione'; end if;

  -- EDGE FUNCTION (service_role) ----------------------------------------------
  perform set_config('role', 'service_role', true);

  v_j := public.avvisi_salva_chiavi('B' || repeat('K', 86), repeat('p', 60));
  v_j := public.avvisi_salva_chiavi('B' || repeat('Z', 86), repeat('q', 60));
  if v_j ->> 'pubblica' <> 'B' || repeat('K', 86) then raise exception 'FALLITO: le chiavi VAPID sono state sovrascritte'; end if;

  perform set_config('role', 'postgres', true);
  insert into public.manifesti (agenzia_id, nome_defunto, comune, rito, data_morte, funerale_data, funerale_ora, funerale_luogo, pubblicato)
    values (v_a, 'Avviso Carpi', 'Carpi', 'Civile', 'x', v_oggi + 1, '10:00', 'Duomo', true) returning id into v_m1;
  insert into public.manifesti (agenzia_id, nome_defunto, comune, rito, data_morte, funerale_data, funerale_ora, funerale_luogo, pubblicato)
    values (v_a, 'Bozza Carpi', 'Carpi', 'Civile', 'x', v_oggi + 1, '10:00', 'Duomo', false) returning id into v_m2;
  insert into public.manifesti (agenzia_id, nome_defunto, comune, rito, data_morte, funerale_data, funerale_ora, funerale_luogo, pubblicato, pubblicato_il)
    values (v_a, 'Vecchio Carpi', 'Carpi', 'Civile', 'x', v_oggi + 1, '10:00', 'Duomo', true, now() - interval '3 days') returning id into v_m3;
  -- il trigger mette pubblicato_il = adesso: lo si riporta a 3 giorni fa
  update public.manifesti set pubblicato_il = now() - interval '3 days' where id = v_m3;
  perform set_config('role', 'service_role', true);

  select count(*) into v_n from public.avvisi_prenota() p where p.manifesto_id = v_m1;
  if v_n <> 1 then raise exception 'FALLITO: il manifesto appena pubblicato non viene prenotato'; end if;
  select count(*) into v_n from public.avvisi_invii where manifesto_id in (v_m2, v_m3);
  if v_n <> 0 then raise exception 'FALLITO: prenotata una bozza o un manifesto di 3 giorni fa'; end if;
  select count(*) into v_n from public.avvisi_prenota() p where p.manifesto_id = v_m1;
  if v_n <> 0 then raise exception 'FALLITO: lo stesso manifesto viene avvisato due volte'; end if;

  select count(*) into v_n from public.avvisi_destinatari('Carpi');
  if v_n <> 2 then raise exception 'FALLITO: destinatari di Carpi (%)', v_n; end if;
  select count(*) into v_n from public.avvisi_destinatari('Vignola');
  if v_n <> 0 then raise exception 'FALLITO: destinatari di Vignola (%)', v_n; end if;

  -- esito: v_ep2 scaduto (cancellato), v_ep1 a buon fine
  perform public.avvisi_esito(v_m1, 2, 1, array[v_ep1], array[v_ep2], '{}');
  select count(*) into v_n from public.avvisi_iscrizioni where endpoint = v_ep2;
  if v_n <> 0 then raise exception 'FALLITO: iscrizione scaduta non cancellata'; end if;
  select count(*) into v_n from public.avvisi_invii where manifesto_id = v_m1 and inviati = 1 and destinatari = 2 and completato_il is not null;
  if v_n <> 1 then raise exception 'FALLITO: esito non registrato'; end if;
  -- 5 errori di fila: non riceve più
  for i in 1..5 loop
    perform public.avvisi_esito(v_m1, 1, 0, '{}', '{}', array[v_ep1]);
  end loop;
  select count(*) into v_n from public.avvisi_destinatari('Carpi');
  if v_n <> 0 then raise exception 'FALLITO: iscrizione con 5 errori ancora tra i destinatari'; end if;

  -- un manifesto ripubblicato non viene avvisato di nuovo
  perform set_config('role', 'postgres', true);
  update public.manifesti set pubblicato = false where id = v_m1;
  update public.manifesti set pubblicato = true, pubblicato_il = now() where id = v_m1;
  perform set_config('role', 'service_role', true);
  select count(*) into v_n from public.avvisi_prenota() p where p.manifesto_id = v_m1;
  if v_n <> 0 then raise exception 'FALLITO: manifesto ripubblicato avvisato di nuovo'; end if;

  perform set_config('role', 'postgres', true);
  raise exception 'TUTTI I TEST BLOCCO 10 OK (annullato)';
end $$;
