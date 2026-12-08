#!/usr/bin/env bash
# Runs SQL from stdin against the source PostGIS database and prints tuples only (unaligned, "|" separated).
#
#   DATABASE_URL=postgres://user:pass@host:5432/nepal_geospatial tools/pg.sh < query.sql
#   NEPAL_GEO_SOURCE=/path/to/compose/project tools/pg.sh < query.sql   # psql inside the compose "db" service
set -euo pipefail
PSQL_FLAGS=(-X -A -t -q -v ON_ERROR_STOP=1)
if [[ -n "${DATABASE_URL:-}" ]]; then
  exec psql "$DATABASE_URL" "${PSQL_FLAGS[@]}"
fi
if [[ -z "${NEPAL_GEO_SOURCE:-}" ]]; then
  echo "Set DATABASE_URL, or NEPAL_GEO_SOURCE to the docker compose project that runs the database." >&2
  exit 2
fi
cd "$NEPAL_GEO_SOURCE"
exec docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d nepal_geospatial -X -A -t -q -v ON_ERROR_STOP=1'
