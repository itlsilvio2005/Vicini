-- ============================================================================
-- BLOCCO 10 — Avvisi per comune (notifiche web sul telefono)
-- Idempotente: si può rieseguire senza effetti collaterali.
--
-- Chi vuole sapere quando esce un manifesto nel proprio comune attiva le
-- notifiche dal sito (anche senza account). Si salva SOLO:
--   - l'indirizzo di consegna del browser (endpoint del servizio push di
--     Google, Mozilla, Apple o Microsoft) e le due chiavi pubbliche per cifrare;
--   - i comuni scelti.
-- Niente nome, email, telefono o IP.
--
-- Invio: quando l'agenzia pubblica, il sito chiama la Edge Function "avvisi",
-- che con avvisi_prenota() prende i manifesti pubblicati nelle ultime 48 ore
-- non ancora avvisati (ognuno UNA sola volta, anche se ritirato e ripubblicato)
-- e manda la notifica agli iscritti di quel comune. Le chiavi VAPID per firmare
-- le notifiche le genera la funzione al primo uso e restano in riservato.segreti.
--
-- Sicurezza:
--   - le tabelle non sono leggibili né scrivibili dal sito: solo tramite le
--     funzioni qui sotto;
--   - l'endpoint deve essere di un servizio push noto (niente indirizzi a
--     caso: la Edge Function non deve poter chiamare server qualsiasi);
--   - limite per IP (registro anonimo già usato per i pensieri) e tetto di
--     20.000 iscrizioni (piano gratuito Supabase).
-- ============================================================================

set search_path = public, extensions;

-- ---------------------------------------------------------------------------
-- Tabelle
-- ---------------------------------------------------------------------------
create table if not exists public.avvisi_iscrizioni (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  comuni text[] not null,
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now(),
  ultimo_invio timestamptz,
  errori integer not null default 0,
  constraint avvisi_iscrizioni_p256dh_check check (p256dh ~ '^[A-Za-z0-9_-]{86,88}$'),
  constraint avvisi_iscrizioni_auth_check check (auth ~ '^[A-Za-z0-9_-]{22,24}$'),
  constraint avvisi_iscrizioni_comuni_check check (cardinality(comuni) between 1 and 6)
);
alter table public.avvisi_iscrizioni enable row level security;
revoke all on table public.avvisi_iscrizioni from public, anon, authenticated;
grant all on table public.avvisi_iscrizioni to service_role;

create table if not exists public.avvisi_invii (
  manifesto_id uuid primary key references public.manifesti(id) on delete cascade,
  prenotato_il timestamptz not null default now(),
  destinatari integer,
  inviati integer,
  completato_il timestamptz
);
alter table public.avvisi_invii enable row level security;
revoke all on table public.avvisi_invii from public, anon, authenticated;
grant all on table public.avvisi_invii to service_role;

-- ---------------------------------------------------------------------------
-- Regole comuni
-- ---------------------------------------------------------------------------
-- Il registro anonimo dei limiti per IP accetta anche l'azione 'avvisi'.
alter table riservato.invii_anonimi drop constraint if exists invii_anonimi_azione_check;
alter table riservato.invii_anonimi add constraint invii_anonimi_azione_check
  check (azione = any (array['pensiero', 'omaggio', 'errore', 'avvisi']));

create or replace function riservato.endpoint_push_valido(p text) returns boolean
  language sql immutable
  set search_path to ''
as $$
  select p is not null and length(p) <= 1000 and p ~ (
    '^https://('
    || 'fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com'
    || '|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com'
    || ')/[^[:space:]<>"]+$');
$$;
revoke all on function riservato.endpoint_push_valido(text) from public;

-- Comuni ammessi: stessi di src/data.ts (COMUNI). Restituisce l'elenco pulito, senza doppioni.
create or replace function riservato.comuni_avvisi(p text[]) returns text[]
  language sql immutable
  set search_path to ''
as $$
  select coalesce(array_agg(c order by c), '{}'::text[])
  from (select distinct c from unnest(coalesce(p, '{}'::text[])) c
        where c = any (array['Modena','Nonantola','Vignola','Carpi','Formigine','Sassuolo'])) s;
$$;
revoke all on function riservato.comuni_avvisi(text[]) from public;

-- ---------------------------------------------------------------------------
-- Funzioni per il sito (anon e utenti registrati)
-- ---------------------------------------------------------------------------
create or replace function public.avvisi_iscrivi(p_endpoint text, p_p256dh text, p_auth text, p_comuni text[])
  returns text[]
  language plpgsql security definer
  set search_path to 'public'
as $$
declare
  v_comuni text[] := riservato.comuni_avvisi(p_comuni);
  v_hash text := riservato.hash_mittente();
begin
  if not riservato.endpoint_push_valido(p_endpoint) then
    raise exception 'Indirizzo di notifica non valido.' using errcode = '22023';
  end if;
  if coalesce(p_p256dh, '') !~ '^[A-Za-z0-9_-]{86,88}$' or coalesce(p_auth, '') !~ '^[A-Za-z0-9_-]{22,24}$' then
    raise exception 'Chiavi di notifica non valide.' using errcode = '22023';
  end if;
  if cardinality(v_comuni) = 0 then
    raise exception 'Scegli almeno un comune.' using errcode = '22023';
  end if;
  if v_hash is not null then
    perform riservato.registra_invio(v_hash, 'avvisi', left(md5(p_endpoint), 16));
  end if;
  if not exists (select 1 from public.avvisi_iscrizioni where endpoint = p_endpoint)
     and (select count(*) from public.avvisi_iscrizioni) >= 20000 then
    raise exception 'Iscrizioni agli avvisi momentaneamente chiuse.' using errcode = '53400';
  end if;

  insert into public.avvisi_iscrizioni (endpoint, p256dh, auth, comuni)
  values (p_endpoint, p_p256dh, p_auth, v_comuni)
  on conflict (endpoint) do update
    set p256dh = excluded.p256dh, auth = excluded.auth, comuni = excluded.comuni,
        aggiornato_il = now(), errori = 0;
  return v_comuni;
end;
$$;

create or replace function public.avvisi_disiscrivi(p_endpoint text) returns void
  language sql security definer
  set search_path to 'public'
as $$
  delete from public.avvisi_iscrizioni where endpoint = p_endpoint;
$$;

-- Chi conosce l'endpoint (solo il browser che l'ha creato) può leggere i propri comuni.
create or replace function public.avvisi_comuni(p_endpoint text) returns text[]
  language sql stable security definer
  set search_path to 'public'
as $$
  select comuni from public.avvisi_iscrizioni where endpoint = p_endpoint;
$$;

revoke all on function public.avvisi_iscrivi(text, text, text, text[]) from public;
revoke all on function public.avvisi_disiscrivi(text) from public;
revoke all on function public.avvisi_comuni(text) from public;
grant execute on function public.avvisi_iscrivi(text, text, text, text[]) to anon, authenticated, service_role;
grant execute on function public.avvisi_disiscrivi(text) to anon, authenticated, service_role;
grant execute on function public.avvisi_comuni(text) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Funzioni per la Edge Function "avvisi" (solo service_role)
-- ---------------------------------------------------------------------------
create or replace function public.avvisi_chiavi() returns json
  language sql stable security definer
  set search_path to 'public'
as $$
  select json_build_object(
    'pubblica', (select valore from riservato.segreti where chiave = 'vapid_pubblica'),
    'privata',  (select valore from riservato.segreti where chiave = 'vapid_privata'));
$$;

-- Salva le chiavi solo se non ci sono ancora (due richieste insieme: vince la prima) e restituisce quelle valide.
create or replace function public.avvisi_salva_chiavi(p_pubblica text, p_privata text) returns json
  language plpgsql security definer
  set search_path to 'public'
as $$
begin
  if coalesce(p_pubblica, '') !~ '^[A-Za-z0-9_-]{86,88}$' or length(coalesce(p_privata, '')) < 40 then
    raise exception 'Chiavi non valide.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('vicini:vapid', 0));
  if not exists (select 1 from riservato.segreti where chiave = 'vapid_pubblica') then
    insert into riservato.segreti (chiave, valore) values ('vapid_pubblica', p_pubblica), ('vapid_privata', p_privata);
  end if;
  return public.avvisi_chiavi();
end;
$$;

-- Prende (e segna come presi) i manifesti da avvisare: pubblicati nelle ultime 48 ore,
-- cerimonia non ancora passata, mai avvisati prima. Al massimo 20 per chiamata.
create or replace function public.avvisi_prenota()
  returns table (manifesto_id uuid, nome_defunto text, comune text, funerale_giorno text, funerale_ora text, funerale_luogo text)
  language plpgsql security definer
  set search_path to 'public'
as $$
#variable_conflict use_column
begin
  return query
  with nuovi as (
    insert into public.avvisi_invii (manifesto_id)
    select m.id from public.manifesti m
    where m.pubblicato = true
      and m.pubblicato_il > now() - interval '48 hours'
      and (m.funerale_data is null or m.funerale_data >= (now() at time zone 'Europe/Rome')::date)
      and not exists (select 1 from public.avvisi_invii i where i.manifesto_id = m.id)
    order by m.pubblicato_il
    limit 20
    on conflict do nothing
    returning avvisi_invii.manifesto_id
  )
  select m.id, m.nome_defunto, m.comune, m.funerale_giorno, m.funerale_ora, m.funerale_luogo
  from nuovi n join public.manifesti m on m.id = n.manifesto_id;
end;
$$;

create or replace function public.avvisi_destinatari(p_comune text)
  returns table (endpoint text, p256dh text, auth text)
  language sql stable security definer
  set search_path to 'public'
as $$
  select a.endpoint, a.p256dh, a.auth from public.avvisi_iscrizioni a
  where p_comune = any (a.comuni) and a.errori < 5
  order by a.creato_il
  limit 5000;
$$;

-- Esito dell'invio: le iscrizioni scadute (404/410) si cancellano, quelle in errore
-- contano un tentativo fallito (dopo 5 non ricevono più nulla), le altre si azzerano.
create or replace function public.avvisi_esito(
  p_manifesto uuid, p_destinatari integer, p_inviati integer,
  p_ok text[], p_scaduti text[], p_falliti text[]
) returns void
  language plpgsql security definer
  set search_path to 'public'
as $$
begin
  delete from public.avvisi_iscrizioni where endpoint = any (coalesce(p_scaduti, '{}'));
  update public.avvisi_iscrizioni set errori = errori + 1 where endpoint = any (coalesce(p_falliti, '{}'));
  update public.avvisi_iscrizioni set errori = 0, ultimo_invio = now() where endpoint = any (coalesce(p_ok, '{}'));
  update public.avvisi_invii
     set destinatari = coalesce(destinatari, 0) + p_destinatari,
         inviati = coalesce(inviati, 0) + p_inviati,
         completato_il = now()
   where manifesto_id = p_manifesto;
end;
$$;

revoke all on function public.avvisi_chiavi() from public, anon, authenticated;
revoke all on function public.avvisi_salva_chiavi(text, text) from public, anon, authenticated;
revoke all on function public.avvisi_prenota() from public, anon, authenticated;
revoke all on function public.avvisi_destinatari(text) from public, anon, authenticated;
revoke all on function public.avvisi_esito(uuid, integer, integer, text[], text[], text[]) from public, anon, authenticated;
grant execute on function public.avvisi_chiavi() to service_role;
grant execute on function public.avvisi_salva_chiavi(text, text) to service_role;
grant execute on function public.avvisi_prenota() to service_role;
grant execute on function public.avvisi_destinatari(text) to service_role;
grant execute on function public.avvisi_esito(uuid, integer, integer, text[], text[], text[]) to service_role;
