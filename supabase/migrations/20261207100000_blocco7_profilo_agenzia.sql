-- ============================================================================
-- BLOCCO 7 — Profilo agenzia e scheda pubblica
-- Idempotente: si può rieseguire senza effetti collaterali.
--
-- 1. Nuove colonne del profilo (secondo recapito, sito, comune della sede,
--    coordinate verificate, scheda pubblica attiva) con vincoli di formato.
-- 2. Campi protetti: l'agenzia può aggiornare SOLO le colonne del profilo
--    (permessi per colonna) e un trigger blocca id, user_id, created_at,
--    updated_at e immagini che non stanno nella propria cartella di Storage.
--    Lo stato di accreditamento resta in profilo_utenti.ruolo, che il client
--    non può scrivere (nessun permesso UPDATE + trigger blocca_cambio_ruolo).
-- 3. Lettura pubblica: gli anonimi vedono solo le agenzie APPROVATE che hanno
--    attivato la scheda o hanno manifesti pubblicati, e solo le colonne
--    pubbliche (mai user_id né timestamp di sistema).
-- 4. Storage: estensioni ammesse anche nel nome del file (jpg, jpeg, png,
--    webp); tolta la regola che permetteva a chiunque di ELENCARE le foto
--    dei manifesti (comprese quelle delle bozze). I link pubblici delle foto
--    continuano a funzionare perché i bucket sono pubblici.
-- 5. Manifesti archiviati (scelta di Silvio, 6/12/2026): dopo il ritiro
--    notturno (30 giorni dal funerale) il link diretto resta leggibile in sola
--    lettura per 12 mesi dal funerale. Le bozze non sono mai leggibili:
--    archiviato_il lo scrive solo il job; dal client si può solo azzerare
--    (togliere il manifesto anche dal link pubblico).
-- ============================================================================

set search_path = public, extensions;

-- ---------------------------------------------------------------------------
-- 1. Colonne
-- ---------------------------------------------------------------------------
alter table public.agenzie
  add column if not exists telefono_secondario text,
  add column if not exists sito_web text,
  add column if not exists comune text,
  add column if not exists lat double precision,
  add column if not exists lng double precision,
  add column if not exists scheda_pubblica boolean not null default false;

comment on column public.agenzie.telefono is 'Telefono di reperibilità H24 (pubblico).';
comment on column public.agenzie.email is 'Email pubblica di contatto (non è l''email di accesso).';
comment on column public.agenzie.scheda_pubblica is 'Se true la scheda /agenzia/:id è visibile ai cittadini (solo se l''agenzia è approvata).';

-- Vincoli: NOT VALID per non bloccare righe già esistenti; valgono per ogni nuovo inserimento o modifica.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'agenzie_nome_ck') then
    alter table public.agenzie add constraint agenzie_nome_ck
      check (char_length(btrim(nome)) between 2 and 120) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'agenzie_indirizzo_ck') then
    alter table public.agenzie add constraint agenzie_indirizzo_ck
      check (char_length(btrim(indirizzo)) between 5 and 200) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'agenzie_telefoni_ck') then
    alter table public.agenzie add constraint agenzie_telefoni_ck
      check (telefono ~ '^\+?[0-9][0-9 ./-]{5,24}$'
         and (telefono_secondario is null or telefono_secondario ~ '^\+?[0-9][0-9 ./-]{5,24}$')) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'agenzie_email_ck') then
    alter table public.agenzie add constraint agenzie_email_ck
      check (char_length(email) <= 254 and email ~* '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$') not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'agenzie_sito_ck') then
    alter table public.agenzie add constraint agenzie_sito_ck
      check (sito_web is null or (char_length(sito_web) <= 200 and sito_web ~* '^https?://[a-z0-9.-]+\.[a-z]{2,}(:[0-9]+)?(/[^[:space:]]*)?$')) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'agenzie_testi_ck') then
    alter table public.agenzie add constraint agenzie_testi_ck
      check (coalesce(char_length(descrizione), 0) <= 1500
         and coalesce(char_length(orari_apertura), 0) <= 300
         and coalesce(char_length(comune), 0) <= 80) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'agenzie_coordinate_ck') then
    -- Entrambe o nessuna, dentro i confini dell'Italia.
    alter table public.agenzie add constraint agenzie_coordinate_ck
      check ((lat is null and lng is null)
          or (lat is not null and lng is not null
              and lat between 35.4 and 47.2 and lng between 6.6 and 18.6)) not valid;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Campi protetti
-- ---------------------------------------------------------------------------
create or replace function public.agenzie_protezione() returns trigger
  language plpgsql
  set search_path to 'public'
as $$
declare
  v_loghi text := '/storage/v1/object/public/agenzie-loghi/' || new.id::text || '/';
  v_sede  text := '/storage/v1/object/public/agenzie-foto-sede/' || new.id::text || '/';
begin
  -- Service role, job pianificati (nessun utente) e admin non sono limitati.
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.created_at := timezone('utc', now());
    new.updated_at := timezone('utc', now());
  else
    if new.id is distinct from old.id
       or new.user_id is distinct from old.user_id
       or new.created_at is distinct from old.created_at then
      raise exception 'Campo protetto: id, titolare e data di creazione non sono modificabili.'
        using errcode = '42501';
    end if;
  end if;

  -- Immagini: solo file della propria cartella nei bucket dell'agenzia.
  if new.logo_url is not null
     and (tg_op = 'INSERT' or new.logo_url is distinct from old.logo_url)
     and (left(new.logo_url, 8) <> 'https://' or position(v_loghi in new.logo_url) = 0
          or new.logo_url like '%..%' or new.logo_url ~ '[[:space:]]') then
    raise exception 'Il logo deve essere caricato dalla pagina Profilo.' using errcode = '22023';
  end if;
  if new.foto_sede_url is not null
     and (tg_op = 'INSERT' or new.foto_sede_url is distinct from old.foto_sede_url)
     and (left(new.foto_sede_url, 8) <> 'https://' or position(v_sede in new.foto_sede_url) = 0
          or new.foto_sede_url like '%..%' or new.foto_sede_url ~ '[[:space:]]') then
    raise exception 'La foto della sede deve essere caricata dalla pagina Profilo.' using errcode = '22023';
  end if;
  return new;
end;
$$;

revoke all on function public.agenzie_protezione() from public, anon, authenticated;

drop trigger if exists trg_agenzie_protezione on public.agenzie;
create trigger trg_agenzie_protezione
  before insert or update on public.agenzie
  for each row execute function public.agenzie_protezione();

-- Permessi per colonna: il client non può nemmeno nominare id, created_at, updated_at
-- (né user_id in modifica). Il SELECT dell'utente autenticato resta com'era.
revoke insert, update on public.agenzie from authenticated;
grant insert (user_id, nome, indirizzo, descrizione, telefono, telefono_secondario, email, sito_web,
              comune, lat, lng, logo_url, foto_sede_url, orari_apertura, servizi_offerti,
              aree_coperte, scheda_pubblica)
  on public.agenzie to authenticated;
grant update (nome, indirizzo, descrizione, telefono, telefono_secondario, email, sito_web,
              comune, lat, lng, logo_url, foto_sede_url, orari_apertura, servizi_offerti,
              aree_coperte, scheda_pubblica)
  on public.agenzie to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Lettura pubblica
-- ---------------------------------------------------------------------------
-- Regola unica per "archiviato ma ancora leggibile dal link" (12 mesi dal funerale;
-- senza data del funerale si conta dal ritiro meno 30 giorni). Non è eseguibile
-- dai client: viene usata solo dentro funzioni SECURITY DEFINER.
create or replace function public.manifesto_archiviato_leggibile(p_pubblicato boolean, p_archiviato_il timestamptz, p_funerale_data date)
  returns boolean
  language sql stable
  set search_path to 'public'
as $$
  select not coalesce(p_pubblicato, false)
     and p_archiviato_il is not null
     and coalesce(p_funerale_data, (p_archiviato_il at time zone 'Europe/Rome')::date - 30)
         >= ((now() at time zone 'Europe/Rome')::date - interval '12 months')::date;
$$;
revoke all on function public.manifesto_archiviato_leggibile(boolean, timestamptz, date) from public, anon, authenticated;
grant execute on function public.manifesto_archiviato_leggibile(boolean, timestamptz, date) to service_role;

create or replace function public.agenzia_visibile(p_agenzia uuid) returns boolean
  language sql stable security definer
  set search_path to 'public'
as $$
  select exists (
    select 1
      from public.agenzie a
      join public.profilo_utenti p on p.id = a.user_id and p.ruolo = 'agenzia'
     where a.id = p_agenzia
       and (a.scheda_pubblica
            or exists (select 1 from public.manifesti m
                        where m.agenzia_id = a.id
                          and (m.pubblicato or public.manifesto_archiviato_leggibile(m.pubblicato, m.archiviato_il, m.funerale_data))))
  );
$$;

revoke all on function public.agenzia_visibile(uuid) from public;
grant execute on function public.agenzia_visibile(uuid) to anon, authenticated, service_role;

drop policy if exists "Chiunque vede le agenzie con manifesti pubblicati" on public.agenzie;
drop policy if exists "Chiunque vede le agenzie approvate" on public.agenzie;
create policy "Chiunque vede le agenzie approvate" on public.agenzie
  for select to anon, authenticated using (public.agenzia_visibile(id));

-- La vecchia funzione non serve più nelle regole: niente più esecuzione da client.
revoke execute on function public.agenzia_ha_manifesti_pubblicati(uuid) from anon, authenticated;

-- Colonne pubbliche per gli anonimi (mai user_id, created_at, updated_at).
grant select (id, nome, indirizzo, telefono, email, descrizione, logo_url, foto_sede_url,
              orari_apertura, servizi_offerti, aree_coperte, telefono_secondario, sito_web,
              comune, lat, lng, scheda_pubblica)
  on public.agenzie to anon;

-- ---------------------------------------------------------------------------
-- 4. Storage
-- ---------------------------------------------------------------------------
drop policy if exists "Foto manifesti visibili a tutti" on storage.objects;

drop policy if exists "Agenzia carica nella propria cartella" on storage.objects;
create policy "Agenzia carica nella propria cartella" on storage.objects
  as permissive for insert to authenticated
  with check (bucket_id = any (array['agenzie-loghi', 'agenzie-foto-sede', 'manifesti-foto'])
              and lower(storage.extension(name)) = any (array['jpg', 'jpeg', 'png', 'webp'])
              and (public.cartella_agenzia_mia(name) or public.is_admin()));

drop policy if exists "Agenzia aggiorna i propri file" on storage.objects;
create policy "Agenzia aggiorna i propri file" on storage.objects
  as permissive for update to authenticated
  using (bucket_id = any (array['agenzie-loghi', 'agenzie-foto-sede', 'manifesti-foto'])
         and (public.cartella_agenzia_mia(name) or public.is_admin()))
  with check (bucket_id = any (array['agenzie-loghi', 'agenzie-foto-sede', 'manifesti-foto'])
              and lower(storage.extension(name)) = any (array['jpg', 'jpeg', 'png', 'webp'])
              and (public.cartella_agenzia_mia(name) or public.is_admin()));

-- Limiti dei bucket (già attivi dal blocco 5): li si riafferma qui.
update storage.buckets
   set public = true,
       file_size_limit = 5242880,
       allowed_mime_types = '{image/jpeg,image/png,image/webp}'
 where id in ('agenzie-loghi', 'agenzie-foto-sede', 'manifesti-foto');

-- ---------------------------------------------------------------------------
-- 5. Manifesti archiviati leggibili dal link per 12 mesi
-- ---------------------------------------------------------------------------
-- Espressione scritta per intero (nessuna funzione) perché la regola è valutata
-- con i permessi di anon: deve restare identica a manifesto_archiviato_leggibile().
drop policy if exists "Chiunque vede i manifesti archiviati per 12 mesi" on public.manifesti;
create policy "Chiunque vede i manifesti archiviati per 12 mesi" on public.manifesti
  for select to anon, authenticated
  using (pubblicato = false
         and archiviato_il is not null
         and coalesce(funerale_data, (archiviato_il at time zone 'Europe/Rome')::date - 30)
             >= ((now() at time zone 'Europe/Rome')::date - interval '12 months')::date);

grant select (archiviato_il) on public.manifesti to anon;

-- archiviato_il: lo imposta solo il job (nessun utente). Dal client si può solo
-- azzerarlo (togliere un archiviato anche dal link) o lo azzera la ripubblicazione.
create or replace function public.manifesti_protezione_archivio() returns trigger
  language plpgsql
  set search_path to 'public'
as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.archiviato_il := null;
  elsif new.archiviato_il is not null and new.archiviato_il is distinct from old.archiviato_il then
    new.archiviato_il := old.archiviato_il;
  end if;
  return new;
end;
$$;
revoke all on function public.manifesti_protezione_archivio() from public, anon, authenticated;

drop trigger if exists trg_manifesti_protezione_archivio on public.manifesti;
create trigger trg_manifesti_protezione_archivio
  before insert or update on public.manifesti
  for each row execute function public.manifesti_protezione_archivio();
