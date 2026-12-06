-- ============================================================================
-- Blocco 6 — permessi minimi, scadenza manifesti, correzione notifiche Nucleo
-- ----------------------------------------------------------------------------
-- A. Notifiche Nucleo: il trigger set_data_creazione chiamava handle_updated_at,
--    che scrive NEW.updated_at su una tabella che non ha quella colonna. Effetto:
--    pubblicare un manifesto il cui nome corrisponde a una persona in un Elenco
--    Nucleo falliva del tutto. data_creazione ha già il suo default.
--    Via anche la policy che permetteva a ogni utente di crearsi notifiche false.
-- B. Scadenza (6.3): funerale_data (date) e archiviato_il. La data in lettere
--    (funerale_giorno) viene generata dal DB dalla data. Per pubblicare serve la
--    data e il funerale non può essere più vecchio di 30 giorni. Ogni notte il
--    job vicini-archivia-manifesti ritira (non cancella) i manifesti con
--    funerale più vecchio di 30 giorni (data di Roma).
-- C. Permessi minimi (6.1): via ALL da anon/authenticated, grant solo dove il
--    sito li usa; funzioni chiamabili solo se sono RPC del sito o servono alle
--    policy; privilegi di default chiusi per gli oggetti futuri.
-- Idempotente: si può rieseguire.
-- ============================================================================

-- A. Notifiche Nucleo ---------------------------------------------------------
drop trigger if exists set_data_creazione on public.notifiche_nucleo;
drop policy if exists "Sistema crea notifiche" on public.notifiche_nucleo;
alter function public.fn_notifica_nucleo_su_manifesto() set search_path = public;
alter function public.handle_updated_at() set search_path = public;

-- B. Scadenza manifesti ------------------------------------------------------
alter table public.manifesti add column if not exists funerale_data date;
alter table public.manifesti add column if not exists archiviato_il timestamptz;
create index if not exists idx_manifesti_pubblicati_funerale
  on public.manifesti (funerale_data) where pubblicato;

-- Legge una data scritta a mano ("Giovedì 12 febbraio 2026", "12/02/2026").
-- Senza anno restituisce NULL: sui dati vecchi non si indovina.
create or replace function riservato.data_da_testo(p_testo text)
returns date
language plpgsql
immutable
set search_path to ''
as $function$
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
$function$;
revoke all on function riservato.data_da_testo(text) from public;

update public.manifesti
   set funerale_data = riservato.data_da_testo(funerale_giorno)
 where funerale_data is null and funerale_giorno is not null;

create or replace function public.manifesti_controllo_pubblicazione()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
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
$function$;

-- Ritira i manifesti con funerale più vecchio di 30 giorni (data di Roma).
-- Quelli vecchi senza data: 30 giorni dopo la pubblicazione. Nessuna cancellazione.
create or replace function public.archivia_manifesti_scaduti()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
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
$function$;

select cron.schedule('vicini-archivia-manifesti', '30 2 * * *', 'select public.archivia_manifesti_scaduti()');

-- C. Permessi minimi ---------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

-- Tabelle: solo quello che il sito usa.
grant select, insert, update, delete on public.manifesti, public.agenzie to authenticated;
grant select (id, agenzia_id, nome_defunto, anni, data_nascita, data_morte, comune, rito,
  camera_ardente_luogo, camera_ardente_indirizzo, camera_ardente_orari, camera_ardente_indicazioni,
  funerale_giorno, funerale_ora, funerale_luogo, funerale_indirizzo, funerale_dettagli,
  commiato_tipo, commiato_luogo, commiato_cimitero, pubblicato, pubblicato_il, created_at,
  foto_url, immagine_manifesto_url, funerale_data) on public.manifesti to anon;
grant select (id, nome, indirizzo, telefono, email) on public.agenzie to anon;
grant select, insert, delete on public.nucleo to authenticated;
grant select, insert, update on public.volonta to authenticated;
grant select, delete on public.notifiche_nucleo to authenticated;
grant update (letta) on public.notifiche_nucleo to authenticated;
grant select on public.profilo_utenti to authenticated;
grant select on public.pratiche to authenticated;
grant select on public.ordini_fiori to authenticated;
grant update (fattura_inviata) on public.ordini_fiori to authenticated;

-- Funzioni chiamate dal sito senza login (e da chi ha fatto login).
grant execute on function
  public.agenzia_ha_manifesti_pubblicati(uuid),
  public.deponi_omaggio(text, text, text, text, text),
  public.famiglia_modera(text, uuid, text),
  public.famiglia_pensieri(text),
  public.lascia_pensiero(text, text, text, text, text),
  public.omaggi_conteggi(),
  public.pensieri_pubblici(),
  public.registra_errore_client(text, text, text, text, text, text),
  public.registra_interazione(text)
to anon, authenticated;

-- Funzioni solo per utenti con login (RPC del pannello e funzioni usate dalle policy).
grant execute on function
  public.admin_andamento_agenzie(integer),
  public.admin_approva_agenzia(uuid),
  public.admin_errori_client(integer),
  public.admin_richieste_agenzia(),
  public.admin_statistiche_sito(integer),
  public.agenzia_link_famiglia(uuid, boolean),
  public.agenzia_mio_andamento(integer),
  public.agenzia_modera_pensiero(uuid, text),
  public.agenzia_pensieri(),
  public.cartella_agenzia_mia(text),
  public.cerca_codice_nucleo(text),
  public.e_agenzia_approvata(),
  public.gestisce_agenzia(uuid),
  public.is_admin(),
  public.ottieni_mio_codice_nucleo(text),
  public.puo_moderare_manifesto(uuid)
to authenticated;

-- service_role (funzione assistente, pannello Supabase) resta com'era.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Oggetti futuri creati da postgres in public: nessun permesso automatico.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;
-- PUBLIC può eseguire ogni nuova funzione per default di Postgres: si toglie solo a livello globale
-- (una regola per schema non può togliere ciò che dà la regola globale).
alter default privileges for role postgres revoke execute on functions from public;
