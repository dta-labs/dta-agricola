# Funcionamiento

## Ciclo

`loop()` → `serviceRepeater()`: lee el radio (`serviceRadio`), transmite la primera trama en espera cuyo tiempo ya
pasó (`serviceQueue`) y cada 10 min imprime los contadores. Si el radio no arrancó, lo reintenta cada 10 s.

## Qué se reenvía

Cualquier trama con este formato y checksum correcto, sin importar el tipo de sensor ni cuántos valores lleve:

```
DTA-<TIPO>-0x<Id>,<d|a>,<TTL>,<campo1>,...,<campoN>,<CS>
```

| Recibe | Acción |
|---|---|
| Trama inválida (encabezado, tipo, TTL > 5, caracteres no imprimibles, checksum, ≥ 64 caracteres) | Se descarta (`inválidas`) |
| Trama ya vista (misma firma) con TTL menor, o con el mismo TTL antes de 2 s | Copia por otro camino: se descarta (`duplicadas`) |
| Trama ya vista con el mismo TTL o mayor, 2 s o más después | Retransmisión del nodo o del gateway: se reenvía |
| TTL 0 | Llegó al máximo de saltos: no se reenvía (`TTL 0`) |
| Confirmación (`a`) | Cancela los datos en espera del mismo nodo (`canceladas`) y se reenvía tras 50–350 ms |
| Dato (`d`) | Se reenvía tras 800 ms + 0–400 ms, salvo que antes llegue su confirmación |

La trama reenviada es idéntica salvo el TTL (− 1) y el checksum (recalculado).

**Firma:** CRC16-CCITT del encabezado, el tipo y los campos, sin el TTL ni el CS. Todas las copias de una misma
transmisión tienen la misma firma; una lectura nueva del mismo nodo tiene otra.

## Por qué estas esperas

- El gateway confirma 500 ms después de recibir el dato. Si el repetidor oye esa confirmación antes de reenviar, el
  gateway ya tiene el dato y reenviarlo solo ocuparía el canal (y chocaría con la confirmación camino al nodo).
- La parte aleatoria evita que dos repetidores que oyeron la misma trama transmitan a la vez.
- Las confirmaciones se reenvían rápido: el nodo las está esperando.

## Tiempos de ida y vuelta

Ver [`capacidad.md`](../../DTA_LoRa_Gateway_Universal_v1.1/spec/capacidad.md#tiempos-con-repetidores): ≈ 11.5 s en el
peor caso con 5 repetidores; el nodo v1.1 espera 12.5 s.

## Parámetros (`configuracion.h`)

| Constante | Valor | Descripción |
|---|---|---|
| `TTL_MAX` | 5 | Saltos máximos |
| `FRAME_LEN` | 64 | Trama más larga + `'\0'` |
| `SEEN_SIZE` / `SEEN_MS` | 20 / 30 s | Firmas recordadas |
| `REFWD_MS` | 2 s | Desde cuándo una trama repetida es una retransmisión |
| `PENDING_SIZE` | 3 | Tramas en espera de reenvío |
| `DATA_HOLD_MS` / `DATA_JITTER_MS` | 800 / 400 ms | Espera de un dato |
| `ACK_JITTER_MIN_MS` / `ACK_JITTER_MAX_MS` | 50 / 350 ms | Espera de una confirmación |
| `LORA_INIT_RETRIES` / `LORA_RETRY_MS` | 5 / 10 s | Arranque del radio |
| `STATS_PERIOD_MS` | 10 min | Resumen en el monitor |

## Memoria

Sin `String`. Globales propias ≈ 400 B (20 %): cola 3 × 74 B, firmas 20 × 8 B, contadores 14 B (tamaños en AVR).

## Pines

| Pin | Uso |
|---|---|
| D10–D13, D2, D9 | Radio LoRa (SPI, DIO0, RST) |
| A0–A3 | Libres (se leen solo al arrancar, como ruido para la semilla aleatoria) |
