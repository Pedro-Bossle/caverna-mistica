#!/bin/bash
# Testa as migrations num Postgres local (sem Supabase): cria o banco "saas_teste",
# aplica stubs mínimos do Supabase (papéis, auth.uid, vault, pg_net, cron), as migrations
# e o teste de isolamento entre casas. Uso: bash supabase/tests/rodar.sh  (precisa de psql/createdb)
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
M="$DIR/../migrations"
DB="${DB:-saas_teste}"
TMP="$(mktemp -d)"
sed -e '/create extension if not exists pg_net/d' -e '/create extension if not exists pg_cron/d' \
    -e 's/create extension if not exists pgcrypto with schema extensions;//' \
    "$M/20261201120000_esquema_multicasa.sql" > "$TMP/m1.sql"
dropdb --if-exists "$DB"
createdb "$DB"
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$DIR/stub_supabase.sql"
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$TMP/m1.sql"
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$M/20261201120100_modelo_orixas.sql"
psql -v ON_ERROR_STOP=1 -d "$DB" -f "$DIR/isolamento_casas.sql" 2>&1 | grep -E "NOTICE:  ok|FALHOU|ERROR" || true
rm -rf "$TMP"
