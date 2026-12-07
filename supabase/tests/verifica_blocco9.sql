-- VERIFICA BLOCCO 9 — da eseguire nel SQL Editor DOPO applica_blocco9.sql.
-- Non lascia dati: il test finale annulla tutto con un errore voluto.

-- 1) Stato strutturale: deve risultare
--    colonna_presente = 1
--    anon_legge       = 1
--    vincolo_presente = 1
select
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'manifesti'
    and column_name = 'diretta_url')                                                                   as colonna_presente,
  (select count(*) from information_schema.column_privileges where table_schema = 'public' and table_name = 'manifesti'
    and grantee = 'anon' and column_name = 'diretta_url' and privilege_type = 'SELECT')                as anon_legge,
  (select count(*) from pg_constraint where conname = 'manifesti_diretta_url_check')                   as vincolo_presente;

-- 2) Test del vincolo. Deve finire con
--    ERROR: TUTTI I TEST BLOCCO 9 OK (annullato)
do $$
declare
  v_ag uuid;
  v_id uuid;
  v_buoni text[] := array[
    'https://www.youtube.com/live/abc123?si=x',
    'https://fb.me/xyz',
    'https://us02web.zoom.us/j/123456789?pwd=abc'
  ];
  v_cattivi text[] := array[
    'http://www.youtube.com/live/abc',
    'javascript:alert(1)',
    'https://www.youtube.com/watch?v=a b',
    'https://localhost/x',
    'https://example.com/"><script>'
  ];
  v text;
begin
  v_ag := 'b9b9b9b9-0000-4000-8000-0000000000a1';
  insert into public.agenzie (id, nome, indirizzo, telefono, email)
  values (v_ag, 'Agenzia Test B9', 'Via Prova 9, Modena', '059 000009', 'b9@example.invalid');
  insert into public.manifesti (agenzia_id, nome_defunto, comune, pubblicato)
  values (v_ag, 'Test Blocco Nove', 'Modena', false) returning id into v_id;

  foreach v in array v_buoni loop
    update public.manifesti set diretta_url = v where id = v_id;
  end loop;

  foreach v in array v_cattivi loop
    begin
      update public.manifesti set diretta_url = v where id = v_id;
      raise exception 'FALLITO: accettato %', v;
    exception when check_violation then
      null;
    end;
  end loop;

  update public.manifesti set diretta_url = null where id = v_id;
  raise exception 'TUTTI I TEST BLOCCO 9 OK (annullato)';
end $$;
