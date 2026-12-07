-- VERIFICA BLOCCO 12 — da eseguire nel SQL Editor DOPO applica_blocco12.sql.
-- Non lascia dati: il test finale annulla tutto con un errore voluto.

-- 1) Stato strutturale: deve risultare
--    colonne_anon   = 2  (ringraziamento e ringraziamento_il leggibili da anon)
--    funzioni_anon  = 2  (famiglia_ringrazia e famiglia_manifesto, protette dal token)
select
  (select count(*) from information_schema.column_privileges where table_schema = 'public' and table_name = 'manifesti'
    and column_name in ('ringraziamento', 'ringraziamento_il') and grantee = 'anon' and privilege_type = 'SELECT') as colonne_anon,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('famiglia_ringrazia', 'famiglia_manifesto')
      and has_function_privilege('anon', p.oid, 'EXECUTE'))                                                       as funzioni_anon;

-- 2) Test funzionale simulato. Deve finire con
--    ERROR: TUTTI I TEST BLOCCO 12 OK (annullato)
do $$
declare
  v_a     uuid := 'b12b12b1-0000-4000-8000-0000000000a1';
  v_ua    uuid := 'b12b12b1-0000-4000-8000-000000000001';
  v_oggi  date := (now() at time zone 'Europe/Rome')::date;
  v_m     uuid;
  v_m2    uuid;
  v_tok   text := 'b12' || repeat('t', 61);
  v_tok2  text := 'b12' || repeat('u', 61);
  v_t     text;
  v_ok    boolean;
  v_r     record;
begin
  insert into auth.users (id, email, raw_user_meta_data) values (v_ua, 'test-a-b12@example.invalid', '{}');
  update public.profilo_utenti set ruolo = 'agenzia' where id = v_ua;
  insert into public.agenzie (id, user_id, nome, indirizzo, telefono, email)
    values (v_a, v_ua, 'Agenzia Test B12', 'Via Prova 12, Modena', '059 000012', 'b12@example.invalid');
  insert into public.manifesti (agenzia_id, nome_defunto, comune, rito, data_morte, funerale_data, funerale_giorno, pubblicato)
    values (v_a, 'Ringrazia Uno', 'Modena', 'Civile', '1 dicembre 2026', v_oggi + 1, 'Sabato 12 dicembre 2026', true) returning id into v_m;
  insert into public.manifesti (agenzia_id, nome_defunto, comune, rito, data_morte, funerale_data, pubblicato)
    values (v_a, 'Ringrazia Due', 'Modena', 'Civile', 'x', v_oggi + 1, true) returning id into v_m2;
  insert into public.famiglia_accessi (manifesto_id, token) values (v_m, v_tok), (v_m2, v_tok2);

  -- ANONIMO con il link della famiglia --------------------------------------
  perform set_config('role', 'anon', true);

  select * into v_r from public.famiglia_manifesto(v_tok);
  if v_r.nome_defunto <> 'Ringrazia Uno' or v_r.agenzia <> 'Agenzia Test B12' or v_r.ringraziamento is not null then
    raise exception 'FALLITO: famiglia_manifesto (%)', row_to_json(v_r);
  end if;

  v_ok := false;
  begin
    perform * from public.famiglia_manifesto('sbagliato');
  exception when others then v_ok := true;
  end;
  if not v_ok then raise exception 'FALLITO: famiglia_manifesto con token sbagliato'; end if;
  v_ok := false;
  begin
    perform public.famiglia_ringrazia('sbagliato', 'Grazie a tutti');
  exception when others then v_ok := true;
  end;
  if not v_ok then raise exception 'FALLITO: ringraziamento con token sbagliato'; end if;

  -- testo valido, con spazi e righe vuote ripetute ripuliti
  v_t := public.famiglia_ringrazia(v_tok, E'  La famiglia ringrazia di cuore\n\n\n\nquanti hanno partecipato.  ');
  if v_t <> E'La famiglia ringrazia di cuore\n\nquanti hanno partecipato.' then raise exception 'FALLITO: testo non ripulito (%)', v_t; end if;

  -- link, email, troppo lungo: rifiutati e testo precedente intatto
  v_ok := false;
  begin
    perform public.famiglia_ringrazia(v_tok, 'Grazie, visitate www.esempio.com');
  exception when others then v_ok := true;
  end;
  if not v_ok then raise exception 'FALLITO: accettato un link'; end if;
  v_ok := false;
  begin
    perform public.famiglia_ringrazia(v_tok, 'Scriveteci a nome@esempio.it grazie');
  exception when others then v_ok := true;
  end;
  if not v_ok then raise exception 'FALLITO: accettata una email'; end if;
  v_ok := false;
  begin
    perform public.famiglia_ringrazia(v_tok, repeat('Grazie di cuore. ', 60));
  exception when others then v_ok := true;
  end;
  if not v_ok then raise exception 'FALLITO: accettato un testo oltre 800 caratteri'; end if;

  -- l'anonimo legge il ringraziamento dalla tabella, solo sul manifesto giusto
  select m.ringraziamento into v_t from public.manifesti m where m.id = v_m;
  if v_t is null or v_t not like 'La famiglia ringrazia%' then raise exception 'FALLITO: ringraziamento non visibile sul manifesto'; end if;
  select m.ringraziamento into v_t from public.manifesti m where m.id = v_m2;
  if v_t is not null then raise exception 'FALLITO: ringraziamento finito sul manifesto sbagliato'; end if;

  -- vuoto = tolto
  v_t := public.famiglia_ringrazia(v_tok, '   ');
  if v_t is not null then raise exception 'FALLITO: testo vuoto non toglie il ringraziamento'; end if;
  select * into v_r from public.famiglia_manifesto(v_tok);
  if v_r.ringraziamento is not null or v_r.ringraziamento_il is not null then raise exception 'FALLITO: ringraziamento non tolto'; end if;

  -- l'anonimo non può scrivere la colonna direttamente
  v_ok := false;
  begin
    update public.manifesti set ringraziamento = 'Scritto da un estraneo' where id = v_m;
  exception when insufficient_privilege then v_ok := true;
  end;
  perform set_config('role', 'postgres', true);
  select m.ringraziamento into v_t from public.manifesti m where m.id = v_m;
  if v_t is not null then raise exception 'FALLITO: anon ha scritto il ringraziamento senza token'; end if;

  raise exception 'TUTTI I TEST BLOCCO 12 OK (annullato)';
end $$;
