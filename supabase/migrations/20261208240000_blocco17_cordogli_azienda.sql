-- ============================================================================
-- BLOCCO 17 — Fase 3: Gestione cordogli potenziata + area Azienda
-- (dati aziendali, sedi, utenti e operatori). Additivo e idempotente.
--
-- 1. CORDOGLI: stato "respinto" (la riga resta, non si cancella), visibilità
--    privata (solo famiglia e agenzia), recapito facoltativo del mittente in
--    una tabella RISERVATA (mai nelle colonne di pensieri), data di approvazione,
--    modifica dei refusi con testo originale conservato.
-- 2. DATI AZIENDALI: dati fiscali e referenti in una tabella separata con RLS
--    (agenzia_fiscali): mai leggibili da anonimi né da altre agenzie.
--    Piano (pilota/base/pro/gruppo) gestito solo dal super-admin.
-- 3. SEDI: agenzia_sedi (già creata in blocco 15) con telefono, email e
--    coordinate; sedi_pubbliche() espone alla scheda pubblica solo i campi pubblici.
-- 4. UTENTI E OPERATORI: operatori (profili operativi, senza login) e utenti
--    (account con ruolo agency_admin / agency_staff, invito e accettazione).
--    gestisce_agenzia() riconosce i collaboratori attivi; le scritture sensibili
--    richiedono admin_agenzia() (titolare o agency_admin) o il super-admin.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 4a. Collaboratori dell'agenzia (prima, perché gestisce_agenzia li usa)
-- ---------------------------------------------------------------------------
create table if not exists riservato.agenzia_utenti (
  id            uuid primary key default gen_random_uuid(),
  agenzia_id    uuid not null references public.agenzie(id) on delete cascade,
  email         text not null check (email = lower(email) and char_length(email) <= 120 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  utente_id     uuid,
  ruolo         text not null default 'agency_staff' check (ruolo in ('agency_admin', 'agency_staff')),
  stato         text not null default 'invitato' check (stato in ('invitato', 'attivo', 'revocato')),
  invitato_da   uuid,
  creato_il     timestamptz not null default now(),
  accettato_il  timestamptz,
  unique (agenzia_id, email)
);
create index if not exists agenzia_utenti_utente_idx on riservato.agenzia_utenti (utente_id) where utente_id is not null;
alter table riservato.agenzia_utenti enable row level security;
revoke all on table riservato.agenzia_utenti from public, anon, authenticated;

-- Titolare (agenzie.user_id) o collaboratore attivo dell'impresa, finché l'impresa è accreditata e non sospesa.
create or replace function public.gestisce_agenzia(p_agenzia uuid) returns boolean
  language sql stable security definer
  set search_path to 'public'
as $$
  select auth.uid() is not null and (
    (public.e_agenzia_approvata()
       and exists (select 1 from public.agenzie where id = p_agenzia and user_id = auth.uid()))
    or exists (
      select 1
        from riservato.agenzia_utenti u
        join public.agenzie a on a.id = u.agenzia_id
        join public.profilo_utenti po on po.id = a.user_id and po.ruolo = 'agenzia'
       where u.agenzia_id = p_agenzia and u.utente_id = auth.uid() and u.stato = 'attivo'
         and not exists (select 1 from riservato.stato_agenzie s where s.utente_id = a.user_id and s.stato = 'sospesa'))
  );
$$;

-- Titolare o agency_admin: possono cambiare dati sensibili (fiscali, sedi, operatori, utenti).
create or replace function public.admin_agenzia(p_agenzia uuid) returns boolean
  language sql stable security definer
  set search_path to 'public'
as $$
  select public.gestisce_agenzia(p_agenzia) and (
    exists (select 1 from public.agenzie where id = p_agenzia and user_id = auth.uid())
    or exists (select 1 from riservato.agenzia_utenti u
                where u.agenzia_id = p_agenzia and u.utente_id = auth.uid() and u.stato = 'attivo' and u.ruolo = 'agency_admin'));
$$;
revoke all on function public.admin_agenzia(uuid) from public, anon;
grant execute on function public.admin_agenzia(uuid) to authenticated, service_role;

-- Agenzia dell'utente collegato: la propria (titolare) o quella in cui è collaboratore.
create or replace function public.mia_agenzia() returns setof public.agenzie
  language sql stable security definer
  set search_path to 'public'
as $$
  select a.* from public.agenzie a
   where auth.uid() is not null
     and (a.user_id = auth.uid()
          or (public.gestisce_agenzia(a.id) and exists (
                select 1 from riservato.agenzia_utenti u where u.agenzia_id = a.id and u.utente_id = auth.uid() and u.stato = 'attivo')))
   order by (a.user_id = auth.uid()) desc, a.created_at
   limit 1;
$$;
revoke all on function public.mia_agenzia() from public, anon;
grant execute on function public.mia_agenzia() to authenticated, service_role;

create or replace function public.agenzia_utenti_elenco()
  returns table (id uuid, email text, nome text, ruolo text, stato text, proprietario boolean, creato_il timestamptz, accettato_il timestamptz)
  language plpgsql stable security definer
  set search_path to 'public'
as $$
declare
  v_a uuid;
begin
  select a.id into v_a from public.agenzie a where public.admin_agenzia(a.id) order by (a.user_id = auth.uid()) desc, a.created_at limit 1;
  if v_a is null then
    raise exception 'Accesso riservato agli amministratori dell''impresa.' using errcode = '42501';
  end if;
  return query
  select a.id, lower(pu.email), pu.nome_completo, 'agency_admin'::text, 'attivo'::text, true, a.created_at, a.created_at
    from public.agenzie a left join public.profilo_utenti pu on pu.id = a.user_id
   where a.id = v_a
  union all
  select u.id, u.email, pu.nome_completo, u.ruolo, u.stato, false, u.creato_il, u.accettato_il
    from riservato.agenzia_utenti u left join public.profilo_utenti pu on pu.id = u.utente_id
   where u.agenzia_id = v_a
   order by 6 desc, 7;
end;
$$;
revoke all on function public.agenzia_utenti_elenco() from public, anon;
grant execute on function public.agenzia_utenti_elenco() to authenticated, service_role;

create or replace function public.agenzia_invita_utente(p_email text, p_ruolo text default 'agency_staff') returns uuid
  language plpgsql security definer
  set search_path to 'public'
as $$
declare
  v_a     uuid;
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_id    uuid;
  v_stato text;
begin
  select a.id into v_a from public.agenzie a where public.admin_agenzia(a.id) order by (a.user_id = auth.uid()) desc, a.created_at limit 1;
  if v_a is null then
    raise exception 'Accesso riservato agli amministratori dell''impresa.' using errcode = '42501';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 120 then
    raise exception 'Indirizzo email non valido.';
  end if;
  if p_ruolo not in ('agency_admin', 'agency_staff') then
    raise exception 'Ruolo non valido.';
  end if;
  if exists (select 1 from public.agenzie a join public.profilo_utenti pu on pu.id = a.user_id where a.id = v_a and lower(pu.email) = v_email) then
    raise exception 'Questo indirizzo è già il titolare dell''account.';
  end if;
  if (select count(*) from riservato.agenzia_utenti u where u.agenzia_id = v_a and u.stato <> 'revocato') >= 15 then
    raise exception 'Hai raggiunto il numero massimo di utenti (15).';
  end if;
  select id, stato into v_id, v_stato from riservato.agenzia_utenti where agenzia_id = v_a and email = v_email;
  if v_id is not null and v_stato <> 'revocato' then
    raise exception 'Questo indirizzo è già stato invitato.';
  end if;
  if v_id is not null then
    update riservato.agenzia_utenti
       set stato = 'invitato', ruolo = p_ruolo, utente_id = null, accettato_il = null, invitato_da = auth.uid(), creato_il = now()
     where id = v_id;
    return v_id;
  end if;
  insert into riservato.agenzia_utenti (agenzia_id, email, ruolo, invitato_da) values (v_a, v_email, p_ruolo, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.agenzia_invita_utente(text, text) from public, anon;
grant execute on function public.agenzia_invita_utente(text, text) to authenticated, service_role;

-- Cambia ruolo, revoca o elimina un collaboratore (mai il titolare, mai un'altra impresa).
create or replace function public.agenzia_imposta_utente(p_id uuid, p_azione text, p_ruolo text default null) returns boolean
  language plpgsql security definer
  set search_path to 'public'
as $$
declare
  v_a uuid;
begin
  select u.agenzia_id into v_a from riservato.agenzia_utenti u where u.id = p_id;
  if v_a is null or not public.admin_agenzia(v_a) then
    raise exception 'Accesso riservato agli amministratori dell''impresa.' using errcode = '42501';
  end if;
  if p_azione = 'ruolo' then
    if p_ruolo not in ('agency_admin', 'agency_staff') then raise exception 'Ruolo non valido.'; end if;
    update riservato.agenzia_utenti set ruolo = p_ruolo where id = p_id;
  elsif p_azione = 'revoca' then
    update riservato.agenzia_utenti set stato = 'revocato' where id = p_id;
  elsif p_azione = 'elimina' then
    delete from riservato.agenzia_utenti where id = p_id;
  else
    raise exception 'Azione non valida.';
  end if;
  return true;
end;
$$;
revoke all on function public.agenzia_imposta_utente(uuid, text, text) from public, anon;
grant execute on function public.agenzia_imposta_utente(uuid, text, text) to authenticated, service_role;

-- Un utente registrato accetta gli inviti arrivati al SUO indirizzo (già confermato).
create or replace function public.accetta_inviti_agenzia() returns integer
  language plpgsql security definer
  set search_path to 'public'
as $$
declare
  v_email text;
  v_n     integer;
begin
  if auth.uid() is null then
    raise exception 'Accesso riservato.' using errcode = '42501';
  end if;
  select lower(u.email) into v_email from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null;
  if v_email is null then
    return 0;
  end if;
  update riservato.agenzia_utenti u
     set utente_id = auth.uid(), stato = 'attivo', accettato_il = now()
   where u.email = v_email and u.stato = 'invitato'
     and exists (select 1 from public.agenzie a join public.profilo_utenti po on po.id = a.user_id and po.ruolo = 'agenzia' where a.id = u.agenzia_id)
     and not exists (select 1 from public.agenzie a where a.user_id = auth.uid());
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function public.accetta_inviti_agenzia() from public, anon;
grant execute on function public.accetta_inviti_agenzia() to authenticated, service_role;

-- Piano dell'impresa: lo decide solo il super-admin.
alter table riservato.moduli_agenzia add column if not exists piano text not null default 'pilota';
alter table riservato.moduli_agenzia drop constraint if exists moduli_agenzia_piano_check;
alter table riservato.moduli_agenzia add constraint moduli_agenzia_piano_check check (piano in ('pilota', 'base', 'pro', 'gruppo'));

create or replace function public.admin_imposta_piano(p_agenzia uuid, p_piano text) returns text
  language plpgsql security definer
  set search_path to 'public'
as $$
declare
  v_nome text;
begin
  if not public.is_admin() then
    raise exception 'Accesso riservato.' using errcode = '42501';
  end if;
  if p_piano not in ('pilota', 'base', 'pro', 'gruppo') then
    raise exception 'Piano non valido.';
  end if;
  select nome into v_nome from public.agenzie where id = p_agenzia;
  if v_nome is null then raise exception 'Agenzia non trovata.'; end if;
  insert into riservato.moduli_agenzia (agenzia_id, piano) values (p_agenzia, p_piano)
  on conflict (agenzia_id) do update set piano = excluded.piano, aggiornato_il = now();
  perform riservato.scrivi_log_admin('piano_agenzia', 'agenzia', p_agenzia::text, v_nome || ': ' || p_piano, null);
  return p_piano;
end;
$$;
revoke all on function public.admin_imposta_piano(uuid, text) from public, anon;
grant execute on function public.admin_imposta_piano(uuid, text) to authenticated, service_role;

-- Configurazione dell'account: stato, moduli, piano e ruolo nell'impresa.
create or replace function public.mia_configurazione_agenzia() returns jsonb
  language plpgsql stable security definer
  set search_path to 'public'
as $$
declare
  v_ruolo   text;
  v_stato   text;
  v_agenzia uuid;
  v_moduli  jsonb;
  v_piano   text;
  v_membro  text;
begin
  if auth.uid() is null then
    raise exception 'Accesso riservato.' using errcode = '42501';
  end if;
  select ruolo into v_ruolo from public.profilo_utenti where id = auth.uid();
  select stato into v_stato from riservato.stato_agenzie where utente_id = auth.uid();
  select id into v_agenzia from public.agenzie where user_id = auth.uid() order by created_at limit 1;
  if v_agenzia is not null then
    v_membro := 'titolare';
  else
    select u.agenzia_id, u.ruolo into v_agenzia, v_membro
      from riservato.agenzia_utenti u
     where u.utente_id = auth.uid() and u.stato = 'attivo' and public.gestisce_agenzia(u.agenzia_id)
     order by u.accettato_il limit 1;
  end if;
  select moduli, piano into v_moduli, v_piano from riservato.moduli_agenzia where agenzia_id = v_agenzia;
  return jsonb_build_object(
    'stato', case when v_stato is not null then v_stato
                  when v_ruolo = 'agenzia' then 'attiva'
                  when v_membro is not null then 'attiva'
                  else 'non_agenzia' end,
    'moduli', riservato.moduli_completi(coalesce(v_moduli, '{}'::jsonb)),
    'piano', coalesce(v_piano, 'pilota'),
    'ruolo_agenzia', v_membro
  );
end;
$$;
revoke all on function public.mia_configurazione_agenzia() from public, anon;
grant execute on function public.mia_configurazione_agenzia() to authenticated, service_role;

-- Chi modera: super-admin o chi gestisce l'agenzia del manifesto (titolare o collaboratore).
create or replace function public.puo_moderare_manifesto(p_manifesto uuid) returns boolean
  language plpgsql stable security definer
  set search_path to 'public'
as $$
begin
  if auth.uid() is null then return false; end if;
  if public.is_admin() then return true; end if;
  return exists (select 1 from public.manifesti m where m.id = p_manifesto and public.gestisce_agenzia(m.agenzia_id));
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. Cordogli
-- ---------------------------------------------------------------------------
alter table public.pensieri
  add column if not exists privato boolean not null default false,
  add column if not exists respinto_il timestamptz,
  add column if not exists approvato_il timestamptz,
  add column if not exists modificato_il timestamptz;

create table if not exists public.pensieri_riservati (
  pensiero_id     uuid primary key references public.pensieri(id) on delete cascade,
  recapito        text check (char_length(recapito) <= 120),
  testo_originale text
);
alter table public.pensieri_riservati enable row level security;
revoke all on table public.pensieri_riservati from public, anon, authenticated;
grant all on table public.pensieri_riservati to service_role;

create or replace function public.pensieri_stato_coerente() returns trigger
  language plpgsql set search_path to 'public'
as $$
begin
  if tg_op = 'INSERT' then
    new.respinto_il := null; new.approvato_il := null; new.modificato_il := null;
    return new;
  end if;
  if new.approvato and not coalesce(old.approvato, false) then
    new.approvato_il := now();
    new.respinto_il := null;
  end if;
  if new.respinto_il is not null and old.respinto_il is null then
    new.approvato := false;
    new.approvato_il := null;
  end if;
  if not new.approvato and coalesce(old.approvato, false) then
    new.approvato_il := null;
  end if;
  return new;
end;
$$;
revoke all on function public.pensieri_stato_coerente() from public, anon, authenticated;
drop trigger if exists pensieri_a_stato on public.pensieri;
create trigger pensieri_a_stato before insert or update on public.pensieri
  for each row execute function public.pensieri_stato_coerente();

-- Visibilità pubblica: mai i cordogli privati (solo famiglia e agenzia).
drop policy if exists "Pensieri approvati di manifesti pubblicati" on public.pensieri;
create policy "Pensieri approvati di manifesti pubblicati" on public.pensieri
  for select to anon, authenticated
  using (approvato = true and not privato and exists (
    select 1 from public.manifesti m
     where m.id = pensieri.manifesto_id and m.pubblicato = true and not m.cordogli_nascosti));

create or replace function public.pensieri_pubblici() returns table(manifesto_id uuid, nome text, relazione text, testo text, creato_il timestamp with time zone)
  language sql stable security definer set search_path to 'public'
as $$
  select p.manifesto_id, p.nome, p.relazione, p.testo, p.creato_il
    from public.pensieri p
    join public.manifesti m on m.id = p.manifesto_id and m.pubblicato = true and not m.cordogli_nascosti
   where p.approvato = true and not p.privato
   order by p.creato_il desc
   limit 2000;
$$;

-- Invio dal sito: scelta "solo alla famiglia" e recapito facoltativo (riservato).
drop function if exists public.lascia_pensiero(text, text, text, text, text);
create or replace function public.lascia_pensiero(
  p_manifesto text, p_nome text, p_relazione text default null, p_testo text default null, p_trappola text default null,
  p_privato boolean default false, p_recapito text default null) returns boolean
  language plpgsql security definer
  set search_path to 'public'
as $$
declare
  v_manifesto uuid;
  v_hash text;
  v_id uuid;
  v_nome text := btrim(coalesce(p_nome, ''));
  v_rel text := nullif(btrim(coalesce(p_relazione, '')), '');
  v_testo text := btrim(coalesce(p_testo, ''));
  v_rec text := nullif(btrim(coalesce(p_recapito, '')), '');
begin
  v_hash := riservato.hash_mittente();
  if v_hash is null then
    raise exception 'Richiesta non valida.';
  end if;
  begin
    v_manifesto := p_manifesto::uuid;
  exception when others then
    raise exception 'Manifesto non trovato.';
  end;
  if not exists (select 1 from public.manifesti m where m.id = v_manifesto and m.pubblicato = true) then
    raise exception 'Manifesto non trovato.';
  end if;
  perform riservato.registra_invio(v_hash, 'pensiero', v_manifesto::text);
  if btrim(coalesce(p_trappola, '')) <> '' then
    return true;
  end if;
  if char_length(v_nome) < 2 or char_length(v_testo) < 5 then
    raise exception 'Indica il tuo nome e scrivi qualche parola.';
  end if;
  if char_length(v_nome) > 80 or char_length(coalesce(v_rel, '')) > 80 then
    raise exception 'Nome o legame troppo lunghi (massimo 80 caratteri).';
  end if;
  if char_length(v_testo) > 600 then
    raise exception 'Il pensiero è troppo lungo (massimo 600 caratteri).';
  end if;
  if not riservato.testo_ammesso(v_testo)
     or not riservato.testo_ammesso(v_nome)
     or (v_rel is not null and not riservato.testo_ammesso(v_rel)) then
    raise exception 'Il testo contiene link, indirizzi email o caratteri non ammessi.';
  end if;
  if v_rec is not null and (char_length(v_rec) > 120
       or not (v_rec ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or v_rec ~ '^\+?[0-9 ()./-]{6,24}$')) then
    raise exception 'Il recapito deve essere un''email o un numero di telefono valido.';
  end if;
  insert into public.pensieri (manifesto_id, user_id, nome, relazione, testo, approvato, privato)
  values (v_manifesto, auth.uid(), v_nome, v_rel, v_testo, false, coalesce(p_privato, false))
  returning id into v_id;
  if v_rec is not null then
    insert into public.pensieri_riservati (pensiero_id, recapito) values (v_id, v_rec);
  end if;
  return true;
end;
$$;
revoke all on function public.lascia_pensiero(text, text, text, text, text, boolean, text) from public;
grant execute on function public.lascia_pensiero(text, text, text, text, text, boolean, text) to anon, authenticated, service_role;

drop function if exists public.agenzia_pensieri();
create or replace function public.agenzia_pensieri()
  returns table (pensiero_id uuid, manifesto_id uuid, nome_defunto text, foto_url text, nome text, relazione text, testo text,
                 approvato boolean, stato text, privato boolean, recapito text, creato_il timestamptz, approvato_il timestamptz,
                 modificato_il timestamptz)
  language plpgsql stable security definer
  set search_path to 'public'
as $$
begin
  if auth.uid() is null then
    raise exception 'Accesso riservato.';
  end if;
  return query
  select p.id, p.manifesto_id, m.nome_defunto, m.foto_url, p.nome, p.relazione, p.testo, coalesce(p.approvato, false),
         case when p.approvato then 'approvato' when p.respinto_il is not null then 'respinto' else 'attesa' end,
         p.privato, r.recapito, p.creato_il, p.approvato_il, p.modificato_il
    from public.pensieri p
    join public.manifesti m on m.id = p.manifesto_id
    left join public.pensieri_riservati r on r.pensiero_id = p.id
   where public.puo_moderare_manifesto(p.manifesto_id)
   order by p.creato_il desc
   limit 1000;
end;
$$;
revoke all on function public.agenzia_pensieri() from public, anon;
grant execute on function public.agenzia_pensieri() to authenticated, service_role;

-- approva | rifiuta (resta in elenco come "respinto") | attesa (riporta in attesa) | elimina
create or replace function public.agenzia_modera_pensiero(p_pensiero uuid, p_azione text) returns boolean
  language plpgsql security definer
  set search_path to 'public'
as $$
declare
  v_manifesto uuid;
begin
  select p.manifesto_id into v_manifesto from public.pensieri p where p.id = p_pensiero;
  if v_manifesto is null or not public.puo_moderare_manifesto(v_manifesto) then
    raise exception 'Accesso riservato.';
  end if;
  if p_azione = 'approva' then
    update public.pensieri set approvato = true, respinto_il = null where id = p_pensiero;
  elsif p_azione = 'rifiuta' then
    update public.pensieri set approvato = false, respinto_il = now() where id = p_pensiero;
  elsif p_azione = 'attesa' then
    update public.pensieri set approvato = false, respinto_il = null where id = p_pensiero;
  elsif p_azione = 'elimina' then
    delete from public.pensieri where id = p_pensiero;
  else
    raise exception 'Azione non valida.';
  end if;
  return true;
end;
$$;

-- Correzione di refusi: solo l'agenzia proprietaria. Il testo originale resta riservato.
create or replace function public.agenzia_modifica_pensiero(p_pensiero uuid, p_testo text) returns boolean
  language plpgsql security definer
  set search_path to 'public'
as $$
declare
  v_manifesto uuid;
  v_vecchio   text;
  v_testo     text := btrim(coalesce(p_testo, ''));
begin
  select p.manifesto_id, p.testo into v_manifesto, v_vecchio from public.pensieri p where p.id = p_pensiero;
  if v_manifesto is null or not exists (
       select 1 from public.manifesti m where m.id = v_manifesto and public.gestisce_agenzia(m.agenzia_id)) then
    raise exception 'Solo l''agenzia proprietaria può correggere il testo.' using errcode = '42501';
  end if;
  if char_length(v_testo) < 5 or char_length(v_testo) > 600 then
    raise exception 'Il testo deve avere da 5 a 600 caratteri.';
  end if;
  if not riservato.testo_ammesso(v_testo) then
    raise exception 'Il testo contiene link, indirizzi email o caratteri non ammessi.';
  end if;
  insert into public.pensieri_riservati (pensiero_id, testo_originale) values (p_pensiero, v_vecchio)
  on conflict (pensiero_id) do update set testo_originale = coalesce(public.pensieri_riservati.testo_originale, excluded.testo_originale);
  update public.pensieri set testo = v_testo, modificato_il = now() where id = p_pensiero;
  return true;
end;
$$;
revoke all on function public.agenzia_modifica_pensiero(uuid, text) from public, anon;
grant execute on function public.agenzia_modifica_pensiero(uuid, text) to authenticated, service_role;

-- La famiglia non vede i cordogli respinti.
create or replace function public.famiglia_pensieri(p_token text) returns table(pensiero_id uuid, nome_defunto text, nome text, relazione text, testo text, approvato boolean, creato_il timestamp with time zone)
  language plpgsql stable security definer
  set search_path to 'public'
as $$
declare
  v_manifesto uuid;
begin
  select f.manifesto_id into v_manifesto from public.famiglia_accessi f where f.token = coalesce(p_token, '');
  if v_manifesto is null then
    raise exception 'Link non valido.';
  end if;
  return query
  select p.id, m.nome_defunto, p.nome, p.relazione, p.testo, coalesce(p.approvato, false), p.creato_il
    from public.pensieri p join public.manifesti m on m.id = p.manifesto_id
   where p.manifesto_id = v_manifesto and p.respinto_il is null
   order by coalesce(p.approvato, false), p.creato_il desc
   limit 300;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Dati fiscali e referenti (riservati)
-- ---------------------------------------------------------------------------
create table if not exists public.agenzia_fiscali (
  agenzia_id             uuid primary key references public.agenzie(id) on delete cascade,
  ragione_sociale        text check (char_length(ragione_sociale) <= 150),
  legale_rappresentante  text check (char_length(legale_rappresentante) <= 120),
  referente_aziendale    text check (char_length(referente_aziendale) <= 120),
  partita_iva            text check (partita_iva ~ '^[0-9]{11}$'),
  codice_fiscale         text check (codice_fiscale ~ '^([0-9]{11}|[A-Za-z0-9]{16})$'),
  codice_sdi             text check (codice_sdi ~ '^[A-Za-z0-9]{7}$'),
  pec                    text check (char_length(pec) <= 120 and pec ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  referente_privacy      text check (char_length(referente_privacy) <= 120),
  referente_privacy_email text check (char_length(referente_privacy_email) <= 120 and referente_privacy_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  aggiornato_il          timestamptz not null default now()
);
alter table public.agenzia_fiscali enable row level security;
revoke all on table public.agenzia_fiscali from public, anon;
grant select, insert, update on table public.agenzia_fiscali to authenticated;
grant all on table public.agenzia_fiscali to service_role;
drop policy if exists "Fiscali: leggono titolare e admin dell'impresa" on public.agenzia_fiscali;
create policy "Fiscali: leggono titolare e admin dell'impresa" on public.agenzia_fiscali
  for select to authenticated using (public.admin_agenzia(agenzia_id) or public.is_admin());
drop policy if exists "Fiscali: inserisce titolare o admin dell'impresa" on public.agenzia_fiscali;
create policy "Fiscali: inserisce titolare o admin dell'impresa" on public.agenzia_fiscali
  for insert to authenticated with check (public.admin_agenzia(agenzia_id) or public.is_admin());
drop policy if exists "Fiscali: modifica titolare o admin dell'impresa" on public.agenzia_fiscali;
create policy "Fiscali: modifica titolare o admin dell'impresa" on public.agenzia_fiscali
  for update to authenticated using (public.admin_agenzia(agenzia_id) or public.is_admin()) with check (public.admin_agenzia(agenzia_id) or public.is_admin());

-- ---------------------------------------------------------------------------
-- 3. Sedi (agenzia_sedi del blocco 15, estesa)
-- ---------------------------------------------------------------------------
alter table public.agenzia_sedi
  add column if not exists telefono text,
  add column if not exists email text,
  add column if not exists lat double precision,
  add column if not exists lng double precision,
  add column if not exists pubblica boolean not null default true;
alter table public.agenzia_sedi drop constraint if exists agenzia_sedi_contatti_check;
alter table public.agenzia_sedi add constraint agenzia_sedi_contatti_check check (
  char_length(coalesce(telefono, '')) <= 30
  and (email is null or (char_length(email) <= 120 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'))
  and (lat is null or lat between -90 and 90) and (lng is null or lng between -180 and 180)
  and ((lat is null) = (lng is null)));

drop policy if exists "Sedi: solo la propria agenzia" on public.agenzia_sedi;
drop policy if exists "Sedi: leggono i collaboratori" on public.agenzia_sedi;
create policy "Sedi: leggono i collaboratori" on public.agenzia_sedi
  for select to authenticated using (public.gestisce_agenzia(agenzia_id) or public.is_admin());
drop policy if exists "Sedi: scrivono titolare e admin dell'impresa" on public.agenzia_sedi;
create policy "Sedi: scrivono titolare e admin dell'impresa" on public.agenzia_sedi
  for all to authenticated using (public.admin_agenzia(agenzia_id) or public.is_admin()) with check (public.admin_agenzia(agenzia_id) or public.is_admin());

create or replace function public.agenzia_sedi_limite() returns trigger
  language plpgsql security definer set search_path to 'public'
as $$
begin
  if (select count(*) from public.agenzia_sedi s where s.agenzia_id = new.agenzia_id) >= 20 then
    raise exception 'Hai raggiunto il numero massimo di sedi (20).';
  end if;
  return new;
end;
$$;
revoke all on function public.agenzia_sedi_limite() from public, anon, authenticated;
drop trigger if exists trg_sedi_limite on public.agenzia_sedi;
create trigger trg_sedi_limite before insert on public.agenzia_sedi for each row execute function public.agenzia_sedi_limite();

-- Per la scheda pubblica: solo i campi pubblici delle sedi di un'impresa visibile.
create or replace function public.sedi_pubbliche(p_agenzia uuid)
  returns table (nome text, indirizzo text, comune text, telefono text, lat double precision, lng double precision)
  language sql stable security definer
  set search_path to 'public'
as $$
  select s.nome, s.indirizzo, s.comune, s.telefono, s.lat, s.lng
    from public.agenzia_sedi s
   where s.agenzia_id = p_agenzia and s.pubblica and public.agenzia_visibile(p_agenzia)
   order by s.creato_il
   limit 20;
$$;
revoke all on function public.sedi_pubbliche(uuid) from public;
grant execute on function public.sedi_pubbliche(uuid) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4b. Operatori (profili operativi, senza login)
-- ---------------------------------------------------------------------------
alter table public.agenzia_operatori add column if not exists telefono text;
alter table public.agenzia_operatori drop constraint if exists agenzia_operatori_telefono_check;
alter table public.agenzia_operatori add constraint agenzia_operatori_telefono_check
  check (telefono is null or telefono ~ '^\+?[0-9 ()./-]{6,24}$');
drop policy if exists "Operatori: solo la propria agenzia" on public.agenzia_operatori;
drop policy if exists "Operatori: leggono i collaboratori" on public.agenzia_operatori;
create policy "Operatori: leggono i collaboratori" on public.agenzia_operatori
  for select to authenticated using (public.gestisce_agenzia(agenzia_id) or public.is_admin());
drop policy if exists "Operatori: scrivono titolare e admin dell'impresa" on public.agenzia_operatori;
create policy "Operatori: scrivono titolare e admin dell'impresa" on public.agenzia_operatori
  for all to authenticated using (public.admin_agenzia(agenzia_id) or public.is_admin()) with check (public.admin_agenzia(agenzia_id) or public.is_admin());

-- ---------------------------------------------------------------------------
-- Funzioni esistenti riscritte: collaboratori dell'impresa e cordogli respinti
-- (stessi parametri e permessi di prima)
-- ---------------------------------------------------------------------------
create or replace function public.agenzia_andamento(p_giorni integer default 30)
  returns table (
    nome text, iscritta_il timestamptz,
    manifesti_periodo bigint, manifesti_totali bigint, pubblicati_ora bigint,
    aperture_periodo bigint, dal_qr_periodo bigint, da_avviso_periodo bigint,
    pensieri_periodo bigint, omaggi_periodo bigint,
    iscritti_avvisi bigint, ultimo_manifesto timestamptz
  )
  language plpgsql stable security definer
  set search_path to 'public'
as $$
declare
  v_a       record;
  v_giorni  integer := greatest(1, least(coalesce(p_giorni, 30), 365));
  v_dal_g   date := (now() at time zone 'Europe/Rome')::date - (v_giorni - 1);
  v_dal     timestamptz := (v_dal_g::timestamp at time zone 'Europe/Rome');
  v_comuni  text[];
begin
  select a.id, a.nome, a.created_at, a.comune into v_a
    from public.agenzie a
   where public.gestisce_agenzia(a.id)
   order by a.created_at
   limit 1;
  if not found then
    raise exception 'Accesso riservato alle agenzie approvate.' using errcode = '42501';
  end if;

  select coalesce(array_agg(distinct c), '{}') into v_comuni
    from (select m.comune as c from public.manifesti m where m.agenzia_id = v_a.id
          union select v_a.comune where v_a.comune is not null) s;

  return query
  select v_a.nome::text, v_a.created_at,
    (select count(*) from public.manifesti m where m.agenzia_id = v_a.id and m.created_at >= v_dal),
    (select count(*) from public.manifesti m where m.agenzia_id = v_a.id),
    (select count(*) from public.manifesti m where m.agenzia_id = v_a.id and m.pubblicato),
    coalesce((select sum(v.conteggio) from public.manifesti_visite v join public.manifesti m on m.id = v.manifesto_id
               where m.agenzia_id = v_a.id and v.giorno >= v_dal_g), 0)::bigint,
    coalesce((select sum(v.conteggio) from public.manifesti_visite v join public.manifesti m on m.id = v.manifesto_id
               where m.agenzia_id = v_a.id and v.giorno >= v_dal_g and v.origine = 'qr'), 0)::bigint,
    coalesce((select sum(v.conteggio) from public.manifesti_visite v join public.manifesti m on m.id = v.manifesto_id
               where m.agenzia_id = v_a.id and v.giorno >= v_dal_g and v.origine = 'avviso'), 0)::bigint,
    (select count(*) from public.pensieri p join public.manifesti m on m.id = p.manifesto_id
      where m.agenzia_id = v_a.id and p.creato_il >= v_dal),
    (select count(*) from public.omaggi_virtuali o join public.manifesti m on m.id::text = o.manifesto_id
      where m.agenzia_id = v_a.id and o.creato_il >= v_dal),
    (select count(*) from public.avvisi_iscrizioni i where i.comuni && v_comuni and i.errori < 5),
    (select max(m.created_at) from public.manifesti m where m.agenzia_id = v_a.id);
end;
$$;

create or replace function public.agenzia_report(p_giorni integer default 30) returns jsonb
  language plpgsql stable security definer
  set search_path to 'public'
as $$
declare
  v_a      uuid;
  v_g      integer := greatest(1, least(coalesce(p_giorni, 30), 365));
  v_oggi   date := (now() at time zone 'Europe/Rome')::date;
  v_dal_g  date := v_oggi - (v_g - 1);
  v_dal    timestamptz := (v_dal_g::timestamp at time zone 'Europe/Rome');
  v_mese0  date := (date_trunc('month', v_oggi::timestamp) - interval '11 months')::date;
  v_serie  jsonb;
  v_top    jsonb;
begin
  select a.id into v_a from public.agenzie a
   where public.gestisce_agenzia(a.id)
   order by a.created_at limit 1;
  if v_a is null then
    raise exception 'Accesso riservato alle agenzie approvate.' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('mese', to_char(s.mese, 'YYYY-MM'),
           'manifesti', (select count(*) from public.manifesti m
                          where m.agenzia_id = v_a and m.pubblicato_il is not null
                            and date_trunc('month', m.pubblicato_il at time zone 'Europe/Rome') = s.mese::timestamp),
           'visite', coalesce((select sum(v.conteggio) from public.manifesti_visite v
                                join public.manifesti m on m.id = v.manifesto_id
                               where m.agenzia_id = v_a
                                 and v.giorno >= s.mese and v.giorno < (s.mese + interval '1 month')::date), 0)::bigint)
         order by s.mese), '[]'::jsonb)
    into v_serie
    from generate_series(v_mese0::timestamp, date_trunc('month', v_oggi::timestamp), interval '1 month') g(mese0),
         lateral (select g.mese0::date as mese) s;

  select coalesce(jsonb_agg(t order by t.visite desc, t.cordogli desc, t.nome_defunto), '[]'::jsonb) into v_top
    from (
      select m.id, m.nome_defunto, m.foto_url, m.comune,
             coalesce((select sum(v.conteggio) from public.manifesti_visite v
                        where v.manifesto_id = m.id and v.giorno >= v_dal_g), 0)::bigint as visite,
             (select count(*) from public.pensieri p where p.manifesto_id = m.id and p.creato_il >= v_dal) as cordogli
        from public.manifesti m
       where m.agenzia_id = v_a and m.pubblicato_il is not null
         and exists (select 1 from public.manifesti_visite v where v.manifesto_id = m.id and v.giorno >= v_dal_g)
       order by 5 desc, 6 desc, m.nome_defunto
       limit 10
    ) t;

  return jsonb_build_object(
    'giorni', v_g,
    'kpi', jsonb_build_object(
      'manifesti_pubblicati', (select count(*) from public.manifesti m
                                where m.agenzia_id = v_a and m.pubblicato_il is not null and m.pubblicato_il >= v_dal),
      'visite_totali', coalesce((select sum(v.conteggio) from public.manifesti_visite v
                                  join public.manifesti m on m.id = v.manifesto_id
                                 where m.agenzia_id = v_a and v.giorno >= v_dal_g), 0)::bigint,
      'cordogli_ricevuti', (select count(*) from public.pensieri p join public.manifesti m on m.id = p.manifesto_id
                             where m.agenzia_id = v_a and p.creato_il >= v_dal),
      'omaggi_ricevuti', (select count(*) from public.omaggi_virtuali o join public.manifesti m on m.id::text = o.manifesto_id
                           where m.agenzia_id = v_a and o.creato_il >= v_dal)),
    'serie', v_serie,
    'top', v_top);
end;
$$;

create or replace function public.agenzia_invia_richiesta(
  p_tipo text, p_oggetto text, p_messaggio text default null, p_modulo text default null, p_urgenza text default 'normale')
  returns bigint
  language plpgsql security definer
  set search_path to 'public'
as $$
declare
  v_agenzia uuid;
  v_id      bigint;
  v_urg     text := coalesce(nullif(btrim(p_urgenza), ''), 'normale');
begin
  select a.id into v_agenzia from public.agenzie a
   where public.gestisce_agenzia(a.id)
   order by a.created_at limit 1;
  if v_agenzia is null then
    raise exception 'Accesso riservato alle agenzie approvate.' using errcode = '42501';
  end if;
  if p_tipo not in ('modulo', 'assistenza') then
    raise exception 'Tipo di richiesta non valido.';
  end if;
  if v_urg not in ('bassa', 'normale', 'alta') then
    raise exception 'Urgenza non valida.';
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
  insert into riservato.richieste_agenzie (agenzia_id, utente_id, tipo, modulo, oggetto, messaggio, urgenza)
  values (v_agenzia, auth.uid(), p_tipo, case when p_tipo = 'modulo' then p_modulo end,
          btrim(p_oggetto), nullif(btrim(coalesce(p_messaggio, '')), ''),
          case when p_tipo = 'assistenza' then v_urg else 'normale' end)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.agenzia_mie_richieste()
  returns table (id bigint, tipo text, modulo text, oggetto text, messaggio text, stato text, nota_admin text,
                 creata_il timestamptz, aggiornata_il timestamptz, urgenza text)
  language sql stable security definer
  set search_path to 'public'
as $$
  select r.id, r.tipo, r.modulo, r.oggetto, r.messaggio, r.stato, r.nota_admin, r.creata_il, r.aggiornata_il, r.urgenza
    from riservato.richieste_agenzie r
    join public.agenzie a on a.id = r.agenzia_id
   where public.gestisce_agenzia(a.id)
   order by r.creata_il desc
   limit 100;
$$;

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
    'cordogli_in_attesa', (select count(*) from public.pensieri where not approvato and respinto_il is null),
    'errori_24h', (select count(*) from public.errori_client e where e.creato_il > now() - interval '24 hours'),
    'errori_7g', (select count(*) from public.errori_client e where e.creato_il > now() - interval '7 days'),
    'richieste_aperte', (select count(*) from riservato.richieste_agenzie r where r.stato <> 'chiusa')
  );
end;
$$;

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
         (select count(*) from public.pensieri p where p.manifesto_id = m.id and not p.approvato and p.respinto_il is null)
    from public.manifesti m
    join public.agenzie a on a.id = m.agenzia_id
   where (p_agenzia is null or m.agenzia_id = p_agenzia)
     and (coalesce(btrim(p_cerca), '') = '' or m.nome_defunto ilike '%' || btrim(p_cerca) || '%')
   order by m.created_at desc
   limit least(greatest(coalesce(p_limite, 100), 1), 500);
end;
$$;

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
     and (not coalesce(p_solo_in_attesa, false) or (not p.approvato and p.respinto_il is null))
   order by p.approvato, p.creato_il desc
   limit least(greatest(coalesce(p_limite, 200), 1), 500);
end;
$$;
