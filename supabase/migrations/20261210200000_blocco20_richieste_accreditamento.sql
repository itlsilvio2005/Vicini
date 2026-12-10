-- ============================================================================
-- Blocco 20 — Richieste di accreditamento delle agenzie (2026-12-10)
--
-- Il pulsante «Richiedi l'accreditamento» della home non crea più un account:
-- l'impresa lascia i propri contatti in un modulo pubblico e Silvio la ricontatta
-- a mano. Le richieste stanno in riservato.richieste_accreditamento (nessun
-- accesso diretto dal sito) e si leggono/gestiscono solo con funzioni admin.
--
-- Anti-spam: campo trappola (finge il successo e non salva), al massimo
-- 3 invii all'ora per mittente (impronta cifrata dell'IP, tenuta 2 ore come
-- per pensieri e omaggi), 60 richieste al giorno in tutto, una sola richiesta
-- aperta per email nelle 24 ore, al massimo 2 link nel messaggio.
--
-- Conservazione: 24 mesi (decisione di Silvio del 10/12 su «log/richieste»),
-- job pg_cron giornaliero dedicato: non si tocca pulizia_conservazione().
--
-- Idempotente: si può rieseguire.
-- ============================================================================

-- 1. Tabella ---------------------------------------------------------------
create table if not exists riservato.richieste_accreditamento (
  id            bigint generated always as identity primary key,
  creata_il     timestamptz not null default now(),
  nome_agenzia  text not null check (char_length(nome_agenzia) between 2 and 150),
  referente     text not null check (char_length(referente) between 2 and 120),
  email         text not null check (char_length(email) <= 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$'),
  telefono      text check (char_length(telefono) <= 30),
  comune        text check (char_length(comune) <= 80),
  messaggio     text check (char_length(messaggio) <= 1500),
  informativa_letta_il timestamptz not null default now(),
  stato         text not null default 'nuova' check (stato in ('nuova', 'contattata', 'attivata', 'scartata')),
  nota_interna  text check (char_length(nota_interna) <= 2000),
  aggiornata_il timestamptz not null default now()
);
create index if not exists richieste_accreditamento_stato_idx on riservato.richieste_accreditamento (stato, creata_il desc);
create index if not exists richieste_accreditamento_email_idx on riservato.richieste_accreditamento (lower(email));
alter table riservato.richieste_accreditamento enable row level security;
revoke all on table riservato.richieste_accreditamento from public, anon, authenticated;

-- 2. Registro anti-abuso: nuova azione ---------------------------------------
alter table riservato.invii_anonimi drop constraint if exists invii_anonimi_azione_check;
alter table riservato.invii_anonimi add constraint invii_anonimi_azione_check
  check (azione = any (array['pensiero', 'omaggio', 'errore', 'avvisi', 'visita', 'accreditamento']));

-- 3. Invio pubblico ------------------------------------------------------------
create or replace function public.invia_richiesta_accreditamento(
  p_nome_agenzia text,
  p_referente text,
  p_email text,
  p_telefono text default null,
  p_comune text default null,
  p_messaggio text default null,
  p_informativa boolean default false,
  p_trappola text default null
) returns boolean
  language plpgsql security definer
  set search_path to 'public'
as $$
declare
  v_hash  text := riservato.hash_mittente();
  v_nome  text := btrim(coalesce(p_nome_agenzia, ''));
  v_ref   text := btrim(coalesce(p_referente, ''));
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_tel   text := nullif(btrim(coalesce(p_telefono, '')), '');
  v_com   text := nullif(btrim(coalesce(p_comune, '')), '');
  v_msg   text := nullif(btrim(coalesce(p_messaggio, '')), '');
begin
  if v_hash is null then
    raise exception 'Richiesta non valida.';
  end if;

  -- Limiti per mittente, contati anche per i bot (prima della trappola).
  perform pg_advisory_xact_lock(hashtextextended(v_hash || ':accreditamento', 0));
  if (select count(*) from riservato.invii_anonimi i
       where i.ip_hash = v_hash and i.azione = 'accreditamento'
         and i.creato_il > now() - interval '1 hour') >= 3 then
    raise exception 'Hai già inviato alcune richieste: riprova tra un''ora.' using errcode = 'P0001', hint = 'limite_mittente';
  end if;
  insert into riservato.invii_anonimi (ip_hash, azione, manifesto_id) values (v_hash, 'accreditamento', '-');

  if btrim(coalesce(p_trappola, '')) <> '' then
    return true;
  end if;

  if char_length(v_nome) < 2 or char_length(v_nome) > 150 then
    raise exception 'Indica il nome dell''impresa.';
  end if;
  if char_length(v_ref) < 2 or char_length(v_ref) > 120 then
    raise exception 'Indica il nome della persona da contattare.';
  end if;
  if char_length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$' then
    raise exception 'Indica un indirizzo email valido.';
  end if;
  if v_tel is not null and (char_length(v_tel) > 30 or v_tel !~ '^[0-9 +()./-]{6,30}$') then
    raise exception 'Il numero di telefono non sembra valido.';
  end if;
  if char_length(v_com) > 80 then
    raise exception 'Il comune è troppo lungo.';
  end if;
  if char_length(v_msg) > 1500 then
    raise exception 'Il messaggio è troppo lungo (massimo 1500 caratteri).';
  end if;
  if (select count(*) from regexp_matches(coalesce(v_msg, ''), '(https?://|www\.)', 'gi')) > 2 then
    raise exception 'Il messaggio contiene troppi link.';
  end if;
  if not coalesce(p_informativa, false) then
    raise exception 'Conferma di aver letto l''informativa privacy.';
  end if;

  -- Stessa email con una richiesta ancora nuova nelle ultime 24 ore: non si crea un
  -- doppione e non si modifica quella esistente (nessuno può sovrascrivere i dati
  -- di un altro conoscendone l'email); si risponde comunque «ricevuta».
  if exists (select 1 from riservato.richieste_accreditamento r
              where lower(r.email) = v_email and r.stato = 'nuova' and r.creata_il > now() - interval '24 hours') then
    return true;
  end if;

  if (select count(*) from riservato.richieste_accreditamento r where r.creata_il > now() - interval '1 day') >= 60 then
    raise exception 'In questo momento non riusciamo a ricevere altre richieste. Scrivici via email.' using errcode = 'P0001', hint = 'limite_globale';
  end if;

  insert into riservato.richieste_accreditamento (nome_agenzia, referente, email, telefono, comune, messaggio)
  values (v_nome, v_ref, v_email, v_tel, v_com, v_msg);
  return true;
end;
$$;
revoke all on function public.invia_richiesta_accreditamento(text, text, text, text, text, text, boolean, text) from public;
grant execute on function public.invia_richiesta_accreditamento(text, text, text, text, text, text, boolean, text) to anon, authenticated, service_role;

-- 4. Funzioni admin -----------------------------------------------------------
-- Elenco, con lo stato dell'eventuale account registrato con la stessa email.
create or replace function public.admin_richieste_accreditamento(p_stato text default null)
  returns table (
    id bigint, creata_il timestamptz, nome_agenzia text, referente text, email text, telefono text,
    comune text, messaggio text, stato text, nota_interna text, aggiornata_il timestamptz,
    account_stato text
  )
  language plpgsql stable security definer
  set search_path to 'public'
as $$
begin
  if not public.is_admin() then
    raise exception 'Accesso riservato.' using errcode = '42501';
  end if;
  return query
  select r.id, r.creata_il, r.nome_agenzia, r.referente, r.email, r.telefono, r.comune, r.messaggio,
         r.stato, r.nota_interna, r.aggiornata_il,
         (select case when s.stato is not null then s.stato
                      when p.ruolo = 'agenzia' then 'attiva'
                      when p.ruolo = 'privato' and u.raw_user_meta_data ->> 'ruolo' = 'agenzia' then 'in_attesa'
                      else 'privato' end
            from public.profilo_utenti p
            join auth.users u on u.id = p.id
            left join riservato.stato_agenzie s on s.utente_id = p.id
           where lower(p.email) = lower(r.email)
           limit 1)
    from riservato.richieste_accreditamento r
   where p_stato is null or r.stato = p_stato
   order by case r.stato when 'nuova' then 0 when 'contattata' then 1 else 2 end, r.creata_il desc
   limit 500;
end;
$$;
revoke all on function public.admin_richieste_accreditamento(text) from public, anon;
grant execute on function public.admin_richieste_accreditamento(text) to authenticated, service_role;

-- Cambia stato e/o nota interna (la nota passata sostituisce quella salvata; null = non toccarla).
create or replace function public.admin_aggiorna_accreditamento(p_id bigint, p_stato text default null, p_nota text default null)
  returns boolean
  language plpgsql security definer
  set search_path to 'public'
as $$
declare
  v_nome text;
begin
  if not public.is_admin() then
    raise exception 'Accesso riservato.' using errcode = '42501';
  end if;
  if p_stato is not null and p_stato not in ('nuova', 'contattata', 'attivata', 'scartata') then
    raise exception 'Stato non valido.';
  end if;
  update riservato.richieste_accreditamento
     set stato = coalesce(p_stato, stato),
         nota_interna = case when p_nota is null then nota_interna else left(nullif(btrim(p_nota), ''), 2000) end,
         aggiornata_il = now()
   where id = p_id
  returning nome_agenzia into v_nome;
  if v_nome is null then
    raise exception 'Richiesta non trovata.';
  end if;
  perform riservato.scrivi_log_admin(
    case when p_stato is null then 'accreditamento_nota' else 'accreditamento_' || p_stato end,
    'accreditamento', p_id::text, v_nome, null);
  return true;
end;
$$;
revoke all on function public.admin_aggiorna_accreditamento(bigint, text, text) from public, anon;
grant execute on function public.admin_aggiorna_accreditamento(bigint, text, text) to authenticated, service_role;

-- Cancellazione definitiva (es. richiesta di cancellazione dei dati o spam).
create or replace function public.admin_elimina_accreditamento(p_id bigint)
  returns boolean
  language plpgsql security definer
  set search_path to 'public'
as $$
declare
  v_nome text;
begin
  if not public.is_admin() then
    raise exception 'Accesso riservato.' using errcode = '42501';
  end if;
  delete from riservato.richieste_accreditamento where id = p_id returning nome_agenzia into v_nome;
  if v_nome is null then
    raise exception 'Richiesta non trovata.';
  end if;
  -- Nel registro resta solo il numero della richiesta, non i dati di contatto.
  perform riservato.scrivi_log_admin('accreditamento_eliminata', 'accreditamento', p_id::text, null, null);
  return true;
end;
$$;
revoke all on function public.admin_elimina_accreditamento(bigint) from public, anon;
grant execute on function public.admin_elimina_accreditamento(bigint) to authenticated, service_role;

-- Contatore per menu, campanella e panoramica.
create or replace function public.admin_accreditamenti_nuovi() returns integer
  language plpgsql stable security definer
  set search_path to 'public'
as $$
begin
  if not public.is_admin() then
    raise exception 'Accesso riservato.' using errcode = '42501';
  end if;
  return (select count(*)::integer from riservato.richieste_accreditamento where stato = 'nuova');
end;
$$;
revoke all on function public.admin_accreditamenti_nuovi() from public, anon;
grant execute on function public.admin_accreditamenti_nuovi() to authenticated, service_role;

-- 5. Conservazione 24 mesi -------------------------------------------------------
create or replace function riservato.pulizia_accreditamenti() returns integer
  language plpgsql security definer
  set search_path to 'public'
as $$
declare
  v_n integer;
begin
  delete from riservato.richieste_accreditamento where creata_il < now() - interval '24 months';
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function riservato.pulizia_accreditamenti() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('vicini-pulizia-accreditamenti') where exists (select 1 from cron.job where jobname = 'vicini-pulizia-accreditamenti');
    perform cron.schedule('vicini-pulizia-accreditamenti', '25 3 * * *', 'select riservato.pulizia_accreditamenti()');
  end if;
end $$;
