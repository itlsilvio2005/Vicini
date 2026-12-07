-- ============================================================================
-- BLOCCO 15 — Fase 2: nuovo Editor Manifesti a 6 schede
-- Idempotente e retrocompatibile: aggiunge SOLO colonne facoltative e tabelle
-- nuove; i manifesti esistenti restano validi senza modifiche.
--
-- 1. NUOVI CAMPI PUBBLICI su public.manifesti (tutti facoltativi). Da anon si
--    leggono solo con un grant esplicito colonna per colonna.
-- 2. DATI RISERVATI in tabelle SEPARATE, mai colonne di manifesti: i manifesti
--    pubblicati sono leggibili da qualunque utente (anche loggato, tabella
--    intera), quindi un campo privato lì dentro sarebbe esposto.
--      - public.manifesti_riservati : email/telefono della famiglia, operatori
--      - public.agenzia_sedi        : sedi dell'impresa
--      - public.agenzia_operatori   : operatori dell'impresa
--    Nessun grant ad anon; RLS: solo l'agenzia proprietaria.
-- 3. CORDOGLI / OMAGGI nascosti: applicati anche dal database (trigger in
--    scrittura, funzioni e policy di lettura), non solo dall'interfaccia.
-- 4. SCADENZA VISIBILITÀ personalizzata: il job notturno la rispetta; se è
--    vuota resta la regola standard (30 giorni dopo il funerale).
-- ============================================================================

-- 1) Colonne pubbliche ------------------------------------------------------
alter table public.manifesti
  add column if not exists tipo_avviso text not null default 'Annuncio',
  add column if not exists sede_nome text,
  add column if not exists nome text,
  add column if not exists cognome text,
  add column if not exists nome_visualizzato text,
  add column if not exists titolo text,
  add column if not exists seconda_riga text,
  add column if not exists terza_riga text,
  add column if not exists localita text,
  add column if not exists altri_comuni text[] not null default '{}',
  add column if not exists scadenza_visibilita date,
  add column if not exists citazione text,
  add column if not exists apertura text,
  add column if not exists corpo_testo text,
  add column if not exists firma_impresa text,
  add column if not exists chiusura_feretro_ora text,
  add column if not exists partenza_data date,
  add column if not exists partenza_ora text,
  add column if not exists partenza_luogo text,
  add column if not exists partenza_maps_url text,
  add column if not exists funerale_maps_url text,
  add column if not exists rosario_data date,
  add column if not exists rosario_ora text,
  add column if not exists rosario_luogo text,
  add column if not exists rosario_maps_url text,
  add column if not exists commiato_data date,
  add column if not exists commiato_ora text,
  add column if not exists commiato_maps_url text,
  add column if not exists commiato_posizione text,
  add column if not exists commiato_accompagnamento text,
  add column if not exists camera_ardente_maps_url text,
  add column if not exists mostra_epigrafe boolean not null default false,
  add column if not exists cordogli_nascosti boolean not null default false,
  add column if not exists omaggi_nascosti boolean not null default false;

do $$
declare
  v_c record;
begin
  -- (nome constraint, definizione): ricreati ogni volta per l'idempotenza
  for v_c in select * from (values
    ('manifesti_b15_tipo_avviso', $d$check (tipo_avviso in ('Annuncio', 'Ringraziamento', 'Trigesimo', 'Anniversario'))$d$),
    ('manifesti_b15_lunghezze', $d$check (
        char_length(coalesce(sede_nome, '')) <= 120 and char_length(coalesce(nome, '')) <= 80
        and char_length(coalesce(cognome, '')) <= 80 and char_length(coalesce(nome_visualizzato, '')) <= 160
        and char_length(coalesce(titolo, '')) <= 40 and char_length(coalesce(seconda_riga, '')) <= 160
        and char_length(coalesce(terza_riga, '')) <= 160 and char_length(coalesce(localita, '')) <= 120
        and char_length(coalesce(citazione, '')) <= 400 and char_length(coalesce(apertura, '')) <= 300
        and char_length(coalesce(corpo_testo, '')) <= 4000 and char_length(coalesce(firma_impresa, '')) <= 200
        and char_length(coalesce(chiusura_feretro_ora, '')) <= 20 and char_length(coalesce(partenza_ora, '')) <= 20
        and char_length(coalesce(partenza_luogo, '')) <= 200 and char_length(coalesce(rosario_ora, '')) <= 20
        and char_length(coalesce(rosario_luogo, '')) <= 200 and char_length(coalesce(commiato_ora, '')) <= 20
        and char_length(coalesce(commiato_posizione, '')) <= 200 and char_length(coalesce(commiato_accompagnamento, '')) <= 200
      )$d$),
    ('manifesti_b15_maps', $d$check (
        (partenza_maps_url is null or (partenza_maps_url ~* '^https://' and char_length(partenza_maps_url) <= 500))
        and (funerale_maps_url is null or (funerale_maps_url ~* '^https://' and char_length(funerale_maps_url) <= 500))
        and (rosario_maps_url is null or (rosario_maps_url ~* '^https://' and char_length(rosario_maps_url) <= 500))
        and (commiato_maps_url is null or (commiato_maps_url ~* '^https://' and char_length(commiato_maps_url) <= 500))
        and (camera_ardente_maps_url is null or (camera_ardente_maps_url ~* '^https://' and char_length(camera_ardente_maps_url) <= 500))
      )$d$),
    ('manifesti_b15_altri_comuni', $d$check (coalesce(array_length(altri_comuni, 1), 0) <= 10)$d$),
    ('manifesti_b15_epigrafe', $d$check (not mostra_epigrafe or immagine_manifesto_url is not null)$d$)
  ) as t(nome, def)
  loop
    execute format('alter table public.manifesti drop constraint if exists %I', v_c.nome);
    execute format('alter table public.manifesti add constraint %I %s', v_c.nome, v_c.def);
  end loop;
end $$;

grant select (
  tipo_avviso, sede_nome, nome, cognome, nome_visualizzato, titolo, seconda_riga, terza_riga, localita,
  altri_comuni, scadenza_visibilita, citazione, apertura, corpo_testo, firma_impresa, chiusura_feretro_ora,
  partenza_data, partenza_ora, partenza_luogo, partenza_maps_url, funerale_maps_url,
  rosario_data, rosario_ora, rosario_luogo, rosario_maps_url,
  commiato_data, commiato_ora, commiato_maps_url, commiato_posizione, commiato_accompagnamento,
  camera_ardente_maps_url, mostra_epigrafe, cordogli_nascosti, omaggi_nascosti
) on table public.manifesti to anon;

-- 2) Tabelle riservate ------------------------------------------------------
create table if not exists public.agenzia_sedi (
  id uuid primary key default gen_random_uuid(),
  agenzia_id uuid not null references public.agenzie(id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 1 and 120),
  indirizzo text check (char_length(coalesce(indirizzo, '')) <= 200),
  comune text check (char_length(coalesce(comune, '')) <= 80),
  creato_il timestamptz not null default now()
);
create index if not exists agenzia_sedi_agenzia_idx on public.agenzia_sedi (agenzia_id);

create table if not exists public.agenzia_operatori (
  id uuid primary key default gen_random_uuid(),
  agenzia_id uuid not null references public.agenzie(id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 1 and 80),
  attivo boolean not null default true,
  creato_il timestamptz not null default now()
);
create index if not exists agenzia_operatori_agenzia_idx on public.agenzia_operatori (agenzia_id);

create table if not exists public.manifesti_riservati (
  manifesto_id uuid primary key references public.manifesti(id) on delete cascade,
  email_famiglia text[] not null default '{}',
  telefono_famiglia text[] not null default '{}',
  operatori uuid[] not null default '{}',
  aggiornato_il timestamptz not null default now()
);

alter table public.agenzia_sedi enable row level security;
alter table public.agenzia_operatori enable row level security;
alter table public.manifesti_riservati enable row level security;

revoke all on table public.agenzia_sedi, public.agenzia_operatori, public.manifesti_riservati from public, anon;
grant select, insert, update, delete on table public.agenzia_sedi, public.agenzia_operatori, public.manifesti_riservati to authenticated;
grant all on table public.agenzia_sedi, public.agenzia_operatori, public.manifesti_riservati to service_role;

drop policy if exists "Sedi: solo la propria agenzia" on public.agenzia_sedi;
create policy "Sedi: solo la propria agenzia" on public.agenzia_sedi
  for all to authenticated
  using (public.gestisce_agenzia(agenzia_id))
  with check (public.gestisce_agenzia(agenzia_id));

drop policy if exists "Operatori: solo la propria agenzia" on public.agenzia_operatori;
create policy "Operatori: solo la propria agenzia" on public.agenzia_operatori
  for all to authenticated
  using (public.gestisce_agenzia(agenzia_id))
  with check (public.gestisce_agenzia(agenzia_id));

drop policy if exists "Recapiti famiglia: solo l'agenzia del manifesto" on public.manifesti_riservati;
create policy "Recapiti famiglia: solo l'agenzia del manifesto" on public.manifesti_riservati
  for all to authenticated
  using (exists (select 1 from public.manifesti m where m.id = manifesto_id and public.gestisce_agenzia(m.agenzia_id)))
  with check (exists (select 1 from public.manifesti m where m.id = manifesto_id and public.gestisce_agenzia(m.agenzia_id)));

-- Validazione dei recapiti e degli operatori (formato, quantità, stessa agenzia).
create or replace function public.manifesti_riservati_controllo() returns trigger
  language plpgsql security definer set search_path to 'public'
as $$
declare
  v text;
  v_ag uuid;
  v_op uuid;
begin
  new.email_famiglia := coalesce(new.email_famiglia, '{}');
  new.telefono_famiglia := coalesce(new.telefono_famiglia, '{}');
  new.operatori := coalesce(new.operatori, '{}');
  if coalesce(array_length(new.email_famiglia, 1), 0) > 5 or coalesce(array_length(new.telefono_famiglia, 1), 0) > 5 then
    raise exception 'Massimo 5 email e 5 telefoni.';
  end if;
  foreach v in array new.email_famiglia loop
    if v is null or char_length(v) > 120 or v !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
      raise exception 'Email famiglia non valida.';
    end if;
  end loop;
  foreach v in array new.telefono_famiglia loop
    if v is null or v !~ '^\+?[0-9 ()./-]{6,24}$' then
      raise exception 'Telefono famiglia non valido.';
    end if;
  end loop;
  if coalesce(array_length(new.operatori, 1), 0) > 30 then
    raise exception 'Troppi operatori.';
  end if;
  select agenzia_id into v_ag from public.manifesti where id = new.manifesto_id;
  foreach v_op in array new.operatori loop
    if not exists (select 1 from public.agenzia_operatori o where o.id = v_op and o.agenzia_id = v_ag) then
      raise exception 'Operatore non valido.';
    end if;
  end loop;
  new.aggiornato_il := now();
  return new;
end;
$$;
revoke all on function public.manifesti_riservati_controllo() from public, anon, authenticated;
drop trigger if exists trg_manifesti_riservati_controllo on public.manifesti_riservati;
create trigger trg_manifesti_riservati_controllo before insert or update on public.manifesti_riservati
  for each row execute function public.manifesti_riservati_controllo();

-- 3) Cordogli e omaggi nascosti: regole anche nel database ----------------------
create or replace function public.blocca_se_nascosto() returns trigger
  language plpgsql security definer set search_path to 'public'
as $$
begin
  if tg_table_name = 'pensieri' and exists (
       select 1 from public.manifesti m where m.id::text = new.manifesto_id::text and m.cordogli_nascosti) then
    raise exception 'I cordogli sono disattivati per questo manifesto.';
  end if;
  if tg_table_name = 'omaggi_virtuali' and exists (
       select 1 from public.manifesti m where m.id::text = new.manifesto_id::text and m.omaggi_nascosti) then
    raise exception 'Gli omaggi sono disattivati per questo manifesto.';
  end if;
  return new;
end;
$$;
revoke all on function public.blocca_se_nascosto() from public, anon, authenticated;
drop trigger if exists trg_pensieri_nascosti on public.pensieri;
create trigger trg_pensieri_nascosti before insert on public.pensieri
  for each row execute function public.blocca_se_nascosto();
drop trigger if exists trg_omaggi_nascosti on public.omaggi_virtuali;
create trigger trg_omaggi_nascosti before insert on public.omaggi_virtuali
  for each row execute function public.blocca_se_nascosto();

create or replace function public.pensieri_pubblici() returns table(manifesto_id uuid, nome text, relazione text, testo text, creato_il timestamp with time zone)
  language sql stable security definer set search_path to 'public'
as $$
  select p.manifesto_id, p.nome, p.relazione, p.testo, p.creato_il
    from public.pensieri p
    join public.manifesti m on m.id = p.manifesto_id and m.pubblicato = true and not m.cordogli_nascosti
   where p.approvato = true
   order by p.creato_il desc
   limit 2000;
$$;

create or replace function public.omaggi_conteggi() returns table(manifesto_id text, tipo text, totale bigint)
  language sql stable security definer set search_path to 'public'
as $$
  select o.manifesto_id, o.tipo, count(*)
    from public.omaggi_virtuali o
   where not exists (select 1 from public.manifesti m where m.id::text = o.manifesto_id and m.omaggi_nascosti)
   group by o.manifesto_id, o.tipo;
$$;

drop policy if exists "Pensieri approvati di manifesti pubblicati" on public.pensieri;
create policy "Pensieri approvati di manifesti pubblicati" on public.pensieri
  for select to anon, authenticated
  using (approvato = true and exists (
    select 1 from public.manifesti m
     where m.id = pensieri.manifesto_id and m.pubblicato = true and not m.cordogli_nascosti));

-- 4) Scadenza di visibilità personalizzata -------------------------------------
create or replace function public.archivia_manifesti_scaduti() returns integer
  language plpgsql security definer set search_path to 'public'
as $$
declare
  v_oggi date := (now() at time zone 'Europe/Rome')::date;
  v_n integer;
begin
  update public.manifesti
     set pubblicato = false,
         archiviato_il = now()
   where pubblicato
     and case
           when scadenza_visibilita is not null then scadenza_visibilita < v_oggi
           else (funerale_data is not null and funerale_data < v_oggi - 30)
             or (funerale_data is null and pubblicato_il < now() - interval '30 days')
         end;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
