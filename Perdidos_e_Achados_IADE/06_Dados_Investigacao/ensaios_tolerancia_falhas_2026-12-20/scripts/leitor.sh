#!/bin/bash
# Leitor de ensaio: um pedido HTTPS a cada 100 ms, pelo caminho real (nginx-front -> nginx-api -> api -> galera).
# Uso: leitor.sh URL DURACAO
URL=$1; DUR=$2; T0=$(python3 -c 'import time;print(time.time())')
while :; do
  AG=$(python3 -c "import time;print(f'{time.time()-$T0:.3f}')")
  awk "BEGIN{exit !($AG > $DUR)}" && break
  R=$(curl -sk -m 5 -o /dev/null -D - -w "##%{http_code}" "$URL")
  COD=${R##*##}; SRV=$(echo "$R" | grep -i '^x-servido-por' | awk '{print $2}' | tr -d '\r')
  echo -e "$AG\t$COD\t${SRV:--}"
  sleep 0.1
done
