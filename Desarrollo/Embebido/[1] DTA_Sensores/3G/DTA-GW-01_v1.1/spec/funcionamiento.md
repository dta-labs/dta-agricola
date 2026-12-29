# Funcionamiento

## Ciclo de trabajo

- `loop()`: atiende el radio, procesa la cola LoRa y, cada `modo` minutos
  (30 s en descubrimiento), ejecuta `comunicaciones()`.
- Al arrancar: carga la configuración de EEPROM, inicializa LoRa (5 intentos) y hace el primer envío
  (configura el GSM para leer el IMEI y luego intenta por WiFi).
- Si LoRa no inicializó, se reintenta en cada envío.

## Cola LoRa y sesión de envío

- Fuera de la sesión de envío, todas las esperas leen el radio (`loraPoll`) y los paquetes se guardan en una cola de 2
  (la ventana mientras se envía una confirmación); si está llena se cuentan como perdidos (`rxDropped`).
- **Durante la sesión de envío (WiFi o GSM) el radio duerme**: no se recibe ni se transmite LoRa (D-027). La sesión dura pocos
  segundos y el nodo retransmite si no recibe confirmación.

## Lista de sensores

- 🆕 Hasta 20 sensores (`MAX_SENSORS`, D-044, ver [capacidad.md](capacidad.md)); Id de hasta 18 caracteres, guardado como clave de 32 bits.
- 🆕 Cualquier tipo de sensor con la trama estándar (D-041), directo o a través de hasta 5 repetidores.
- Cada respuesta válida del servidor reemplaza la lista completa. Antes, se borran las lecturas de las
  posiciones cuyo Id cambia o desaparece (una lectura pendiente no se atribuye a otro sensor).
- Al salir del modo descubrimiento (modo 0 → otro) se borran todas las lecturas.
- Modo descubrimiento: los Id hexadecimales desconocidos de tramas de datos (`d`) se agregan a la lista (sin confirmar ni informar al servidor).

## Envío de datos

### Canal: WiFi primero, GSM de respaldo (D-038) 🆕

1. Si aún no hay IMEI, se configura el GSM (lee el IMEI y abre la conexión GPRS).
2. Se consulta al ESP (`#ST`). Si la WiFi está conectada, se envía por WiFi (`#GET`); si el dominio falla
   (`-1`) se repite con la IP.
3. Si la WiFi no está configurada o conectada, el ESP no responde, o la petición no trae una configuración
   válida, se envía por GSM en el mismo ciclo (como hasta ahora).
4. Mientras la WiFi funcione, el GSM no se vuelve a usar.

`commError` cuenta los ciclos sin respuesta válida **por ningún canal**.


- `data=` lleva la última lectura conocida de cada sensor (histórico); `lo=[...]` indica su antigüedad: `1 − k` (D-032).
- k aumenta en cada envío confirmado por el servidor; si el envío falla, no avanza.
- Al reemplazar un sensor en la lista se borra el histórico de esa posición.

## Errores, reconexión y reinicio

- La conexión GPRS se abre una vez al configurar el GSM y queda abierta entre envíos, como en la v1 (D-035). La apertura se confirma con `AT+SAPBR=2,1` (y `AT+CGATT=1` si hace falta). Ante una falla de red (-1, -2, 6xx) se reconfigura el GSM completo en el mismo ciclo y se reintenta; si sigue fallando, el siguiente intento es en 1 min (D-034).
- `AT+HTTPINIT` con error: `AT+HTTPTERM` y se reintenta.
- `commError` suma 1 por cada ciclo sin respuesta válida del servidor y vuelve a 0 con uno correcto.
- Con `commError ≥ 2`: configuración completa del GSM en el siguiente ciclo (incluye cerrar y reabrir la conexión).
- Con `commError ≥ 5`: reinicio por software (D-036).
- Toda espera tiene tiempo límite (5 s, o 10 s con señal débil; 20 s `SAPBR=1,1`; 30 s `HTTPACTION`) y termina
  antes si llega la respuesta o tras 200 ms sin datos (D-022).

## Pines

| Pin | Uso |
|---|---|
| A0 | 🆕 Rx del Arduino ← Tx del ESP8266 (SoftwareSerial 9600) |
| A1 | 🆕 Tx del Arduino → divisor 1k/2k → Rx del ESP8266 |
| D3 / D4 | Módem GSM (Tx / Rx, SoftwareSerial) |
| D10–D13, D2, D9 | Radio LoRa (SPI, DIO0, RST) |

## Sin LED ni watchdog externo (D-036)

A0 y A1 pasan al ESP8266: se eliminaron el LED de estado y el watchdog externo. El estado se ve en el
monitor serie y en el portal del ESP.

## EEPROM

| Dirección | Contenido |
|---|---|
| 0 | Marca `0xA7` |
| 1–83 | `Config`: `mode` (int16), `count` (uint8), `ids[10]` (uint64) |
| 84 | CRC-8 (polinomio 0x07) de `Config` |

Solo se escriben los bytes que cambian.

## Memoria RAM

| Buffer | Bytes | Dónde |
|---|---|---|
| Respuesta del módem o del ESP | 🆕 460 | Pila, solo durante `comunicaciones()` |
| Cola LoRa (2 × 64) | 128 | Global |
| 🆕 Lecturas empaquetadas (20 × 12) | 240 | Global |
| 🆕 Turnos (20 × 4) | 80 | Global |
| 🆕 Filtro de copias común (4 × 5) | 20 | Global |
| Antigüedad `lo` (20 × 1) | 20 | Global |
| Configuración (modo + 20 claves de 32 bits) | 83 | Global (y EEPROM) |

Sin `String`: no se usa el heap. Estimado de variables globales ≈ 1000 B (49 %) con 20 sensores. ⚠ Confirmar en el IDE.
Aviso `⚠ MEMORIA BAJA` si la mínima libre baja de 150 B (`RAM_WARNING`).
En el monitor: `Memoria disponible: X (mínima desde el arranque: Y)`; Y es el margen real.

## Parámetros (`configuracion.h`)

| Constante | Valor | Descripción |
|---|---|---|
| `FREQUENCY` | 915E6 | Frecuencia LoRa |
| `TTL` | 5 | Campo TTL de la confirmación |
| `LORA_INIT_RETRIES` | 5 | Intentos de inicializar LoRa |
| `DEFAULT_MODE` | 5 | Minutos entre envíos sin configuración guardada |
| `MAX_SENSORS` | 🆕 20 | Sensores por gateway |
| `DATA_POSITIONS` | 🆕 20 | Posiciones en `data=` y `lo=` (siempre 20, D-046) |
| `URL_MAX` | 🆕 530 | Largo máximo de la URL (SIM800) |
| `SLOT_GUARD_S` | 🆕 120 | Fin de la ventana de turnos antes del envío |
| `DATA_LEN` / `PKT_LEN` | 24 / 64 | Tamaños de buffer (🆕 D-041) |
| `MAX_VALUES` | 4 | 🆕 Valores por trama además de Vcc |
| `ACK_DELAY_MS` | 500 | 🆕 Espera antes de confirmar |
| `DUP_WINDOW_TICKS` / `REACK_TICKS` | 78 / 12 | 🆕 ~20 s / ~3 s (tick = 256 ms): filtro de copias (D-042) |
| `RXQ_SIZE` | 2 | Paquetes en cola |
| `RESP_SIZE` | 🆕 460 | Respuesta del módem (local) |
| `GSM_FULL_SETUP_AFTER` | 2 | Fallas seguidas antes de reconfigurar el GSM |
| `RAM_WARNING` | 150 | Aviso de memoria baja (B) |
| `TEST_MODE` | `0x00` | Modo de prueba por bits (D-050): `0x01` comunicaciones WiFi, `0x02` comunicaciones GSM, `0x04` sistema (respuesta de prueba); `0x05` = sistema + WiFi, `0x06` = sistema + GSM |
| `TEST_SERVER_RESPONSE` | `"5"0x7E571001"…` | Respuesta de prueba por defecto (modo sistema) |
| `TEST_RESPONSE_WAIT_S` | 10 | Segundos que espera la respuesta escrita en el monitor serie |
| `TEST_GATEWAY_ID` | `000000000000000` | IMEI de la URL con el servidor simulado (`0x04`, sin módem) |
| `ESP_BAUD` | 9600 | 🆕 Velocidad del enlace con el ESP8266 |
| `ESP_STATUS_MS` / `ESP_HTTP_MS` | 1000 / 15000 | 🆕 Tiempo límite de `#ST` y `#GET` |
