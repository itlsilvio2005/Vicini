-- ============================================================================
-- BLOCCO 13 — Cruscotto amministratore senza fiori
-- Idempotente: si può rieseguire senza effetti collaterali.
--
-- I fiori sono stati tolti a novembre: il cruscotto admin mostrava ancora
-- "Ordini fiori" e "Importo". La nuova funzione admin_andamento sostituisce
-- quei numeri con le aperture dei manifesti (blocco 11) divise per origine:
-- link, QR del manifesto di carta, notifica. Restituisce anche quante
-- iscrizioni agli avvisi ci sono in tutto e per comune.
--
-- La vecchia admin_andamento_agenzie resta: il sito già online la usa finché
-- non si unisce la PR. Si potrà togliere in un blocco successivo.
-- Richiede il blocco 11 (manifesti_visite) e il blocco 10 (avvisi_iscrizioni).
-- ============================================================================

set search_path = public, extensions;

create or replace function public.admin_andamento(p_giorni integer default 30)
  returns table(
    agenzia_id uuid, nome text, email text, iscritta_il timestamptz,
    manifesti_periodo bigint, manifesti_totali bigint, pensieri_periodo bigint,
    aperture_periodo bigint, aperture_qr bigint, aperture_avviso bigint,
    ultimo_manifesto timestamptz)
  language plpgsql stable security definer
  set search_path to 'public'
as $$
declare
  dal        timestamptz;
  dal_giorno date;
begin
  if not public.is_admin() then
    raise exception 'Accesso riservato.';
  end if;

  p_giorni := greatest(1, least(coalesce(p_giorni, 30), 365));
  dal := case when p_giorni = 1
              then date_trunc('day', timezone('utc', now()))::timestamptz
              else timezone('utc', now())::timestamptz - make_interval(days => p_giorni)
         end;
  -- manifesti_visite è per giorno di Roma (come agenzia_andamento).
  dal_giorno := (now() at time zone 'Europe/Rome')::date - (p_giorni - 1);

  return query
  select
    a.id, a.nome, a.email, a.created_at,
    (select count(*) from public.manifesti m where m.agenzia_id = a.id and m.created_at >= dal),
    (select count(*) from public.manifesti m where m.agenzia_id = a.id),
    (select count(*) from public.pensieri p join public.manifesti m on m.id = p.manifesto_id
      where m.agenzia_id = a.id and p.creato_il >= dal),
    (select coalesce(sum(v.conteggio), 0)::bigint from public.manifesti_visite v join public.manifesti m on m.id = v.manifesto_id
      where m.agenzia_id = a.id and v.giorno >= dal_giorno),
    (select coalesce(sum(v.conteggio), 0)::bigint from public.manifesti_visite v join public.manifesti m on m.id = v.manifesto_id
      where m.agenzia_id = a.id and v.giorno >= dal_giorno and v.origine = 'qr'),
    (select coalesce(sum(v.conteggio), 0)::bigint from public.manifesti_visite v join public.manifesti m on m.id = v.manifesto_id
      where m.agenzia_id = a.id and v.giorno >= dal_giorno and v.origine = 'avviso'),
    (select max(m.created_at) from public.manifesti m where m.agenzia_id = a.id)
  from public.agenzie a
  order by 5 desc, a.nome;
end;
$$;

revoke all on function public.admin_andamento(integer) from public, anon;
grant execute on function public.admin_andamento(integer) to authenticated, service_role;

-- Iscrizioni agli avvisi: totale e quante per comune (un'iscrizione può
-- seguire fino a 6 comuni). Solo numeri, nessun dato dell'iscrizione.
create or replace function public.admin_iscritti_avvisi()
  returns jsonb
  language plpgsql stable security definer
  set search_path to 'public'
as $$
begin
  if not public.is_admin() then
    raise exception 'Accesso riservato.';
  end if;

  return jsonb_build_object(
    'totale', (select count(*) from public.avvisi_iscrizioni),
    'per_comune', coalesce((
      select jsonb_agg(jsonb_build_object('comune', c, 'iscritti', n) order by n desc, c)
        from (select c, count(*) as n
                from public.avvisi_iscrizioni i, unnest(i.comuni) as c
               group by c) t), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.admin_iscritti_avvisi() from public, anon;
grant execute on function public.admin_iscritti_avvisi() to authenticated, service_role;
