-- =============================================================================
-- Blocco 1 · P0.1 — Bacheca pubblica leggibile senza login.
--
-- Prima: src/lib/manifesti.ts legge manifesti con agenzie!inner(...), ma
-- `agenzie` aveva solo la policy SELECT del proprietario: per anonimi e utenti
-- non proprietari l'inner join scartava tutto → 0 manifesti, e i link
-- condivisi su WhatsApp rimandavano alla bacheca vuota.
--
-- Dopo:
--   • manifesti: chiunque legge solo le righe con pubblicato = true (policy già
--     esistente) e, da anonimo, solo le colonne pubbliche elencate qui sotto.
--   • agenzie: chiunque legge le agenzie che hanno almeno un manifesto
--     pubblicato; da anonimo solo id, nome, indirizzo, telefono, email.
-- =============================================================================

create or replace function public.agenzia_ha_manifesti_pubblicati(p_agenzia uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.manifesti
     where agenzia_id = p_agenzia and pubblicato = true
  );
$$;

revoke all on function public.agenzia_ha_manifesti_pubblicati(uuid) from public;
grant execute on function public.agenzia_ha_manifesti_pubblicati(uuid) to anon, authenticated;

-- La policy pubblica sui manifesti c'è già ("Chiunque può vedere i manifesti
-- pubblicati", using pubblicato = true). La ricreo identica per renderla
-- versionata nel repo.
drop policy if exists "Chiunque può vedere i manifesti pubblicati" on public.manifesti;
create policy "Chiunque può vedere i manifesti pubblicati"
  on public.manifesti for select to anon, authenticated
  using (pubblicato = true);

drop policy if exists "Chiunque vede le agenzie con manifesti pubblicati" on public.agenzie;
create policy "Chiunque vede le agenzie con manifesti pubblicati"
  on public.agenzie for select to anon, authenticated
  using (public.agenzia_ha_manifesti_pubblicati(id));

-- Colonne leggibili dagli anonimi. Escluse: manifesti.updated_at; per agenzie
-- user_id, descrizione, loghi/foto, orari, servizi, aree e timestamp.
revoke select on public.manifesti from anon;
grant select (
  id, agenzia_id, nome_defunto, anni, data_nascita, data_morte, comune, rito,
  camera_ardente_luogo, camera_ardente_indirizzo, camera_ardente_orari, camera_ardente_indicazioni,
  funerale_giorno, funerale_ora, funerale_luogo, funerale_indirizzo, funerale_dettagli,
  commiato_tipo, commiato_luogo, commiato_cimitero,
  pubblicato, pubblicato_il, created_at, foto_url, immagine_manifesto_url
) on public.manifesti to anon;

revoke select on public.agenzie from anon;
grant select (id, nome, indirizzo, telefono, email) on public.agenzie to anon;
