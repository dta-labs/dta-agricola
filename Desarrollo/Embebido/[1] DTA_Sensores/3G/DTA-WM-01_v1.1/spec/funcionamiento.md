# Funcionamiento — Nodo WM v1.1

## Sensores

| Sensor | Pines | Valor |
|---|---|---|
| Irrómetro Watermark | A0 (lectura), A1 / D4 (excitación alterna) | Ms: tensión de humedad del suelo en cb |
| DS18B20 (opcional) | D3 | T (°C). Sin humedad: Hr = −1 |
| SHT4x (opcional, si no hay DS) | I²C (A4/A5) | Hr (%) y T (°C) |

Trama: `DTA-WM-0x<Id>,d,5,<Ms>,<Hr>,<T>,<Vcc>,<CS>`, p. ej. `DTA-WM-0x28FF4A1B2C3D0E5F,d,5,45.00,63,8.4,3.3,4321`
(perfil `Sensor` del servidor: `Ms` 2 decimales, `Hr` entero, `T` 1 decimal o `-1`, Vcc 1 decimal).

- **Id** = dirección del DS18B20 (16 dígitos) o, si no hay DS, número de serie del SHT4x. Sin sensor de ambiente no hay
  Id y el nodo no transmite; lo vuelve a buscar en cada ciclo.
- **T**: si el DS no da una lectura válida en 3 intentos se envía la anterior; `-1` si nunca hubo una (convención del servidor).
- **Ms**: con 2 decimales (`120.00`, lo exige el servidor). 0–239 cb lectura válida · 240 cortocircuito · 255 circuito abierto (el servidor descarta 255).
- `TEST true` (modo de prueba, D-N09): Id `0x7E571001` (`TEST_NUM`), Ms 10–50 cb, Hr 40–60 %, T 10–20 °C y Vcc 3.8–4.2 V simulados, distintos en cada envío; no usa los sensores.

## Núcleo común (`nodoLoRa.h`, `identidad.h`, `miscelaneas.h`)

Estos tres archivos son **idénticos en todos los nodos v1.1** (`DTA_LoRa_WM_v1.1`, `DTA_LoRa_PT_v1.1`, `DTA_LoRa_SCT_v1.1`). Cada
nodo solo agrega su configuración, sus sensores y cómo arma los valores. `run_tests` avisa si las copias difieren.

### Ciclo

1. Lee los sensores y arma los valores (`V1,…,Vcc`).
2. `sendData()`: transmite la trama estándar y espera la confirmación; hasta **3 intentos** con una pausa aleatoria de
   **3–8 s** (radio y micro dormidos) entre intentos. La pausa cubre los segundos en que el gateway no escucha porque
   está enviando al servidor.
3. `sleepCycle()`: duerme **exactamente** `nodeTimer` minutos (ciclos de 8 s). `Frec` es el turno que asigna el gateway
   (D-N08), así que ya no hace falta variación aleatoria; el desvío del reloj lo corrige el gateway.
4. Al encender (`startupDelay()`): espera aleatoria de 0–60 s, por si muchos nodos arrancan juntos tras un corte de luz.

### Trama y confirmación

```
Dato:          DTA-<TIPO>-0x<Id>,d,5,<V1>[,<V2>,<V3>,<V4>],<Vcc>,<CS>
Confirmación:  DTA-<TIPO>-0x<Id>,a,<TTL>,<Frec>,<CS>
```

- Protocolo completo: [protocolo del gateway](../../DTA_LoRa_Gateway_Universal_v1.1/spec/protocolo.md).
- Trama de hasta 63 caracteres (`FRAME_LEN` 64); valores de hasta 23 (`PAYLOAD_LEN` 24).
- La confirmación es válida solo si el encabezado es exactamente el del nodo (`0xA1` no acepta la de `0xA12`), el TTL
  está entre 0 y 5 y el checksum es correcto. Las demás tramas (incluido su propio dato reenviado por un repetidor) se ignoran.
- `Frec` = minutos hasta el turno del nodo (D-N08), limitado a 1–240.

### Espera de la confirmación según los saltos

`espera = 2 s + 2.4 s × saltos`, con `saltos = 5 − TTL` de la última confirmación recibida.

| Saltos | Espera |
|---|---|
| 0 (directo) | 2.0 s |
| 1 | 4.4 s |
| 3 | 9.2 s |
| 4 | 11.6 s (peor caso real ≈ 9.3 s) |
| 5 | 14.0 s |

Al arrancar, o tras un ciclo sin confirmación, se supone el máximo (5 saltos) y se vuelve a aprender.

### Id del nodo (`identidad.h`)

- Hexadecimal de 1 a 16 dígitos, distinto de 0, en mayúsculas: `DTA-<TIPO>-0x<Id>`.
- Sale del sensor instalado (DS18B20, SHT4x) o, en nodos sin sensor con número de serie, de un número aleatorio de
  8 dígitos que se genera **una sola vez** y se guarda en EEPROM (direcciones 0–5: marca `0xD5`, Id, CRC-8).
  No cambia al volver a cargar el sketch; si la EEPROM se borra, se genera otro (hay que darlo de alta de nuevo).

### Modo de prueba (`TEST`, D-N09)

- `TEST true` en `configuracion.h`: Id hexadecimal `7E57` + código de tipo + número (`DTA-WM-0x7E571001`,
  `DTA-PSI-0x7E572001`, `DTA-SCT-0x7E574001`; `TEST_NUM` cambia el número, `TEST_TYPE_CODE` el tipo) y valores simulados que cambian en cada envío (onda triangular de 20 pasos,
  `mockValue()`); Vcc simulada 3.8–4.2 V. No usa los sensores ni la EEPROM.
- Para probar en banco: dar de alta el Id de prueba en el sistema (o usar el modo descubrimiento). Requiere el Gateway
  Universal v1.1 (cualquier versión): el Id es hexadecimal.

### Radio

915 MHz · 125 kHz · SF9 · CR 4/5 · 20 dBm. Si no arranca (5 intentos) no se cuelga: se reintenta en el siguiente ciclo.

### Sin watchdog

No se usa `wdt_enable`: en los Pro Mini del proyecto el bootloader queda reiniciándose tras un reinicio por watchdog.

### Parámetros del núcleo

| Constante | Valor | Descripción |
|---|---|---|
| `TTL_MAX` | 5 | Saltos máximos |
| `TX_RETRIES` | 3 | Intentos por ciclo |
| `ACK_BASE_MS` / `ACK_PER_HOP_MS` | 2000 / 2400 | Espera de la confirmación |
| `RETRY_MIN_S` / `RETRY_MAX_S` | 3 / 8 | Pausa entre intentos |
| `DEFAULT_TIMER` | 5 | Minutos hasta la primera confirmación |
| `TIMER_MAX` | 240 | Máximo de `Frec` |
| `STARTUP_MAX_S` | 60 | Espera aleatoria al encender |
