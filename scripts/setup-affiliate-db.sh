#!/usr/bin/env bash
# Create kilap_affiliate (localhost) and apply db/affiliate/migrations.
set -euo pipefail
APP_DIR=/var/www/marketplace-reporting
cd "$APP_DIR"

if grep -q '^AFFILIATE_DATABASE_URL=' .env 2>/dev/null; then
  echo "AFFILIATE_DATABASE_URL already set"
else
  pass=$(openssl rand -base64 24 | tr -d '/+=' | head -c 28)
  sql=/var/lib/postgresql/aff-setup.sql
  umask 077
  cat > "$sql" <<EOF
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_affiliate') THEN
    CREATE ROLE app_affiliate LOGIN PASSWORD '${pass}';
  END IF;
END
\$\$;
EOF
  chown postgres:postgres "$sql"
  runuser -u postgres -- psql -v ON_ERROR_STOP=1 -f "$sql" >/dev/null
  rm -f "$sql"
  exists=$(runuser -u postgres -- psql -Atqc "SELECT 1 FROM pg_database WHERE datname='kilap_affiliate'")
  if [ "$exists" != "1" ]; then
    runuser -u postgres -- psql -v ON_ERROR_STOP=1 -c "CREATE DATABASE kilap_affiliate OWNER postgres;"
  fi
  printf '\nAFFILIATE_DATABASE_URL=postgresql://app_affiliate:%s@127.0.0.1:5432/kilap_affiliate\n' "$pass" >> .env
  if [ -f .env.production ]; then
    grep -q '^AFFILIATE_DATABASE_URL=' .env.production || printf '\nAFFILIATE_DATABASE_URL=postgresql://app_affiliate:%s@127.0.0.1:5432/kilap_affiliate\n' "$pass" >> .env.production
  fi
  unset pass
  echo "Created app_affiliate role and wrote AFFILIATE_DATABASE_URL"
fi

for sql in "$APP_DIR"/db/affiliate/migrations/*.sql; do
  name=$(basename "$sql")
  mig=/var/lib/postgresql/aff-"$name"
  cp "$sql" "$mig"
  chown postgres:postgres "$mig"
  runuser -u postgres -- psql -d kilap_affiliate -v ON_ERROR_STOP=1 -f "$mig"
  rm -f "$mig"
done
runuser -u postgres -- psql -d kilap_affiliate -v ON_ERROR_STOP=1 -c "GRANT CONNECT ON DATABASE kilap_affiliate TO app_affiliate;"
runuser -u postgres -- psql -d kilap_affiliate -v ON_ERROR_STOP=1 -c "GRANT USAGE ON SCHEMA public TO app_affiliate; GRANT ALL ON ALL TABLES IN SCHEMA public TO app_affiliate; GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO app_affiliate; ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO app_affiliate; ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO app_affiliate;"
echo "Schema applied"

if ! grep -q '^AFFILIATE_DATA_KEY=' .env 2>/dev/null; then
  key=$(openssl rand -hex 32)
  printf '\nAFFILIATE_DATA_KEY=%s\n' "$key" >> .env
  if [ -f .env.production ]; then
    grep -q '^AFFILIATE_DATA_KEY=' .env.production || printf '\nAFFILIATE_DATA_KEY=%s\n' "$key" >> .env.production
  fi
  unset key
  echo "AFFILIATE_DATA_KEY written"
else
  echo "AFFILIATE_DATA_KEY already set"
fi
