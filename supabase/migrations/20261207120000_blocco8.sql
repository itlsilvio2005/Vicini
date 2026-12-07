-- ============================================================================
-- BLOCCO 8 — Privacy del Nucleo, user_id delle agenzie, avvisi più precisi
-- Idempotente: si può rieseguire senza effetti collaterali.
--
-- 1. Codice personale del Nucleo: il nome associato al codice non può essere
--    un'email. Chi conosce un codice vedeva l'email del titolare (P1.1).
--    - ottieni_mio_codice_nucleo scarta i valori con "@" e completa il nome
--      se prima mancava;
--    - cerca_codice_nucleo non restituisce mai valori con "@" e non inventa
--      più il comune "Modena";
--    - le righe già salvate con un'email nel nome vengono svuotate.
-- 2. agenzie.user_id non è più leggibile dagli utenti autenticati (P1.2).
--    L'agenzia legge la propria riga con la funzione mia_agenzia(). Le regole
--    di pratiche e ordini_fiori (tabelle non usate dal sito) usano
--    gestisce_agenzia() invece di leggere user_id.
-- 3. Nucleo (P1.6, P1.7):
--    - nucleo.contatto diventa facoltativo: il sito non manda email né SMS,
--      quindi non chiede più un recapito;
--    - l'avviso scatta solo se TUTTE le parole del nome (almeno 2, di almeno
--      2 lettere) compaiono come parole intere nel nome del defunto, o il
--      contrario, nello stesso comune. Prima bastava che un nome
--      contenesse l'altro come testo ("Rossi" trovava "Rossini Maria").
-- ============================================================================

set search_path = public, extensions;

-- ---------------------------------------------------------------------------
-- 1. Codice personale del Nucleo senza email
-- ---------------------------------------------------------------------------
create or replace function public.nome_codice_pulito(p_nome text) returns text
  language sql immutable
  set search_path to 'public'
as $$
  select case
           when p_nome is null or position('@' in p_nome) > 0 then null
           else nullif(left(btrim(regexp_replace(p_nome, '\s+', ' ', 'g')), 120), '')
         end;
$$;
revoke all on function public.nome_codice_pulito(text) from public, anon, authenticated;
grant execute on function public.nome_codice_pulito(text) to service_role;

create or replace function public.ottieni_mio_codice_nucleo(p_nome text default null) returns text
  language plpgsql security definer
  set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_nome text := public.nome_codice_pulito(p_nome);
  v_codice text;
  v_chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';  -- 32 simboli
  v_b bytea;
  v_i integer;
begin
  if v_uid is null then return null; end if;

  select codice into v_codice from public.codici_nucleo where user_id = v_uid;
  if v_codice is not null then
    -- Il nome si completa se prima mancava; non si sovrascrive mai.
    if v_nome is not null then
      update public.codici_nucleo set nome_completo = v_nome
       where user_id = v_uid and nome_completo is null;
    end if;
    return v_codice;
  end if;

  loop
    -- gen_random_uuid() usa il generatore casuale sicuro; 256 è multiplo di 32, quindi nessun sbilanciamento
    v_b := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    v_codice := 'VCN-';
    for v_i in 0..3 loop
      v_codice := v_codice || substr(v_chars, (get_byte(v_b, v_i) % 32) + 1, 1);
    end loop;
    v_codice := v_codice || '-';
    for v_i in 4..5 loop
      v_codice := v_codice || substr(v_chars, (get_byte(v_b, v_i) % 32) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.codici_nucleo c where c.codice = v_codice);
  end loop;

  insert into public.codici_nucleo (user_id, codice, nome_completo)
  values (v_uid, v_codice, v_nome)
  on conflict (user_id) do nothing;

  -- se due richieste sono arrivate insieme, vale quella già salvata
  select codice into v_codice from public.codici_nucleo where user_id = v_uid;
  return v_codice;
end;
$$;

create or replace function public.cerca_codice_nucleo(p_codice text)
  returns table(user_id uuid, codice text, nome_completo text, comune text, anno_nascita integer)
  language plpgsql security definer
  set search_path to 'public'
as $_$
declare
  v_uid uuid := auth.uid();
  v_cod text := upper(trim(coalesce(p_codice, '')));
  v_n integer;
begin
  if v_uid is null then
    raise exception 'Accesso riservato.';
  end if;

  select count(*) into v_n from public.tentativi_codice_nucleo t
   where t.user_id = v_uid and t.creato_il > now() - interval '1 hour';
  if v_n >= 20 then
    raise exception 'Troppi tentativi. Riprova tra un po'' di tempo.';
  end if;

  insert into public.tentativi_codice_nucleo (user_id) values (v_uid);
  delete from public.tentativi_codice_nucleo t where t.creato_il < now() - interval '1 day';

  if v_cod !~ '^VCN-[A-Z0-9]{4}-[A-Z0-9]{2}$' then
    return;   -- formato sbagliato: nessun risultato
  end if;

  -- Mai un'email; comune solo se indicato davvero (il default 'Modena' della tabella non conta).
  return query
  select c.user_id, c.codice, public.nome_codice_pulito(c.nome_completo), null::text, c.anno_nascita
    from public.codici_nucleo c
   where c.codice = v_cod
   limit 1;
end;
$_$;

-- Le funzioni ricreate mantengono i permessi; li si riafferma per chiarezza.
revoke all on function public.ottieni_mio_codice_nucleo(text) from public, anon;
grant execute on function public.ottieni_mio_codice_nucleo(text) to authenticated, service_role;
revoke all on function public.cerca_codice_nucleo(text) from public, anon;
grant execute on function public.cerca_codice_nucleo(text) to authenticated, service_role;

update public.codici_nucleo set nome_completo = null where position('@' in nome_completo) > 0;

-- ---------------------------------------------------------------------------
-- 2. agenzie.user_id non leggibile dai client
-- ---------------------------------------------------------------------------
create or replace function public.mia_agenzia() returns setof public.agenzie
  language sql stable security definer
  set search_path to 'public'
as $$
  select * from public.agenzie where auth.uid() is not null and user_id = auth.uid() limit 1;
$$;
revoke all on function public.mia_agenzia() from public, anon;
grant execute on function public.mia_agenzia() to authenticated, service_role;

-- Regole delle tabelle non usate dal sito: niente più lettura di agenzie.user_id.
drop policy if exists "Agenzia vede solo le proprie pratiche" on public.pratiche;
create policy "Agenzia vede solo le proprie pratiche" on public.pratiche
  for select using (public.gestisce_agenzia(agenzia_id));
drop policy if exists "Agenzia crea solo le proprie pratiche" on public.pratiche;
create policy "Agenzia crea solo le proprie pratiche" on public.pratiche
  for insert with check (public.gestisce_agenzia(agenzia_id));
drop policy if exists "Agenzia aggiorna solo le proprie pratiche" on public.pratiche;
create policy "Agenzia aggiorna solo le proprie pratiche" on public.pratiche
  for update using (public.gestisce_agenzia(agenzia_id));

drop policy if exists "Agenzia vede ordini dei propri manifesti" on public.ordini_fiori;
create policy "Agenzia vede ordini dei propri manifesti" on public.ordini_fiori
  for select using (exists (select 1 from public.manifesti m
                             where m.id = ordini_fiori.manifesto_id and public.gestisce_agenzia(m.agenzia_id)));
drop policy if exists "Agenzia aggiorna ordini dei propri manifesti" on public.ordini_fiori;
create policy "Agenzia aggiorna ordini dei propri manifesti" on public.ordini_fiori
  for update using (exists (select 1 from public.manifesti m
                             where m.id = ordini_fiori.manifesto_id and public.gestisce_agenzia(m.agenzia_id)));

-- SELECT per colonna: tutte tranne user_id. Le regole sulla tabella stessa
-- (user_id = auth.uid()) continuano a funzionare: non servono permessi di colonna.
revoke select on public.agenzie from authenticated;
grant select (id, nome, indirizzo, descrizione, telefono, email, logo_url, foto_sede_url,
              orari_apertura, servizi_offerti, aree_coperte, created_at, updated_at,
              telefono_secondario, sito_web, comune, lat, lng, scheda_pubblica)
  on public.agenzie to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Nucleo: niente recapito obbligatorio, confronto per parole intere
-- ---------------------------------------------------------------------------
alter table public.nucleo alter column contatto drop not null;

-- Parole di un nome: minuscole, senza accenti né punteggiatura, almeno 2 lettere.
create or replace function public.parole_nome(p_testo text) returns text[]
  language sql immutable
  set search_path to 'public'
as $$
  select coalesce(array_agg(distinct w), '{}')
    from regexp_split_to_table(
           btrim(regexp_replace(
             translate(lower(coalesce(p_testo, '')),
                       'àáâäãèéêëìíîïòóôöõùúûüçñ',
                       'aaaaaeeeeiiiiooooouuuucn'),
             '[^a-z]+', ' ', 'g')),
           ' ') as w
   where length(w) >= 2;
$$;
revoke all on function public.parole_nome(text) from public, anon, authenticated;
grant execute on function public.parole_nome(text) to service_role;

-- Vero se tutte le parole del nome più corto (almeno 2) stanno nell'altro.
create or replace function public.nomi_corrispondono(p_a text, p_b text) returns boolean
  language sql immutable
  set search_path to 'public'
as $$
  with p as (select public.parole_nome(p_a) as a, public.parole_nome(p_b) as b)
  select (cardinality(a) >= 2 and a <@ b) or (cardinality(b) >= 2 and b <@ a) from p;
$$;
revoke all on function public.nomi_corrispondono(text, text) from public, anon, authenticated;
grant execute on function public.nomi_corrispondono(text, text) to service_role;

create or replace function public.fn_notifica_nucleo_su_manifesto() returns trigger
  language plpgsql security definer
  set search_path to 'public'
as $$
declare
  v_anno_corrente int := extract(year from current_date)::int;
  v_anno_stimato int;
begin
  -- Scatta solo quando il manifesto è pubblicato (nuovo o passato da bozza a pubblicato)
  if new.pubblicato = true and (tg_op = 'INSERT' or coalesce(old.pubblicato, false) = false) then
    v_anno_stimato := case when new.anni is not null and new.anni > 0 then v_anno_corrente - new.anni else null end;

    insert into public.notifiche_nucleo (
      user_id, titolo, messaggio, manifesto_id, defunto_nome, comune, data_pubblicazione, letta
    )
    select distinct
      n.user_id,
      'Avviso del Nucleo: ' || new.nome_defunto,
      'È stato pubblicato un manifesto a ' || coalesce(new.comune, 'Modena') || ' per ' || new.nome_defunto ||
      case when new.anni is not null then ' (' || new.anni || ' anni).' else '.' end ||
      ' Nome e comune corrispondono a una persona del tuo Elenco Nucleo: verifica che sia davvero lei, possono esserci omonimie.',
      new.id,
      new.nome_defunto,
      coalesce(new.comune, 'Modena'),
      coalesce(new.pubblicato_il, now()),
      false
    from public.nucleo n
    where
      lower(trim(n.comune)) = lower(trim(coalesce(new.comune, 'Modena')))
      and public.nomi_corrispondono(n.nome, new.nome_defunto)
      -- Se nel Nucleo c'è l'anno di nascita e nel manifesto ci sono gli anni, tollera ±2 anni
      and (
        n.anno_nascita is null
        or v_anno_stimato is null
        or abs(n.anno_nascita - v_anno_stimato) <= 2
      )
      -- Evita doppioni per lo stesso manifesto
      and not exists (
        select 1 from public.notifiche_nucleo nn
        where nn.user_id = n.user_id and nn.manifesto_id = new.id
      );
  end if;
  return new;
end;
$$;
revoke all on function public.fn_notifica_nucleo_su_manifesto() from public, anon, authenticated;
