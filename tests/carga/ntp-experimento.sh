#!/usr/bin/env bash
# Orquestra uma fase do experimento do Chrony no Ubuntu (cliente), sem privilégios.
# Uso: bash tests/carga/ntp-experimento.sh <cenario> <taxa_req_s> <duracao_s>
#   cenario: rotulo livre, ex.: "A-sem-carga", "B-carga-200", "C-fonte-off-carga-200"
#   taxa_req_s=0 desliga a carga (só mede o desvio do cliente).
# Ações no servidor (Simular indisponibilidade / Recuperar) são feitas PELO PAINEL, anotando o horário.
set -euo pipefail
cenario=${1:?cenario}; taxa=${2:?taxa}; duracao=${3:?duracao}
servidor=${SERVIDOR:-192.168.100.10}
dir="resultados-ntp/$(date -u +%Y%m%dT%H%M%SZ)-$cenario"
mkdir -p "$dir"
{
  echo "versao_repo=$(git rev-parse --short HEAD 2>/dev/null || echo desconhecida)"
  echo "maquina=$(hostname) usuario=$(id -un) inicio_utc=$(date -u +%FT%TZ)"
  echo "cenario=$cenario taxa=$taxa duracao=$duracao servidor=$servidor"
  chronyc -n sources -v 2>/dev/null | tail -n +1
} > "$dir/contexto.txt"

# Desvio do cliente a cada 1 s (chronyc -c tracking: campo 5 = system time offset, s).
( end=$((SECONDS + duracao)); echo "utc,ref_id,stratum,system_offset_ms,last_offset_ms,rms_offset_ms,leap" > "$dir/cliente.csv"
  while [ $SECONDS -lt $end ]; do
    # chronyc -c tracking: refid,nome,stratum,ref_time,system_time,last_offset,rms,freq,resid_freq,skew,root_delay,root_disp,update_interval,leap
    IFS=, read -r ref_hex ref_name stratum _ systime lastoff rms _ _ _ _ _ _ leap < <(chronyc -c tracking)
    printf '%s,%s,%s,%.6f,%.6f,%.6f,%s\n' "$(date -u +%FT%T.%3NZ)" "$ref_name" "$stratum" \
      "$(echo "$systime*1000" | bc -l)" "$(echo "$lastoff*1000" | bc -l)" "$(echo "$rms*1000" | bc -l)" "$leap" >> "$dir/cliente.csv"
    sleep 1
  done ) &
coletor=$!

if [ "$taxa" != "0" ]; then
  python3 -I "$(dirname "$0")/ntp-carga.py" --server "$servidor" --rate "$taxa" --duration "$duracao" --out "$dir/carga.csv" | tee "$dir/carga-resumo.txt"
else
  sleep "$duracao"
fi
wait "$coletor"
echo "fim_utc=$(date -u +%FT%TZ)" >> "$dir/contexto.txt"
awk -F, 'NR>1 { v=$4<0?-$4:$4; if (v>max) max=v; s+=v; n++ } END { printf "amostras=%d desvio_abs_medio_ms=%.4f desvio_abs_max_ms=%.4f\n", n, s/n, max }' "$dir/cliente.csv" | tee "$dir/cliente-resumo.txt"
echo "Resultados em $dir (anexe também a captura de 'chronyc serverstats' do painel/Debian antes e depois)."
