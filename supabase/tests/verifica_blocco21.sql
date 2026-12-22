-- VERIFICA BLOCCO 21 (avvisi in tempo reale, pensieri filtrati): solo sul database di prova.
-- Non lascia dati: finisce con ERROR: TUTTI I TEST BLOCCO 21 OK (annullato)
do $$
declare
  v_a  uuid := 'b21b21b1-0000-4000-8000-0000000000a1';
  v_u  uuid := 'b21b21b1-0000-4000-8000-000000000001';
  v_u2 uuid := 'b21b21b1-0000-4000-8000-000000000002';
  v_m  uuid := 'b21b21b1-0000-4000-8000-0000000000b1';
  v_m2 uuid := 'b21b21b1-0000-4000-8000-0000000000b2';
  v_m3 uuid := 'b21b21b1-0000-4000-8000-0000000000b3';
  v_m4 uuid := 'b21b21b1-0000-4000-8000-0000000000b4';
  v_n  bigint;
  v_r  record;
begin
  -- Avvisi: tabella trasmessa, ma ognuno legge solo i suoi e gli anonimi nessuno
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifiche_nucleo') then
    raise exception 'FALLITO: notifiche_nucleo non trasmessa'; end if;
  select count(*) into v_n from pg_publication_tables where pubname = 'supabase_realtime';
  if v_n <> 1 then raise exception 'FALLITO: trasmesse % tabelle invece di 1', v_n; end if;
  if not (select relrowsecurity from pg_class where oid = 'public.notifiche_nucleo'::regclass) then raise exception 'FALLITO: RLS spenta su notifiche_nucleo'; end if;
  if has_table_privilege('anon', 'public.notifiche_nucleo', 'select') then raise exception 'FALLITO: gli anonimi leggono gli avvisi'; end if;

  insert into auth.users (id, email, raw_user_meta_data) values
    (v_u, 'uno-b21@example.invalid', '{}'), (v_u2, 'due-b21@example.invalid', '{}');
  insert into public.agenzie (id, user_id, nome, indirizzo, telefono, email)
    values (v_a, v_u, 'Agenzia B21', 'Via Prova 1, Modena', '059 000021', 'b21@example.invalid');
  insert into public.manifesti (id, agenzia_id, nome_defunto, comune, rito, data_morte, pubblicato, cordogli_nascosti) values
    (v_m, v_a, 'Prova Uno', 'Modena', 'Civile', 'x', true, false), (v_m2, v_a, 'Prova Due', 'Modena', 'Civile', 'x', true, false),
    (v_m3, v_a, 'Prova Bozza', 'Modena', 'Civile', 'x', false, false), (v_m4, v_a, 'Prova Nascosti', 'Modena', 'Civile', 'x', true, false);
  insert into public.notifiche_nucleo (user_id, titolo, messaggio, manifesto_id, defunto_nome, comune)
    values (v_u, 'Avviso', 'Uno', v_m, 'Prova Uno', 'Modena'), (v_u2, 'Avviso', 'Due', v_m, 'Prova Uno', 'Modena');
  perform set_config('request.jwt.claims', json_build_object('sub', v_u, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into v_n from public.notifiche_nucleo;
  reset role;
  if v_n <> 1 then raise exception 'FALLITO: l''utente vede % avvisi invece di 1', v_n; end if;

  -- Pensieri: 3 pubblici sul primo, più uno in attesa e uno privato; uno su ciascuno degli altri
  insert into public.pensieri (manifesto_id, nome, testo, privato, creato_il)
    select v_m, 'Nome ' || i, 'Testo di prova ' || i, i = 5, now() - make_interval(hours => 10 - i) from generate_series(1, 5) i;
  insert into public.pensieri (manifesto_id, nome, testo, creato_il)
    select x, 'Altro', 'Testo di prova', now() from unnest(array[v_m2, v_m3, v_m4]) x;
  update public.pensieri set approvato = true where manifesto_id in (v_m, v_m2, v_m3, v_m4) and nome <> 'Nome 4';
  update public.manifesti set cordogli_nascosti = true where id = v_m4;

  set local role anon;
  select count(*) into v_n from public.pensieri_dei_manifesti(array[v_m]);
  if v_n <> 3 then raise exception 'FALLITO: % pensieri invece di 3', v_n; end if;
  select * into strict v_r from public.pensieri_dei_manifesti(array[v_m], 1);
  if v_r.nome <> 'Nome 3' or v_r.totale <> 3 then raise exception 'FALLITO: ultimo = %, totale = %', v_r.nome, v_r.totale; end if;
  select count(*) into v_n from public.pensieri_dei_manifesti(array[v_m, v_m2, v_m3, v_m4], 1);
  if v_n <> 2 then raise exception 'FALLITO: bozza o cordogli nascosti visibili (% righe)', v_n; end if;
  select count(*) into v_n from public.pensieri_dei_manifesti(array[]::uuid[]);
  if v_n <> 0 then raise exception 'FALLITO: elenco vuoto restituisce %', v_n; end if;
  select count(*) into v_n from public.pensieri_dei_manifesti(null);
  if v_n <> 0 then raise exception 'FALLITO: null restituisce %', v_n; end if;
  -- Stesso risultato della funzione usata finora
  if exists ((select manifesto_id, nome, testo from public.pensieri_pubblici() where manifesto_id in (v_m, v_m2, v_m3, v_m4)
              except select manifesto_id, nome, testo from public.pensieri_dei_manifesti(array[v_m, v_m2, v_m3, v_m4]))
             union all
             (select manifesto_id, nome, testo from public.pensieri_dei_manifesti(array[v_m, v_m2, v_m3, v_m4])
              except select manifesto_id, nome, testo from public.pensieri_pubblici())) then
    raise exception 'FALLITO: risultato diverso da pensieri_pubblici()'; end if;
  reset role;

  raise exception 'TUTTI I TEST BLOCCO 21 OK (annullato)';
end $$;
