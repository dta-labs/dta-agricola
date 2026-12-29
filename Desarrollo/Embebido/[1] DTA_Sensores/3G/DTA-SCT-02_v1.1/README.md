# Nodo LoRa SCT — v1.1

Sensor de corriente eficaz en 2 fases (SCT-013 con EmonLib) con RFM95 sobre ATmega328 (Arduino Pro Mini) y bajo
consumo. Funciona con el [Gateway Universal](../DTA_LoRa_Gateway_Universal_v1.1/README.md), directo o a través de
hasta 5 [repetidores](../DTA_LoRa_Repetidor_v1.1/README.md).

- Sketch: `DTA_LoRa_SCT_v1.1.ino` · Núcleo común: `nodoLoRa.h`, `identidad.h`, `miscelaneas.h` (idénticos en todos los nodos v1.1)
- Especificaciones: [`spec/`](spec/README.md) · Batería de pruebas: [`test/`](test/README.md)
- Librerías: LoRa (sandeepmistry), LowPower (rocketscream), EmonLib

> Este README se actualiza con cada cambio del proyecto. 🆕 = funcionalidad nueva.
> Versión: `v1.aammdd` + consecutivo del día (`FW_VERSION` en `configuracion.h`; se muestra al arrancar).

**Versión actual: `v1.261221001`** · Pruebas: 37

## Historial de versiones

### v1.261221001 — 2026-12-21 · El nodo ya no se queda sin transmitir

#### Problemas resueltos (D-N11)
- 🆕 **El radio se configura de nuevo en cada ciclo** (antes solo al arrancar). Una caída de tensión breve (el pico de
  ~120 mA al transmitir a 20 dBm, el regulador del Pro Mini, la batería de 3.7 V con el panel solar) reinicia el RFM95
  sin reiniciar el microcontrolador: el radio vuelve a modo FSK / 434 MHz y el nodo seguía "transmitiendo" sin que
  nadie lo escuchara. Cuesta ~30 ms por ciclo.
- 🆕 **Transmisión sin bloqueo**: `endPacket()` de la librería espera sin límite el aviso de "transmitido"; si el radio
  se reinicia a media transmisión ese aviso no llega y el nodo quedaba colgado hasta desconectarlo. Ahora se transmite
  con `endPacket(true)` y se espera el tiempo en el aire calculado (`airtimeMs()`, 63 bytes ≈ 0.41 s).

### v1.261220005 — 2026-12-20 · Nomenclatura nueva

#### Nuevo
- 🆕 **Nomenclatura de sensores** (D-N10, REQ-172; tabla en [`3G/README.md`](../README.md)). El SCT conserva su nombre y su trama (`DTA-SCT-0x…`); solo cambia el
  núcleo común.
- Código de tipo del Id de prueba: 1 WM, 2 PT, 3 HT, 4 SCT (5–9 reservados: WM3, NS, NS5, CP, CP2).

### v1.261220004 — 2026-12-20 · Id de prueba hexadecimal

#### Problemas resueltos
- El Id de prueba de la v1.261220003 (`0xSCT001`) no era hexadecimal y obligaba a cambiar el gateway y el alta de PWA3.

#### Nuevo
- 🆕 **Id de prueba `0x7E574<NNN>`** (D-N09): `7E57` ("TEST") + código de tipo (`TEST_TYPE_CODE`: 1 WM, 2 PSI,
  3 SHT, 4 SCT) + `TEST_NUM` de 3 dígitos. Este nodo: `DTA-SCT-0x7E574001`. Es hexadecimal: funciona con cualquier
  Gateway Universal v1.1, el repetidor y el servidor sin cambios.
- Se vuelve a exigir Id hexadecimal (D-N07). El Id aleatorio de EEPROM nunca empieza con `7E57`.

### v1.261220003 — 2026-12-20 · Modo de prueba

#### Nuevo
- 🆕 **Modo de prueba** (`TEST true` en `configuracion.h`, D-N09): el nodo se identifica como `DTA-SCT-0xSCT001`
  (`TEST_NUM` cambia el número: `SCT002`, `SCT003`...) y envía valores simulados que cambian en cada envío
  (fase 1 4–12 A, fase 2 2–8 A o `-1` con `SCT_CHANNELS 1`; Vcc 3.8–4.2 V). No usa los sensores ni el Id de la EEPROM. Sirve para probar en banco el gateway,
  los repetidores y el servidor: basta con dar de alta `0xSCT001` en el sistema.
- 🆕 `identidad.h` acepta el Id de prueba (`<TIPO><NNN>`) además del hexadecimal; `miscelaneas.h` agrega
  `mockValue()` y `reportedVcc()` (núcleo común, igual en todos los nodos).
- Requiere el Gateway Universal **v1.261220004** o posterior (los anteriores rechazan los Id que no son hexadecimales).

### v1.261220002 — 2026-12-20
- 🆕 **1 o 2 sensores SCT-013** (`SCT_CHANNELS`): con uno solo (A0), la fase 2 se envía como `-1`, que el servidor
  (`WS/v8` REQ-170, sistemas `type = "SCT"`) toma como fase sin sensor.

### v1.261220001 — 2026-12-20 · Núcleo común, turnos y repetidores

#### Problemas resueltos
- **Mismo Id en todos los SCT** (`42000001` fijo en el código): dos SCT en el mismo gateway se confundían.
- **`float i_actual[0]`:** arreglo de tamaño 0; las dos fases se escribían fuera de la memoria reservada.
- `wdt_enable(WDTO_8S)` (el watchdog no funciona en los Pro Mini del proyecto) y `while(10)` si el radio no arrancaba.
- Hasta 11 intentos con 30 s de espera cada uno (más de 5 min con el radio encendido) sin pausa entre intentos.
- Ignoraba el `Frec` del gateway (estaba comentado). `String` en la trama y el Id. Variables sin uso (`nextWake`, `interval`).
- El encabezado del monitor decía `Hr,T` en lugar de `Irms1,Irms2`.

#### Nuevo
- 🆕 **Núcleo común** con los nodos WM y PSI (D-N01): trama estándar, confirmación, reintentos y sueño.
- 🆕 **Id único persistente** en EEPROM, o `NODE_FIXED_ID` (D-S01).
- 🆕 **Turnos** (D-N08): transmite en cada ciclo, en el turno que asigna el gateway, antes de cada envío al servidor.
- 🆕 Espera de la confirmación de 2 s + 2.4 s por salto; 3 intentos con pausa aleatoria de 3–8 s.
- `lora.h` ya no se usa (se dejó vacío; se puede borrar).

## Compatibilidad
- Gateway: `DTA_LoRa_Gateway_Universal_v1.1` desde **v1.261220002**. Repetidor: `DTA_LoRa_Repetidor_v1.1`.
- Misma trama que antes (`Irms1,Irms2,Vcc` con 1 decimal). ⚠ **El Id cambia**: darlo de alta con el que muestra el
  monitor al arrancar, o poner `NODE_FIXED_ID "42000001"` en el equipo ya instalado.
- Servidor: `WS/v8` (REQ-170, Gateway Universal ≥ v1.261220006) (`updateSctDB.php`): dar de alta el sistema con `type = "SCT"`.

## Pendientes
- **Compilar en el IDE y revisar la RAM libre** (criterio ≥ 47 %) y probar en placa.
