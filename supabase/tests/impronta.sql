set search_path to pg_catalog;
with
rel as (select c.oid, format('%I.%I', n.nspname, c.relname) nm, c.relrowsecurity, c.relacl from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','riservato') and c.relkind='r'),
acl(nm, txt) as (
  select rel.nm, string_agg(pg_get_userbyid(a.grantee) || ':' || a.privilege_type, ',' order by pg_get_userbyid(a.grantee) || ':' || a.privilege_type) from rel, aclexplode(rel.relacl) a where a.privilege_type <> 'MAINTAIN' and a.grantee <> 'postgres'::regrole group by rel.nm),
o(kind, nm, def) as (
  select 'col', rel.nm || '.' || a.attname, format_type(a.atttypid, a.atttypmod) || coalesce(pg_get_expr(d.adbin, d.adrelid), '') || a.attnotnull::text || a.attidentity::text
         || coalesce((select string_agg(pg_get_userbyid(x.grantee) || ':' || x.privilege_type, ',' order by pg_get_userbyid(x.grantee) || ':' || x.privilege_type) from aclexplode(a.attacl) x), '')
    from rel join pg_attribute a on a.attrelid = rel.oid and a.attnum > 0 and not a.attisdropped left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
  union all select 'tab', rel.nm, rel.relrowsecurity::text || coalesce((select txt from acl where acl.nm = rel.nm), '') from rel
  union all select 'con', rel.nm || '.' || c.conname, pg_get_constraintdef(c.oid) from rel join pg_constraint c on c.conrelid = rel.oid
  union all select 'idx', i.indexrelid::regclass::text, pg_get_indexdef(i.indexrelid) from rel join pg_index i on i.indrelid = rel.oid
  union all select 'fun', format('%I.%I(%s)', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid)),
         replace(pg_get_functiondef(p.oid), E'\r', '') || coalesce((select string_agg(case when x.grantee = 0 then 'PUBLIC' else pg_get_userbyid(x.grantee) end || ':' || x.privilege_type, ',' order by x.grantee::regrole::text) from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x where x.grantee <> p.proowner), '')
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public','riservato')
  union all select 'trg', c.relname || '.' || t.tgname, pg_get_triggerdef(t.oid) from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
    where not t.tgisinternal and (n.nspname in ('public','riservato') or t.tgname = 'on_auth_user_created')
  union all select 'pol', c.relname || '.' || p.polname, p.polcmd::text || p.polpermissive::text || array_to_string(array(select pg_get_userbyid(r) from unnest(p.polroles) r order by 1), ',')
         || coalesce(pg_get_expr(p.polqual, p.polrelid), '') || '|' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '')
    from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('public','riservato') or (n.nspname = 'storage' and c.relname = 'objects')
)
select kind, count(*) n, left(md5(string_agg(nm || '=' || md5(def), ';' order by nm)), 12) impronta from o group by kind
union all select 'TOTALE', count(*), left(md5(string_agg(kind || nm || '=' || md5(def), ';' order by kind, nm)), 12) from o
order by 1;
