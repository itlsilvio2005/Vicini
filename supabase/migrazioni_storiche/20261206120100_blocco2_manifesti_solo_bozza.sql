-- =============================================================================
-- Blocco 2 · Workflow OCR sicuro: un manifesto nasce SEMPRE in bozza e si
-- pubblica solo con un'azione separata, e solo se i campi obbligatori sono
-- compilati.
--
-- Prima: manifesti.pubblicato aveva default TRUE e il form agenzia inviava
-- pubblicato = true di default, con orario del funerale "10:00", commiato
-- "Tumulazione", data di oggi/domani precompilati. Un manifesto letto male
-- dall'OCR finiva online con dati inventati.
--
-- Dopo:
--   • default pubblicato = false;
--   • ogni INSERT da client (anon/authenticated, anche admin) viene salvato
--     come bozza, qualunque valore mandi il client;
--   • un manifesto pubblicato deve avere: nome, comune, rito, data di morte,
--     giorno, ora e luogo della cerimonia. Altrimenti il DB rifiuta;
--   • pubblicato_il = momento della pubblicazione effettiva.
-- =============================================================================

alter table public.manifesti alter column pubblicato set default false;

create or replace function public.manifesti_controllo_pubblicazione()
returns trigger
language plpgsql
set search_path = public
as $$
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
      if coalesce(btrim(NEW.nome_defunto), '') = '' then v_mancanti := v_mancanti || 'nome e cognome'; end if;
      if coalesce(btrim(NEW.comune), '') = '' then v_mancanti := v_mancanti || 'comune'; end if;
      if coalesce(btrim(NEW.rito), '') = '' then v_mancanti := v_mancanti || 'rito'; end if;
      if coalesce(btrim(NEW.data_morte), '') = '' then v_mancanti := v_mancanti || 'data di morte'; end if;
      if coalesce(btrim(NEW.funerale_giorno), '') = '' then v_mancanti := v_mancanti || 'data della cerimonia'; end if;
      if coalesce(btrim(NEW.funerale_ora), '') = '' then v_mancanti := v_mancanti || 'ora della cerimonia'; end if;
      if coalesce(btrim(NEW.funerale_luogo), '') = '' then v_mancanti := v_mancanti || 'luogo della cerimonia'; end if;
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
$$;

drop trigger if exists trg_manifesti_controllo_pubblicazione on public.manifesti;
create trigger trg_manifesti_controllo_pubblicazione
  before insert or update on public.manifesti
  for each row execute function public.manifesti_controllo_pubblicazione();
