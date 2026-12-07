-- ============================================================================
-- BLOCCO 11 — Statistiche per l'agenzia (aperture, QR, avvisi)
-- Idempotente: si può rieseguire senza effetti collaterali.
--
-- Si contano SOLO numeri aggregati per manifesto e giorno: quante volte è
-- stato aperto e da dove (link, QR del manifesto di carta, notifica). Niente
-- IP, niente persone: per evitare di contare dieci volte chi ricarica la
-- pagina si usa per 30 minuti lo stesso registro anonimo dei pensieri
-- (impronta dell'IP con sale segreto, cancellata dopo 2 ore).
--
-- L'agenzia vede i numeri dei propri manifesti (gestisce_agenzia). Le visite
-- dell'agenzia stessa non si contano.
-- Richiede i blocchi 7 (manifesto_archiviato_leggibile) e 10 (avvisi_iscrizioni).
-- ============================================================================

set search_path = public, extensions;

create table if not exists public.manifesti_visite (
  manifesto_id uuid not null references public.manifesti(id) on delete cascade,
  giorno date not null,
  origine text not null,
  conteggio integer not null default 0,
  primary key (manifesto_id, giorno, origine),
  constraint manifesti_visite_origine_check check (origine in ('link', 'qr', 'avviso'))
);
alter table public.manifesti_visite enable row level security;
revoke all on table public.manifesti_visite from public, anon, authenticated;
grant all on table public.manifesti_visite to service_role;

alter table riservato.invii_anonimi drop constraint if exists invii_anonimi_azione_check;
alter table riservato.invii_anonimi add constraint invii_anonimi_azione_check
  check (azione = any (array['pensiero', 'omaggio', 'errore', 'avvisi', 'visita']));

-- ---------------------------------------------------------------------------
-- Registrazione di una visita (anon e utenti registrati).
-- Restituisce true se contata, false se ignorata (doppione, manifesto non
-- leggibile, visita dell'agenzia stessa, troppe visite dallo stesso IP).
-- Non lancia mai errori per i casi normali: la pagina non deve risentirne.
-- ---------------------------------------------------------------------------
create or replace function public.registra_visita_manifesto(p_manifesto uuid, p_origine text default 'link')
  returns boolean
  language plpgsql security definer
  set search_path to 'public'
as $$
declare
  v_m       record;
  v_hash    text;
  v_origine text := case when p_origine in ('qr', 'avviso') then p_origine else 'link' end;
begin
  if p_manifesto is null then
    return false;
  end if;

  select m.id, m.agenzia_id, m.pubblicato, m.archiviato_il, m.funerale_data into v_m
    from public.manifesti m where m.id = p_manifesto;
  if not found then
    return false;
  end if;
  if not (coalesce(v_m.pubblicato, false)
          or public.manifesto_archiviato_leggibile(v_m.pubblicato, v_m.archiviato_il, v_m.funerale_data)) then
    return false;
  end if;
  if auth.uid() is not null and public.gestisce_agenzia(v_m.agenzia_id) then
    return false;
  end if;

  v_hash := riservato.hash_mittente();
  if v_hash is null then
    return false;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_hash || ':visita', 0));

  -- stesso IP e stesso manifesto negli ultimi 30 minuti: già contato
  if exists (select 1 from riservato.invii_anonimi i
              where i.ip_hash = v_hash and i.azione = 'visita' and i.manifesto_id = p_manifesto::text
                and i.creato_il > now() - interval '30 minutes') then
    return false;
  end if;
  -- più di 60 manifesti diversi in un'ora dallo stesso IP: non è una persona
  if (select count(*) from riservato.invii_anonimi i
       where i.ip_hash = v_hash and i.azione = 'visita'
         and i.creato_il > now() - interval '1 hour') >= 60 then
    return false;
  end if;

  insert into riservato.invii_anonimi (ip_hash, azione, manifesto_id)
  values (v_hash, 'visita', p_manifesto::text);

  insert into public.manifesti_visite as v (manifesto_id, giorno, origine, conteggio)
  values (p_manifesto, (now() at time zone 'Europe/Rome')::date, v_origine, 1)
  on conflict (manifesto_id, giorno, origine) do update set conteggio = v.conteggio + 1;

  if random() < 0.02 then
    delete from riservato.invii_anonimi where creato_il < now() - interval '2 hours';
  end if;
  return true;
end;
$$;
revoke all on function public.registra_visita_manifesto(uuid, text) from public;
grant execute on function public.registra_visita_manifesto(uuid, text) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Numeri per ogni manifesto dell'agenzia collegata (dall'inizio).
-- ---------------------------------------------------------------------------
create or replace function public.agenzia_statistiche_manifesti()
  returns table (manifesto_id uuid, aperture bigint, dal_qr bigint, da_avviso bigint, pensieri bigint, omaggi bigint, avvisati integer)
  language sql stable security definer
  set search_path to 'public'
as $$
  select m.id,
         coalesce((select sum(v.conteggio) from public.manifesti_visite v where v.manifesto_id = m.id), 0)::bigint,
         coalesce((select sum(v.conteggio) from public.manifesti_visite v where v.manifesto_id = m.id and v.origine = 'qr'), 0)::bigint,
         coalesce((select sum(v.conteggio) from public.manifesti_visite v where v.manifesto_id = m.id and v.origine = 'avviso'), 0)::bigint,
         (select count(*) from public.pensieri p where p.manifesto_id = m.id),
         (select count(*) from public.omaggi_virtuali o where o.manifesto_id = m.id::text),
         (select i.inviati from public.avvisi_invii i where i.manifesto_id = m.id)
    from public.manifesti m
   where public.gestisce_agenzia(m.agenzia_id);
$$;
revoke all on function public.agenzia_statistiche_manifesti() from public, anon;
grant execute on function public.agenzia_statistiche_manifesti() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Riepilogo del periodo per la scheda "Andamento" (sostituisce i vecchi
-- contatori degli ordini fiori, funzione rimossa).
-- p_giorni = 1 vuol dire "oggi" (ora di Roma).
-- ---------------------------------------------------------------------------
create or replace function public.agenzia_andamento(p_giorni integer default 30)
  returns table (
    nome text, iscritta_il timestamptz,
    manifesti_periodo bigint, manifesti_totali bigint, pubblicati_ora bigint,
    aperture_periodo bigint, dal_qr_periodo bigint, da_avviso_periodo bigint,
    pensieri_periodo bigint, omaggi_periodo bigint,
    iscritti_avvisi bigint, ultimo_manifesto timestamptz
  )
  language plpgsql stable security definer
  set search_path to 'public'
as $$
declare
  v_a       record;
  v_giorni  integer := greatest(1, least(coalesce(p_giorni, 30), 365));
  v_dal_g   date := (now() at time zone 'Europe/Rome')::date - (v_giorni - 1);
  v_dal     timestamptz := (v_dal_g::timestamp at time zone 'Europe/Rome');
  v_comuni  text[];
begin
  select a.id, a.nome, a.created_at, a.comune into v_a
    from public.agenzie a
   where a.user_id = auth.uid() and public.gestisce_agenzia(a.id)
   order by a.created_at
   limit 1;
  if not found then
    raise exception 'Accesso riservato alle agenzie approvate.' using errcode = '42501';
  end if;

  select coalesce(array_agg(distinct c), '{}') into v_comuni
    from (select m.comune as c from public.manifesti m where m.agenzia_id = v_a.id
          union select v_a.comune where v_a.comune is not null) s;

  return query
  select v_a.nome::text, v_a.created_at,
    (select count(*) from public.manifesti m where m.agenzia_id = v_a.id and m.created_at >= v_dal),
    (select count(*) from public.manifesti m where m.agenzia_id = v_a.id),
    (select count(*) from public.manifesti m where m.agenzia_id = v_a.id and m.pubblicato),
    coalesce((select sum(v.conteggio) from public.manifesti_visite v join public.manifesti m on m.id = v.manifesto_id
               where m.agenzia_id = v_a.id and v.giorno >= v_dal_g), 0)::bigint,
    coalesce((select sum(v.conteggio) from public.manifesti_visite v join public.manifesti m on m.id = v.manifesto_id
               where m.agenzia_id = v_a.id and v.giorno >= v_dal_g and v.origine = 'qr'), 0)::bigint,
    coalesce((select sum(v.conteggio) from public.manifesti_visite v join public.manifesti m on m.id = v.manifesto_id
               where m.agenzia_id = v_a.id and v.giorno >= v_dal_g and v.origine = 'avviso'), 0)::bigint,
    (select count(*) from public.pensieri p join public.manifesti m on m.id = p.manifesto_id
      where m.agenzia_id = v_a.id and p.creato_il >= v_dal),
    (select count(*) from public.omaggi_virtuali o join public.manifesti m on m.id::text = o.manifesto_id
      where m.agenzia_id = v_a.id and o.creato_il >= v_dal),
    (select count(*) from public.avvisi_iscrizioni i where i.comuni && v_comuni and i.errori < 5),
    (select max(m.created_at) from public.manifesti m where m.agenzia_id = v_a.id);
end;
$$;
revoke all on function public.agenzia_andamento(integer) from public, anon;
grant execute on function public.agenzia_andamento(integer) to authenticated, service_role;
