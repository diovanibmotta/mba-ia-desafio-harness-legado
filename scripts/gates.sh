#!/usr/bin/env bash
# Roda todos os gates (G1..G10 e as regras próprias). Use --only G1,G2 para um subconjunto.
exec node "$(dirname "$0")/gates/run.mjs" "$@"
