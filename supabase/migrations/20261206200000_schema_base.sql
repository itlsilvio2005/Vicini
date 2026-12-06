-- ============================================================================
-- Vicini — schema base del database (public + riservato + storage + cron)
-- ----------------------------------------------------------------------------
-- Fotografia dello schema live DOPO il Blocco 6 (6 dicembre 2026).
-- Generata dal catalogo del DB live, ricostruita su un Postgres vuoto e
-- confrontata con un'impronta per oggetto (supabase/tests/impronta.sql):
--   prima del Blocco 6: 373 oggetti, impronta c683c0db4391 (uguale al live)
--   dopo il Blocco 6:   376 oggetti, impronta d5ef30ce9360
-- Sostituisce tutte le migrazioni precedenti (ora in supabase/migrazioni_storiche/,
-- solo come storia). Le modifiche future vanno in nuove migrazioni dopo questa.
--
-- Non contiene dati. Dopo un DB nuovo serve solo il segreto per l'hash degli IP:
--   insert into riservato.segreti (chiave, valore)
--   values ('sale_ip', encode(extensions.gen_random_bytes(32), 'hex'));
-- Configurazioni che NON stanno qui (pannello Supabase): vedi supabase/CONFIGURAZIONE_PANNELLO.md
-- ============================================================================

create extension if not exists "uuid-ossp" with schema extensions;
create extension if not exists pgcrypto with schema extensions;

-- Oggetti creati da postgres in public: nessun permesso automatico ad anon/authenticated.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;
alter default privileges for role postgres revoke execute on functions from public;

--
-- PostgreSQL database dump
--



SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA IF NOT EXISTS public;


--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--




--
-- Name: riservato; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA IF NOT EXISTS riservato;


--
-- Name: admin_andamento_agenzie(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_andamento_agenzie(p_giorni integer DEFAULT 30) RETURNS TABLE(agenzia_id uuid, nome text, email text, iscritta_il timestamp with time zone, manifesti_periodo bigint, manifesti_totali bigint, pensieri_periodo bigint, ordini_periodo bigint, importo_ordini_periodo numeric, ultimo_manifesto timestamp with time zone)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  dal timestamptz;
begin
  if not public.is_admin() then
    raise exception 'Accesso riservato.';
  end if;

  p_giorni := greatest(1, least(coalesce(p_giorni, 30), 365));
  -- "oggi" = dalla mezzanotte; gli altri periodi = ultimi N giorni pieni.
  -- Stessa convenzione di created_at (timezone('utc', now())) per non
  -- spostare la finestra se il fuso del database non è UTC.
  dal := case when p_giorni = 1
              then date_trunc('day', timezone('utc', now()))::timestamptz
              else timezone('utc', now())::timestamptz - make_interval(days => p_giorni)
         end;

  return query
  select
    a.id,
    a.nome,
    a.email,
    a.created_at,
    (select count(*) from public.manifesti m
      where m.agenzia_id = a.id and m.created_at >= dal),
    (select count(*) from public.manifesti m where m.agenzia_id = a.id),
    (select count(*) from public.pensieri p
       join public.manifesti m on m.id = p.manifesto_id
      where m.agenzia_id = a.id and p.creato_il >= dal),
    (select count(*) from public.ordini_fiori o
       join public.manifesti m on m.id = o.manifesto_id
      where m.agenzia_id = a.id and o.created_at >= dal),
    (select coalesce(sum(o.importo), 0) from public.ordini_fiori o
       join public.manifesti m on m.id = o.manifesto_id
      where m.agenzia_id = a.id and o.created_at >= dal),
    (select max(m.created_at) from public.manifesti m where m.agenzia_id = a.id)
  from public.agenzie a
  order by 5 desc, a.nome;
end;
$$;


--
-- Name: admin_approva_agenzia(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_approva_agenzia(p_utente uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_admin() then
    raise exception 'Accesso riservato.';
  end if;

  update public.profilo_utenti p
     set ruolo = 'agenzia', updated_at = timezone('utc', now())
   where p.id = p_utente
     and p.ruolo = 'privato'
     and exists (
       select 1 from auth.users u
        where u.id = p.id and u.raw_user_meta_data ->> 'ruolo' = 'agenzia'
     );

  if not found then
    raise exception 'Nessuna richiesta di agenzia in attesa per questo account.';
  end if;
end;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: errori_client; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.errori_client (
    id bigint NOT NULL,
    creato_il timestamp with time zone DEFAULT now() NOT NULL,
    messaggio text NOT NULL,
    pagina text,
    origine text,
    dettaglio text,
    browser text,
    versione text
);


--
-- Name: admin_errori_client(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_errori_client(p_limite integer DEFAULT 100) RETURNS SETOF public.errori_client
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_admin() then
    raise exception 'Accesso riservato.';
  end if;
  return query
    select * from public.errori_client
     order by creato_il desc
     limit least(greatest(coalesce(p_limite, 100), 1), 500);
end;
$$;


--
-- Name: admin_richieste_agenzia(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_richieste_agenzia() RETURNS TABLE(utente_id uuid, email text, nome_completo text, richiesta_il timestamp with time zone)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
   order by p.created_at desc;
end;
$$;


--
-- Name: admin_statistiche_sito(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_statistiche_sito(p_giorni integer DEFAULT 30) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_inizio date;
  v_visite int;
  v_aperture_manifesti int;
  v_ricerche_mappa int;
  v_click_fiori int;
  v_domande_bot int;
  v_utenti_nucleo int;
  v_volonta_attive int;
begin
  if not public.is_admin() then
    raise exception 'Accesso riservato.';
  end if;

  p_giorni := greatest(1, least(coalesce(p_giorni, 30), 365));
  v_inizio := (now() at time zone 'Europe/Rome')::date - (p_giorni - 1);

  select coalesce(sum(conteggio), 0) into v_visite
    from public.statistiche_giornaliere where giorno >= v_inizio and evento like 'visita\_%';
  select coalesce(sum(conteggio), 0) into v_aperture_manifesti
    from public.statistiche_giornaliere where giorno >= v_inizio and evento = 'apertura_manifesto';
  select coalesce(sum(conteggio), 0) into v_ricerche_mappa
    from public.statistiche_giornaliere where giorno >= v_inizio and evento = 'filtro_mappa';
  select coalesce(sum(conteggio), 0) into v_click_fiori
    from public.statistiche_giornaliere where giorno >= v_inizio and evento = 'click_fiori';
  select coalesce(sum(conteggio), 0) into v_domande_bot
    from public.statistiche_giornaliere where giorno >= v_inizio and evento = 'domanda_bot';
  select count(*) into v_utenti_nucleo from public.nucleo;
  select count(*) into v_volonta_attive from public.volonta;

  return jsonb_build_object(
    'visite_sito', v_visite,
    'aperture_manifesti', v_aperture_manifesti,
    'ricerche_mappa', v_ricerche_mappa,
    'click_fiori', v_click_fiori,
    'domande_bot', v_domande_bot,
    'membri_nucleo_totali', v_utenti_nucleo,
    'volonta_registrate', v_volonta_attive
  );
end;
$$;


--
-- Name: agenzia_ha_manifesti_pubblicati(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.agenzia_ha_manifesti_pubblicati(p_agenzia uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1 from public.manifesti
     where agenzia_id = p_agenzia and pubblicato = true
  );
$$;


--
-- Name: agenzia_link_famiglia(uuid, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.agenzia_link_famiglia(p_manifesto uuid, p_nuovo boolean DEFAULT false) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_token text;
begin
  if not public.puo_moderare_manifesto(p_manifesto) then
    raise exception 'Accesso riservato.';
  end if;
  if p_nuovo then
    delete from public.famiglia_accessi where manifesto_id = p_manifesto;
  end if;
  select f.token into v_token from public.famiglia_accessi f where f.manifesto_id = p_manifesto;
  if v_token is null then
    v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
    insert into public.famiglia_accessi (manifesto_id, token) values (p_manifesto, v_token);
  end if;
  return v_token;
end;
$$;


--
-- Name: agenzia_mio_andamento(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.agenzia_mio_andamento(p_giorni integer DEFAULT 30) RETURNS TABLE(agenzia_id uuid, nome text, email text, iscritta_il timestamp with time zone, manifesti_periodo bigint, manifesti_totali bigint, pensieri_periodo bigint, ordini_periodo bigint, importo_ordini_periodo numeric, ultimo_manifesto timestamp with time zone)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
    (select count(*) from public.ordini_fiori o join public.manifesti m on m.id = o.manifesto_id
      where m.agenzia_id = a.id and o.created_at >= dal),
    (select coalesce(sum(o.importo), 0) from public.ordini_fiori o join public.manifesti m on m.id = o.manifesto_id
      where m.agenzia_id = a.id and o.created_at >= dal),
    (select max(m.created_at) from public.manifesti m where m.agenzia_id = a.id)
  from public.agenzie a
  where a.user_id = v_uid          -- solo la propria agenzia (mai per email)
  order by a.created_at
  limit 1;
end;
$$;


--
-- Name: agenzia_modera_pensiero(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.agenzia_modera_pensiero(p_pensiero uuid, p_azione text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_manifesto uuid;
begin
  select p.manifesto_id into v_manifesto from public.pensieri p where p.id = p_pensiero;
  if v_manifesto is null or not public.puo_moderare_manifesto(v_manifesto) then
    raise exception 'Accesso riservato.';
  end if;
  if p_azione = 'approva' then
    update public.pensieri set approvato = true where id = p_pensiero;
  elsif p_azione in ('rifiuta', 'elimina') then
    delete from public.pensieri where id = p_pensiero;
  else
    raise exception 'Azione non valida.';
  end if;
  return true;
end;
$$;


--
-- Name: agenzia_pensieri(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.agenzia_pensieri() RETURNS TABLE(pensiero_id uuid, manifesto_id uuid, nome_defunto text, nome text, relazione text, testo text, approvato boolean, creato_il timestamp with time zone)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if auth.uid() is null then
    raise exception 'Accesso riservato.';
  end if;
  return query
  select p.id, p.manifesto_id, m.nome_defunto, p.nome, p.relazione, p.testo,
         coalesce(p.approvato, false), p.creato_il
    from public.pensieri p join public.manifesti m on m.id = p.manifesto_id
   where public.puo_moderare_manifesto(p.manifesto_id)
   order by coalesce(p.approvato, false), p.creato_il desc
   limit 300;
end;
$$;


--
-- Name: archivia_manifesti_scaduti(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.archivia_manifesti_scaduti() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_oggi date := (now() at time zone 'Europe/Rome')::date;
  v_n integer;
begin
  update public.manifesti
     set pubblicato = false,
         archiviato_il = now()
   where pubblicato
     and ((funerale_data is not null and funerale_data < v_oggi - 30)
       or (funerale_data is null and pubblicato_il < now() - interval '30 days'));
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;


--
-- Name: assistente_conta(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.assistente_conta(p_max integer DEFAULT 150) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  n integer;
begin
  insert into public.assistente_uso as u (giorno, chiamate)
  values ((now() at time zone 'Europe/Rome')::date, 1)
  on conflict (giorno) do update set chiamate = u.chiamate + 1
  returning u.chiamate into n;
  return n <= greatest(1, coalesce(p_max, 150));
end;
$$;


--
-- Name: blocca_cambio_ruolo(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.blocca_cambio_ruolo() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  if new.ruolo is distinct from old.ruolo
     and auth.uid() is not null
     and not public.is_admin() then
    raise exception 'Il ruolo non può essere modificato dall''utente.';
  end if;
  return new;
end;
$$;


--
-- Name: cartella_agenzia_mia(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cartella_agenzia_mia(p_nome text) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare
  v_cartella text := (storage.foldername(p_nome))[1];
begin
  if v_cartella is null or v_cartella !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return public.gestisce_agenzia(v_cartella::uuid);
end;
$_$;


--
-- Name: cerca_codice_nucleo(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cerca_codice_nucleo(p_codice text) RETURNS TABLE(user_id uuid, codice text, nome_completo text, comune text, anno_nascita integer)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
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

  return query
  select c.user_id, c.codice, c.nome_completo, coalesce(c.comune, 'Modena'), c.anno_nascita
    from public.codici_nucleo c
   where c.codice = v_cod
   limit 1;
end;
$_$;


--
-- Name: check_contenuto_offensivo(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.check_contenuto_offensivo() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $_$
declare
  grezzo text;
  testo  text;
begin
  -- Campi di testo scritti dall'utente (le chiavi assenti valgono stringa vuota)
  grezzo := concat_ws(' ',
    to_jsonb(NEW)->>'testo',
    to_jsonb(NEW)->>'messaggio',
    to_jsonb(NEW)->>'nome',
    to_jsonb(NEW)->>'relazione',
    to_jsonb(NEW)->>'autore_nome',
    to_jsonb(NEW)->>'nome_autore'
  );

  -- Limite anti-spam (sul testo reale, prima delle normalizzazioni)
  if length(grezzo) > 2000 then
    raise exception 'Il testo supera il limite massimo consentito di 2000 caratteri.';
  end if;

  -- Normalizzazione: minuscolo, cifre/simboli al posto di lettere, lettere
  -- ripetute 3+ volte ridotte a 2; la punteggiatura di fine frase diventa un
  -- separatore ("| "), così "...di Dio. Cane..." non conta come "dio cane";
  -- tutto il resto che non è lettera diventa spazio.
  testo := lower(grezzo);
  testo := translate(testo, '01345$@', 'oieassa');
  testo := regexp_replace(testo, '(.)\1{2,}', '\1\1', 'g');
  testo := regexp_replace(testo, '[.,;:!?()"\n\r]+', ' | ', 'g');   -- la punteggiatura separa le frasi
  testo := regexp_replace(testo, '[^a-zàèéìòù|]+', ' ', 'g');
  testo := ' ' || btrim(testo) || ' ';

  -- Parole intere (confini = spazi). Le doppie sono tollerate: cazz+o+, ecc.
  -- (?x) = modalità estesa: spazi e a-capo nell'elenco sono ignorati.
  if testo ~ '(?x) \s (
        caz+(o+|i+|ata+|ate+)
      | mer+d(a+|e+|oso+|osa+)
      | stron+z(o+|a+|i+|e+)
      | va+f+(a+)?n+culo+
      | f+a+n+culo+
      | putt+an(a+|e+|ata+|ate+)
      | figli[oa]\s+di\s+putt+an(a+|e+)
      | bastard(o+|a+|i+|e+)
      | porc[oa]\s*d(io|ddio)
      | porcodio
      | d(io|ddio)\s*can(e+|i+)
      | diocane
      | d(io|ddio)\s*boia
      | dioboia
      | madonna\s+putt+an(a+|e+)
    ) \s' then
    raise exception 'Contenuto bloccato dal filtro di moderazione: linguaggio non consentito.';
  end if;

  return NEW;
end;
$_$;


--
-- Name: deponi_omaggio(text, text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.deponi_omaggio(p_manifesto text, p_tipo text, p_dispositivo text DEFAULT NULL::text, p_nome text DEFAULT NULL::text, p_trappola text DEFAULT NULL::text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_manifesto uuid;
  v_hash text;
  v_tipo text := lower(btrim(coalesce(p_tipo, '')));
  v_nome text := nullif(btrim(coalesce(p_nome, '')), '');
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

  if v_nome is not null and (char_length(v_nome) > 60 or not riservato.testo_ammesso(v_nome)) then
    raise exception 'Firma non valida (massimo 60 caratteri, niente link).';
  end if;

  -- La colonna dispositivo ora contiene l'hash dell'IP (non reversibile).
  insert into public.omaggi_virtuali (manifesto_id, tipo, nome, dispositivo)
  values (v_manifesto::text, v_tipo, v_nome, left(v_hash, 64));
  return true;
end;
$$;


--
-- Name: e_agenzia_approvata(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.e_agenzia_approvata() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1 from public.profilo_utenti
     where id = auth.uid() and ruolo = 'agenzia'
  );
$$;


--
-- Name: famiglia_modera(text, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.famiglia_modera(p_token text, p_pensiero uuid, p_azione text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_manifesto uuid;
begin
  select f.manifesto_id into v_manifesto from public.famiglia_accessi f
   where f.token = coalesce(p_token, '');
  if v_manifesto is null then
    raise exception 'Link non valido.';
  end if;
  if p_azione = 'approva' then
    update public.pensieri set approvato = true where id = p_pensiero and manifesto_id = v_manifesto;
  elsif p_azione = 'elimina' then
    delete from public.pensieri where id = p_pensiero and manifesto_id = v_manifesto;
  else
    raise exception 'Azione non valida.';
  end if;
  return found;
end;
$$;


--
-- Name: famiglia_pensieri(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.famiglia_pensieri(p_token text) RETURNS TABLE(pensiero_id uuid, nome_defunto text, nome text, relazione text, testo text, approvato boolean, creato_il timestamp with time zone)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_manifesto uuid;
begin
  select f.manifesto_id into v_manifesto from public.famiglia_accessi f
   where f.token = coalesce(p_token, '');
  if v_manifesto is null then
    raise exception 'Link non valido.';
  end if;
  return query
  select p.id, m.nome_defunto, p.nome, p.relazione, p.testo, coalesce(p.approvato, false), p.creato_il
    from public.pensieri p join public.manifesti m on m.id = p.manifesto_id
   where p.manifesto_id = v_manifesto
   order by coalesce(p.approvato, false), p.creato_il desc
   limit 300;
end;
$$;


--
-- Name: fn_notifica_nucleo_su_manifesto(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_notifica_nucleo_su_manifesto() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_anno_corrente INT := EXTRACT(YEAR FROM CURRENT_DATE)::INT;
  v_anno_stimato INT;
BEGIN
  -- Scatta solo quando il manifesto è pubblicato (nuovo o passato da bozza a pubblicato)
  IF NEW.pubblicato = true AND (TG_OP = 'INSERT' OR COALESCE(OLD.pubblicato, false) = false) THEN
    v_anno_stimato := CASE WHEN NEW.anni IS NOT NULL AND NEW.anni > 0 THEN v_anno_corrente - NEW.anni ELSE NULL END;

    INSERT INTO public.notifiche_nucleo (
      user_id, titolo, messaggio, manifesto_id, defunto_nome, comune, data_pubblicazione, letta
    )
    SELECT DISTINCT
      n.user_id,
      'Avviso del Nucleo: ' || NEW.nome_defunto,
      'È stato pubblicato un manifesto a ' || COALESCE(NEW.comune, 'Modena') || ' per ' || NEW.nome_defunto ||
      CASE WHEN NEW.anni IS NOT NULL THEN ' (' || NEW.anni || ' anni).' ELSE '.' END ||
      ' I dati corrispondono a una persona presente nel tuo Elenco Nucleo.',
      NEW.id,
      NEW.nome_defunto,
      COALESCE(NEW.comune, 'Modena'),
      COALESCE(NEW.pubblicato_il, now()),
      false
    FROM public.nucleo n
    WHERE
      lower(trim(n.comune)) = lower(trim(COALESCE(NEW.comune, 'Modena')))
      AND (
        lower(trim(NEW.nome_defunto)) LIKE '%' || lower(trim(n.nome)) || '%'
        OR lower(trim(n.nome)) LIKE '%' || lower(trim(NEW.nome_defunto)) || '%'
      )
      -- Se nel Nucleo c'è l'anno di nascita e nel manifesto ci sono gli anni, tollera ±2 anni per evitare omonimi
      AND (
        n.anno_nascita IS NULL
        OR v_anno_stimato IS NULL
        OR abs(n.anno_nascita - v_anno_stimato) <= 2
      )
      -- Evita doppioni per lo stesso manifesto
      AND NOT EXISTS (
        SELECT 1 FROM public.notifiche_nucleo nn
        WHERE nn.user_id = n.user_id AND nn.manifesto_id = NEW.id
      );
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: forza_ruolo_privato_su_insert(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.forza_ruolo_privato_su_insert() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  if auth.uid() is not null and not public.is_admin() then
    new.ruolo := 'privato';
  end if;
  return new;
end;
$$;


--
-- Name: gestisce_agenzia(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.gestisce_agenzia(p_agenzia uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select auth.uid() is not null
     and public.e_agenzia_approvata()
     and exists (
       select 1 from public.agenzie
        where id = p_agenzia and user_id = auth.uid()
     );
$$;


--
-- Name: handle_new_user(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.handle_new_user() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  insert into public.profilo_utenti (id, email, ruolo, nome_completo)
  values (new.id, new.email, 'privato', nullif(left(btrim(coalesce(new.raw_user_meta_data->>'nome', '')), 120), ''));
  return new;
end;
$$;


--
-- Name: handle_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.handle_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;


--
-- Name: imposta_prezzo_ordine(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.imposta_prezzo_ordine() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
declare
  prezzo_listino numeric(10, 2);
begin
  if current_user not in ('anon', 'authenticated') then
    return NEW;
  end if;

  select prezzo into prezzo_listino
    from public.prezzi_fiori
   where composizione = NEW.composizione and attivo;

  if prezzo_listino is null then
    raise exception 'Composizione non presente nel listino.';
  end if;

  NEW.importo := prezzo_listino;
  return NEW;
end;
$$;


--
-- Name: is_admin(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_admin() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1 from public.profilo_utenti
     where id = auth.uid() and ruolo = 'admin'
  );
$$;


--
-- Name: lascia_pensiero(text, text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.lascia_pensiero(p_manifesto text, p_nome text, p_relazione text DEFAULT NULL::text, p_testo text DEFAULT NULL::text, p_trappola text DEFAULT NULL::text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_manifesto uuid;
  v_hash text;
  v_nome text := btrim(coalesce(p_nome, ''));
  v_rel text := nullif(btrim(coalesce(p_relazione, '')), '');
  v_testo text := btrim(coalesce(p_testo, ''));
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

  -- Il limite vale anche per i bot presi dalla trappola.
  perform riservato.registra_invio(v_hash, 'pensiero', v_manifesto::text);

  -- Honeypot compilato: fingiamo il successo e non salviamo nulla.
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

  -- approvato viene comunque forzato a false dal trigger zzz_pensieri_sempre_in_attesa.
  insert into public.pensieri (manifesto_id, user_id, nome, relazione, testo, approvato)
  values (v_manifesto, auth.uid(), v_nome, v_rel, v_testo, false);
  return true;
end;
$$;


--
-- Name: limita_ordini_fiori(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.limita_ordini_fiori() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  ruolo_api text;
  n_manifesto integer;
  n_email integer;
  adesso timestamptz := timezone('utc', now())::timestamptz;
begin
  ruolo_api := coalesce(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
    nullif(current_setting('request.jwt.claim.role', true), '')
  );
  if coalesce(ruolo_api, '') not in ('anon', 'authenticated') then
    return NEW;
  end if;

  select count(*) into n_manifesto
    from public.ordini_fiori
   where manifesto_id = NEW.manifesto_id
     and created_at > adesso - interval '10 minutes';
  if n_manifesto >= 15 then
    raise exception 'Troppi ordini ravvicinati per questo manifesto. Riprova tra qualche minuto.';
  end if;

  select count(*) into n_email
    from public.ordini_fiori
   where lower(cliente_email) = lower(NEW.cliente_email)
     and created_at > adesso - interval '1 hour';
  if n_email >= 5 then
    raise exception 'Troppi ordini da questo indirizzo email. Riprova più tardi.';
  end if;

  return NEW;
end;
$$;


--
-- Name: manifesti_controllo_pubblicazione(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.manifesti_controllo_pubblicazione() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
declare
  v_mancanti text[] := '{}';
  v_oggi date := (now() at time zone 'Europe/Rome')::date;
  v_giorni text[] := array['Domenica','Lunedì','Martedì','Mercoledì','Giovedì','Venerdì','Sabato'];
  v_mesi text[] := array['gennaio','febbraio','marzo','aprile','maggio','giugno',
                         'luglio','agosto','settembre','ottobre','novembre','dicembre'];
begin
  -- Il salvataggio dal form crea sempre una bozza.
  if tg_op = 'INSERT' and current_user in ('anon', 'authenticated') then
    NEW.pubblicato := false;
    NEW.pubblicato_il := null;
  end if;

  -- La data in lettere si ricava sempre dalla data vera.
  if NEW.funerale_data is not null then
    NEW.funerale_giorno := v_giorni[extract(dow from NEW.funerale_data)::int + 1] || ' '
      || extract(day from NEW.funerale_data)::int || ' '
      || v_mesi[extract(month from NEW.funerale_data)::int] || ' '
      || extract(year from NEW.funerale_data)::int;
  end if;

  if coalesce(NEW.pubblicato, false) then
    if current_user in ('anon', 'authenticated') then
      if coalesce(btrim(NEW.nome_defunto), '') = '' then v_mancanti := array_append(v_mancanti, 'nome e cognome'); end if;
      if coalesce(btrim(NEW.comune), '') = '' then v_mancanti := array_append(v_mancanti, 'comune'); end if;
      if coalesce(btrim(NEW.rito), '') = '' then v_mancanti := array_append(v_mancanti, 'rito'); end if;
      if coalesce(btrim(NEW.data_morte), '') = '' then v_mancanti := array_append(v_mancanti, 'data di morte'); end if;
      if NEW.funerale_data is null then v_mancanti := array_append(v_mancanti, 'data della cerimonia'); end if;
      if coalesce(btrim(NEW.funerale_ora), '') = '' then v_mancanti := array_append(v_mancanti, 'ora della cerimonia'); end if;
      if coalesce(btrim(NEW.funerale_luogo), '') = '' then v_mancanti := array_append(v_mancanti, 'luogo della cerimonia'); end if;
      if array_length(v_mancanti, 1) > 0 then
        raise exception 'Manifesto incompleto: compila e verifica % prima di pubblicarlo.',
          array_to_string(v_mancanti, ', ');
      end if;
      if (tg_op = 'INSERT' or not coalesce(OLD.pubblicato, false))
         and NEW.funerale_data < v_oggi - 30 then
        raise exception 'La cerimonia risale a più di 30 giorni fa: il manifesto non può essere pubblicato.';
      end if;
    end if;
    if tg_op = 'INSERT' or not coalesce(OLD.pubblicato, false) then
      NEW.pubblicato_il := timezone('utc', now());
      NEW.archiviato_il := null;
    end if;
  end if;

  return NEW;
end;
$$;


--
-- Name: omaggi_conteggi(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.omaggi_conteggi() RETURNS TABLE(manifesto_id text, tipo text, totale bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select o.manifesto_id, o.tipo, count(*)
    from public.omaggi_virtuali o
   group by o.manifesto_id, o.tipo;
$$;


--
-- Name: ottieni_mio_codice_nucleo(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ottieni_mio_codice_nucleo(p_nome text DEFAULT NULL::text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_uid uuid := auth.uid();
  v_codice text;
  v_chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';  -- 32 simboli
  v_b bytea;
  v_i integer;
begin
  if v_uid is null then return null; end if;

  select codice into v_codice from public.codici_nucleo where user_id = v_uid;
  if v_codice is not null then return v_codice; end if;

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
  values (v_uid, v_codice, left(p_nome, 120))
  on conflict (user_id) do nothing;

  -- se due richieste sono arrivate insieme, vale quella già salvata
  select codice into v_codice from public.codici_nucleo where user_id = v_uid;
  return v_codice;
end;
$$;


--
-- Name: pensieri_forza_approvazione(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pensieri_forza_approvazione() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  if tg_op = 'INSERT' then
    NEW.approvato := false;
    return NEW;
  end if;
  if NEW.approvato is distinct from OLD.approvato
     and current_user in ('anon', 'authenticated')
     and not public.puo_moderare_manifesto(NEW.manifesto_id) then
    raise exception 'Solo la famiglia, l''agenzia o l''amministratore possono approvare un pensiero.';
  end if;
  return NEW;
end;
$$;


--
-- Name: pensieri_pubblici(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pensieri_pubblici() RETURNS TABLE(manifesto_id uuid, nome text, relazione text, testo text, creato_il timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select p.manifesto_id, p.nome, p.relazione, p.testo, p.creato_il
    from public.pensieri p
    join public.manifesti m on m.id = p.manifesto_id and m.pubblicato = true
   where p.approvato = true
   order by p.creato_il desc
   limit 2000;
$$;


--
-- Name: pulizia_dati_30_giorni(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pulizia_dati_30_giorni() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  update public.omaggi_virtuali
     set dispositivo = 'anonimizzato-' || lpad(id::text, 8, '0')
   where creato_il < now() - interval '30 days'
     and dispositivo not like 'anonimizzato-%';

  delete from public.tentativi_codice_nucleo
   where creato_il < now() - interval '1 day';
end;
$$;


--
-- Name: puo_moderare_manifesto(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.puo_moderare_manifesto(p_manifesto uuid) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then return false; end if;
  if public.is_admin() then return true; end if;
  return exists (
    select 1
      from public.manifesti m
      join public.agenzie a on a.id = m.agenzia_id
      join public.profilo_utenti u on u.id = v_uid and u.ruolo = 'agenzia'
     where m.id = p_manifesto and a.user_id = v_uid);
end;
$$;


--
-- Name: registra_errore_client(text, text, text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.registra_errore_client(p_messaggio text, p_pagina text DEFAULT NULL::text, p_origine text DEFAULT NULL::text, p_dettaglio text DEFAULT NULL::text, p_browser text DEFAULT NULL::text, p_versione text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_hash text := riservato.hash_mittente();
begin
  if v_hash is null or coalesce(btrim(p_messaggio), '') = '' then
    return;
  end if;

  -- Al massimo 20 errori ogni 10 minuti per mittente e 2000 al giorno in tutto:
  -- oltre si scarta in silenzio (il registro non deve diventare un bersaglio).
  perform pg_advisory_xact_lock(hashtextextended(v_hash || ':errore', 0));
  if (select count(*) from riservato.invii_anonimi i
       where i.ip_hash = v_hash and i.azione = 'errore'
         and i.creato_il > now() - interval '10 minutes') >= 20 then
    return;
  end if;
  if (select count(*) from public.errori_client e where e.creato_il > now() - interval '1 day') >= 2000 then
    return;
  end if;

  insert into riservato.invii_anonimi (ip_hash, azione, manifesto_id) values (v_hash, 'errore', '-');

  -- Solo testo tecnico, tagliato. Gli indirizzi email eventualmente presenti vengono mascherati.
  insert into public.errori_client (messaggio, pagina, origine, dettaglio, browser, versione)
  values (
    left(regexp_replace(p_messaggio, '[^\s@]+@[^\s@]+', '[email]', 'g'), 500),
    left(regexp_replace(coalesce(p_pagina, ''), '/famiglia/[^/?#]+', '/famiglia/[token]', 'g'), 300),
    left(p_origine, 40),
    left(regexp_replace(coalesce(p_dettaglio, ''), '[^\s@]+@[^\s@]+', '[email]', 'g'), 2000),
    left(p_browser, 300),
    left(p_versione, 40)
  );

  if random() < 0.02 then
    delete from public.errori_client where creato_il < now() - interval '30 days';
    delete from riservato.invii_anonimi where creato_il < now() - interval '2 hours';
  end if;
end;
$$;


--
-- Name: registra_interazione(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.registra_interazione(p_evento text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare
  v text := lower(trim(coalesce(p_evento, '')));
begin
  if v not in ('apertura_manifesto', 'click_fiori', 'filtro_mappa', 'domanda_bot')
     and v !~ '^visita_(bacheca|imprese|mappa|volonta-nucleo|login|area-privata|area-riservata|dashboard-agenzia)$' then
    return;   -- evento non previsto: ignorato in silenzio
  end if;

  insert into public.statistiche_giornaliere (giorno, evento, conteggio)
  values ((now() at time zone 'Europe/Rome')::date, v, 1)
  on conflict (giorno, evento)
  do update set conteggio = public.statistiche_giornaliere.conteggio + 1;
end;
$_$;


--
-- Name: rls_auto_enable(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.rls_auto_enable() RETURNS event_trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  cmd record;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        EXECUTE format('alter table if exists %s enable row level security', cmd.object_identity);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$$;


--
-- Name: data_da_testo(text); Type: FUNCTION; Schema: riservato; Owner: -
--

CREATE FUNCTION riservato.data_da_testo(p_testo text) RETURNS date
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO ''
    AS $_$
declare
  t text := lower(coalesce(p_testo, ''));
  mesi text[] := array['gennaio','febbraio','marzo','aprile','maggio','giugno',
                       'luglio','agosto','settembre','ottobre','novembre','dicembre'];
  m text[];
  g int; me int; a int;
begin
  m := regexp_match(t, '(\d{1,2})\s*°?\s*(gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)\s+(\d{4})');
  if m is not null then
    g := m[1]::int; me := array_position(mesi, m[2]); a := m[3]::int;
  else
    m := regexp_match(t, '(?:^|[^0-9])(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})(?:[^0-9]|$)');
    if m is null then return null; end if;
    g := m[1]::int; me := m[2]::int; a := m[3]::int;
    if a < 100 then a := a + 2000; end if;
  end if;
  begin
    return make_date(a, me, g);
  exception when others then
    return null;
  end;
end;
$_$;


--
-- Name: hash_mittente(); Type: FUNCTION; Schema: riservato; Owner: -
--

CREATE FUNCTION riservato.hash_mittente() RETURNS text
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_h json;
  v_ip text;
  v_xff text;
  v_sale text;
begin
  begin
    v_h := nullif(current_setting('request.headers', true), '')::json;
  exception when others then
    v_h := null;
  end;
  if v_h is null then
    return null;
  end if;

  v_ip := nullif(btrim(v_h ->> 'cf-connecting-ip'), '');
  if v_ip is null then
    v_xff := v_h ->> 'x-forwarded-for';
    if v_xff is not null then
      v_ip := nullif(btrim(regexp_replace(v_xff, '^.*,', '')), '');
    end if;
  end if;
  if v_ip is null or char_length(v_ip) > 64 then
    return null;
  end if;

  select s.valore into v_sale from riservato.segreti s where s.chiave = 'sale_ip';
  return encode(extensions.hmac(v_ip, v_sale, 'sha256'), 'hex');
end;
$$;


--
-- Name: registra_invio(text, text, text); Type: FUNCTION; Schema: riservato; Owner: -
--

CREATE FUNCTION riservato.registra_invio(p_hash text, p_azione text, p_manifesto text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_hash || ':' || p_azione, 0));

  if (select count(*) from riservato.invii_anonimi i
       where i.ip_hash = p_hash and i.azione = p_azione and i.manifesto_id = p_manifesto
         and i.creato_il > now() - interval '10 minutes') >= 3 then
    raise exception 'Hai già inviato alcuni messaggi per questo manifesto: riprova tra qualche minuto.'
      using errcode = 'P0001', hint = 'limite_mittente';
  end if;

  if (select count(*) from riservato.invii_anonimi i
       where i.ip_hash = p_hash and i.azione = p_azione
         and i.creato_il > now() - interval '1 hour') >= 10 then
    raise exception 'Hai inviato molti messaggi nell''ultima ora: riprova più tardi.'
      using errcode = 'P0001', hint = 'limite_mittente';
  end if;

  insert into riservato.invii_anonimi (ip_hash, azione, manifesto_id)
  values (p_hash, p_azione, p_manifesto);

  -- Pulizia occasionale: oltre 2 ore il registro non serve più.
  if random() < 0.02 then
    delete from riservato.invii_anonimi where creato_il < now() - interval '2 hours';
  end if;
end;
$$;


--
-- Name: testo_ammesso(text); Type: FUNCTION; Schema: riservato; Owner: -
--

CREATE FUNCTION riservato.testo_ammesso(p_testo text) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $_$
  select p_testo is not null
     and p_testo ~ '[[:alpha:]]'
     and p_testo !~* '(https?://|www\.|[a-z0-9-]+\.(com|it|net|org|eu|info|ru|xyz|ly|link|click|top)(/|\s|$))'
     and p_testo !~* '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}'
     and p_testo !~ '<[[:alpha:]/!]'
     and p_testo !~ '(.)\1{9,}';
$_$;


--
-- Name: agenzie; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agenzie (
    id uuid DEFAULT extensions.uuid_generate_v4() NOT NULL,
    user_id uuid,
    nome text NOT NULL,
    indirizzo text NOT NULL,
    descrizione text,
    telefono text NOT NULL,
    email text NOT NULL,
    logo_url text,
    foto_sede_url text,
    orari_apertura text,
    servizi_offerti jsonb,
    aree_coperte jsonb,
    created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);


--
-- Name: assistente_uso; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.assistente_uso (
    giorno date NOT NULL,
    chiamate integer DEFAULT 0 NOT NULL
);


--
-- Name: codici_nucleo; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.codici_nucleo (
    user_id uuid NOT NULL,
    codice text NOT NULL,
    nome_completo text,
    comune text DEFAULT 'Modena'::text,
    anno_nascita integer,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: errori_client_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.errori_client ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.errori_client_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: famiglia_accessi; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.famiglia_accessi (
    manifesto_id uuid NOT NULL,
    token text NOT NULL,
    creato_il timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: manifesti; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.manifesti (
    id uuid DEFAULT extensions.uuid_generate_v4() NOT NULL,
    agenzia_id uuid NOT NULL,
    nome_defunto text NOT NULL,
    anni integer,
    data_nascita text,
    data_morte text,
    comune text NOT NULL,
    rito text,
    camera_ardente_luogo text,
    camera_ardente_indirizzo text,
    camera_ardente_orari text,
    camera_ardente_indicazioni text,
    funerale_giorno text,
    funerale_ora text,
    funerale_luogo text,
    funerale_indirizzo text,
    funerale_dettagli text,
    commiato_tipo text,
    commiato_luogo text,
    commiato_cimitero text,
    pubblicato boolean DEFAULT false,
    pubblicato_il timestamp with time zone DEFAULT timezone('utc'::text, now()),
    created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
    foto_url text,
    immagine_manifesto_url text,
    funerale_data date,
    archiviato_il timestamp with time zone,
    CONSTRAINT manifesti_commiato_tipo_check CHECK ((commiato_tipo = ANY (ARRAY['Tumulazione'::text, 'Cremazione'::text, 'Inumazione'::text]))),
    CONSTRAINT manifesti_rito_check CHECK ((rito = ANY (ARRAY['Cattolico'::text, 'Musulmano'::text, 'Civile'::text, 'Ortodosso'::text])))
);


--
-- Name: notifiche_nucleo; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notifiche_nucleo (
    id uuid DEFAULT extensions.uuid_generate_v4() NOT NULL,
    user_id uuid NOT NULL,
    titolo text NOT NULL,
    messaggio text NOT NULL,
    manifesto_id uuid NOT NULL,
    defunto_nome text NOT NULL,
    comune text NOT NULL,
    data_pubblicazione timestamp with time zone,
    letta boolean DEFAULT false,
    data_creazione timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);


--
-- Name: nucleo; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.nucleo (
    id uuid DEFAULT extensions.uuid_generate_v4() NOT NULL,
    user_id uuid NOT NULL,
    nome text NOT NULL,
    relazione text NOT NULL,
    comune text NOT NULL,
    contatto text NOT NULL,
    created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
    anno_nascita integer,
    codice_collegato text,
    collegato_user_id uuid
);


--
-- Name: omaggi_virtuali; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.omaggi_virtuali (
    id bigint NOT NULL,
    manifesto_id text NOT NULL,
    tipo text NOT NULL,
    nome text,
    dispositivo text NOT NULL,
    creato_il timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT omaggi_virtuali_dispositivo_check CHECK (((char_length(dispositivo) >= 16) AND (char_length(dispositivo) <= 64))),
    CONSTRAINT omaggi_virtuali_nome_check CHECK (((nome IS NULL) OR (char_length(nome) <= 60))),
    CONSTRAINT omaggi_virtuali_tipo_check CHECK ((tipo = ANY (ARRAY['fiore'::text, 'rosa'::text, 'candela'::text])))
);


--
-- Name: omaggi_virtuali_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.omaggi_virtuali ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.omaggi_virtuali_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: ordini_fiori; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ordini_fiori (
    id uuid DEFAULT extensions.uuid_generate_v4() NOT NULL,
    manifesto_id uuid NOT NULL,
    user_id uuid,
    composizione text NOT NULL,
    importo numeric(10,2) NOT NULL,
    nastro text,
    cliente_nome text NOT NULL,
    cliente_email text NOT NULL,
    cliente_telefono text NOT NULL,
    stato text DEFAULT 'Da evadere'::text,
    fattura_inviata boolean DEFAULT false,
    created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
    CONSTRAINT ordini_fiori_stato_check CHECK ((stato = ANY (ARRAY['Da evadere'::text, 'Confermato'::text, 'Completato'::text])))
);


--
-- Name: pensieri; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pensieri (
    id uuid DEFAULT extensions.uuid_generate_v4() NOT NULL,
    manifesto_id uuid NOT NULL,
    user_id uuid,
    nome text NOT NULL,
    relazione text,
    testo text NOT NULL,
    approvato boolean DEFAULT false NOT NULL,
    creato_il timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);


--
-- Name: pratiche; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pratiche (
    id uuid DEFAULT extensions.uuid_generate_v4() NOT NULL,
    agenzia_id uuid NOT NULL,
    manifesto_id uuid,
    num_fattura text NOT NULL,
    defunto text NOT NULL,
    comune text NOT NULL,
    data_cerimonia text NOT NULL,
    rito text NOT NULL,
    stato text DEFAULT 'In corso'::text,
    imponibile numeric(10,2) NOT NULL,
    famiglia text,
    created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
    CONSTRAINT pratiche_stato_check CHECK ((stato = ANY (ARRAY['In corso'::text, 'Completata'::text])))
);


--
-- Name: prezzi_fiori; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.prezzi_fiori (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    composizione text NOT NULL,
    prezzo numeric(10,2) NOT NULL,
    attivo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT prezzi_fiori_prezzo_check CHECK ((prezzo > (0)::numeric))
);


--
-- Name: profilo_utenti; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.profilo_utenti (
    id uuid NOT NULL,
    email text NOT NULL,
    ruolo text DEFAULT 'privato'::text NOT NULL,
    nome_completo text,
    telefono text,
    created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
    CONSTRAINT profilo_utenti_ruolo_check CHECK ((ruolo = ANY (ARRAY['privato'::text, 'agenzia'::text, 'admin'::text])))
);


--
-- Name: statistiche_giornaliere; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.statistiche_giornaliere (
    giorno date DEFAULT CURRENT_DATE NOT NULL,
    evento text NOT NULL,
    conteggio integer DEFAULT 1 NOT NULL
);


--
-- Name: tentativi_codice_nucleo; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tentativi_codice_nucleo (
    user_id uuid NOT NULL,
    creato_il timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: volonta; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.volonta (
    id uuid DEFAULT extensions.uuid_generate_v4() NOT NULL,
    user_id uuid NOT NULL,
    agenzia_id uuid,
    rito text,
    destinazione text,
    trasporto_fuori_comune boolean DEFAULT false,
    trasporto_comune text,
    trasporto_citta text,
    rimpatrio_estero boolean DEFAULT false,
    rimpatrio_paese text,
    dettagli_rito jsonb,
    note text,
    created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);


--
-- Name: invii_anonimi; Type: TABLE; Schema: riservato; Owner: -
--

CREATE TABLE riservato.invii_anonimi (
    id bigint NOT NULL,
    ip_hash text NOT NULL,
    azione text NOT NULL,
    manifesto_id text NOT NULL,
    creato_il timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT invii_anonimi_azione_check CHECK ((azione = ANY (ARRAY['pensiero'::text, 'omaggio'::text, 'errore'::text])))
);


--
-- Name: invii_anonimi_id_seq; Type: SEQUENCE; Schema: riservato; Owner: -
--

ALTER TABLE riservato.invii_anonimi ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME riservato.invii_anonimi_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: segreti; Type: TABLE; Schema: riservato; Owner: -
--

CREATE TABLE riservato.segreti (
    chiave text NOT NULL,
    valore text NOT NULL
);


--
-- Name: agenzie agenzie_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agenzie
    ADD CONSTRAINT agenzie_pkey PRIMARY KEY (id);


--
-- Name: agenzie agenzie_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agenzie
    ADD CONSTRAINT agenzie_user_id_key UNIQUE (user_id);


--
-- Name: assistente_uso assistente_uso_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.assistente_uso
    ADD CONSTRAINT assistente_uso_pkey PRIMARY KEY (giorno);


--
-- Name: codici_nucleo codici_nucleo_codice_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.codici_nucleo
    ADD CONSTRAINT codici_nucleo_codice_key UNIQUE (codice);


--
-- Name: codici_nucleo codici_nucleo_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.codici_nucleo
    ADD CONSTRAINT codici_nucleo_pkey PRIMARY KEY (user_id);


--
-- Name: errori_client errori_client_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.errori_client
    ADD CONSTRAINT errori_client_pkey PRIMARY KEY (id);


--
-- Name: famiglia_accessi famiglia_accessi_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.famiglia_accessi
    ADD CONSTRAINT famiglia_accessi_pkey PRIMARY KEY (manifesto_id);


--
-- Name: famiglia_accessi famiglia_accessi_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.famiglia_accessi
    ADD CONSTRAINT famiglia_accessi_token_key UNIQUE (token);


--
-- Name: manifesti manifesti_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.manifesti
    ADD CONSTRAINT manifesti_pkey PRIMARY KEY (id);


--
-- Name: notifiche_nucleo notifiche_nucleo_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifiche_nucleo
    ADD CONSTRAINT notifiche_nucleo_pkey PRIMARY KEY (id);


--
-- Name: nucleo nucleo_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nucleo
    ADD CONSTRAINT nucleo_pkey PRIMARY KEY (id);


--
-- Name: omaggi_virtuali omaggi_virtuali_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.omaggi_virtuali
    ADD CONSTRAINT omaggi_virtuali_pkey PRIMARY KEY (id);


--
-- Name: ordini_fiori ordini_fiori_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ordini_fiori
    ADD CONSTRAINT ordini_fiori_pkey PRIMARY KEY (id);


--
-- Name: pensieri pensieri_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pensieri
    ADD CONSTRAINT pensieri_pkey PRIMARY KEY (id);


--
-- Name: pratiche pratiche_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pratiche
    ADD CONSTRAINT pratiche_pkey PRIMARY KEY (id);


--
-- Name: prezzi_fiori prezzi_fiori_composizione_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.prezzi_fiori
    ADD CONSTRAINT prezzi_fiori_composizione_key UNIQUE (composizione);


--
-- Name: prezzi_fiori prezzi_fiori_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.prezzi_fiori
    ADD CONSTRAINT prezzi_fiori_pkey PRIMARY KEY (id);


--
-- Name: profilo_utenti profilo_utenti_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profilo_utenti
    ADD CONSTRAINT profilo_utenti_email_key UNIQUE (email);


--
-- Name: profilo_utenti profilo_utenti_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profilo_utenti
    ADD CONSTRAINT profilo_utenti_pkey PRIMARY KEY (id);


--
-- Name: statistiche_giornaliere statistiche_giornaliere_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.statistiche_giornaliere
    ADD CONSTRAINT statistiche_giornaliere_pkey PRIMARY KEY (giorno, evento);


--
-- Name: volonta volonta_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.volonta
    ADD CONSTRAINT volonta_pkey PRIMARY KEY (id);


--
-- Name: volonta volonta_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.volonta
    ADD CONSTRAINT volonta_user_id_key UNIQUE (user_id);


--
-- Name: invii_anonimi invii_anonimi_pkey; Type: CONSTRAINT; Schema: riservato; Owner: -
--

ALTER TABLE ONLY riservato.invii_anonimi
    ADD CONSTRAINT invii_anonimi_pkey PRIMARY KEY (id);


--
-- Name: segreti segreti_pkey; Type: CONSTRAINT; Schema: riservato; Owner: -
--

ALTER TABLE ONLY riservato.segreti
    ADD CONSTRAINT segreti_pkey PRIMARY KEY (chiave);


--
-- Name: agenzie_user_id_unico; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX agenzie_user_id_unico ON public.agenzie USING btree (user_id) WHERE (user_id IS NOT NULL);


--
-- Name: errori_client_creato_il; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX errori_client_creato_il ON public.errori_client USING btree (creato_il DESC);


--
-- Name: idx_manifesti_agenzia; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_manifesti_agenzia ON public.manifesti USING btree (agenzia_id);


--
-- Name: idx_manifesti_comune; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_manifesti_comune ON public.manifesti USING btree (comune);


--
-- Name: idx_manifesti_pubblicati_funerale; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_manifesti_pubblicati_funerale ON public.manifesti USING btree (funerale_data) WHERE pubblicato;


--
-- Name: idx_manifesti_pubblicato; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_manifesti_pubblicato ON public.manifesti USING btree (pubblicato);


--
-- Name: idx_notifiche_nucleo_data; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notifiche_nucleo_data ON public.notifiche_nucleo USING btree (data_creazione DESC);


--
-- Name: idx_notifiche_nucleo_letta; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notifiche_nucleo_letta ON public.notifiche_nucleo USING btree (letta);


--
-- Name: idx_notifiche_nucleo_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notifiche_nucleo_user ON public.notifiche_nucleo USING btree (user_id);


--
-- Name: idx_nucleo_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_nucleo_user ON public.nucleo USING btree (user_id);


--
-- Name: idx_ordini_fiori_manifesto; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ordini_fiori_manifesto ON public.ordini_fiori USING btree (manifesto_id);


--
-- Name: idx_pensieri_manifesto; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pensieri_manifesto ON public.pensieri USING btree (manifesto_id);


--
-- Name: idx_pratiche_agenzia; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pratiche_agenzia ON public.pratiche USING btree (agenzia_id);


--
-- Name: idx_volonta_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_volonta_user ON public.volonta USING btree (user_id);


--
-- Name: omaggi_virtuali_dispositivo_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX omaggi_virtuali_dispositivo_idx ON public.omaggi_virtuali USING btree (manifesto_id, dispositivo, creato_il DESC);


--
-- Name: omaggi_virtuali_manifesto_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX omaggi_virtuali_manifesto_idx ON public.omaggi_virtuali USING btree (manifesto_id, creato_il DESC);


--
-- Name: ordini_fiori_email_creato_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ordini_fiori_email_creato_idx ON public.ordini_fiori USING btree (lower(cliente_email), created_at DESC);


--
-- Name: ordini_fiori_manifesto_creato_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ordini_fiori_manifesto_creato_idx ON public.ordini_fiori USING btree (manifesto_id, created_at DESC);


--
-- Name: tentativi_codice_nucleo_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tentativi_codice_nucleo_idx ON public.tentativi_codice_nucleo USING btree (user_id, creato_il DESC);


--
-- Name: invii_anonimi_creato_idx; Type: INDEX; Schema: riservato; Owner: -
--

CREATE INDEX invii_anonimi_creato_idx ON riservato.invii_anonimi USING btree (creato_il);


--
-- Name: invii_anonimi_mittente_idx; Type: INDEX; Schema: riservato; Owner: -
--

CREATE INDEX invii_anonimi_mittente_idx ON riservato.invii_anonimi USING btree (ip_hash, azione, creato_il DESC);


--
-- Name: agenzie set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.agenzie FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();


--
-- Name: manifesti set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.manifesti FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();


--
-- Name: ordini_fiori set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.ordini_fiori FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();


--
-- Name: pratiche set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.pratiche FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();


--
-- Name: profilo_utenti set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.profilo_utenti FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();


--
-- Name: volonta set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.volonta FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();


--
-- Name: profilo_utenti trg_blocca_cambio_ruolo; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_blocca_cambio_ruolo BEFORE UPDATE ON public.profilo_utenti FOR EACH ROW EXECUTE FUNCTION public.blocca_cambio_ruolo();


--
-- Name: profilo_utenti trg_forza_ruolo_privato; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_forza_ruolo_privato BEFORE INSERT ON public.profilo_utenti FOR EACH ROW EXECUTE FUNCTION public.forza_ruolo_privato_su_insert();


--
-- Name: manifesti trg_manifesti_controllo_pubblicazione; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_manifesti_controllo_pubblicazione BEFORE INSERT OR UPDATE ON public.manifesti FOR EACH ROW EXECUTE FUNCTION public.manifesti_controllo_pubblicazione();


--
-- Name: pensieri trg_moderazione_pensieri; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_moderazione_pensieri BEFORE INSERT OR UPDATE ON public.pensieri FOR EACH ROW EXECUTE FUNCTION public.check_contenuto_offensivo();


--
-- Name: manifesti trg_notifica_nucleo_manifesto; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_notifica_nucleo_manifesto AFTER INSERT OR UPDATE OF pubblicato ON public.manifesti FOR EACH ROW EXECUTE FUNCTION public.fn_notifica_nucleo_su_manifesto();


--
-- Name: ordini_fiori trg_ordini_fiori_1_limiti; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_ordini_fiori_1_limiti BEFORE INSERT ON public.ordini_fiori FOR EACH ROW EXECUTE FUNCTION public.limita_ordini_fiori();


--
-- Name: ordini_fiori trg_ordini_fiori_2_prezzo; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_ordini_fiori_2_prezzo BEFORE INSERT ON public.ordini_fiori FOR EACH ROW EXECUTE FUNCTION public.imposta_prezzo_ordine();


--
-- Name: pensieri zzz_pensieri_sempre_in_attesa; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER zzz_pensieri_sempre_in_attesa BEFORE INSERT OR UPDATE ON public.pensieri FOR EACH ROW EXECUTE FUNCTION public.pensieri_forza_approvazione();


--
-- Name: agenzie agenzie_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agenzie
    ADD CONSTRAINT agenzie_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profilo_utenti(id) ON DELETE CASCADE;


--
-- Name: codici_nucleo codici_nucleo_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.codici_nucleo
    ADD CONSTRAINT codici_nucleo_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: famiglia_accessi famiglia_accessi_manifesto_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.famiglia_accessi
    ADD CONSTRAINT famiglia_accessi_manifesto_id_fkey FOREIGN KEY (manifesto_id) REFERENCES public.manifesti(id) ON DELETE CASCADE;


--
-- Name: manifesti manifesti_agenzia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.manifesti
    ADD CONSTRAINT manifesti_agenzia_id_fkey FOREIGN KEY (agenzia_id) REFERENCES public.agenzie(id) ON DELETE CASCADE;


--
-- Name: notifiche_nucleo notifiche_nucleo_manifesto_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifiche_nucleo
    ADD CONSTRAINT notifiche_nucleo_manifesto_id_fkey FOREIGN KEY (manifesto_id) REFERENCES public.manifesti(id) ON DELETE CASCADE;


--
-- Name: notifiche_nucleo notifiche_nucleo_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifiche_nucleo
    ADD CONSTRAINT notifiche_nucleo_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profilo_utenti(id) ON DELETE CASCADE;


--
-- Name: nucleo nucleo_collegato_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nucleo
    ADD CONSTRAINT nucleo_collegato_user_id_fkey FOREIGN KEY (collegato_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: nucleo nucleo_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nucleo
    ADD CONSTRAINT nucleo_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profilo_utenti(id) ON DELETE CASCADE;


--
-- Name: ordini_fiori ordini_fiori_manifesto_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ordini_fiori
    ADD CONSTRAINT ordini_fiori_manifesto_id_fkey FOREIGN KEY (manifesto_id) REFERENCES public.manifesti(id) ON DELETE CASCADE;


--
-- Name: ordini_fiori ordini_fiori_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ordini_fiori
    ADD CONSTRAINT ordini_fiori_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profilo_utenti(id) ON DELETE SET NULL;


--
-- Name: pensieri pensieri_manifesto_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pensieri
    ADD CONSTRAINT pensieri_manifesto_id_fkey FOREIGN KEY (manifesto_id) REFERENCES public.manifesti(id) ON DELETE CASCADE;


--
-- Name: pensieri pensieri_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pensieri
    ADD CONSTRAINT pensieri_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profilo_utenti(id) ON DELETE SET NULL;


--
-- Name: pratiche pratiche_agenzia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pratiche
    ADD CONSTRAINT pratiche_agenzia_id_fkey FOREIGN KEY (agenzia_id) REFERENCES public.agenzie(id) ON DELETE CASCADE;


--
-- Name: pratiche pratiche_manifesto_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pratiche
    ADD CONSTRAINT pratiche_manifesto_id_fkey FOREIGN KEY (manifesto_id) REFERENCES public.manifesti(id) ON DELETE SET NULL;


--
-- Name: profilo_utenti profilo_utenti_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profilo_utenti
    ADD CONSTRAINT profilo_utenti_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: volonta volonta_agenzia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.volonta
    ADD CONSTRAINT volonta_agenzia_id_fkey FOREIGN KEY (agenzia_id) REFERENCES public.agenzie(id) ON DELETE SET NULL;


--
-- Name: volonta volonta_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.volonta
    ADD CONSTRAINT volonta_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profilo_utenti(id) ON DELETE CASCADE;


--
-- Name: agenzie Admin gestisce tutte le agenzie; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin gestisce tutte le agenzie" ON public.agenzie TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());


--
-- Name: manifesti Admin gestisce tutti i manifesti; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin gestisce tutti i manifesti" ON public.manifesti TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());


--
-- Name: ordini_fiori Agenzia aggiorna ordini dei propri manifesti; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Agenzia aggiorna ordini dei propri manifesti" ON public.ordini_fiori FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM (public.manifesti m
     JOIN public.agenzie a ON ((a.id = m.agenzia_id)))
  WHERE ((m.id = ordini_fiori.manifesto_id) AND (a.user_id = auth.uid())))));


--
-- Name: pratiche Agenzia aggiorna solo le proprie pratiche; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Agenzia aggiorna solo le proprie pratiche" ON public.pratiche FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM public.agenzie
  WHERE ((agenzie.id = pratiche.agenzia_id) AND (agenzie.user_id = auth.uid())))));


--
-- Name: manifesti Agenzia approvata aggiorna i propri manifesti; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Agenzia approvata aggiorna i propri manifesti" ON public.manifesti FOR UPDATE TO authenticated USING (public.gestisce_agenzia(agenzia_id)) WITH CHECK (public.gestisce_agenzia(agenzia_id));


--
-- Name: agenzie Agenzia approvata aggiorna la propria agenzia; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Agenzia approvata aggiorna la propria agenzia" ON public.agenzie FOR UPDATE TO authenticated USING (((user_id = auth.uid()) AND public.e_agenzia_approvata())) WITH CHECK (((user_id = auth.uid()) AND public.e_agenzia_approvata()));


--
-- Name: agenzie Agenzia approvata crea la propria agenzia; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Agenzia approvata crea la propria agenzia" ON public.agenzie FOR INSERT TO authenticated WITH CHECK (((user_id = auth.uid()) AND public.e_agenzia_approvata()));


--
-- Name: manifesti Agenzia approvata crea manifesti; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Agenzia approvata crea manifesti" ON public.manifesti FOR INSERT TO authenticated WITH CHECK (public.gestisce_agenzia(agenzia_id));


--
-- Name: manifesti Agenzia approvata elimina i propri manifesti; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Agenzia approvata elimina i propri manifesti" ON public.manifesti FOR DELETE TO authenticated USING (public.gestisce_agenzia(agenzia_id));


--
-- Name: agenzie Agenzia approvata elimina la propria agenzia; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Agenzia approvata elimina la propria agenzia" ON public.agenzie FOR DELETE TO authenticated USING (((user_id = auth.uid()) AND public.e_agenzia_approvata()));


--
-- Name: manifesti Agenzia approvata vede i propri manifesti; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Agenzia approvata vede i propri manifesti" ON public.manifesti FOR SELECT TO authenticated USING (public.gestisce_agenzia(agenzia_id));


--
-- Name: pratiche Agenzia crea solo le proprie pratiche; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Agenzia crea solo le proprie pratiche" ON public.pratiche FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM public.agenzie
  WHERE ((agenzie.id = pratiche.agenzia_id) AND (agenzie.user_id = auth.uid())))));


--
-- Name: ordini_fiori Agenzia vede ordini dei propri manifesti; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Agenzia vede ordini dei propri manifesti" ON public.ordini_fiori FOR SELECT USING ((EXISTS ( SELECT 1
   FROM (public.manifesti m
     JOIN public.agenzie a ON ((a.id = m.agenzia_id)))
  WHERE ((m.id = ordini_fiori.manifesto_id) AND (a.user_id = auth.uid())))));


--
-- Name: pratiche Agenzia vede solo le proprie pratiche; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Agenzia vede solo le proprie pratiche" ON public.pratiche FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.agenzie
  WHERE ((agenzie.id = pratiche.agenzia_id) AND (agenzie.user_id = auth.uid())))));


--
-- Name: codici_nucleo Aggiornamento proprio codice; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Aggiornamento proprio codice" ON public.codici_nucleo USING ((auth.uid() = user_id));


--
-- Name: manifesti Chiunque può vedere i manifesti pubblicati; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Chiunque può vedere i manifesti pubblicati" ON public.manifesti FOR SELECT TO anon, authenticated USING ((pubblicato = true));


--
-- Name: agenzie Chiunque vede le agenzie con manifesti pubblicati; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Chiunque vede le agenzie con manifesti pubblicati" ON public.agenzie FOR SELECT TO anon, authenticated USING (public.agenzia_ha_manifesti_pubblicati(id));


--
-- Name: codici_nucleo Lettura proprio codice; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Lettura proprio codice" ON public.codici_nucleo FOR SELECT USING ((auth.uid() = user_id));


--
-- Name: prezzi_fiori Listino: lettura pubblica; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Listino: lettura pubblica" ON public.prezzi_fiori FOR SELECT TO anon, authenticated USING (true);


--
-- Name: pensieri Moderatori vedono i pensieri dei propri manifesti; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Moderatori vedono i pensieri dei propri manifesti" ON public.pensieri FOR SELECT TO authenticated USING (public.puo_moderare_manifesto(manifesto_id));


--
-- Name: pensieri Pensieri approvati di manifesti pubblicati; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Pensieri approvati di manifesti pubblicati" ON public.pensieri FOR SELECT TO anon, authenticated USING (((approvato = true) AND (EXISTS ( SELECT 1
   FROM public.manifesti m
  WHERE ((m.id = pensieri.manifesto_id) AND (m.pubblicato = true))))));


--
-- Name: nucleo Utente aggiorna solo i propri familiari; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Utente aggiorna solo i propri familiari" ON public.nucleo FOR UPDATE USING ((auth.uid() = user_id));


--
-- Name: notifiche_nucleo Utente aggiorna solo le proprie notifiche; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Utente aggiorna solo le proprie notifiche" ON public.notifiche_nucleo FOR UPDATE USING ((auth.uid() = user_id));


--
-- Name: volonta Utente aggiorna solo le proprie volontà; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Utente aggiorna solo le proprie volontà" ON public.volonta FOR UPDATE USING ((auth.uid() = user_id));


--
-- Name: nucleo Utente aggiunge solo i propri familiari; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Utente aggiunge solo i propri familiari" ON public.nucleo FOR INSERT WITH CHECK ((auth.uid() = user_id));


--
-- Name: volonta Utente crea solo le proprie volontà; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Utente crea solo le proprie volontà" ON public.volonta FOR INSERT WITH CHECK ((auth.uid() = user_id));


--
-- Name: nucleo Utente elimina solo i propri familiari; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Utente elimina solo i propri familiari" ON public.nucleo FOR DELETE USING ((auth.uid() = user_id));


--
-- Name: notifiche_nucleo Utente elimina solo le proprie notifiche; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Utente elimina solo le proprie notifiche" ON public.notifiche_nucleo FOR DELETE USING ((auth.uid() = user_id));


--
-- Name: volonta Utente elimina solo le proprie volontà; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Utente elimina solo le proprie volontà" ON public.volonta FOR DELETE USING ((auth.uid() = user_id));


--
-- Name: nucleo Utente vede solo i propri familiari; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Utente vede solo i propri familiari" ON public.nucleo FOR SELECT USING ((auth.uid() = user_id));


--
-- Name: agenzie Utente vede solo la propria agenzia; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Utente vede solo la propria agenzia" ON public.agenzie FOR SELECT TO authenticated USING ((user_id = auth.uid()));


--
-- Name: notifiche_nucleo Utente vede solo le proprie notifiche; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Utente vede solo le proprie notifiche" ON public.notifiche_nucleo FOR SELECT USING ((auth.uid() = user_id));


--
-- Name: volonta Utente vede solo le proprie volontà; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Utente vede solo le proprie volontà" ON public.volonta FOR SELECT USING ((auth.uid() = user_id));


--
-- Name: profilo_utenti Utenti aggiornano solo il proprio profilo; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Utenti aggiornano solo il proprio profilo" ON public.profilo_utenti FOR UPDATE USING ((auth.uid() = id)) WITH CHECK ((auth.uid() = id));


--
-- Name: profilo_utenti Utenti creano solo il proprio profilo; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Utenti creano solo il proprio profilo" ON public.profilo_utenti FOR INSERT WITH CHECK ((auth.uid() = id));


--
-- Name: pensieri Utenti possono eliminare solo i propri pensieri; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Utenti possono eliminare solo i propri pensieri" ON public.pensieri FOR DELETE USING ((auth.uid() = user_id));


--
-- Name: ordini_fiori Utenti vedono solo i propri ordini; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Utenti vedono solo i propri ordini" ON public.ordini_fiori FOR SELECT USING ((auth.uid() = user_id));


--
-- Name: profilo_utenti Utenti vedono solo il proprio profilo; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Utenti vedono solo il proprio profilo" ON public.profilo_utenti FOR SELECT USING ((auth.uid() = id));


--
-- Name: agenzie; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.agenzie ENABLE ROW LEVEL SECURITY;

--
-- Name: assistente_uso; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.assistente_uso ENABLE ROW LEVEL SECURITY;

--
-- Name: codici_nucleo; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.codici_nucleo ENABLE ROW LEVEL SECURITY;

--
-- Name: errori_client; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.errori_client ENABLE ROW LEVEL SECURITY;

--
-- Name: famiglia_accessi; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.famiglia_accessi ENABLE ROW LEVEL SECURITY;

--
-- Name: manifesti; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.manifesti ENABLE ROW LEVEL SECURITY;

--
-- Name: notifiche_nucleo; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.notifiche_nucleo ENABLE ROW LEVEL SECURITY;

--
-- Name: nucleo; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.nucleo ENABLE ROW LEVEL SECURITY;

--
-- Name: omaggi_virtuali; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.omaggi_virtuali ENABLE ROW LEVEL SECURITY;

--
-- Name: ordini_fiori; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ordini_fiori ENABLE ROW LEVEL SECURITY;

--
-- Name: pensieri; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.pensieri ENABLE ROW LEVEL SECURITY;

--
-- Name: pratiche; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.pratiche ENABLE ROW LEVEL SECURITY;

--
-- Name: prezzi_fiori; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.prezzi_fiori ENABLE ROW LEVEL SECURITY;

--
-- Name: profilo_utenti; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.profilo_utenti ENABLE ROW LEVEL SECURITY;

--
-- Name: statistiche_giornaliere; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.statistiche_giornaliere ENABLE ROW LEVEL SECURITY;

--
-- Name: tentativi_codice_nucleo; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tentativi_codice_nucleo ENABLE ROW LEVEL SECURITY;

--
-- Name: volonta; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.volonta ENABLE ROW LEVEL SECURITY;

--
-- Name: invii_anonimi; Type: ROW SECURITY; Schema: riservato; Owner: -
--

ALTER TABLE riservato.invii_anonimi ENABLE ROW LEVEL SECURITY;

--
-- Name: segreti; Type: ROW SECURITY; Schema: riservato; Owner: -
--

ALTER TABLE riservato.segreti ENABLE ROW LEVEL SECURITY;

--
-- Name: SCHEMA public; Type: ACL; Schema: -; Owner: -
--

GRANT USAGE ON SCHEMA public TO anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO service_role;


--
-- Name: FUNCTION admin_andamento_agenzie(p_giorni integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_andamento_agenzie(p_giorni integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_andamento_agenzie(p_giorni integer) TO service_role;
GRANT ALL ON FUNCTION public.admin_andamento_agenzie(p_giorni integer) TO authenticated;


--
-- Name: FUNCTION admin_approva_agenzia(p_utente uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_approva_agenzia(p_utente uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_approva_agenzia(p_utente uuid) TO service_role;
GRANT ALL ON FUNCTION public.admin_approva_agenzia(p_utente uuid) TO authenticated;


--
-- Name: TABLE errori_client; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.errori_client TO service_role;


--
-- Name: FUNCTION admin_errori_client(p_limite integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_errori_client(p_limite integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_errori_client(p_limite integer) TO service_role;
GRANT ALL ON FUNCTION public.admin_errori_client(p_limite integer) TO authenticated;


--
-- Name: FUNCTION admin_richieste_agenzia(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_richieste_agenzia() FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_richieste_agenzia() TO service_role;
GRANT ALL ON FUNCTION public.admin_richieste_agenzia() TO authenticated;


--
-- Name: FUNCTION admin_statistiche_sito(p_giorni integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_statistiche_sito(p_giorni integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_statistiche_sito(p_giorni integer) TO service_role;
GRANT ALL ON FUNCTION public.admin_statistiche_sito(p_giorni integer) TO authenticated;


--
-- Name: FUNCTION agenzia_ha_manifesti_pubblicati(p_agenzia uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.agenzia_ha_manifesti_pubblicati(p_agenzia uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.agenzia_ha_manifesti_pubblicati(p_agenzia uuid) TO service_role;
GRANT ALL ON FUNCTION public.agenzia_ha_manifesti_pubblicati(p_agenzia uuid) TO anon;
GRANT ALL ON FUNCTION public.agenzia_ha_manifesti_pubblicati(p_agenzia uuid) TO authenticated;


--
-- Name: FUNCTION agenzia_link_famiglia(p_manifesto uuid, p_nuovo boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.agenzia_link_famiglia(p_manifesto uuid, p_nuovo boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.agenzia_link_famiglia(p_manifesto uuid, p_nuovo boolean) TO service_role;
GRANT ALL ON FUNCTION public.agenzia_link_famiglia(p_manifesto uuid, p_nuovo boolean) TO authenticated;


--
-- Name: FUNCTION agenzia_mio_andamento(p_giorni integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.agenzia_mio_andamento(p_giorni integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.agenzia_mio_andamento(p_giorni integer) TO service_role;
GRANT ALL ON FUNCTION public.agenzia_mio_andamento(p_giorni integer) TO authenticated;


--
-- Name: FUNCTION agenzia_modera_pensiero(p_pensiero uuid, p_azione text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.agenzia_modera_pensiero(p_pensiero uuid, p_azione text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.agenzia_modera_pensiero(p_pensiero uuid, p_azione text) TO service_role;
GRANT ALL ON FUNCTION public.agenzia_modera_pensiero(p_pensiero uuid, p_azione text) TO authenticated;


--
-- Name: FUNCTION agenzia_pensieri(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.agenzia_pensieri() FROM PUBLIC;
GRANT ALL ON FUNCTION public.agenzia_pensieri() TO service_role;
GRANT ALL ON FUNCTION public.agenzia_pensieri() TO authenticated;


--
-- Name: FUNCTION archivia_manifesti_scaduti(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.archivia_manifesti_scaduti() FROM PUBLIC;
GRANT ALL ON FUNCTION public.archivia_manifesti_scaduti() TO service_role;


--
-- Name: FUNCTION assistente_conta(p_max integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.assistente_conta(p_max integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.assistente_conta(p_max integer) TO service_role;


--
-- Name: FUNCTION blocca_cambio_ruolo(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.blocca_cambio_ruolo() FROM PUBLIC;
GRANT ALL ON FUNCTION public.blocca_cambio_ruolo() TO service_role;


--
-- Name: FUNCTION cartella_agenzia_mia(p_nome text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cartella_agenzia_mia(p_nome text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cartella_agenzia_mia(p_nome text) TO service_role;
GRANT ALL ON FUNCTION public.cartella_agenzia_mia(p_nome text) TO authenticated;


--
-- Name: FUNCTION cerca_codice_nucleo(p_codice text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cerca_codice_nucleo(p_codice text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cerca_codice_nucleo(p_codice text) TO service_role;
GRANT ALL ON FUNCTION public.cerca_codice_nucleo(p_codice text) TO authenticated;


--
-- Name: FUNCTION check_contenuto_offensivo(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.check_contenuto_offensivo() FROM PUBLIC;
GRANT ALL ON FUNCTION public.check_contenuto_offensivo() TO service_role;


--
-- Name: FUNCTION deponi_omaggio(p_manifesto text, p_tipo text, p_dispositivo text, p_nome text, p_trappola text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.deponi_omaggio(p_manifesto text, p_tipo text, p_dispositivo text, p_nome text, p_trappola text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.deponi_omaggio(p_manifesto text, p_tipo text, p_dispositivo text, p_nome text, p_trappola text) TO service_role;
GRANT ALL ON FUNCTION public.deponi_omaggio(p_manifesto text, p_tipo text, p_dispositivo text, p_nome text, p_trappola text) TO anon;
GRANT ALL ON FUNCTION public.deponi_omaggio(p_manifesto text, p_tipo text, p_dispositivo text, p_nome text, p_trappola text) TO authenticated;


--
-- Name: FUNCTION e_agenzia_approvata(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.e_agenzia_approvata() FROM PUBLIC;
GRANT ALL ON FUNCTION public.e_agenzia_approvata() TO service_role;
GRANT ALL ON FUNCTION public.e_agenzia_approvata() TO authenticated;


--
-- Name: FUNCTION famiglia_modera(p_token text, p_pensiero uuid, p_azione text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.famiglia_modera(p_token text, p_pensiero uuid, p_azione text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.famiglia_modera(p_token text, p_pensiero uuid, p_azione text) TO service_role;
GRANT ALL ON FUNCTION public.famiglia_modera(p_token text, p_pensiero uuid, p_azione text) TO anon;
GRANT ALL ON FUNCTION public.famiglia_modera(p_token text, p_pensiero uuid, p_azione text) TO authenticated;


--
-- Name: FUNCTION famiglia_pensieri(p_token text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.famiglia_pensieri(p_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.famiglia_pensieri(p_token text) TO service_role;
GRANT ALL ON FUNCTION public.famiglia_pensieri(p_token text) TO anon;
GRANT ALL ON FUNCTION public.famiglia_pensieri(p_token text) TO authenticated;


--
-- Name: FUNCTION fn_notifica_nucleo_su_manifesto(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.fn_notifica_nucleo_su_manifesto() FROM PUBLIC;
GRANT ALL ON FUNCTION public.fn_notifica_nucleo_su_manifesto() TO service_role;


--
-- Name: FUNCTION forza_ruolo_privato_su_insert(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.forza_ruolo_privato_su_insert() FROM PUBLIC;
GRANT ALL ON FUNCTION public.forza_ruolo_privato_su_insert() TO service_role;


--
-- Name: FUNCTION gestisce_agenzia(p_agenzia uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.gestisce_agenzia(p_agenzia uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.gestisce_agenzia(p_agenzia uuid) TO service_role;
GRANT ALL ON FUNCTION public.gestisce_agenzia(p_agenzia uuid) TO authenticated;


--
-- Name: FUNCTION handle_new_user(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC;
GRANT ALL ON FUNCTION public.handle_new_user() TO service_role;


--
-- Name: FUNCTION handle_updated_at(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.handle_updated_at() FROM PUBLIC;
GRANT ALL ON FUNCTION public.handle_updated_at() TO service_role;


--
-- Name: FUNCTION imposta_prezzo_ordine(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.imposta_prezzo_ordine() FROM PUBLIC;
GRANT ALL ON FUNCTION public.imposta_prezzo_ordine() TO service_role;


--
-- Name: FUNCTION is_admin(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_admin() TO service_role;
GRANT ALL ON FUNCTION public.is_admin() TO authenticated;


--
-- Name: FUNCTION lascia_pensiero(p_manifesto text, p_nome text, p_relazione text, p_testo text, p_trappola text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.lascia_pensiero(p_manifesto text, p_nome text, p_relazione text, p_testo text, p_trappola text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.lascia_pensiero(p_manifesto text, p_nome text, p_relazione text, p_testo text, p_trappola text) TO service_role;
GRANT ALL ON FUNCTION public.lascia_pensiero(p_manifesto text, p_nome text, p_relazione text, p_testo text, p_trappola text) TO anon;
GRANT ALL ON FUNCTION public.lascia_pensiero(p_manifesto text, p_nome text, p_relazione text, p_testo text, p_trappola text) TO authenticated;


--
-- Name: FUNCTION limita_ordini_fiori(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.limita_ordini_fiori() FROM PUBLIC;
GRANT ALL ON FUNCTION public.limita_ordini_fiori() TO service_role;


--
-- Name: FUNCTION manifesti_controllo_pubblicazione(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.manifesti_controllo_pubblicazione() FROM PUBLIC;
GRANT ALL ON FUNCTION public.manifesti_controllo_pubblicazione() TO service_role;


--
-- Name: FUNCTION omaggi_conteggi(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.omaggi_conteggi() FROM PUBLIC;
GRANT ALL ON FUNCTION public.omaggi_conteggi() TO service_role;
GRANT ALL ON FUNCTION public.omaggi_conteggi() TO anon;
GRANT ALL ON FUNCTION public.omaggi_conteggi() TO authenticated;


--
-- Name: FUNCTION ottieni_mio_codice_nucleo(p_nome text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ottieni_mio_codice_nucleo(p_nome text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ottieni_mio_codice_nucleo(p_nome text) TO service_role;
GRANT ALL ON FUNCTION public.ottieni_mio_codice_nucleo(p_nome text) TO authenticated;


--
-- Name: FUNCTION pensieri_forza_approvazione(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pensieri_forza_approvazione() FROM PUBLIC;
GRANT ALL ON FUNCTION public.pensieri_forza_approvazione() TO service_role;


--
-- Name: FUNCTION pensieri_pubblici(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pensieri_pubblici() FROM PUBLIC;
GRANT ALL ON FUNCTION public.pensieri_pubblici() TO service_role;
GRANT ALL ON FUNCTION public.pensieri_pubblici() TO anon;
GRANT ALL ON FUNCTION public.pensieri_pubblici() TO authenticated;


--
-- Name: FUNCTION pulizia_dati_30_giorni(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pulizia_dati_30_giorni() FROM PUBLIC;
GRANT ALL ON FUNCTION public.pulizia_dati_30_giorni() TO service_role;


--
-- Name: FUNCTION puo_moderare_manifesto(p_manifesto uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.puo_moderare_manifesto(p_manifesto uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.puo_moderare_manifesto(p_manifesto uuid) TO service_role;
GRANT ALL ON FUNCTION public.puo_moderare_manifesto(p_manifesto uuid) TO authenticated;


--
-- Name: FUNCTION registra_errore_client(p_messaggio text, p_pagina text, p_origine text, p_dettaglio text, p_browser text, p_versione text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.registra_errore_client(p_messaggio text, p_pagina text, p_origine text, p_dettaglio text, p_browser text, p_versione text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.registra_errore_client(p_messaggio text, p_pagina text, p_origine text, p_dettaglio text, p_browser text, p_versione text) TO service_role;
GRANT ALL ON FUNCTION public.registra_errore_client(p_messaggio text, p_pagina text, p_origine text, p_dettaglio text, p_browser text, p_versione text) TO anon;
GRANT ALL ON FUNCTION public.registra_errore_client(p_messaggio text, p_pagina text, p_origine text, p_dettaglio text, p_browser text, p_versione text) TO authenticated;


--
-- Name: FUNCTION registra_interazione(p_evento text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.registra_interazione(p_evento text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.registra_interazione(p_evento text) TO service_role;
GRANT ALL ON FUNCTION public.registra_interazione(p_evento text) TO anon;
GRANT ALL ON FUNCTION public.registra_interazione(p_evento text) TO authenticated;


--
-- Name: FUNCTION rls_auto_enable(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC;
GRANT ALL ON FUNCTION public.rls_auto_enable() TO service_role;


--
-- Name: FUNCTION data_da_testo(p_testo text); Type: ACL; Schema: riservato; Owner: -
--

REVOKE ALL ON FUNCTION riservato.data_da_testo(p_testo text) FROM PUBLIC;


--
-- Name: FUNCTION hash_mittente(); Type: ACL; Schema: riservato; Owner: -
--

REVOKE ALL ON FUNCTION riservato.hash_mittente() FROM PUBLIC;


--
-- Name: FUNCTION registra_invio(p_hash text, p_azione text, p_manifesto text); Type: ACL; Schema: riservato; Owner: -
--

REVOKE ALL ON FUNCTION riservato.registra_invio(p_hash text, p_azione text, p_manifesto text) FROM PUBLIC;


--
-- Name: FUNCTION testo_ammesso(p_testo text); Type: ACL; Schema: riservato; Owner: -
--

REVOKE ALL ON FUNCTION riservato.testo_ammesso(p_testo text) FROM PUBLIC;


--
-- Name: TABLE agenzie; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.agenzie TO service_role;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.agenzie TO authenticated;


--
-- Name: COLUMN agenzie.id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(id) ON TABLE public.agenzie TO anon;


--
-- Name: COLUMN agenzie.nome; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(nome) ON TABLE public.agenzie TO anon;


--
-- Name: COLUMN agenzie.indirizzo; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(indirizzo) ON TABLE public.agenzie TO anon;


--
-- Name: COLUMN agenzie.telefono; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(telefono) ON TABLE public.agenzie TO anon;


--
-- Name: COLUMN agenzie.email; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(email) ON TABLE public.agenzie TO anon;


--
-- Name: TABLE assistente_uso; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.assistente_uso TO service_role;


--
-- Name: TABLE codici_nucleo; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.codici_nucleo TO service_role;


--
-- Name: SEQUENCE errori_client_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.errori_client_id_seq TO service_role;


--
-- Name: TABLE famiglia_accessi; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.famiglia_accessi TO service_role;


--
-- Name: TABLE manifesti; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.manifesti TO service_role;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.manifesti TO authenticated;


--
-- Name: COLUMN manifesti.id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(id) ON TABLE public.manifesti TO anon;


--
-- Name: COLUMN manifesti.agenzia_id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(agenzia_id) ON TABLE public.manifesti TO anon;


--
-- Name: COLUMN manifesti.nome_defunto; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(nome_defunto) ON TABLE public.manifesti TO anon;


--
-- Name: COLUMN manifesti.anni; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(anni) ON TABLE public.manifesti TO anon;


--
-- Name: COLUMN manifesti.data_nascita; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(data_nascita) ON TABLE public.manifesti TO anon;


--
-- Name: COLUMN manifesti.data_morte; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(data_morte) ON TABLE public.manifesti TO anon;


--
-- Name: COLUMN manifesti.comune; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(comune) ON TABLE public.manifesti TO anon;


--
-- Name: COLUMN manifesti.rito; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(rito) ON TABLE public.manifesti TO anon;


--
-- Name: COLUMN manifesti.camera_ardente_luogo; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(camera_ardente_luogo) ON TABLE public.manifesti TO anon;


--
-- Name: COLUMN manifesti.camera_ardente_indirizzo; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(camera_ardente_indirizzo) ON TABLE public.manifesti TO anon;


--
-- Name: COLUMN manifesti.camera_ardente_orari; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(camera_ardente_orari) ON TABLE public.manifesti TO anon;


--
-- Name: COLUMN manifesti.camera_ardente_indicazioni; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(camera_ardente_indicazioni) ON TABLE public.manifesti TO anon;


--
-- Name: COLUMN manifesti.funerale_giorno; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(funerale_giorno) ON TABLE public.manifesti TO anon;


--
-- Name: COLUMN manifesti.funerale_ora; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(funerale_ora) ON TABLE public.manifesti TO anon;


--
-- Name: COLUMN manifesti.funerale_luogo; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(funerale_luogo) ON TABLE public.manifesti TO anon;


--
-- Name: COLUMN manifesti.funerale_indirizzo; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(funerale_indirizzo) ON TABLE public.manifesti TO anon;


--
-- Name: COLUMN manifesti.funerale_dettagli; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(funerale_dettagli) ON TABLE public.manifesti TO anon;


--
-- Name: COLUMN manifesti.commiato_tipo; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(commiato_tipo) ON TABLE public.manifesti TO anon;


--
-- Name: COLUMN manifesti.commiato_luogo; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(commiato_luogo) ON TABLE public.manifesti TO anon;


--
-- Name: COLUMN manifesti.commiato_cimitero; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(commiato_cimitero) ON TABLE public.manifesti TO anon;


--
-- Name: COLUMN manifesti.pubblicato; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(pubblicato) ON TABLE public.manifesti TO anon;


--
-- Name: COLUMN manifesti.pubblicato_il; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(pubblicato_il) ON TABLE public.manifesti TO anon;


--
-- Name: COLUMN manifesti.created_at; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(created_at) ON TABLE public.manifesti TO anon;


--
-- Name: COLUMN manifesti.foto_url; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(foto_url) ON TABLE public.manifesti TO anon;


--
-- Name: COLUMN manifesti.immagine_manifesto_url; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(immagine_manifesto_url) ON TABLE public.manifesti TO anon;


--
-- Name: COLUMN manifesti.funerale_data; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(funerale_data) ON TABLE public.manifesti TO anon;


--
-- Name: TABLE notifiche_nucleo; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.notifiche_nucleo TO service_role;
GRANT SELECT,DELETE ON TABLE public.notifiche_nucleo TO authenticated;


--
-- Name: COLUMN notifiche_nucleo.letta; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(letta) ON TABLE public.notifiche_nucleo TO authenticated;


--
-- Name: TABLE nucleo; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.nucleo TO service_role;
GRANT SELECT,INSERT,DELETE ON TABLE public.nucleo TO authenticated;


--
-- Name: TABLE omaggi_virtuali; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.omaggi_virtuali TO service_role;


--
-- Name: SEQUENCE omaggi_virtuali_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.omaggi_virtuali_id_seq TO service_role;


--
-- Name: TABLE ordini_fiori; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ordini_fiori TO service_role;
GRANT SELECT ON TABLE public.ordini_fiori TO authenticated;


--
-- Name: COLUMN ordini_fiori.fattura_inviata; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(fattura_inviata) ON TABLE public.ordini_fiori TO authenticated;


--
-- Name: TABLE pensieri; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.pensieri TO service_role;


--
-- Name: TABLE pratiche; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.pratiche TO service_role;
GRANT SELECT ON TABLE public.pratiche TO authenticated;


--
-- Name: TABLE prezzi_fiori; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.prezzi_fiori TO service_role;


--
-- Name: TABLE profilo_utenti; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.profilo_utenti TO service_role;
GRANT SELECT ON TABLE public.profilo_utenti TO authenticated;


--
-- Name: TABLE statistiche_giornaliere; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.statistiche_giornaliere TO service_role;


--
-- Name: TABLE tentativi_codice_nucleo; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.tentativi_codice_nucleo TO service_role;


--
-- Name: TABLE volonta; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.volonta TO service_role;
GRANT SELECT,INSERT,UPDATE ON TABLE public.volonta TO authenticated;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO service_role;


--
-- PostgreSQL database dump complete
--



-- ----------------------------------------------------------------------------
-- Fuori da public/riservato: trigger su auth.users, policy di storage, bucket,
-- trigger di evento per l'RLS automatica, job pianificati.
-- ----------------------------------------------------------------------------
SELECT pg_catalog.set_config('search_path', 'public, extensions', false);

drop trigger if exists on_auth_user_created on auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

drop policy if exists "Agenzia aggiorna i propri file" on storage.objects;
create policy "Agenzia aggiorna i propri file" on storage.objects as permissive for update to authenticated using (((bucket_id = ANY (ARRAY['agenzie-loghi'::text, 'agenzie-foto-sede'::text, 'manifesti-foto'::text])) AND (public.cartella_agenzia_mia(name) OR public.is_admin()))) with check (((bucket_id = ANY (ARRAY['agenzie-loghi'::text, 'agenzie-foto-sede'::text, 'manifesti-foto'::text])) AND (public.cartella_agenzia_mia(name) OR public.is_admin())));
drop policy if exists "Agenzia carica nella propria cartella" on storage.objects;
create policy "Agenzia carica nella propria cartella" on storage.objects as permissive for insert to authenticated with check (((bucket_id = ANY (ARRAY['agenzie-loghi'::text, 'agenzie-foto-sede'::text, 'manifesti-foto'::text])) AND (public.cartella_agenzia_mia(name) OR public.is_admin())));
drop policy if exists "Agenzia elimina i propri file" on storage.objects;
create policy "Agenzia elimina i propri file" on storage.objects as permissive for delete to authenticated using (((bucket_id = ANY (ARRAY['agenzie-loghi'::text, 'agenzie-foto-sede'::text, 'manifesti-foto'::text])) AND (public.cartella_agenzia_mia(name) OR public.is_admin())));
drop policy if exists "Agenzia legge i propri file" on storage.objects;
create policy "Agenzia legge i propri file" on storage.objects as permissive for select to authenticated using (((bucket_id = ANY (ARRAY['agenzie-loghi'::text, 'agenzie-foto-sede'::text, 'manifesti-foto'::text])) AND (public.cartella_agenzia_mia(name) OR public.is_admin())));
drop policy if exists "Foto manifesti visibili a tutti" on storage.objects;
create policy "Foto manifesti visibili a tutti" on storage.objects as permissive for select to public using ((bucket_id = 'manifesti-foto'::text));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('agenzie-loghi', 'agenzie-loghi', true, 5242880, '{image/jpeg,image/png,image/webp}'),
  ('agenzie-foto-sede', 'agenzie-foto-sede', true, 5242880, '{image/jpeg,image/png,image/webp}'),
  ('manifesti-foto', 'manifesti-foto', true, 5242880, '{image/jpeg,image/png,image/webp}')
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop event trigger if exists ensure_rls;
create event trigger ensure_rls on ddl_command_end
  when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
  execute function public.rls_auto_enable();

select cron.schedule('vicini-pulizia-30-giorni', '15 3 * * *', 'select public.pulizia_dati_30_giorni()');
select cron.schedule('vicini-archivia-manifesti', '30 2 * * *', 'select public.archivia_manifesti_scaduti()');
