-- ============================================================================
-- BLOCCO 9 — Link alla diretta della cerimonia
-- Idempotente: si può rieseguire senza effetti collaterali.
--
-- manifesti.diretta_url: link facoltativo (YouTube, Facebook, Zoom…) che
-- l'agenzia incolla per chi non può essere presente. Solo https, massimo 500
-- caratteri, nessuno spazio. Il sito mostra solo un pulsante che apre il link:
-- nessun video passa da Vicini.
-- Leggibile da anon come le altre colonne pubbliche del manifesto.
-- ============================================================================

set search_path = public, extensions;

alter table public.manifesti add column if not exists diretta_url text;

alter table public.manifesti drop constraint if exists manifesti_diretta_url_check;
alter table public.manifesti add constraint manifesti_diretta_url_check check (
  diretta_url is null
  or (length(diretta_url) <= 500 and diretta_url ~ '^https://[A-Za-z0-9.-]+\.[A-Za-z]{2,}(:[0-9]{2,5})?(/[^[:space:]<>"]*)?$')
);

grant select (diretta_url) on table public.manifesti to anon;
