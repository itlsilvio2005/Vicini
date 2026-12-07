-- ============================================================================
-- BLOCCO 12 — Ringraziamento della famiglia e libro dei pensieri
-- Idempotente: si può rieseguire senza effetti collaterali.
--
-- manifesti.ringraziamento: un testo unico che la famiglia scrive dal suo link
-- privato (/famiglia/:token) e che compare sul manifesto ("La famiglia
-- ringrazia"). Alternativa gratuita all'annuncio di ringraziamento sul giornale.
-- Stesse regole dei pensieri: niente link, email o codice (testo_ammesso),
-- massimo 800 caratteri. Vuoto = tolto.
--
-- famiglia_manifesto(token): i dati che servono alla pagina della famiglia
-- (nome, comune, funerale, ringraziamento attuale) per mostrarli e per il libro
-- dei pensieri da stampare o salvare in PDF.
-- Leggibile da anon come le altre colonne pubbliche del manifesto.
-- ============================================================================

set search_path = public, extensions;

alter table public.manifesti add column if not exists ringraziamento text;
alter table public.manifesti add column if not exists ringraziamento_il timestamptz;

alter table public.manifesti drop constraint if exists manifesti_ringraziamento_check;
alter table public.manifesti add constraint manifesti_ringraziamento_check check (
  ringraziamento is null or char_length(ringraziamento) between 2 and 800
);

grant select (ringraziamento, ringraziamento_il) on table public.manifesti to anon;

create or replace function public.famiglia_ringrazia(p_token text, p_testo text)
  returns text
  language plpgsql security definer
  set search_path to 'public'
as $$
declare
  v_manifesto uuid;
  v_testo     text := nullif(btrim(regexp_replace(coalesce(p_testo, ''), '[\x01-\x09\x0b-\x1f\x7f]', '', 'g')), '');
begin
  select f.manifesto_id into v_manifesto from public.famiglia_accessi f
   where f.token = coalesce(p_token, '');
  if v_manifesto is null then
    raise exception 'Link non valido.' using errcode = 'P0001';
  end if;

  if v_testo is not null then
    -- righe vuote ripetute ridotte a una
    v_testo := regexp_replace(v_testo, '\n{3,}', E'\n\n', 'g');
    if char_length(v_testo) > 800 then
      raise exception 'Il ringraziamento può avere al massimo 800 caratteri.' using errcode = 'P0001', hint = 'troppo_lungo';
    end if;
    if char_length(v_testo) < 2 or not riservato.testo_ammesso(v_testo) then
      raise exception 'Il testo non può contenere link, indirizzi email o codice.' using errcode = 'P0001', hint = 'testo_non_ammesso';
    end if;
  end if;

  update public.manifesti
     set ringraziamento = v_testo,
         ringraziamento_il = case when v_testo is null then null else now() end
   where id = v_manifesto;
  return v_testo;
end;
$$;
revoke all on function public.famiglia_ringrazia(text, text) from public;
grant execute on function public.famiglia_ringrazia(text, text) to anon, authenticated, service_role;

create or replace function public.famiglia_manifesto(p_token text)
  returns table (
    manifesto_id uuid, nome_defunto text, anni integer, comune text,
    data_morte text, funerale_giorno text, funerale_luogo text,
    ringraziamento text, ringraziamento_il timestamptz, agenzia text
  )
  language plpgsql stable security definer
  set search_path to 'public'
as $$
declare
  v_manifesto uuid;
begin
  select f.manifesto_id into v_manifesto from public.famiglia_accessi f
   where f.token = coalesce(p_token, '');
  if v_manifesto is null then
    raise exception 'Link non valido.' using errcode = 'P0001';
  end if;
  return query
  select m.id, m.nome_defunto, m.anni, m.comune, m.data_morte, m.funerale_giorno, m.funerale_luogo,
         m.ringraziamento, m.ringraziamento_il, a.nome::text
    from public.manifesti m left join public.agenzie a on a.id = m.agenzia_id
   where m.id = v_manifesto;
end;
$$;
revoke all on function public.famiglia_manifesto(text) from public;
grant execute on function public.famiglia_manifesto(text) to anon, authenticated, service_role;
