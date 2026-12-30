#!/usr/bin/env bash
# Corre supabase/tests/*.sql contra la base local de Supabase (requiere Docker).
# Entra por el contenedor local y no acepta URL ni credenciales: no puede apuntar a producción.
#
#   npm run test:db              aplica las migraciones pendientes y corre las pruebas
#   npm run test:db -- --reset   además recrea la base local desde cero (borra sus datos)
set -euo pipefail
cd "$(dirname "$0")/.."

SUPABASE_CLI="supabase@3.8.0"
CONTAINER="supabase_db_gesti" # supabase_db_<project_id de supabase/config.jsonc>

reset=false
case "${1:-}" in
  "") ;;
  --reset) reset=true ;;
  *) echo "Opción desconocida: $1 (solo --reset)" >&2; exit 2 ;;
esac

supabase() { npx --yes "$SUPABASE_CLI" "$@"; }

docker info >/dev/null 2>&1 || { echo "Docker no está disponible: es necesario para la base local." >&2; exit 1; }

supabase db start
if $reset; then
  supabase db reset
else
  supabase migration up
fi

failed=0
for file in supabase/tests/*.sql; do
  echo "▶ $file"
  if docker exec -i "$CONTAINER" psql -X -q -U postgres -d postgres -v ON_ERROR_STOP=1 -f - < "$file"; then
    echo "✓ $file"
  else
    echo "✗ $file" >&2
    failed=1
  fi
done
exit "$failed"
