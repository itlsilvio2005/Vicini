-- ============================================================================
-- BLOCCO 19 — Privacy e conservazione dei dati (audit GDPR del 10/12/2026)
-- ============================================================================
-- Parte A (NON distruttiva): pulizia automatica secondo i tempi dell'informativa,
--   coda dei file da togliere dallo Storage, «Elimina il mio account», avviso e
--   cancellazione degli account privati inattivi, job pianificati.
-- Parte B (DISTRUTTIVA, dati e colonne che il sito non usa più):
--   tabelle ordini_fiori e pratiche, profilo_utenti.telefono, nucleo.contatto,
--   recapiti della famiglia in manifesti_riservati, nome negli omaggi virtuali.
--
-- Tempi di conservazione decisi da Silvio (10/12/2026):
--   invii_anonimi (anti-abuso)      2 ore         -> job ogni ora
--   errori_client                   30 giorni     -> job notturno
--   manifesti archiviati + foto     12 mesi dall'archiviazione (con pensieri, recapiti,
--                                   link famiglia, visite, omaggi)
--   notifiche nucleo lette          90 giorni
--   log admin, richieste assistenza 24 mesi
--   agenzie con rapporto chiuso     12 mesi (stato «sospesa» o «rifiutata»)
--   account privati inattivi        24 mesi, con avviso email 30 giorni prima
--   file orfani nello Storage       2 giorni (foto caricate e mai usate o non più usate)
--
-- I file dello Storage NON si possono cancellare con SQL (Supabase lo vieta: resterebbero
-- i file veri). Qui si mettono in coda in riservato.file_da_eliminare; la funzione
-- edge «pulizia» (supabase/functions/pulizia) li toglie con l'API Storage.
-- ============================================================================

-- ============================ PARTE A ======================================

-- A1. Coda dei file da cancellare dallo Storage ------------------------------
create table if not exists riservato.file_da_eliminare (
  id bigserial primary key,
  bucket text not null check (bucket in ('manifesti-foto', 'agenzie-loghi', 'agenzie-foto-sede')),
  percorso text not null check (char_length(percorso) between 1 and 500 and percorso not like '%..%'),
  creato_il timestamptz not null default now(),
  tentativi integer not null default 0,
  ultimo_errore text,
  unique (bucket, percorso)
);
alter table riservato.file_da_eliminare enable row level security;
revoke all on riservato.file_da_eliminare from public, anon, authenticated;

-- A2. Avvisi di inattività già inviati --------------------------------------
create table if not exists riservato.avvisi_inattivita (
  utente_id uuid primary key references auth.users(id) on delete cascade,
  avvisato_il timestamptz not null default now()
);
alter table riservato.avvisi_inattivita enable row level security;
revoke all on riservato.avvisi_inattivita from public, anon, authenticated;

-- A3. Account privati che si possono eliminare (né agenzia, né admin, né membri di un'agenzia)
create or replace function riservato.e_account_privato(p_utente uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profilo_utenti p where p.id = p_utente and p.ruolo = 'privato')
     and not exists (select 1 from riservato.super_admin s where s.utente_id = p_utente)
     and not exists (select 1 from riservato.agenzia_utenti u where u.utente_id = p_utente)
     and not exists (select 1 from public.agenzie a where a.user_id = p_utente);
$$;
revoke all on function riservato.e_account_privato(uuid) from public, anon, authenticated;

-- A4. «Elimina il mio account» (area privata) --------------------------------
-- A cascata: profilo, volontà, nucleo, codice personale, notifiche, avvisi di inattività.
-- I pensieri restano senza collegamento all'account (pensieri.user_id -> null).
create or replace function public.elimina_mio_account()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Accesso richiesto.' using errcode = '42501';
  end if;
  if not riservato.e_account_privato(v_uid) then
    raise exception 'Gli account delle agenzie e degli amministratori si chiudono scrivendo a Vicini.' using errcode = '42501';
  end if;
  delete from auth.users where id = v_uid;
end;
$$;
revoke all on function public.elimina_mio_account() from public, anon;
grant execute on function public.elimina_mio_account() to authenticated;

-- A5. File orfani: presenti nello Storage ma non usati da nessun manifesto o agenzia --
create or replace function riservato.accoda_file_orfani()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_n integer;
begin
  insert into riservato.file_da_eliminare (bucket, percorso)
  select o.bucket_id, o.name
    from storage.objects o
   where o.bucket_id in ('manifesti-foto', 'agenzie-loghi', 'agenzie-foto-sede')
     and o.name is not null
     and o.name not like '%..%'
     and o.created_at < now() - interval '2 days'
     and not exists (
       select 1 from public.manifesti m
        where right(coalesce(m.foto_url, ''), char_length(o.name) + 16) = '/manifesti-foto/' || o.name
           or right(coalesce(m.immagine_manifesto_url, ''), char_length(o.name) + 16) = '/manifesti-foto/' || o.name)
     and not exists (
       select 1 from public.agenzie a
        where right(coalesce(a.logo_url, ''), char_length(o.name) + 15) = '/agenzie-loghi/' || o.name
           or right(coalesce(a.foto_sede_url, ''), char_length(o.name) + 19) = '/agenzie-foto-sede/' || o.name)
  on conflict (bucket, percorso) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function riservato.accoda_file_orfani() from public, anon, authenticated;

-- A6. Pulizia oraria: registro anti-abuso oltre 2 ore -------------------------
create or replace function public.pulizia_oraria()
returns void
language sql
security definer
set search_path = public
as $$
  delete from riservato.invii_anonimi where creato_il < now() - interval '2 hours';
$$;
revoke all on function public.pulizia_oraria() from public, anon, authenticated;
grant execute on function public.pulizia_oraria() to service_role;

-- A7. Pulizia notturna secondo i tempi di conservazione -----------------------
create or replace function public.pulizia_conservazione()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r jsonb := '{}'::jsonb;
  v_n integer;
  v_ids uuid[];
begin
  delete from riservato.invii_anonimi where creato_il < now() - interval '2 hours';
  get diagnostics v_n = row_count; r := r || jsonb_build_object('invii_anonimi', v_n);

  delete from public.errori_client where creato_il < now() - interval '30 days';
  get diagnostics v_n = row_count; r := r || jsonb_build_object('errori_client', v_n);

  -- Manifesti archiviati da oltre 12 mesi: con loro (a cascata) pensieri e recapiti dei pensieri,
  -- operatori assegnati, link famiglia, visite, notifiche, avvisi. Gli omaggi hanno l'id come testo.
  select coalesce(array_agg(id), '{}') into v_ids
    from public.manifesti
   where pubblicato = false
     and archiviato_il is not null
     and archiviato_il < now() - interval '12 months';
  delete from public.omaggi_virtuali where manifesto_id = any (select unnest(v_ids)::text);
  delete from public.manifesti where id = any (v_ids);
  get diagnostics v_n = row_count; r := r || jsonb_build_object('manifesti_archiviati', v_n);

  delete from public.notifiche_nucleo where letta and data_creazione < now() - interval '90 days';
  get diagnostics v_n = row_count; r := r || jsonb_build_object('notifiche_lette', v_n);

  delete from riservato.log_admin where creato_il < now() - interval '24 months';
  get diagnostics v_n = row_count; r := r || jsonb_build_object('log_admin', v_n);

  delete from riservato.richieste_agenzie where creata_il < now() - interval '24 months';
  get diagnostics v_n = row_count; r := r || jsonb_build_object('richieste_agenzie', v_n);

  -- Agenzie con rapporto chiuso (sospese o rifiutate) da oltre 12 mesi: account, scheda,
  -- sedi, operatori, dati fiscali, manifesti. Oggi non ci sono fatture: se un giorno ci
  -- saranno, i dati fiscali andranno tenuti 10 anni (art. 2220 c.c.) prima di questo passo.
  delete from auth.users u
   using riservato.stato_agenzie s
   where s.utente_id = u.id
     and s.stato in ('sospesa', 'rifiutata')
     and s.aggiornato_il < now() - interval '12 months'
     and not exists (select 1 from riservato.super_admin a where a.utente_id = u.id);
  get diagnostics v_n = row_count; r := r || jsonb_build_object('agenzie_chiuse', v_n);

  -- Account privati: chi è rientrato dopo l'avviso non va più cancellato.
  delete from riservato.avvisi_inattivita a
   using auth.users u
   where u.id = a.utente_id
     and coalesce(u.last_sign_in_at, u.created_at) > a.avvisato_il;

  -- Account privati inattivi da 24 mesi e avvisati da almeno 30 giorni senza rientrare.
  delete from auth.users u
   using riservato.avvisi_inattivita a
   where a.utente_id = u.id
     and a.avvisato_il <= now() - interval '30 days'
     and coalesce(u.last_sign_in_at, u.created_at) < now() - interval '24 months'
     and riservato.e_account_privato(u.id);
  get diagnostics v_n = row_count; r := r || jsonb_build_object('account_inattivi', v_n);

  r := r || jsonb_build_object('file_in_coda', riservato.accoda_file_orfani());
  return r;
end;
$$;
revoke all on function public.pulizia_conservazione() from public, anon, authenticated;
grant execute on function public.pulizia_conservazione() to service_role;

-- A8. Funzioni per la funzione edge «pulizia» (solo service_role) -------------
create or replace function public.pulizia_segreto_valido(p_segreto text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(p_segreto, '') <> ''
     and exists (select 1 from riservato.segreti s where s.chiave = 'pulizia' and s.valore = p_segreto);
$$;
revoke all on function public.pulizia_segreto_valido(text) from public, anon, authenticated;
grant execute on function public.pulizia_segreto_valido(text) to service_role;

create or replace function public.pulizia_file_in_coda(p_limite integer default 200)
returns table (id bigint, bucket text, percorso text)
language sql
stable
security definer
set search_path = public
as $$
  select f.id, f.bucket, f.percorso
    from riservato.file_da_eliminare f
   where f.tentativi < 10
   order by f.id
   limit greatest(1, least(coalesce(p_limite, 200), 1000));
$$;
revoke all on function public.pulizia_file_in_coda(integer) from public, anon, authenticated;
grant execute on function public.pulizia_file_in_coda(integer) to service_role;

create or replace function public.pulizia_file_esito(p_eliminati bigint[], p_falliti bigint[] default '{}', p_errore text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from riservato.file_da_eliminare where id = any (coalesce(p_eliminati, '{}'));
  update riservato.file_da_eliminare
     set tentativi = tentativi + 1, ultimo_errore = left(p_errore, 500)
   where id = any (coalesce(p_falliti, '{}'));
end;
$$;
revoke all on function public.pulizia_file_esito(bigint[], bigint[], text) from public, anon, authenticated;
grant execute on function public.pulizia_file_esito(bigint[], bigint[], text) to service_role;

-- Account privati da avvisare: inattivi da 23 mesi (l'avviso parte almeno 30 giorni prima dei 24).
create or replace function public.pulizia_account_da_avvisare(p_limite integer default 50)
returns table (utente_id uuid, email text, ultimo_accesso timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select u.id, u.email::text, coalesce(u.last_sign_in_at, u.created_at)
    from auth.users u
   where coalesce(u.last_sign_in_at, u.created_at) < now() - interval '23 months'
     and u.email is not null
     and riservato.e_account_privato(u.id)
     and not exists (select 1 from riservato.avvisi_inattivita a where a.utente_id = u.id)
   order by 3
   limit greatest(1, least(coalesce(p_limite, 50), 200));
$$;
revoke all on function public.pulizia_account_da_avvisare(integer) from public, anon, authenticated;
grant execute on function public.pulizia_account_da_avvisare(integer) to service_role;

-- Da chiamare SOLO dopo che l'email di avviso è stata consegnata al fornitore.
create or replace function public.pulizia_segna_avviso(p_utente uuid)
returns void
language sql
security definer
set search_path = public
as $$
  insert into riservato.avvisi_inattivita (utente_id, avvisato_il) values (p_utente, now())
  on conflict (utente_id) do update set avvisato_il = excluded.avvisato_il;
$$;
revoke all on function public.pulizia_segna_avviso(uuid) from public, anon, authenticated;
grant execute on function public.pulizia_segna_avviso(uuid) to service_role;

-- A9. Segreto per chiamare la funzione edge dal job pianificato --------------
insert into riservato.segreti (chiave, valore)
values ('pulizia', encode(extensions.gen_random_bytes(24), 'hex'))
on conflict (chiave) do nothing;

-- A10. Job pianificati ---------------------------------------------------------
do $$ begin
  perform cron.unschedule('vicini-pulizia-oraria') where exists (select 1 from cron.job where jobname = 'vicini-pulizia-oraria');
  perform cron.unschedule('vicini-pulizia-conservazione') where exists (select 1 from cron.job where jobname = 'vicini-pulizia-conservazione');
end $$;
select cron.schedule('vicini-pulizia-oraria', '7 * * * *', 'select public.pulizia_oraria()');
select cron.schedule('vicini-pulizia-conservazione', '20 3 * * *', 'select public.pulizia_conservazione()');

-- La chiamata alla funzione edge richiede l'estensione pg_net e l'indirizzo del progetto
-- (riservato.segreti 'url_progetto'). Se mancano, il job non viene creato e lo si crea dopo:
-- vedi /mnt/project-files/blocco19/applica_blocco19.sql.
do $$
declare
  v_url text;
begin
  begin
    create extension if not exists pg_net with schema extensions;
  exception when others then
    raise notice 'pg_net non disponibile: job della funzione edge non creato (%).', sqlerrm;
  end;
  select valore into v_url from riservato.segreti where chiave = 'url_progetto';
  if exists (select 1 from pg_extension where extname = 'pg_net') and v_url is not null then
    perform cron.unschedule('vicini-pulizia-file') where exists (select 1 from cron.job where jobname = 'vicini-pulizia-file');
    perform cron.schedule('vicini-pulizia-file', '45 3 * * *', $job$
      select net.http_post(
        url := (select valore from riservato.segreti where chiave = 'url_progetto') || '/functions/v1/pulizia',
        headers := jsonb_build_object('Content-Type', 'application/json',
                                      'x-pulizia', (select valore from riservato.segreti where chiave = 'pulizia')),
        body := '{}'::jsonb,
        timeout_milliseconds := 60000)
    $job$);
  end if;
end $$;

-- ============================ PARTE B (distruttiva) =========================

-- B1. Ordini fiori: funzione tolta dal sito a novembre 2026, tabella vuota.
--     Le statistiche mantengono le stesse colonne (ordini a zero) per non rompere il pannello.
create or replace function public.admin_andamento_agenzie(p_giorni integer default 30)
returns table(agenzia_id uuid, nome text, email text, iscritta_il timestamp with time zone, manifesti_periodo bigint, manifesti_totali bigint, pensieri_periodo bigint, ordini_periodo bigint, importo_ordini_periodo numeric, ultimo_manifesto timestamp with time zone)
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare
  dal timestamptz;
begin
  if not public.is_admin() then
    raise exception 'Accesso riservato.';
  end if;
  p_giorni := greatest(1, least(coalesce(p_giorni, 30), 365));
  dal := case when p_giorni = 1
              then date_trunc('day', timezone('utc', now()))::timestamptz
              else timezone('utc', now())::timestamptz - make_interval(days => p_giorni)
         end;
  return query
  select
    a.id, a.nome, a.email, a.created_at,
    (select count(*) from public.manifesti m where m.agenzia_id = a.id and m.created_at >= dal),
    (select count(*) from public.manifesti m where m.agenzia_id = a.id),
    (select count(*) from public.pensieri p join public.manifesti m on m.id = p.manifesto_id
      where m.agenzia_id = a.id and p.creato_il >= dal),
    0::bigint,
    0::numeric,
    (select max(m.created_at) from public.manifesti m where m.agenzia_id = a.id)
  from public.agenzie a
  order by 5 desc, a.nome;
end;
$function$;

create or replace function public.agenzia_mio_andamento(p_giorni integer default 30)
returns table(agenzia_id uuid, nome text, email text, iscritta_il timestamp with time zone, manifesti_periodo bigint, manifesti_totali bigint, pensieri_periodo bigint, ordini_periodo bigint, importo_ordini_periodo numeric, ultimo_manifesto timestamp with time zone)
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_ruolo text;
  dal timestamptz;
begin
  if v_uid is null then
    raise exception 'Accesso riservato alle agenzie autenticate.';
  end if;
  select p.ruolo into v_ruolo from public.profilo_utenti p where p.id = v_uid;
  if v_ruolo is distinct from 'agenzia' and v_ruolo is distinct from 'admin' then
    raise exception 'Accesso riservato alle agenzie.';
  end if;
  p_giorni := greatest(1, least(coalesce(p_giorni, 30), 365));
  dal := case when p_giorni = 1
              then date_trunc('day', timezone('utc', now()))::timestamptz
              else timezone('utc', now())::timestamptz - make_interval(days => p_giorni)
         end;
  return query
  select
    a.id, a.nome, a.email, a.created_at,
    (select count(*) from public.manifesti m where m.agenzia_id = a.id and m.created_at >= dal),
    (select count(*) from public.manifesti m where m.agenzia_id = a.id),
    (select count(*) from public.pensieri p join public.manifesti m on m.id = p.manifesto_id
      where m.agenzia_id = a.id and p.creato_il >= dal),
    0::bigint,
    0::numeric,
    (select max(m.created_at) from public.manifesti m where m.agenzia_id = a.id)
  from public.agenzie a
  where a.user_id = v_uid
  order by a.created_at
  limit 1;
end;
$function$;

drop table if exists public.ordini_fiori cascade;
drop function if exists public.limita_ordini_fiori();
drop function if exists public.imposta_prezzo_ordine();

-- B2. Pratiche: vecchio archivio non più usato (aveva fattura, importo, famiglia).
drop table if exists public.pratiche cascade;

-- B3. Colonne di recapito mai chieste dal sito attuale.
alter table public.profilo_utenti drop column if exists telefono;
alter table public.nucleo drop column if exists contatto;

-- B4. Recapiti della famiglia nell'editor: tolti finché una funzione non li usa.
create or replace function public.manifesti_riservati_controllo()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_ag uuid;
  v_op uuid;
begin
  new.operatori := coalesce(new.operatori, '{}');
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
$function$;
alter table public.manifesti_riservati drop column if exists email_famiglia;
alter table public.manifesti_riservati drop column if exists telefono_famiglia;

-- B5. Omaggi virtuali: il nome non veniva mostrato a nessuno. La firma della funzione
--     resta uguale (p_nome viene ignorato) così le pagine già aperte non vanno in errore.
create or replace function public.deponi_omaggio(p_manifesto text, p_tipo text, p_dispositivo text default null::text, p_nome text default null::text, p_trappola text default null::text)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_manifesto uuid;
  v_hash text;
  v_tipo text := lower(btrim(coalesce(p_tipo, '')));
begin
  v_hash := riservato.hash_mittente();
  if v_hash is null then
    raise exception 'Richiesta non valida.';
  end if;
  if v_tipo not in ('fiore', 'rosa', 'candela') then
    raise exception 'Omaggio non valido.';
  end if;
  begin
    v_manifesto := p_manifesto::uuid;
  exception when others then
    raise exception 'Manifesto non valido.';
  end;
  if not exists (select 1 from public.manifesti m where m.id = v_manifesto and m.pubblicato = true) then
    raise exception 'Manifesto non valido.';
  end if;
  perform riservato.registra_invio(v_hash, 'omaggio', v_manifesto::text);
  if btrim(coalesce(p_trappola, '')) <> '' then
    return true;
  end if;
  -- La colonna dispositivo contiene l'hash dell'IP (non reversibile), anonimizzato dopo 30 giorni.
  insert into public.omaggi_virtuali (manifesto_id, tipo, dispositivo)
  values (v_manifesto::text, v_tipo, left(v_hash, 64));
  return true;
end;
$function$;
alter table public.omaggi_virtuali drop column if exists nome;
