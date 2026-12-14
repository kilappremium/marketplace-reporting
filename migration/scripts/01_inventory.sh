#!/usr/bin/env bash
# Read-only inventory of the Supabase Postgres source.
# Does not write, alter, or delete anything on Supabase.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"
mkdir -p migration/logs

if [[ -z "${SUPABASE_DB_URL:-}" && -f .env ]]; then
  SUPABASE_DB_URL="$(python3 - << 'PY'
from pathlib import Path
for line in Path(".env").read_text(errors="replace").splitlines():
    s = line.strip()
    if not s or s.startswith("#") or "=" not in s:
        continue
    key, value = s.split("=", 1)
    if key.strip() == "SUPABASE_DB_URL":
        print(value.strip().strip('"').strip("'"))
        break
PY
)"
fi

if [[ -z "${SUPABASE_DB_URL:-}" ]]; then
  echo "SUPABASE_DB_URL belum ada di .env." >&2
  echo "Isi connection string langsung port 5432 dari Supabase, bukan pooler 6543." >&2
  echo "Skrip ini hanya membaca. Jangan memakai URL database VPS di variabel ini." >&2
  exit 1
fi

case "$SUPABASE_DB_URL" in
  *":6543"*|*pooler*)
    echo "SUPABASE_DB_URL memakai pooler. Gunakan koneksi langsung port 5432." >&2
    exit 1
    ;;
esac

PSQL=(psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 --no-psqlrc -X)

echo "=== server_version ==="
"${PSQL[@]}" -c "SHOW server_version;"

echo "=== extensions ==="
"${PSQL[@]}" -c "SELECT extname, extversion FROM pg_extension ORDER BY 1;"

echo "=== schemas ==="
"${PSQL[@]}" -c "\dn+"

echo "=== roles ==="
"${PSQL[@]}" -c "\du"

echo "=== policies ==="
"${PSQL[@]}" -c "SELECT schemaname, count(*) FROM pg_policies GROUP BY 1 ORDER BY 1;"

echo "=== database size ==="
"${PSQL[@]}" -c "SELECT pg_size_pretty(pg_database_size(current_database()));"

echo "=== row counts ==="
"${PSQL[@]}" -At -F $'\t' -c "
SELECT n.nspname, c.relname
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE c.relkind = 'r'
  AND n.nspname = 'public'
ORDER BY 1, 2;
" | while IFS=$'\t' read -r schema table; do
  [[ -z "${table:-}" ]] && continue
  count="$("${PSQL[@]}" -At -c "SELECT count(*) FROM ${schema}.\"${table}\";")"
  printf '%s.%s\t%s\n' "$schema" "$table" "$count"
done | tee migration/logs/rowcounts_source.txt

echo "Row counts tersimpan di migration/logs/rowcounts_source.txt"
