#!/bin/bash
# Uso: ensaio.sh NOME DURACAO "t1:comando1" "t2:comando2" ...
# Lança o escritor (BD) e o leitor (HTTPS) e executa cada comando no instante indicado (s).
NOME=$1; DUR=$2; shift 2
E=$(cd "$(dirname "$0")" && pwd)
cd "$E/../../../.."
RP=$(docker compose exec -T galera1 printenv MARIADB_ROOT_PASSWORD | tr -d "\r")
docker compose exec -T -e RP="$RP" ia python - $DUR < $E/escritor.py > $E/../resultados/$NOME.escritas.tsv 2>/dev/null &
$E/leitor.sh https://localhost:8443/api/categories $DUR > $E/../resultados/$NOME.pedidos.tsv &
$E/leitor.sh https://localhost:8443/ $DUR > $E/../resultados/$NOME.site.tsv &
T0=$(date +%s); : > $E/../resultados/$NOME.eventos.tsv
for ev in "$@"; do
  t=${ev%%:*}; cmd=${ev#*:}
  while [ $(( $(date +%s) - T0 )) -lt $t ]; do sleep 0.2; done
  echo -e "$(( $(date +%s) - T0 ))\t$cmd" >> $E/../resultados/$NOME.eventos.tsv
  eval "$cmd" >/dev/null 2>&1
done
wait
echo "fim $NOME"
