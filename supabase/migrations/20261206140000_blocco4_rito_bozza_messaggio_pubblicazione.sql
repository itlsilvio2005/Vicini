-- ============================================================================
-- Blocco 4 — bozze OCR salvabili senza rito + messaggio chiaro alla pubblicazione
-- ----------------------------------------------------------------------------
-- 1. rito facoltativo nelle bozze: l'OCR non legge il rito, e prima una bozza
--    senza rito veniva rifiutata (NOT NULL). Il CHECK manifesti_rito_check resta
--    com'è: con NULL è soddisfatto, con '' no (il form ora invia NULL).
--    Per PUBBLICARE il rito resta obbligatorio (trigger qui sotto).
-- 2. manifesti_controllo_pubblicazione: `v_mancanti || 'comune'` veniva letto
--    come array e dava "malformed array literal". Ora array_append, così
--    l'agenzia vede l'elenco dei campi mancanti.
-- Nessun dato modificato. Idempotente.
-- ============================================================================

alter table public.manifesti alter column rito drop not null;

create or replace function public.manifesti_controllo_pubblicazione()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
declare
  v_mancanti text[] := '{}';
begin
  -- Il salvataggio dal form crea sempre una bozza.
  if tg_op = 'INSERT' and current_user in ('anon', 'authenticated') then
    NEW.pubblicato := false;
    NEW.pubblicato_il := null;
  end if;

  if coalesce(NEW.pubblicato, false) then
    if current_user in ('anon', 'authenticated') then
      if coalesce(btrim(NEW.nome_defunto), '') = '' then v_mancanti := array_append(v_mancanti, 'nome e cognome'); end if;
      if coalesce(btrim(NEW.comune), '') = '' then v_mancanti := array_append(v_mancanti, 'comune'); end if;
      if coalesce(btrim(NEW.rito), '') = '' then v_mancanti := array_append(v_mancanti, 'rito'); end if;
      if coalesce(btrim(NEW.data_morte), '') = '' then v_mancanti := array_append(v_mancanti, 'data di morte'); end if;
      if coalesce(btrim(NEW.funerale_giorno), '') = '' then v_mancanti := array_append(v_mancanti, 'data della cerimonia'); end if;
      if coalesce(btrim(NEW.funerale_ora), '') = '' then v_mancanti := array_append(v_mancanti, 'ora della cerimonia'); end if;
      if coalesce(btrim(NEW.funerale_luogo), '') = '' then v_mancanti := array_append(v_mancanti, 'luogo della cerimonia'); end if;
      if array_length(v_mancanti, 1) > 0 then
        raise exception 'Manifesto incompleto: compila e verifica % prima di pubblicarlo.',
          array_to_string(v_mancanti, ', ');
      end if;
    end if;
    if tg_op = 'INSERT' or not coalesce(OLD.pubblicato, false) then
      NEW.pubblicato_il := timezone('utc', now());
    end if;
  end if;

  return NEW;
end;
$function$;
