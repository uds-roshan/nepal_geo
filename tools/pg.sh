#!/usr/bin/env bash
# Run SQL from stdin against the local Nepal Geospatial Core PostGIS (docker compose).
# Usage: tools/pg.sh < query.sql   (prints tuples only, unaligned)
set -euo pipefail
SRC="${NEPAL_GEO_SOURCE:-/home/nexus/Projects/nepal-geospatial-core}"
cd "$SRC"
exec docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d nepal_geospatial -X -A -t -q -v ON_ERROR_STOP=1'
