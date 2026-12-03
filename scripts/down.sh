#!/usr/bin/env bash
# Derruba tudo que scripts/up.sh iniciou nesta cópia. Use --purge para apagar também o banco e os anexos.
exec node "$(dirname "$0")/down.mjs" "$@"
