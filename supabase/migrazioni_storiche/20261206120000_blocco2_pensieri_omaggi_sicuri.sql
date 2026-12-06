-- =============================================================================
-- Blocco 2 · Moderazione pensieri (zero auto-approvazione) e rate limit per
-- singolo mittente su pensieri e omaggi virtuali.
--
-- Prima (verificato sul DB live il 2026-12-06):
--   • pensieri.approvato aveva default TRUE.
--   • Il trigger legacy trigger_modera_pensiero (funzione modera_pensiero_trigger,
--     mai versionato nel repo) scattava per ultimo e rimetteva approvato = true
--     a ogni testo "pulito": la coda di approvazione era aggirata.
--   • La policy "Utenti autenticati possono creare pensieri" permetteva a
--     qualunque utente registrato di inserire direttamente in pensieri,
--     saltando lascia_pensiero e i suoi controlli.
--   • La SELECT pubblica mostrava i pensieri approvati anche di manifesti non
--     pubblicati (bozze o ritirati).
--   • lascia_pensiero e deponi_omaggio avevano tetti GLOBALI (100 pensieri /
--     200 omaggi ogni 10 minuti su tutto il sito, 10-30 per manifesto): poche
--     richieste anonime bloccavano il cordoglio a tutti. Il tetto per
--     "dispositivo" degli omaggi si aggirava cambiando un codice inviato dal
--     browser.
--
-- Dopo:
--   • Ogni nuovo pensiero nasce approvato = false, sempre: lo forza un trigger
--     che scatta per ultimo, qualunque cosa mandi il client.
--   • Solo agenzia proprietaria del manifesto, amministratore o famiglia (link
--     privato) possono approvare.
--   • Anonimi e utenti vedono solo pensieri approvati di manifesti pubblicati.
--   • Pensieri e omaggi passano SOLO dalle RPC lascia_pensiero / deponi_omaggio,
--     che applicano un limite per mittente: HMAC-SHA256 dell'IP reale (header
--     cf-connecting-ip impostato da Cloudflare, che il client non può
--     falsificare) con un sale segreto. Max 3 invii ogni 10 minuti per IP sullo
--     stesso manifesto e 10 all'ora per IP in totale. Nessun limite globale.
--   • Campo trappola (honeypot) verificato lato server e validazione di
--     lunghezza e contenuto lato server.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 0. Schema privato (non esposto da PostgREST) per sale e registro invii.
-- -----------------------------------------------------------------------------
create schema if not exists riservato;
revoke all on schema riservato from public, anon, authenticated;

create table if not exists riservato.segreti (
  chiave text primary key,
  valore text not null
);
alter table riservato.segreti enable row level security;
insert into riservato.segreti (chiave, valore)
values ('sale_ip', encode(extensions.gen_random_bytes(32), 'hex'))
on conflict (chiave) do nothing;

create table if not exists riservato.invii_anonimi (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  azione text not null check (azione in ('pensiero', 'omaggio')),
  manifesto_id text not null,
  creato_il timestamptz not null default now()
);
alter table riservato.invii_anonimi enable row level security;
create index if not exists invii_anonimi_mittente_idx
  on riservato.invii_anonimi (ip_hash, azione, creato_il desc);
create index if not exists invii_anonimi_creato_idx
  on riservato.invii_anonimi (creato_il);

revoke all on all tables in schema riservato from public, anon, authenticated;

-- Hash dell'IP del mittente, dagli header che PostgREST espone in
-- request.headers. cf-connecting-ip lo scrive Cloudflare (sovrascrive quello
-- del client). In assenza, l'ULTIMA voce di x-forwarded-for (quella aggiunta
-- dal proxy; le prime le può scrivere il client). Senza IP → null (rifiuto).
create or replace function riservato.hash_mittente()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_h json;
  v_ip text;
  v_xff text;
  v_sale text;
begin
  begin
    v_h := nullif(current_setting('request.headers', true), '')::json;
  exception when others then
    v_h := null;
  end;
  if v_h is null then
    return null;
  end if;

  v_ip := nullif(btrim(v_h ->> 'cf-connecting-ip'), '');
  if v_ip is null then
    v_xff := v_h ->> 'x-forwarded-for';
    if v_xff is not null then
      v_ip := nullif(btrim(regexp_replace(v_xff, '^.*,', '')), '');
    end if;
  end if;
  if v_ip is null or char_length(v_ip) > 64 then
    return null;
  end if;

  select s.valore into v_sale from riservato.segreti s where s.chiave = 'sale_ip';
  return encode(extensions.hmac(v_ip, v_sale, 'sha256'), 'hex');
end;
$$;

-- Controlla e registra un invio. Solleva un'eccezione se il mittente ha
-- superato i limiti. Il lock consultivo per mittente evita che invii paralleli
-- dallo stesso IP superino il tetto.
create or replace function riservato.registra_invio(p_hash text, p_azione text, p_manifesto text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_hash || ':' || p_azione, 0));

  if (select count(*) from riservato.invii_anonimi i
       where i.ip_hash = p_hash and i.azione = p_azione and i.manifesto_id = p_manifesto
         and i.creato_il > now() - interval '10 minutes') >= 3 then
    raise exception 'Hai già inviato alcuni messaggi per questo manifesto: riprova tra qualche minuto.'
      using errcode = 'P0001', hint = 'limite_mittente';
  end if;

  if (select count(*) from riservato.invii_anonimi i
       where i.ip_hash = p_hash and i.azione = p_azione
         and i.creato_il > now() - interval '1 hour') >= 10 then
    raise exception 'Hai inviato molti messaggi nell''ultima ora: riprova più tardi.'
      using errcode = 'P0001', hint = 'limite_mittente';
  end if;

  insert into riservato.invii_anonimi (ip_hash, azione, manifesto_id)
  values (p_hash, p_azione, p_manifesto);

  -- Pulizia occasionale: oltre 2 ore il registro non serve più.
  if random() < 0.02 then
    delete from riservato.invii_anonimi where creato_il < now() - interval '2 hours';
  end if;
end;
$$;

revoke all on all functions in schema riservato from public, anon, authenticated;

-- Testo libero accettabile? Niente link, email, markup, sequenze ripetute.
create or replace function riservato.testo_ammesso(p_testo text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_testo is not null
     and p_testo ~ '[[:alpha:]]'
     and p_testo !~* '(https?://|www\.|[a-z0-9-]+\.(com|it|net|org|eu|info|ru|xyz|ly|link|click|top)(/|\s|$))'
     and p_testo !~* '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}'
     and p_testo !~ '<[[:alpha:]/!]'
     and p_testo !~ '(.)\1{9,}';
$$;
revoke all on function riservato.testo_ammesso(text) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1. Pensieri: via il trigger legacy che auto-approvava.
-- -----------------------------------------------------------------------------
drop trigger if exists trigger_modera_pensiero on public.pensieri;
drop function if exists public.modera_pensiero_trigger();

update public.pensieri set approvato = false where approvato is null;
alter table public.pensieri alter column approvato set default false;
alter table public.pensieri alter column approvato set not null;

-- Ogni INSERT nasce in attesa, chiunque lo esegua. Un cambio di approvato in
-- UPDATE da client (anon/authenticated) è permesso solo a chi può moderare quel
-- manifesto. Le funzioni SECURITY DEFINER (agenzia_modera_pensiero,
-- famiglia_modera) fanno i propri controlli prima di aggiornare.
create or replace function public.pensieri_forza_approvazione()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    NEW.approvato := false;
    return NEW;
  end if;
  if NEW.approvato is distinct from OLD.approvato
     and current_user in ('anon', 'authenticated')
     and not public.puo_moderare_manifesto(NEW.manifesto_id) then
    raise exception 'Solo la famiglia, l''agenzia o l''amministratore possono approvare un pensiero.';
  end if;
  return NEW;
end;
$$;

-- Nome con prefisso zzz_: i trigger BEFORE scattano in ordine alfabetico,
-- così questo è sempre l'ultimo e nessun altro trigger può riapprovare.
drop trigger if exists trg_pensieri_approvazione on public.pensieri;
drop trigger if exists zzz_pensieri_sempre_in_attesa on public.pensieri;
create trigger zzz_pensieri_sempre_in_attesa
  before insert or update on public.pensieri
  for each row execute function public.pensieri_forza_approvazione();

-- Policy: niente INSERT diretto (solo via lascia_pensiero), SELECT pubblica
-- solo approvati di manifesti pubblicati, SELECT completa per chi modera.
drop policy if exists "Utenti autenticati possono creare pensieri" on public.pensieri;
drop policy if exists "Chiunque può vedere i pensieri approvati" on public.pensieri;
drop policy if exists "Pensieri approvati di manifesti pubblicati" on public.pensieri;
create policy "Pensieri approvati di manifesti pubblicati"
  on public.pensieri for select to anon, authenticated
  using (
    approvato = true
    and exists (select 1 from public.manifesti m where m.id = manifesto_id and m.pubblicato = true)
  );
drop policy if exists "Moderatori vedono i pensieri dei propri manifesti" on public.pensieri;
create policy "Moderatori vedono i pensieri dei propri manifesti"
  on public.pensieri for select to authenticated
  using (public.puo_moderare_manifesto(manifesto_id));

-- Coda di moderazione dell'agenzia (identica al live, ora versionata) e azioni.
create or replace function public.agenzia_pensieri()
returns table (pensiero_id uuid, manifesto_id uuid, nome_defunto text, nome text, relazione text,
               testo text, approvato boolean, creato_il timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Accesso riservato.';
  end if;
  return query
  select p.id, p.manifesto_id, m.nome_defunto, p.nome, p.relazione, p.testo,
         coalesce(p.approvato, false), p.creato_il
    from public.pensieri p join public.manifesti m on m.id = p.manifesto_id
   where public.puo_moderare_manifesto(p.manifesto_id)
   order by coalesce(p.approvato, false), p.creato_il desc
   limit 300;
end;
$$;

create or replace function public.agenzia_modera_pensiero(p_pensiero uuid, p_azione text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_manifesto uuid;
begin
  select p.manifesto_id into v_manifesto from public.pensieri p where p.id = p_pensiero;
  if v_manifesto is null or not public.puo_moderare_manifesto(v_manifesto) then
    raise exception 'Accesso riservato.';
  end if;
  if p_azione = 'approva' then
    update public.pensieri set approvato = true where id = p_pensiero;
  elsif p_azione in ('rifiuta', 'elimina') then
    delete from public.pensieri where id = p_pensiero;
  else
    raise exception 'Azione non valida.';
  end if;
  return true;
end;
$$;

revoke all on function public.agenzia_pensieri() from public, anon;
revoke all on function public.agenzia_modera_pensiero(uuid, text) from public, anon;
grant execute on function public.agenzia_pensieri() to authenticated;
grant execute on function public.agenzia_modera_pensiero(uuid, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 2. lascia_pensiero: limite per mittente, honeypot, validazione server.
--    Stessi nomi di parametro di prima (+ p_trappola facoltativo): il frontend
--    già in produzione continua a funzionare finché non viene aggiornato.
-- -----------------------------------------------------------------------------
drop function if exists public.lascia_pensiero(text, text, text, text);
drop function if exists public.lascia_pensiero(text, text, text, text, text);
create function public.lascia_pensiero(
  p_manifesto text,
  p_nome text,
  p_relazione text default null,
  p_testo text default null,
  p_trappola text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_manifesto uuid;
  v_hash text;
  v_nome text := btrim(coalesce(p_nome, ''));
  v_rel text := nullif(btrim(coalesce(p_relazione, '')), '');
  v_testo text := btrim(coalesce(p_testo, ''));
begin
  v_hash := riservato.hash_mittente();
  if v_hash is null then
    raise exception 'Richiesta non valida.';
  end if;

  begin
    v_manifesto := p_manifesto::uuid;
  exception when others then
    raise exception 'Manifesto non trovato.';
  end;
  if not exists (select 1 from public.manifesti m where m.id = v_manifesto and m.pubblicato = true) then
    raise exception 'Manifesto non trovato.';
  end if;

  -- Il limite vale anche per i bot presi dalla trappola.
  perform riservato.registra_invio(v_hash, 'pensiero', v_manifesto::text);

  -- Honeypot compilato: fingiamo il successo e non salviamo nulla.
  if btrim(coalesce(p_trappola, '')) <> '' then
    return true;
  end if;

  if char_length(v_nome) < 2 or char_length(v_testo) < 5 then
    raise exception 'Indica il tuo nome e scrivi qualche parola.';
  end if;
  if char_length(v_nome) > 80 or char_length(coalesce(v_rel, '')) > 80 then
    raise exception 'Nome o legame troppo lunghi (massimo 80 caratteri).';
  end if;
  if char_length(v_testo) > 600 then
    raise exception 'Il pensiero è troppo lungo (massimo 600 caratteri).';
  end if;
  if not riservato.testo_ammesso(v_testo)
     or not riservato.testo_ammesso(v_nome)
     or (v_rel is not null and not riservato.testo_ammesso(v_rel)) then
    raise exception 'Il testo contiene link, indirizzi email o caratteri non ammessi.';
  end if;

  -- approvato viene comunque forzato a false dal trigger zzz_pensieri_sempre_in_attesa.
  insert into public.pensieri (manifesto_id, user_id, nome, relazione, testo, approvato)
  values (v_manifesto, auth.uid(), v_nome, v_rel, v_testo, false);
  return true;
end;
$$;
revoke all on function public.lascia_pensiero(text, text, text, text, text) from public;
grant execute on function public.lascia_pensiero(text, text, text, text, text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. deponi_omaggio: stesso schema. p_dispositivo resta come parametro
--    facoltativo per compatibilità ma è ignorato: il mittente è l'IP (hash).
-- -----------------------------------------------------------------------------
drop function if exists public.deponi_omaggio(text, text, text, text);
drop function if exists public.deponi_omaggio(text, text, text, text, text);
create function public.deponi_omaggio(
  p_manifesto text,
  p_tipo text,
  p_dispositivo text default null,
  p_nome text default null,
  p_trappola text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_manifesto uuid;
  v_hash text;
  v_tipo text := lower(btrim(coalesce(p_tipo, '')));
  v_nome text := nullif(btrim(coalesce(p_nome, '')), '');
begin
  v_hash := riservato.hash_mittente();
  if v_hash is null then
    raise exception 'Richiesta non valida.';
  end if;

  if v_tipo not in ('fiore', 'rosa', 'candela') then
    raise exception 'Omaggio non valido.';
  end if;
  begin
    v_manifesto := p_manifesto::uuid;
  exception when others then
    raise exception 'Manifesto non valido.';
  end;
  if not exists (select 1 from public.manifesti m where m.id = v_manifesto and m.pubblicato = true) then
    raise exception 'Manifesto non valido.';
  end if;

  perform riservato.registra_invio(v_hash, 'omaggio', v_manifesto::text);

  if btrim(coalesce(p_trappola, '')) <> '' then
    return true;
  end if;

  if v_nome is not null and (char_length(v_nome) > 60 or not riservato.testo_ammesso(v_nome)) then
    raise exception 'Firma non valida (massimo 60 caratteri, niente link).';
  end if;

  -- La colonna dispositivo ora contiene l'hash dell'IP (non reversibile).
  insert into public.omaggi_virtuali (manifesto_id, tipo, nome, dispositivo)
  values (v_manifesto::text, v_tipo, v_nome, left(v_hash, 64));
  return true;
end;
$$;
revoke all on function public.deponi_omaggio(text, text, text, text, text) from public;
grant execute on function public.deponi_omaggio(text, text, text, text, text) to anon, authenticated;
