#!/usr/bin/env bash
# Aplica o exemplo de violação de uma regra própria, roda os gates e desfaz.
# Uso: bash harness/regras-proprias/aplicar.sh G11|G12|G13 [--manter]   (--manter deixa os arquivos plantados)
set -u
AQUI=$(cd "$(dirname "$0")" && pwd)
RAIZ=$(cd "$AQUI/../.." && pwd)
REGRA=${1:-}
dir=$(grep -l "^regra=$REGRA\$" "$AQUI"/violacoes/*/manifesto 2>/dev/null | head -1 | xargs -r dirname)
[ -n "$dir" ] || { echo "Uso: $0 G11|G12|G13 [--manter]" >&2; exit 2; }
plantados=()
while IFS= read -r modelo; do
  destino="$RAIZ/${modelo#"$dir/arquivos/"}"; destino=${destino%.modelo}
  mkdir -p "$(dirname "$destino")"; cp "$modelo" "$destino"; plantados+=("$destino")
  echo "plantado: ${destino#"$RAIZ/"}"
done < <(find "$dir/arquivos" -type f -name '*.modelo' | sort)
saida=$(cd "$RAIZ" && bash scripts/gates.sh)
rc=$?
echo "$saida" | grep -E "^G[0-9]+ .*$(grep '^cita=' "$dir/manifesto" | cut -d= -f2)"
if [ "${2:-}" != "--manter" ]; then rm -f "${plantados[@]}"; echo "desfeito."; fi
[ "$rc" -ne 0 ] && echo "OK: os gates falharam com a violação plantada." || { echo "ERRO: os gates passaram." >&2; exit 1; }
