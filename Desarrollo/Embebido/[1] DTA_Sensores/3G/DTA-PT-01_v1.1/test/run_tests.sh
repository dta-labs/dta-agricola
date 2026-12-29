#!/usr/bin/env bash
# Compila y corre la batería de pruebas. Uso: ./run_tests.sh [filtro]
set -e
cd "$(dirname "$0")"
# El núcleo común debe ser idéntico en todos los nodos v1.1
for d in ../../DTA_LoRa_WM_v1.1 ../../DTA_LoRa_PT_v1.1 ../../DTA_LoRa_SCT_v1.1; do
  [ -f "$d/nodoLoRa.h" ] || continue
  for f in nodoLoRa.h identidad.h miscelaneas.h; do
    cmp -s "../$f" "$d/$f" || echo "⚠ $f es distinto en $(basename "$d"): debe ser idéntico"
  done
  cmp -s test_nucleo.cpp "$d/test/test_nucleo.cpp" || echo "⚠ test_nucleo.cpp es distinto en $(basename "$d")"
done
g++ -std=c++17 -fpermissive -w -Werror=format -I mocks -I . test_main.cpp -o run_tests.out
./run_tests.out "$@"
