#!/usr/bin/env bash
# Sobe o Balcão desta cópia (banco, API, worker e front). Pode ser rodado quantas vezes quiser.
exec node "$(dirname "$0")/up.mjs" "$@"
