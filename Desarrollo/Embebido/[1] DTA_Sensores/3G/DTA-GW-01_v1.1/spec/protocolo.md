# Protocolo

## Radio LoRa

915 MHz · 125 kHz · SF9 · CR 4/5 · 20 dBm. Debe coincidir con los nodos.

## Trama de datos (nodo → gateway) — estándar v1.1 (D-041) 🆕

```
DTA-<TIPO>-0x<Id>,d,<TTL>,<V1>[,<V2>,<V3>,<V4>],<Vcc>,<CS>
```

🆕 `<TIPO>` es el Id de la nomenclatura (REQ-172, D-051; tabla en [`3G/README.md`](../../README.md)): `WM`, `WM3`,
`HT`, `PT`, `NS`, `NS5`, `CP`, `CP2`, `SCT`. Se siguen aceptando `SHT` (= `HT`) y `PSI` (= `PT`). El tipo se compara completo.

| Tipo | Valores | Reglas |
|---|---|---|
| `WM` | Ms, Hr, T | Ms 0–240 cb, Hr 0–100 % (−1 = sin sensor de humedad / falla), T 🆕 −30–85 °C o −127 (no presente / falla, D-054) |
| `WM3` | Ms1, Ms2, Ms3, Hr, T | Ms 0–240 cb (enteros), Hr 0–100 % (−1), T 🆕 −30–85 °C o −127 (D-054) |
| `HT` / `SHT` | Hr, T | Hr 0–100 % o −1 (falla), T 🆕 −30–85 °C o −127 (falla, D-054) |
| `PT` / `PSI` | psi, −1, −1 | psi 0–`PSI_MAX` o −1 (falla) |
| `SCT` | Irms1, Irms2 | −1–100 A |
| Otros (`NS`, `NS5`, `CP`, `CP2`…) | 1 a 5 | Números en [`VAL_MIN`, `VAL_MAX`] |

| Campo | Validación del gateway |
|---|---|
| Encabezado | Empieza con `DTA-`; Id hexadecimal de 1 a 16 dígitos, distinto de 0 (`0x0001` es válido); los nodos en modo de prueba usan `0x7E57<tipo><NNN>` (p. ej. `0x7E571001`; D-048) |
| Tipo | `a` o `d` (solo `d` se procesa; las `a` se ignoran sin mensaje) |
| TTL | 0–5: saltos restantes. 5 = directo del nodo; cada repetidor resta 1 |
| Valores | 1 a 4 (`MAX_VALUES`), todos numéricos (`-12.5`, `120`). Rangos por tipo (abajo) |
| Vcc | Último campo antes del CS: 2.0–6.0 V |
| CS | Suma ASCII de todo hasta la última coma (incluida) |
| Caracteres | Solo texto imprimible (0x20–0x7E) |

| Tipo (inicio de `<TIPO>`) | Valores | Rangos |
|---|---|---|
| `SHT` | Hr, T | Hr −1–100 (`-1` = sensor en falla) · T −25.0–75.0 °C |
| `SCT` | Irms1, Irms2 | −1–100 |
| `WM` 🆕 | Ms, Hr, T | Ms −1–255 cb (240 corto, 255 abierto) · Hr −1–100 · T −40–85 °C o −999 (nunca leída) |
| `PSI` 🆕 | psi, −1, −1 | psi −1–1000 |
| Otro 🆕 | 1 a 4 | −999–9999 |

- Se guarda todo lo que hay entre el TTL y el CS (`V1,…,Vcc`, máximo 23 caracteres) en la posición del sensor.
- Longitud máxima: 63 caracteres (`PKT_LEN` 64). La más larga real, WM con Id DS18B20 de 16 dígitos
  (`DTA-WM-0x28FF4A1B2C3D4E5F,d,5,255,100,-999.0,3.3,NNNN`), mide 52 ≈ 330 ms de aire a SF9/125 kHz.

### Copias del mismo dato (repetidores, D-042) 🆕

| Llega | El gateway |
|---|---|
| Dato nuevo (firma distinta, o igual pero más de 20 s después) | Lo guarda (`lo = 1`) y confirma |
| Misma firma < 20 s y < 3 s desde la última confirmación | Copia por otro camino: la ignora |
| Misma firma < 20 s y ≥ 3 s desde la última confirmación | Retransmisión del nodo: confirma de nuevo (no lo cuenta como dato nuevo) |

## Confirmación (gateway → nodo)

```
<encabezado recibido>,a,TTL,Frec,CS
```

- 🆕 `Frec` = **minutos hasta el turno del sensor** (D-045), de 1 a 240. En régimen es casi el periodo del gateway
  (con modo 10: 9, 10 u 11). Los nodos lo usan como siempre: minutos hasta la siguiente lectura. Antes: `modo / 2`.
- TTL siempre 5: los repetidores lo bajan en cada salto y el nodo calcula los saltos como `5 − TTL` recibido.
- Se envía 500 ms (`ACK_DELAY_MS`) después de procesar la trama (tiempo para que el nodo pase a recepción). Los repetidores esperan ≥ 800 ms antes de reenviar un dato, así que la confirmación sale antes y los cancela.
- Nunca durante la sesión GSM: en ese lapso el radio duerme y el nodo retransmite.
- Solo se confirman datos (`d`) de sensores de la lista. En modo descubrimiento no se confirma.

## Petición HTTP (gateway → servidor)

```
GET http://dtaamerica.com/ws/v8/sensor.php?id=<IMEI>&data=[<datos>]&rx=<ini|Ok>&si=<RSSI>&qos=<BER>&lo=[<10 banderas>]&lr=<0|1>&cn=<w|g>
```

| Parámetro | Contenido |
|---|---|
| `id` | IMEI del módem (15 dígitos) |
| `data` | 🆕 Siempre 20 posiciones (D-046) con la **última lectura conocida** `V1,…,Vcc` (3 campos en SHT/SCT, 🆕 4 en WM/PSI), separadas por comas; posición vacía si nunca hubo lectura; `[]` si no hay ninguna (P-016) |
| `rx` | `ini` en el primer envío tras arrancar, `Ok` después |
| `si`, `qos` | GSM: RSSI y BER de `AT+CSQ`. WiFi: RSSI convertido a la escala de `AT+CSQ` (`(dBm + 113) / 2`, 0–31) y `qos=99` (D-039) |
| `lo` | 🆕 Mismas posiciones que `data`. Se omite si la URL no cabe en 530 caracteres (D-044). Antigüedad del dato por posición: `1 − k` (k = transmisiones desde el último dato nuevo). `1` nuevo, `0` mismo dato que la vez anterior, `-1`, `-2`… ciclos sin transmitir (mínimo `-99`); `0` si no hay sensor en la posición |
| `lr` | 1 si el radio LoRa inicializó, 0 si no |
| `cn` | 🆕 Canal del envío: `w` WiFi, `g` GSM (D-039) |

Ejemplo: `&lo=[0,-3,1,-2,1,0,0,0,0,0]` → sensor 1 repite el dato anterior; sensor 2 lleva 4 ciclos sin transmitir;
sensores 3 y 5 transmitieron; sensor 4 lleva 3 ciclos sin transmitir; posiciones 6–10 sin sensor.

- Si el dominio falla por DNS (GSM: código 603; WiFi: `-1`), se repite con la IP `172.102.246.22`.
- Primero por WiFi si está conectada; si no da una respuesta válida, por GSM en el mismo ciclo (D-038).
- Sin IMEI no se envía nada.

## Respuesta del servidor

```
+HTTPREAD: <n>
"<modo>"0xId1"0xId2"..."
OK
```

El servidor (v7 y v8) separa los campos con comillas (`"5"0xF46A2A5"0xF46A367"`). El gateway también acepta
comas como separador. El modo y la lista salen de `systems/<id>/settings` en Firebase.

Ejemplos reales y tamaños:

| Respuesta | Bytes |
|---|---|
| 🆕 `"144"` + 20 Ids de 16 dígitos (máximo con 20 sensores) | ≈ 385 (`AT+HTTPREAD=0,420`) |
| `"144"0x28F1D193000000A1"…"0x28F1D193000000AA"` (10 Ids de 16 dígitos) | 195 (máximo) |
| `"5"0x10B9CD49"0x10B9CE4A"0xF46A2A5"0xF46A367"0x10B9CD9C"` | 56 |
| `"0"0x10B9CD49"` | 14 |

- Se toma el texto desde la primera comilla hasta la comilla de cierre (una comilla que no va seguida de un Id).
  Lo que haya antes o después (BOM, saltos de línea, avisos de PHP) se ignora. Sin comilla de cierre la
  respuesta está incompleta y se descarta.
- La respuesta válida reemplaza el modo y la lista completa de sensores, y se guarda en EEPROM.

## Comandos AT (SIM800)

| Etapa | Comandos |
|---|---|
| Configuración (al arrancar o tras error) | `ATE0`, `AT+CFUN=1`, `AT+SAPBR=0,1`, `AT+CDNSCFG`, `AT+SAPBR=3,1,...` (CONTYPE, APN, USER, PWD), `AT+GSN`, `AT+SAPBR=2,1`, `AT+SAPBR=1,1`, `AT+SAPBR=2,1` (conexión abierta y verificada) |
| Cada ciclo | `AT+CSQ`, `AT+CREG?`, `AT+HTTPINIT`, `AT+HTTPPARA="CID",1`, `AT+HTTPPARA="URL",...`, `AT+HTTPACTION=0`, `AT+HTTPREAD=0,250`, `AT+HTTPTERM` (la conexión GPRS queda abierta). Falla de red: `AT+HTTPTERM`, configuración completa y se repite desde `AT+HTTPINIT` (D-035) |

## Enlace serie con el ESP8266 (WiFi) 🆕

SoftwareSerial a 9600 baudios en A0 (Rx) / A1 (Tx). Una línea por mensaje, terminada en `\r\n`. Solo cuentan
las líneas que empiezan con `#`; el resto (mensajes de arranque del ESP) se ignora (D-040).

| Arduino → ESP | ESP → Arduino | Uso |
|---|---|---|
| `#ST,<IMEI>` | `#ST,<estado>,<rssi>` | Estado de la WiFi. `estado`: 0 sin red configurada, 1 configurada sin conexión, 2 conectada. `rssi` en dBm (0 si no hay conexión). El IMEI se muestra en el portal. Tiempo límite: 1 s |
| `#GET,<host>,<ruta>` | `#R,<código>,<cuerpo>` | Petición `GET http://<host><ruta>` (ruta = `/ws/v8/sensor.php?id=...`). `código`: HTTP (200…), `-1` falla de conexión o DNS, `-11` tiempo agotado, `-20` sin WiFi. `cuerpo`: respuesta del servidor en una línea (saltos de línea → espacio), máximo 250 caracteres; vacío si `código ≤ 0`. Tiempo límite: 15 s |

El cuerpo se interpreta igual que la respuesta del GSM (desde la primera comilla hasta la de cierre). Por WiFi solo se acepta
el código 200; cualquier otro se trata como falla y se envía por GSM (lo que propone P-010 para el GSM).

## Punto de acceso del ESP8266 🆕

| Parámetro | Valor |
|---|---|
| Red (SSID) | `DTA-Gateway-XXXX` (XXXX: últimos 4 dígitos hex del Id del chip) |
| Clave | `dtaagricola` (`AP_PASSWORD` en el firmware del ESP) |
| Dirección | `http://192.168.4.1` (portal cautivo: el celular lo abre solo) |
| Páginas | `/` bienvenida, estado y formulario · `/guardar` (POST: ssid, clave) · `/olvidar` borra la red guardada |

## Turnos (D-045) 🆕

| Parámetro | Valor |
|---|---|
| Ventana de turnos | Mitad del periodo anterior a cada envío al servidor (modo 10: de 5 a 2 min antes) |
| Fin de la ventana | `SLOT_GUARD_S` = 120 s antes del envío (3 intentos por 4 repetidores ≈ 50 s) |
| Turno de la posición i | Repartidos de forma pareja en la ventana; la posición 0 es la más cercana al envío |
| `Frec` | Minutos hasta el turno, redondeados, corregidos por el desvío del reloj del nodo |
| Nodo que ya transmitió en la ventana | Su siguiente turno es el del envío siguiente (no se le pide otra lectura) |
| Desvío del reloj | Tiempo real entre dos datos / (`Frec` × 60 s), promedio móvil 1/4, límite ±25 % |
