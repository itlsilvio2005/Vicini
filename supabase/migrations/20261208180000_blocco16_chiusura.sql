-- ============================================================================
-- BLOCCO 16 — Fase 4: chiusura Dashboard Agenzia + collegamento col Super-Admin
-- Idempotente e retrocompatibile. Non tocca dati esistenti.
--
-- 1. MODULI: l'elenco dei servizi attivabili passa da 4 a 8 chiavi
--    (aggiunti foto_cordogli, monitor, streaming, santini). Le righe già salvate
--    restano valide: le chiavi mancanti valgono "non attivo".
-- 2. RICHIESTE: nuova colonna "urgenza" (bassa/normale/alta). La funzione di invio
--    accetta un quinto parametro facoltativo: le chiamate a 4 parametri funzionano.
--    Anche le liste (agenzia e super-admin) restituiscono l'urgenza.
-- 3. REPORT: agenzia_report(giorni) con 4 contatori reali, serie degli ultimi
--    12 mesi (manifesti e visite) e classifica dei manifesti più seguiti.
--    Solo per l'agenzia collegata (approvata), nessun accesso anonimo.
-- ============================================================================

-- 1) Moduli ------------------------------------------------------------------
create or replace function riservato.moduli_validi() returns text[]
  language sql immutable
as $$ select array['whatsapp', 'foto_cordogli', 'stanze', 'fiori', 'monitor', 'streaming', 'santini', 'altri_servizi']; $$;

-- 2) Urgenza delle richieste ---------------------------------------------------
alter table riservato.richieste_agenzie
  add column if not exists urgenza text not null default 'normale';
alter table riservato.richieste_agenzie drop constraint if exists richieste_urgenza_check;
alter table riservato.richieste_agenzie
  add constraint richieste_urgenza_check check (urgenza in ('bassa', 'normale', 'alta'));

drop function if exists public.agenzia_invia_richiesta(text, text, text, text);
create or replace function public.agenzia_invia_richiesta(
  p_tipo text, p_oggetto text, p_messaggio text default null, p_modulo text default null, p_urgenza text default 'normale')
  returns bigint
  language plpgsql security definer
  set search_path to 'public'
as $$
declare
  v_agenzia uuid;
  v_id      bigint;
  v_urg     text := coalesce(nullif(btrim(p_urgenza), ''), 'normale');
begin
  select a.id into v_agenzia from public.agenzie a
   where a.user_id = auth.uid() and public.gestisce_agenzia(a.id)
   order by a.created_at limit 1;
  if v_agenzia is null then
    raise exception 'Accesso riservato alle agenzie approvate.' using errcode = '42501';
  end if;
  if p_tipo not in ('modulo', 'assistenza') then
    raise exception 'Tipo di richiesta non valido.';
  end if;
  if v_urg not in ('bassa', 'normale', 'alta') then
    raise exception 'Urgenza non valida.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_agenzia::text || ':richiesta', 0));
  if (select count(*) from riservato.richieste_agenzie r
       where r.agenzia_id = v_agenzia and r.creata_il > now() - interval '1 day') >= 10 then
    raise exception 'Hai già inviato 10 richieste oggi. Riprova domani o scrivi a Vicini.';
  end if;
  if p_tipo = 'modulo' and exists (
       select 1 from riservato.richieste_agenzie r
        where r.agenzia_id = v_agenzia and r.tipo = 'modulo' and r.modulo = p_modulo and r.stato <> 'chiusa') then
    raise exception 'C''è già una richiesta aperta per questo modulo.';
  end if;
  insert into riservato.richieste_agenzie (agenzia_id, utente_id, tipo, modulo, oggetto, messaggio, urgenza)
  values (v_agenzia, auth.uid(), p_tipo, case when p_tipo = 'modulo' then p_modulo end,
          btrim(p_oggetto), nullif(btrim(coalesce(p_messaggio, '')), ''),
          case when p_tipo = 'assistenza' then v_urg else 'normale' end)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.agenzia_invia_richiesta(text, text, text, text, text) from public, anon;
grant execute on function public.agenzia_invia_richiesta(text, text, text, text, text) to authenticated, service_role;

drop function if exists public.agenzia_mie_richieste();
create or replace function public.agenzia_mie_richieste()
  returns table (id bigint, tipo text, modulo text, oggetto text, messaggio text, stato text, nota_admin text,
                 creata_il timestamptz, aggiornata_il timestamptz, urgenza text)
  language sql stable security definer
  set search_path to 'public'
as $$
  select r.id, r.tipo, r.modulo, r.oggetto, r.messaggio, r.stato, r.nota_admin, r.creata_il, r.aggiornata_il, r.urgenza
    from riservato.richieste_agenzie r
    join public.agenzie a on a.id = r.agenzia_id
   where a.user_id = auth.uid() and public.gestisce_agenzia(a.id)
   order by r.creata_il desc
   limit 100;
$$;
revoke all on function public.agenzia_mie_richieste() from public, anon;
grant execute on function public.agenzia_mie_richieste() to authenticated, service_role;

drop function if exists public.admin_richieste_servizi(text);
create or replace function public.admin_richieste_servizi(p_stato text default null)
  returns table (id bigint, agenzia_id uuid, nome_agenzia text, email text, tipo text, modulo text,
                 oggetto text, messaggio text, stato text, nota_admin text, creata_il timestamptz, aggiornata_il timestamptz,
                 urgenza text)
  language plpgsql stable security definer
  set search_path to 'public'
as $$
begin
  if not public.is_admin() then
    raise exception 'Accesso riservato.' using errcode = '42501';
  end if;
  return query
  select r.id, r.agenzia_id, a.nome, pu.email, r.tipo, r.modulo, r.oggetto, r.messaggio,
         r.stato, r.nota_admin, r.creata_il, r.aggiornata_il, r.urgenza
    from riservato.richieste_agenzie r
    join public.agenzie a on a.id = r.agenzia_id
    left join public.profilo_utenti pu on pu.id = r.utente_id
   where (p_stato is null or r.stato = p_stato)
   order by case r.stato when 'nuova' then 0 when 'in_lavorazione' then 1 else 2 end,
            case r.urgenza when 'alta' then 0 when 'normale' then 1 else 2 end,
            r.creata_il desc
   limit 300;
end;
$$;
revoke all on function public.admin_richieste_servizi(text) from public, anon;
grant execute on function public.admin_richieste_servizi(text) to authenticated, service_role;

-- 3) Report dell'agenzia ---------------------------------------------------------
create or replace function public.agenzia_report(p_giorni integer default 30) returns jsonb
  language plpgsql stable security definer
  set search_path to 'public'
as $$
declare
  v_a      uuid;
  v_g      integer := greatest(1, least(coalesce(p_giorni, 30), 365));
  v_oggi   date := (now() at time zone 'Europe/Rome')::date;
  v_dal_g  date := v_oggi - (v_g - 1);
  v_dal    timestamptz := (v_dal_g::timestamp at time zone 'Europe/Rome');
  v_mese0  date := (date_trunc('month', v_oggi::timestamp) - interval '11 months')::date;
  v_serie  jsonb;
  v_top    jsonb;
begin
  select a.id into v_a from public.agenzie a
   where a.user_id = auth.uid() and public.gestisce_agenzia(a.id)
   order by a.created_at limit 1;
  if v_a is null then
    raise exception 'Accesso riservato alle agenzie approvate.' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('mese', to_char(s.mese, 'YYYY-MM'),
           'manifesti', (select count(*) from public.manifesti m
                          where m.agenzia_id = v_a and m.pubblicato_il is not null
                            and date_trunc('month', m.pubblicato_il at time zone 'Europe/Rome') = s.mese::timestamp),
           'visite', coalesce((select sum(v.conteggio) from public.manifesti_visite v
                                join public.manifesti m on m.id = v.manifesto_id
                               where m.agenzia_id = v_a
                                 and v.giorno >= s.mese and v.giorno < (s.mese + interval '1 month')::date), 0)::bigint)
         order by s.mese), '[]'::jsonb)
    into v_serie
    from generate_series(v_mese0::timestamp, date_trunc('month', v_oggi::timestamp), interval '1 month') g(mese0),
         lateral (select g.mese0::date as mese) s;

  select coalesce(jsonb_agg(t order by t.visite desc, t.cordogli desc, t.nome_defunto), '[]'::jsonb) into v_top
    from (
      select m.id, m.nome_defunto, m.foto_url, m.comune,
             coalesce((select sum(v.conteggio) from public.manifesti_visite v
                        where v.manifesto_id = m.id and v.giorno >= v_dal_g), 0)::bigint as visite,
             (select count(*) from public.pensieri p where p.manifesto_id = m.id and p.creato_il >= v_dal) as cordogli
        from public.manifesti m
       where m.agenzia_id = v_a and m.pubblicato_il is not null
         and exists (select 1 from public.manifesti_visite v where v.manifesto_id = m.id and v.giorno >= v_dal_g)
       order by 5 desc, 6 desc, m.nome_defunto
       limit 10
    ) t;

  return jsonb_build_object(
    'giorni', v_g,
    'kpi', jsonb_build_object(
      'manifesti_pubblicati', (select count(*) from public.manifesti m
                                where m.agenzia_id = v_a and m.pubblicato_il is not null and m.pubblicato_il >= v_dal),
      'visite_totali', coalesce((select sum(v.conteggio) from public.manifesti_visite v
                                  join public.manifesti m on m.id = v.manifesto_id
                                 where m.agenzia_id = v_a and v.giorno >= v_dal_g), 0)::bigint,
      'cordogli_ricevuti', (select count(*) from public.pensieri p join public.manifesti m on m.id = p.manifesto_id
                             where m.agenzia_id = v_a and p.creato_il >= v_dal),
      'omaggi_ricevuti', (select count(*) from public.omaggi_virtuali o join public.manifesti m on m.id::text = o.manifesto_id
                           where m.agenzia_id = v_a and o.creato_il >= v_dal)),
    'serie', v_serie,
    'top', v_top);
end;
$$;
revoke all on function public.agenzia_report(integer) from public, anon;
grant execute on function public.agenzia_report(integer) to authenticated, service_role;
