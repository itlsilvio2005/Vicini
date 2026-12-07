-- ============================================================================
-- BLOCCO 14 — Fase 1: area agenzia ridisegnata e area super-admin /admin
-- Idempotente: si può rieseguire senza effetti collaterali.
--
-- 1. SUPER-ADMIN SOLO LATO DATABASE
--    Nuova tabella riservato.super_admin. Lo schema "riservato" non è
--    raggiungibile da anon/authenticated (nessun USAGE), quindi nessun client
--    può leggerla né scriverla: si aggiunge un super-admin solo dal SQL Editor.
--    public.is_admin() ora controlla QUESTA tabella: tutte le regole e le
--    funzioni admin esistenti (agenzie, manifesti, storage, errori, cruscotto)
--    richiedono quindi un super-admin vero. All'installazione la tabella viene
--    riempita con gli account che oggi hanno ruolo 'admin' (nessuno perde
--    l'accesso, nessuno lo guadagna).
--
-- 2. STATO DELLE AGENZIE (attiva / in attesa / sospesa / rifiutata)
--    L'approvazione resta profilo_utenti.ruolo = 'agenzia' (blocchi 1-8).
--    riservato.stato_agenzie aggiunge solo "sospesa" e "rifiutata" con la
--    nota interna. Un'agenzia sospesa non può più scrivere nulla
--    (e_agenzia_approvata() diventa falsa): i manifesti già online restano
--    leggibili; per toglierne uno si usa la moderazione.
--
-- 3. MODULI PER AGENZIA (WhatsApp, Stanze, Fiori, Altri servizi): tutti spenti
--    di default, li accende solo il super-admin.
--
-- 4. RICHIESTE DELLE AGENZIE (attivazione moduli e assistenza) con stato
--    nuova / in_lavorazione / chiusa.
--
-- 5. REGISTRO DELLE AZIONI ADMIN (approvazioni, sospensioni, rifiuti, moduli,
--    rimozioni di manifesti e cordogli, richieste).
--
-- Tutto passa da funzioni SECURITY DEFINER che controllano is_admin() o
-- gestisce_agenzia(). Nessuna nuova tabella è leggibile o scrivibile dai client.
-- Non tocca: bacheca pubblica anonima, OCR, RLS esistenti.
-- Richiede i blocchi 6-13.
-- ============================================================================

set search_path = public, extensions;

-- ---------------------------------------------------------------------------
-- 1. Super-admin
-- ---------------------------------------------------------------------------
create table if not exists riservato.super_admin (
  utente_id   uuid primary key references auth.users(id) on delete cascade,
  aggiunto_il timestamptz not null default now(),
  nota        text
);
alter table riservato.super_admin enable row level security;
revoke all on table riservato.super_admin from public, anon, authenticated;

insert into riservato.super_admin (utente_id, nota)
select p.id, 'da ruolo admin (blocco 14)'
  from public.profilo_utenti p
 where p.ruolo = 'admin'
on conflict (utente_id) do nothing;

create or replace function public.is_admin() returns boolean
  language sql stable security definer
  set search_path to 'public'
as $$
  select auth.uid() is not null
     and exists (select 1 from riservato.super_admin s where s.utente_id = auth.uid());
$$;
-- (create or replace mantiene i permessi del blocco 6: anon non la esegue)

-- Il sito chiede solo "sono super-admin?" (vero/falso), mai la lista.
create or replace function public.sono_super_admin() returns boolean
  language sql stable security definer
  set search_path to 'public'
as $$ select public.is_admin(); $$;
revoke all on function public.sono_super_admin() from public, anon;
grant execute on function public.sono_super_admin() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Stato delle agenzie
-- ---------------------------------------------------------------------------
create table if not exists riservato.stato_agenzie (
  utente_id      uuid primary key references auth.users(id) on delete cascade,
  stato          text not null check (stato in ('sospesa', 'rifiutata')),
  nota_interna   text check (char_length(nota_interna) <= 1000),
  aggiornato_il  timestamptz not null default now(),
  aggiornato_da  uuid
);
alter table riservato.stato_agenzie enable row level security;
revoke all on table riservato.stato_agenzie from public, anon, authenticated;

-- Agenzia approvata = ruolo 'agenzia' E non sospesa.
create or replace function public.e_agenzia_approvata() returns boolean
  language sql stable security definer
  set search_path to 'public'
as $$
  select exists (
    select 1 from public.profilo_utenti
     where id = auth.uid() and ruolo = 'agenzia'
  ) and not exists (
    select 1 from riservato.stato_agenzie s
     where s.utente_id = auth.uid() and s.stato = 'sospesa'
  );
$$;

-- Stessa regola per la moderazione dei pensieri (prima guardava solo il ruolo).
create or replace function public.puo_moderare_manifesto(p_manifesto uuid) returns boolean
  language plpgsql stable security definer
  set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then return false; end if;
  if public.is_admin() then return true; end if;
  if not public.e_agenzia_approvata() then return false; end if;
  return exists (
    select 1
      from public.manifesti m
      join public.agenzie a on a.id = m.agenzia_id
     where m.id = p_manifesto and a.user_id = v_uid);
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Moduli per agenzia
-- ---------------------------------------------------------------------------
create table if not exists riservato.moduli_agenzia (
  agenzia_id    uuid primary key references public.agenzie(id) on delete cascade,
  moduli        jsonb not null default '{}'::jsonb,
  aggiornato_il timestamptz not null default now()
);
alter table riservato.moduli_agenzia enable row level security;
revoke all on table riservato.moduli_agenzia from public, anon, authenticated;

create or replace function riservato.moduli_validi() returns text[]
  language sql immutable
as $$ select array['whatsapp', 'stanze', 'fiori', 'altri_servizi']; $$;

-- Restituisce sempre tutte le chiavi, con false dove manca.
create or replace function riservato.moduli_completi(p_moduli jsonb) returns jsonb
  language sql immutable
  set search_path to 'riservato'
as $$
  select jsonb_object_agg(k, coalesce((p_moduli ->> k)::boolean, false))
    from unnest(riservato.moduli_validi()) k;
$$;

-- ---------------------------------------------------------------------------
-- 4. Richieste delle agenzie
-- ---------------------------------------------------------------------------
create table if not exists riservato.richieste_agenzie (
  id            bigint generated always as identity primary key,
  agenzia_id    uuid not null references public.agenzie(id) on delete cascade,
  utente_id     uuid,
  tipo          text not null check (tipo in ('modulo', 'assistenza')),
  modulo        text,
  oggetto       text not null check (char_length(oggetto) between 3 and 150),
  messaggio     text check (char_length(messaggio) <= 3000),
  stato         text not null default 'nuova' check (stato in ('nuova', 'in_lavorazione', 'chiusa')),
  nota_admin    text check (char_length(nota_admin) <= 1000),
  creata_il     timestamptz not null default now(),
  aggiornata_il timestamptz not null default now(),
  constraint richieste_modulo_check check (tipo <> 'modulo' or modulo = any (riservato.moduli_validi()))
);
create index if not exists richieste_agenzie_stato_idx on riservato.richieste_agenzie (stato, creata_il desc);
alter table riservato.richieste_agenzie enable row level security;
revoke all on table riservato.richieste_agenzie from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Registro delle azioni admin
-- ---------------------------------------------------------------------------
create table if not exists riservato.log_admin (
  id           bigint generated always as identity primary key,
  creato_il    timestamptz not null default now(),
  admin_id     uuid,
  admin_email  text,
  azione       text not null,
  oggetto_tipo text not null,
  oggetto_id   text,
  descrizione  text,
  nota         text
);
create index if not exists log_admin_creato_idx on riservato.log_admin (creato_il desc);
alter table riservato.log_admin enable row level security;
revoke all on table riservato.log_admin from public, anon, authenticated;

create or replace function riservato.scrivi_log_admin(p_azione text, p_tipo text, p_id text, p_descrizione text, p_nota text)
  returns void
  language sql security definer
  set search_path to 'public'
as $$
  insert into riservato.log_admin (admin_id, admin_email, azione, oggetto_tipo, oggetto_id, descrizione, nota)
  values (auth.uid(), (select email from public.profilo_utenti where id = auth.uid()),
          p_azione, p_tipo, p_id, left(p_descrizione, 300), left(nullif(btrim(p_nota), ''), 1000));
$$;
revoke all on function riservato.scrivi_log_admin(text, text, text, text, text) from public, anon, authenticated;

-- ============================================================================
-- FUNZIONI PER L'AGENZIA
-- ============================================================================

-- Stato e moduli dell'account collegato (anche se sospeso, per mostrarlo).
create or replace function public.mia_configurazione_agenzia() returns jsonb
  language plpgsql stable security definer
  set search_path to 'public'
as $$
declare
  v_ruolo   text;
  v_stato   text;
  v_agenzia uuid;
  v_moduli  jsonb;
begin
  if auth.uid() is null then
    raise exception 'Accesso riservato.' using errcode = '42501';
  end if;
  select ruolo into v_ruolo from public.profilo_utenti where id = auth.uid();
  select stato into v_stato from riservato.stato_agenzie where utente_id = auth.uid();
  select id into v_agenzia from public.agenzie where user_id = auth.uid() order by created_at limit 1;
  select moduli into v_moduli from riservato.moduli_agenzia where agenzia_id = v_agenzia;
  return jsonb_build_object(
    'stato', case when v_stato is not null then v_stato
                  when v_ruolo = 'agenzia' then 'attiva'
                  else 'non_agenzia' end,
    'moduli', riservato.moduli_completi(coalesce(v_moduli, '{}'::jsonb))
  );
end;
$$;
revoke all on function public.mia_configurazione_agenzia() from public, anon;
grant execute on function public.mia_configurazione_agenzia() to authenticated, service_role;

-- Invio di una richiesta (assistenza o attivazione modulo). Max 10 al giorno.
create or replace function public.agenzia_invia_richiesta(p_tipo text, p_oggetto text, p_messaggio text default null, p_modulo text default null)
  returns bigint
  language plpgsql security definer
  set search_path to 'public'
as $$
declare
  v_agenzia uuid;
  v_id      bigint;
begin
  select a.id into v_agenzia from public.agenzie a
   where a.user_id = auth.uid() and public.gestisce_agenzia(a.id)
   order by a.created_at limit 1;
  if v_agenzia is null then
    raise exception 'Accesso riservato alle agenzie approvate.' using errcode = '42501';
  end if;
  if p_tipo not in ('modulo', 'assistenza') then
    raise exception 'Tipo di richiesta non valido.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_agenzia::text || ':richiesta', 0));
  if (select count(*) from riservato.richieste_agenzie r
       where r.agenzia_id = v_agenzia and r.creata_il > now() - interval '1 day') >= 10 then
    raise exception 'Hai già inviato 10 richieste oggi. Riprova domani o scrivi a Vicini.';
  end if;
  if p_tipo = 'modulo' and exists (
       select 1 from riservato.richieste_agenzie r
        where r.agenzia_id = v_agenzia and r.tipo = 'modulo' and r.modulo = p_modulo and r.stato <> 'chiusa') then
    raise exception 'C''è già una richiesta aperta per questo modulo.';
  end if;
  insert into riservato.richieste_agenzie (agenzia_id, utente_id, tipo, modulo, oggetto, messaggio)
  values (v_agenzia, auth.uid(), p_tipo, case when p_tipo = 'modulo' then p_modulo end,
          btrim(p_oggetto), nullif(btrim(coalesce(p_messaggio, '')), ''))
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.agenzia_invia_richiesta(text, text, text, text) from public, anon;
grant execute on function public.agenzia_invia_richiesta(text, text, text, text) to authenticated, service_role;

create or replace function public.agenzia_mie_richieste()
  returns table (id bigint, tipo text, modulo text, oggetto text, messaggio text, stato text, nota_admin text, creata_il timestamptz, aggiornata_il timestamptz)
  language sql stable security definer
  set search_path to 'public'
as $$
  select r.id, r.tipo, r.modulo, r.oggetto, r.messaggio, r.stato, r.nota_admin, r.creata_il, r.aggiornata_il
    from riservato.richieste_agenzie r
    join public.agenzie a on a.id = r.agenzia_id
   where a.user_id = auth.uid() and public.gestisce_agenzia(a.id)
   order by r.creata_il desc
   limit 100;
$$;
revoke all on function public.agenzia_mie_richieste() from public, anon;
grant execute on function public.agenzia_mie_richieste() to authenticated, service_role;

-- ============================================================================
-- FUNZIONI DEL SUPER-ADMIN (ognuna controlla is_admin())
-- ============================================================================

create or replace function public.admin_panoramica() returns jsonb
  language plpgsql stable security definer
  set search_path to 'public'
as $$
declare
  v_oggi timestamptz := ((now() at time zone 'Europe/Rome')::date::timestamp at time zone 'Europe/Rome');
begin
  if not public.is_admin() then
    raise exception 'Accesso riservato.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'agenzie_attive', (select count(*) from public.profilo_utenti p
                        where p.ruolo = 'agenzia'
                          and not exists (select 1 from riservato.stato_agenzie s where s.utente_id = p.id and s.stato = 'sospesa')),
    'agenzie_in_attesa', (select count(*) from public.profilo_utenti p join auth.users u on u.id = p.id
                           where p.ruolo = 'privato' and u.raw_user_meta_data ->> 'ruolo' = 'agenzia'
                             and not exists (select 1 from riservato.stato_agenzie s where s.utente_id = p.id)),
    'agenzie_sospese', (select count(*) from riservato.stato_agenzie s join public.profilo_utenti p on p.id = s.utente_id
                         where s.stato = 'sospesa' and p.ruolo = 'agenzia'),
    'agenzie_rifiutate', (select count(*) from riservato.stato_agenzie s where s.stato = 'rifiutata'),
    'manifesti_oggi', (select count(*) from public.manifesti m where m.pubblicato_il >= v_oggi),
    'manifesti_30g', (select count(*) from public.manifesti m where m.pubblicato_il >= now() - interval '30 days'),
    'manifesti_online', (select count(*) from public.manifesti m where m.pubblicato),
    'cordogli_totali', (select count(*) from public.pensieri),
    'cordogli_in_attesa', (select count(*) from public.pensieri where not approvato),
    'errori_24h', (select count(*) from public.errori_client e where e.creato_il > now() - interval '24 hours'),
    'errori_7g', (select count(*) from public.errori_client e where e.creato_il > now() - interval '7 days'),
    'richieste_aperte', (select count(*) from riservato.richieste_agenzie r where r.stato <> 'chiusa')
  );
end;
$$;
revoke all on function public.admin_panoramica() from public, anon;
grant execute on function public.admin_panoramica() to authenticated, service_role;

-- Tutti gli account agenzia: approvati, in attesa, sospesi, rifiutati.
create or replace function public.admin_agenzie()
  returns table (
    utente_id uuid, email text, nome_completo text, registrato_il timestamptz,
    stato text, nota_interna text, stato_aggiornato_il timestamptz,
    agenzia_id uuid, nome_agenzia text, comune text, telefono text,
    moduli jsonb, manifesti_totali bigint, manifesti_online bigint, ultimo_manifesto timestamptz
  )
  language plpgsql stable security definer
  set search_path to 'public'
as $$
begin
  if not public.is_admin() then
    raise exception 'Accesso riservato.' using errcode = '42501';
  end if;
  return query
  select p.id, p.email, p.nome_completo, p.created_at,
         case when s.stato is not null then s.stato
              when p.ruolo = 'agenzia' then 'attiva'
              else 'in_attesa' end,
         s.nota_interna, s.aggiornato_il,
         a.id, a.nome, a.comune, a.telefono,
         riservato.moduli_completi(coalesce(ma.moduli, '{}'::jsonb)),
         (select count(*) from public.manifesti m where m.agenzia_id = a.id),
         (select count(*) from public.manifesti m where m.agenzia_id = a.id and m.pubblicato),
         (select max(m.created_at) from public.manifesti m where m.agenzia_id = a.id)
    from public.profilo_utenti p
    join auth.users u on u.id = p.id
    left join riservato.stato_agenzie s on s.utente_id = p.id
    left join lateral (select * from public.agenzie x where x.user_id = p.id order by x.created_at limit 1) a on true
    left join riservato.moduli_agenzia ma on ma.agenzia_id = a.id
   where p.ruolo = 'agenzia'
      or (p.ruolo = 'privato' and u.raw_user_meta_data ->> 'ruolo' = 'agenzia')
   order by case when s.stato is null and p.ruolo = 'privato' then 0 else 1 end, p.created_at desc;
end;
$$;
revoke all on function public.admin_agenzie() from public, anon;
grant execute on function public.admin_agenzie() to authenticated, service_role;

-- Approva / Sospendi / Riattiva / Rifiuta, con nota interna. Tutto registrato.
create or replace function public.admin_imposta_stato_agenzia(p_utente uuid, p_azione text, p_nota text default null)
  returns text
  language plpgsql security definer
  set search_path to 'public'
as $$
declare
  v_p      record;
  v_meta   text;
  v_stato  text;
begin
  if not public.is_admin() then
    raise exception 'Accesso riservato.' using errcode = '42501';
  end if;
  select pu.id, pu.email, pu.ruolo into v_p from public.profilo_utenti pu where pu.id = p_utente;
  if not found then
    raise exception 'Account non trovato.';
  end if;
  select u.raw_user_meta_data ->> 'ruolo' into v_meta from auth.users u where u.id = p_utente;
  select s.stato into v_stato from riservato.stato_agenzie s where s.utente_id = p_utente;

  if p_azione = 'approva' then
    if v_p.ruolo <> 'privato' or coalesce(v_meta, '') <> 'agenzia' then
      raise exception 'Nessuna richiesta di agenzia in attesa per questo account.';
    end if;
    update public.profilo_utenti set ruolo = 'agenzia', updated_at = timezone('utc', now()) where id = p_utente;
    delete from riservato.stato_agenzie where utente_id = p_utente;
  elsif p_azione = 'rifiuta' then
    if v_p.ruolo <> 'privato' or coalesce(v_meta, '') <> 'agenzia' then
      raise exception 'Si può rifiutare solo una richiesta in attesa.';
    end if;
    if coalesce(btrim(p_nota), '') = '' then
      raise exception 'Scrivi una nota interna con il motivo.';
    end if;
    insert into riservato.stato_agenzie (utente_id, stato, nota_interna, aggiornato_da)
    values (p_utente, 'rifiutata', btrim(p_nota), auth.uid())
    on conflict (utente_id) do update set stato = 'rifiutata', nota_interna = excluded.nota_interna,
      aggiornato_il = now(), aggiornato_da = excluded.aggiornato_da;
  elsif p_azione = 'sospendi' then
    if v_p.ruolo <> 'agenzia' then
      raise exception 'Si può sospendere solo un''agenzia approvata.';
    end if;
    if coalesce(btrim(p_nota), '') = '' then
      raise exception 'Scrivi una nota interna con il motivo.';
    end if;
    insert into riservato.stato_agenzie (utente_id, stato, nota_interna, aggiornato_da)
    values (p_utente, 'sospesa', btrim(p_nota), auth.uid())
    on conflict (utente_id) do update set stato = 'sospesa', nota_interna = excluded.nota_interna,
      aggiornato_il = now(), aggiornato_da = excluded.aggiornato_da;
  elsif p_azione = 'riattiva' then
    if v_stato is distinct from 'sospesa' and v_stato is distinct from 'rifiutata' then
      raise exception 'L''account non è sospeso né rifiutato.';
    end if;
    -- Un rifiutato torna "in attesa", un sospeso torna "attivo".
    delete from riservato.stato_agenzie where utente_id = p_utente;
  else
    raise exception 'Azione non valida.';
  end if;

  perform riservato.scrivi_log_admin(p_azione || '_agenzia', 'agenzia', p_utente::text, v_p.email, p_nota);
  return p_azione;
end;
$$;
revoke all on function public.admin_imposta_stato_agenzia(uuid, text, text) from public, anon;
grant execute on function public.admin_imposta_stato_agenzia(uuid, text, text) to authenticated, service_role;

-- La vecchia approvazione passa dalla nuova (così resta nel registro).
create or replace function public.admin_approva_agenzia(p_utente uuid) returns void
  language plpgsql security definer
  set search_path to 'public'
as $$
begin
  if not public.is_admin() then
    raise exception 'Accesso riservato.';
  end if;
  perform public.admin_imposta_stato_agenzia(p_utente, 'approva', null);
end;
$$;

-- La coda delle richieste non mostra più quelle rifiutate.
create or replace function public.admin_richieste_agenzia()
  returns table(utente_id uuid, email text, nome_completo text, richiesta_il timestamptz)
  language plpgsql stable security definer
  set search_path to 'public'
as $$
begin
  if not public.is_admin() then
    raise exception 'Accesso riservato.';
  end if;
  return query
  select p.id, p.email, p.nome_completo, p.created_at
    from public.profilo_utenti p
    join auth.users u on u.id = p.id
   where p.ruolo = 'privato'
     and u.raw_user_meta_data ->> 'ruolo' = 'agenzia'
     and not exists (select 1 from riservato.stato_agenzie s where s.utente_id = p.id)
   order by p.created_at desc;
end;
$$;

create or replace function public.admin_imposta_moduli(p_agenzia uuid, p_moduli jsonb) returns jsonb
  language plpgsql security definer
  set search_path to 'public'
as $$
declare
  v_nome   text;
  v_chiave text;
  v_puliti jsonb;
begin
  if not public.is_admin() then
    raise exception 'Accesso riservato.' using errcode = '42501';
  end if;
  select nome into v_nome from public.agenzie where id = p_agenzia;
  if v_nome is null then
    raise exception 'Agenzia non trovata.';
  end if;
  if jsonb_typeof(p_moduli) <> 'object' then
    raise exception 'Moduli non validi.';
  end if;
  for v_chiave in select jsonb_object_keys(p_moduli) loop
    if not v_chiave = any (riservato.moduli_validi()) or jsonb_typeof(p_moduli -> v_chiave) <> 'boolean' then
      raise exception 'Modulo non valido: %', v_chiave;
    end if;
  end loop;
  v_puliti := riservato.moduli_completi(p_moduli);
  insert into riservato.moduli_agenzia (agenzia_id, moduli) values (p_agenzia, v_puliti)
  on conflict (agenzia_id) do update set moduli = excluded.moduli, aggiornato_il = now();
  perform riservato.scrivi_log_admin('moduli_agenzia', 'agenzia', p_agenzia::text, v_nome || ': ' || v_puliti::text, null);
  return v_puliti;
end;
$$;
revoke all on function public.admin_imposta_moduli(uuid, jsonb) from public, anon;
grant execute on function public.admin_imposta_moduli(uuid, jsonb) to authenticated, service_role;

-- Moderazione globale: manifesti di tutte le agenzie (anche bozze), filtrabili.
create or replace function public.admin_manifesti(p_agenzia uuid default null, p_cerca text default null, p_limite integer default 100)
  returns table (id uuid, agenzia_id uuid, nome_agenzia text, nome_defunto text, comune text,
                 pubblicato boolean, archiviato_il timestamptz, pubblicato_il timestamptz,
                 created_at timestamptz, funerale_data date, cordogli bigint, cordogli_in_attesa bigint)
  language plpgsql stable security definer
  set search_path to 'public'
as $$
begin
  if not public.is_admin() then
    raise exception 'Accesso riservato.' using errcode = '42501';
  end if;
  return query
  select m.id, m.agenzia_id, a.nome, m.nome_defunto, m.comune, coalesce(m.pubblicato, false),
         m.archiviato_il, m.pubblicato_il, m.created_at, m.funerale_data,
         (select count(*) from public.pensieri p where p.manifesto_id = m.id),
         (select count(*) from public.pensieri p where p.manifesto_id = m.id and not p.approvato)
    from public.manifesti m
    join public.agenzie a on a.id = m.agenzia_id
   where (p_agenzia is null or m.agenzia_id = p_agenzia)
     and (coalesce(btrim(p_cerca), '') = '' or m.nome_defunto ilike '%' || btrim(p_cerca) || '%')
   order by m.created_at desc
   limit least(greatest(coalesce(p_limite, 100), 1), 500);
end;
$$;
revoke all on function public.admin_manifesti(uuid, text, integer) from public, anon;
grant execute on function public.admin_manifesti(uuid, text, integer) to authenticated, service_role;

-- Interventi urgenti su un manifesto (richieste legali/GDPR). Nota obbligatoria.
--   ritira         -> torna in bozza (non più in bacheca)
--   togli_dal_link -> bozza e anche il link diretto non lo mostra più
--   elimina        -> cancellato con pensieri e omaggi
create or replace function public.admin_modera_manifesto(p_manifesto uuid, p_azione text, p_nota text)
  returns boolean
  language plpgsql security definer
  set search_path to 'public'
as $$
declare
  v_m record;
begin
  if not public.is_admin() then
    raise exception 'Accesso riservato.' using errcode = '42501';
  end if;
  if coalesce(btrim(p_nota), '') = '' then
    raise exception 'Scrivi una nota interna con il motivo.';
  end if;
  select m.id, m.nome_defunto, a.nome as agenzia into v_m
    from public.manifesti m join public.agenzie a on a.id = m.agenzia_id where m.id = p_manifesto;
  if not found then
    raise exception 'Manifesto non trovato.';
  end if;
  if p_azione = 'ritira' then
    update public.manifesti set pubblicato = false where id = p_manifesto;
  elsif p_azione = 'togli_dal_link' then
    update public.manifesti set pubblicato = false, archiviato_il = null where id = p_manifesto;
  elsif p_azione = 'elimina' then
    delete from public.omaggi_virtuali where manifesto_id = p_manifesto::text;
    delete from public.manifesti where id = p_manifesto;
  else
    raise exception 'Azione non valida.';
  end if;
  perform riservato.scrivi_log_admin(p_azione || '_manifesto', 'manifesto', p_manifesto::text,
                                     v_m.nome_defunto || ' (' || v_m.agenzia || ')', p_nota);
  return true;
end;
$$;
revoke all on function public.admin_modera_manifesto(uuid, text, text) from public, anon;
grant execute on function public.admin_modera_manifesto(uuid, text, text) to authenticated, service_role;

create or replace function public.admin_cordogli(p_agenzia uuid default null, p_solo_in_attesa boolean default false, p_limite integer default 200)
  returns table (pensiero_id uuid, manifesto_id uuid, nome_defunto text, agenzia_id uuid, nome_agenzia text,
                 nome text, relazione text, testo text, approvato boolean, creato_il timestamptz)
  language plpgsql stable security definer
  set search_path to 'public'
as $$
begin
  if not public.is_admin() then
    raise exception 'Accesso riservato.' using errcode = '42501';
  end if;
  return query
  select p.id, p.manifesto_id, m.nome_defunto, a.id, a.nome, p.nome, p.relazione, p.testo, p.approvato, p.creato_il
    from public.pensieri p
    join public.manifesti m on m.id = p.manifesto_id
    join public.agenzie a on a.id = m.agenzia_id
   where (p_agenzia is null or a.id = p_agenzia)
     and (not coalesce(p_solo_in_attesa, false) or not p.approvato)
   order by p.approvato, p.creato_il desc
   limit least(greatest(coalesce(p_limite, 200), 1), 500);
end;
$$;
revoke all on function public.admin_cordogli(uuid, boolean, integer) from public, anon;
grant execute on function public.admin_cordogli(uuid, boolean, integer) to authenticated, service_role;

create or replace function public.admin_modera_cordoglio(p_pensiero uuid, p_azione text, p_nota text default null)
  returns boolean
  language plpgsql security definer
  set search_path to 'public'
as $$
declare
  v_p record;
begin
  if not public.is_admin() then
    raise exception 'Accesso riservato.' using errcode = '42501';
  end if;
  select p.id, p.nome, m.nome_defunto into v_p
    from public.pensieri p join public.manifesti m on m.id = p.manifesto_id where p.id = p_pensiero;
  if not found then
    raise exception 'Cordoglio non trovato.';
  end if;
  if p_azione = 'approva' then
    update public.pensieri set approvato = true where id = p_pensiero;
  elsif p_azione = 'elimina' then
    if coalesce(btrim(p_nota), '') = '' then
      raise exception 'Scrivi una nota interna con il motivo.';
    end if;
    delete from public.pensieri where id = p_pensiero;
  else
    raise exception 'Azione non valida.';
  end if;
  perform riservato.scrivi_log_admin(p_azione || '_cordoglio', 'cordoglio', p_pensiero::text,
                                     'di ' || v_p.nome || ' per ' || v_p.nome_defunto, p_nota);
  return true;
end;
$$;
revoke all on function public.admin_modera_cordoglio(uuid, text, text) from public, anon;
grant execute on function public.admin_modera_cordoglio(uuid, text, text) to authenticated, service_role;

create or replace function public.admin_richieste_servizi(p_stato text default null)
  returns table (id bigint, agenzia_id uuid, nome_agenzia text, email text, tipo text, modulo text,
                 oggetto text, messaggio text, stato text, nota_admin text, creata_il timestamptz, aggiornata_il timestamptz)
  language plpgsql stable security definer
  set search_path to 'public'
as $$
begin
  if not public.is_admin() then
    raise exception 'Accesso riservato.' using errcode = '42501';
  end if;
  return query
  select r.id, r.agenzia_id, a.nome, pu.email, r.tipo, r.modulo, r.oggetto, r.messaggio,
         r.stato, r.nota_admin, r.creata_il, r.aggiornata_il
    from riservato.richieste_agenzie r
    join public.agenzie a on a.id = r.agenzia_id
    left join public.profilo_utenti pu on pu.id = r.utente_id
   where (p_stato is null or r.stato = p_stato)
   order by case r.stato when 'nuova' then 0 when 'in_lavorazione' then 1 else 2 end, r.creata_il desc
   limit 300;
end;
$$;
revoke all on function public.admin_richieste_servizi(text) from public, anon;
grant execute on function public.admin_richieste_servizi(text) to authenticated, service_role;

create or replace function public.admin_aggiorna_richiesta(p_id bigint, p_stato text, p_nota text default null)
  returns boolean
  language plpgsql security definer
  set search_path to 'public'
as $$
declare
  v_ogg text;
begin
  if not public.is_admin() then
    raise exception 'Accesso riservato.' using errcode = '42501';
  end if;
  if p_stato not in ('nuova', 'in_lavorazione', 'chiusa') then
    raise exception 'Stato non valido.';
  end if;
  update riservato.richieste_agenzie
     set stato = p_stato,
         nota_admin = coalesce(nullif(btrim(coalesce(p_nota, '')), ''), nota_admin),
         aggiornata_il = now()
   where id = p_id
  returning oggetto into v_ogg;
  if v_ogg is null then
    raise exception 'Richiesta non trovata.';
  end if;
  perform riservato.scrivi_log_admin('richiesta_' || p_stato, 'richiesta', p_id::text, v_ogg, p_nota);
  return true;
end;
$$;
revoke all on function public.admin_aggiorna_richiesta(bigint, text, text) from public, anon;
grant execute on function public.admin_aggiorna_richiesta(bigint, text, text) to authenticated, service_role;

create or replace function public.admin_log_azioni(p_limite integer default 200)
  returns table (id bigint, creato_il timestamptz, admin_email text, azione text, oggetto_tipo text,
                 oggetto_id text, descrizione text, nota text)
  language plpgsql stable security definer
  set search_path to 'public'
as $$
begin
  if not public.is_admin() then
    raise exception 'Accesso riservato.' using errcode = '42501';
  end if;
  return query
  select l.id, l.creato_il, l.admin_email, l.azione, l.oggetto_tipo, l.oggetto_id, l.descrizione, l.nota
    from riservato.log_admin l
   order by l.creato_il desc
   limit least(greatest(coalesce(p_limite, 200), 1), 1000);
end;
$$;
revoke all on function public.admin_log_azioni(integer) from public, anon;
grant execute on function public.admin_log_azioni(integer) to authenticated, service_role;
