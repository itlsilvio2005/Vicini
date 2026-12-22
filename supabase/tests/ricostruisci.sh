#!/usr/bin/env bash
# Ricostruisce il database da zero su un Postgres vuoto e lancia i test SQL.
# Uso: PGHOST=... PGPORT=... PGUSER=postgres PGDATABASE=... bash supabase/tests/ricostruisci.sh
# (in CI lo fa il job "database"). Non va mai lanciato sul database di Supabase.
set -euo pipefail
cd "$(dirname "$0")/../.."
PSQL=(psql -X -q -v ON_ERROR_STOP=1)

if "${PSQL[@]}" -tAc "select to_regclass('auth.users') is not null and to_regclass('storage.objects') is not null and exists(select 1 from pg_roles where rolname = 'supabase_admin')" | grep -q t; then
  echo "STOP: questo sembra un database Supabase vero. Lo script serve solo per un Postgres vuoto." >&2
  exit 1
fi

"${PSQL[@]}" -c "alter database \"${PGDATABASE:-postgres}\" set search_path = public, extensions"
"${PSQL[@]}" -f supabase/tests/stub_supabase.sql
for f in supabase/migrations/*.sql; do
  echo "== $f"
  "${PSQL[@]}" -1 -f "$f" > /dev/null
done
"${PSQL[@]}" -c "insert into riservato.segreti (chiave, valore) values ('sale_ip', 'sale-di-test') on conflict do nothing"

echo "== impronta dello schema"
psql -X -At -f supabase/tests/impronta.sql | grep -v '^SET$'

echo "== verifica_blocco6.sql"
out=$(psql -X -f supabase/tests/verifica_blocco6.sql 2>&1 || true)
echo "$out" | tail -n 3
echo "$out" | grep -q 'TUTTI I TEST BLOCCO 6 OK' || { echo "VERIFICA FALLITA" >&2; exit 1; }
echo "== verifica_blocco7.sql"
out=$(psql -X -f supabase/tests/verifica_blocco7.sql 2>&1 || true)
echo "$out" | tail -n 3
echo "$out" | grep -q 'TUTTI I TEST BLOCCO 7 OK' || { echo "VERIFICA FALLITA" >&2; exit 1; }
echo "== verifica_blocco8.sql"
out=$(psql -X -f supabase/tests/verifica_blocco8.sql 2>&1 || true)
echo "$out" | tail -n 3
echo "$out" | grep -q 'TUTTI I TEST BLOCCO 8 OK' || { echo "VERIFICA FALLITA" >&2; exit 1; }
echo "== verifica_blocco9.sql"
out=$(psql -X -f supabase/tests/verifica_blocco9.sql 2>&1 || true)
echo "$out" | tail -n 3
echo "$out" | grep -q 'TUTTI I TEST BLOCCO 9 OK' || { echo "VERIFICA FALLITA" >&2; exit 1; }
echo "== verifica_blocco10.sql"
out=$(psql -X -f supabase/tests/verifica_blocco10.sql 2>&1 || true)
echo "$out" | tail -n 3
echo "$out" | grep -q 'TUTTI I TEST BLOCCO 10 OK' || { echo "VERIFICA FALLITA" >&2; exit 1; }
echo "== verifica_blocco11.sql"
out=$(psql -X -f supabase/tests/verifica_blocco11.sql 2>&1 || true)
echo "$out" | tail -n 3
echo "$out" | grep -q 'TUTTI I TEST BLOCCO 11 OK' || { echo "VERIFICA FALLITA" >&2; exit 1; }
echo "== verifica_blocco12.sql"
out=$(psql -X -f supabase/tests/verifica_blocco12.sql 2>&1 || true)
echo "$out" | tail -n 3
echo "$out" | grep -q 'TUTTI I TEST BLOCCO 12 OK' || { echo "VERIFICA FALLITA" >&2; exit 1; }
echo "== verifica_blocco13.sql"
out=$(psql -X -f supabase/tests/verifica_blocco13.sql 2>&1 || true)
echo "$out" | tail -n 3
echo "$out" | grep -q 'TUTTI I TEST BLOCCO 13 OK' || { echo "VERIFICA FALLITA" >&2; exit 1; }
echo "== verifica_blocco14.sql"
out=$(psql -X -f supabase/tests/verifica_blocco14.sql 2>&1 || true)
echo "$out" | tail -n 3
echo "$out" | grep -q 'TUTTI I TEST BLOCCO 14 OK' || { echo "VERIFICA FALLITA" >&2; exit 1; }
echo "== verifica_blocco15.sql"
out=$(psql -X -f supabase/tests/verifica_blocco15.sql 2>&1 || true)
echo "$out" | tail -n 3
echo "$out" | grep -q 'TUTTI I TEST BLOCCO 15 OK' || { echo "VERIFICA FALLITA" >&2; exit 1; }
echo "== verifica_blocco16.sql"
out=$(psql -X -f supabase/tests/verifica_blocco16.sql 2>&1 || true)
echo "$out" | tail -n 3
echo "$out" | grep -q 'TUTTI I TEST BLOCCO 16 OK' || { echo "VERIFICA FALLITA" >&2; exit 1; }
echo "== verifica_blocco17.sql"
out=$(psql -X -f supabase/tests/verifica_blocco17.sql 2>&1 || true)
echo "$out" | tail -n 3
echo "$out" | grep -q 'TUTTI I TEST BLOCCO 17 OK' || { echo "VERIFICA FALLITA" >&2; exit 1; }
echo "== verifica_blocco19.sql"
out=$(psql -X -f supabase/tests/verifica_blocco19.sql 2>&1 || true)
echo "$out" | tail -n 3
echo "$out" | grep -q 'TUTTI I TEST BLOCCO 19 OK' || { echo "VERIFICA FALLITA" >&2; exit 1; }
echo "== verifica_blocco21.sql"
out=$(psql -X -f supabase/tests/verifica_blocco21.sql 2>&1 || true)
echo "$out" | tail -n 3
echo "$out" | grep -q 'TUTTI I TEST BLOCCO 21 OK' || { echo "VERIFICA FALLITA" >&2; exit 1; }
echo "OK: schema ricostruito dal repo e test passati."
