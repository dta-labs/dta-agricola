# Funcionamiento

## Ciclo de trabajo

1. Despertar y reactivar el watchdog.
2. Leer el sensor (si falló antes, intentar reinicializarlo).
3. Si el radio no está inicializado, reintentar.
4. 🆕 Transmitir en cada ciclo (`TX_EVERY_CYCLE`, D-021); con `false`, solo según los criterios de abajo.
5. Enviar la trama y esperar confirmación, con reintentos.
6. Dormir exactamente `TIMER` minutos (ciclos de 8 s en `powerDown`). `TIMER` es el turno que asigna el gateway.

## Criterios de transmisión (solo con `TX_EVERY_CYCLE false`)

Se comparan contra el **último dato confirmado** por el gateway, no contra la lectura anterior:
un cambio gradual se acumula hasta llegar al umbral (D-019).

| Condición | Transmite |
|---|---|
| Primera transmisión desde el arranque | Sí |
| Han pasado `HEARTBEAT` horas sin transmisión confirmada | Sí (señal de vida) |
| El sensor falló o se recuperó | Sí |
| \|ΔT\| ≥ `DELTA_T` (0.5 °C) | Sí |
| \|ΔHr\| ≥ `DELTA_HR` (0.5 %) | Sí |

La humedad se envía sin decimales (lo exige el servidor); el umbral se evalúa con el valor real del sensor.

## Confirmación y reintentos

- 🆕 Espera de confirmación por intento: 2 s + 2.4 s × saltos (`5 − TTL` de la última confirmación); 14 s si no se conoce (D-022).
- Intentos por transmisión: `MAX_TX_ATTEMPTS` (3), siempre.
- Entre intentos, el MCU y el radio duermen 3–8 s al azar.
- Un dato no confirmado no se da por enviado; se vuelve a evaluar en el siguiente ciclo.

## Frecuencia de lectura

- `TIMER` minutos (por defecto `DEFAULT_TIMER` = 5), limitado a `MIN_TIMER`–`MAX_TIMER` (🆕 1–240).
- Si `USE_GATEWAY_TIMER` es `true`, se adopta la frecuencia de la confirmación (el turno); en EEPROM solo se guarda si cambia más de 2 min (D-023).
- 🆕 Sin variación aleatoria (D-021); al encender, espera aleatoria de 0–60 s.

## Watchdog

No se usa (D-017): el bootloader del Pro Mini no soporta el reinicio por watchdog.
`LowPower` usa el watchdog solo como temporizador para despertar, sin reinicio.

## Aleatoriedad

`randomSeed(serie ^ analogRead(A0) ^ micros())`: cada nodo usa una secuencia distinta.

## EEPROM

| Dirección | Contenido |
|---|---|
| 0 | Marca `0xB7` |
| 1–5 | `NodeConfig`: `serial` (uint32), `timer` (uint8) |
| 6 | CRC-8 (polinomio 0x07) de `NodeConfig` |

Solo se escribe cuando el valor cambia (`EEPROM.put`/`update`).

## Parámetros configurables (`configuracion.h`)

| Constante | Valor | Descripción |
|---|---|---|
| `TEST` | `false` | Modo de prueba (D-024): Id `0x7E573<TEST_NUM>` y lecturas simuladas que cambian en cada ciclo (Hr 40–80 %, T −2–6 °C, Vcc 3.8–4.2 V) |
| `TEST_NUM` | `1` | Número del Id de prueba (1–999): `0x7E573001` |
| `TTL` | 5 | Campo TTL de la trama |
| `DEFAULT_TIMER` | 5 min | Frecuencia por defecto |
| `MIN_TIMER` / `MAX_TIMER` | 1 / 🆕 240 min | Límites de frecuencia |
| `TX_EVERY_CYCLE` | 🆕 `true` | Transmitir en cada ciclo (turno del gateway) |
| `USE_GATEWAY_TIMER` | `true` | Aplicar la frecuencia del gateway |
| `HEARTBEAT` | 1 h | Máximo sin transmitir |
| `DELTA_T` | 0.5 °C | Cambio de temperatura que se transmite |
| `DELTA_HR` | 0.5 % | Cambio de humedad que se transmite |
| `MAX_TX_ATTEMPTS` | 🆕 3 | Intentos por transmisión |
| `ACK_BASE_MS` / `ACK_PER_HOP_MS` | 🆕 2000 / 2400 ms | Espera de confirmación según saltos |
| `RETRY_MIN_S` / `RETRY_MAX_S` | 🆕 3 / 8 s | Pausa entre intentos |
| `PKT_LEN` | 64 | Longitud máxima de trama |
