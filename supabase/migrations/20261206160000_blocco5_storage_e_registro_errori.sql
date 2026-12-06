-- ============================================================================
-- BLOCCO 5 — Storage delle agenzie e registro errori del sito
-- ============================================================================
-- 1. Storage: ogni agenzia approvata scrive solo nella cartella col proprio id
--    (<agenzia_id>/...) nei bucket agenzie-loghi, agenzie-foto-sede e
--    manifesti-foto. Prima l'upload di logo e foto sede non poteva funzionare
--    (il codice caricava alla radice, le policy volevano la cartella private/).
--    I bucket restano pubblici in lettura (URL pubblici sui manifesti).
-- 2. Registro errori: tabella errori_client scritta solo dalla RPC
--    registra_errore_client (limite per mittente, nessun dato personale),
--    letta dall'admin con admin_errori_client. Righe cancellate dopo 30 giorni.
-- Si può rieseguire.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. STORAGE
-- ---------------------------------------------------------------------------

-- Vera se la prima cartella del percorso è un'agenzia gestita dall'utente.
create or replace function public.cartella_agenzia_mia(p_nome text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_cartella text := (storage.foldername(p_nome))[1];
begin
  if v_cartella is null or v_cartella !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return public.gestisce_agenzia(v_cartella::uuid);
end;
$$;
revoke all on function public.cartella_agenzia_mia(text) from public, anon;
grant execute on function public.cartella_agenzia_mia(text) to authenticated;

-- Via le policy generate dal wizard (cartelle private/ e public/, mai usate dal codice).
drop policy if exists "Give anon users access to JPG images in folder 19emqu7_0" on storage.objects;
drop policy if exists "Give anon users access to JPG images in folder budpjq_0" on storage.objects;
drop policy if exists "Give users access to own folder 19emqu7_0" on storage.objects;
drop policy if exists "Give users access to own folder 19emqu7_1" on storage.objects;
drop policy if exists "Give users access to own folder budpjq_0" on storage.objects;
drop policy if exists "Give users access to own folder budpjq_1" on storage.objects;
drop policy if exists "Give users authenticated access to folder 19emqu7_0" on storage.objects;
drop policy if exists "Give users authenticated access to folder budpjq_0" on storage.objects;
-- Sostituita da una policy per cartella (prima: qualsiasi agenzia, qualsiasi percorso).
drop policy if exists "Agenzie e Admin caricano foto manifesti" on storage.objects;

drop policy if exists "Agenzia legge i propri file" on storage.objects;
drop policy if exists "Agenzia carica nella propria cartella" on storage.objects;
drop policy if exists "Agenzia aggiorna i propri file" on storage.objects;
drop policy if exists "Agenzia elimina i propri file" on storage.objects;

create policy "Agenzia legge i propri file" on storage.objects
  for select to authenticated
  using (bucket_id in ('agenzie-loghi', 'agenzie-foto-sede', 'manifesti-foto')
         and (public.cartella_agenzia_mia(name) or public.is_admin()));

create policy "Agenzia carica nella propria cartella" on storage.objects
  for insert to authenticated
  with check (bucket_id in ('agenzie-loghi', 'agenzie-foto-sede', 'manifesti-foto')
              and (public.cartella_agenzia_mia(name) or public.is_admin()));

create policy "Agenzia aggiorna i propri file" on storage.objects
  for update to authenticated
  using (bucket_id in ('agenzie-loghi', 'agenzie-foto-sede', 'manifesti-foto')
         and (public.cartella_agenzia_mia(name) or public.is_admin()))
  with check (bucket_id in ('agenzie-loghi', 'agenzie-foto-sede', 'manifesti-foto')
              and (public.cartella_agenzia_mia(name) or public.is_admin()));

create policy "Agenzia elimina i propri file" on storage.objects
  for delete to authenticated
  using (bucket_id in ('agenzie-loghi', 'agenzie-foto-sede', 'manifesti-foto')
         and (public.cartella_agenzia_mia(name) or public.is_admin()));

-- Limiti dei bucket: solo immagini, massimo 5 MB.
update storage.buckets
   set file_size_limit = 5242880,
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
 where id in ('agenzie-loghi', 'agenzie-foto-sede', 'manifesti-foto');

-- ---------------------------------------------------------------------------
-- 2. REGISTRO ERRORI DEL SITO
-- ---------------------------------------------------------------------------

-- Il registro anti-abuso del blocco 2 conta anche gli errori inviati.
alter table riservato.invii_anonimi drop constraint if exists invii_anonimi_azione_check;
alter table riservato.invii_anonimi
  add constraint invii_anonimi_azione_check check (azione in ('pensiero', 'omaggio', 'errore'));

create table if not exists public.errori_client (
  id bigint generated always as identity primary key,
  creato_il timestamptz not null default now(),
  messaggio text not null,
  pagina text,
  origine text,
  dettaglio text,
  browser text,
  versione text
);
alter table public.errori_client enable row level security;
-- Nessuna policy: si scrive e si legge solo dalle funzioni qui sotto.
revoke all on public.errori_client from anon, authenticated;
create index if not exists errori_client_creato_il on public.errori_client (creato_il desc);

create or replace function public.registra_errore_client(
  p_messaggio text,
  p_pagina text default null,
  p_origine text default null,
  p_dettaglio text default null,
  p_browser text default null,
  p_versione text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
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
revoke all on function public.registra_errore_client(text, text, text, text, text, text) from public;
grant execute on function public.registra_errore_client(text, text, text, text, text, text) to anon, authenticated;

create or replace function public.admin_errori_client(p_limite int default 100)
returns setof public.errori_client
language plpgsql
stable
security definer
set search_path = public
as $$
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
revoke all on function public.admin_errori_client(int) from public, anon;
grant execute on function public.admin_errori_client(int) to authenticated;
