# Nodo LoRa PT (DTA-PT-01) — v1.1

Sensor analógico de presión (aire / agua / aceite) con RFM95 sobre ATmega328 (Arduino Pro Mini) y bajo consumo.
Funciona con el [Gateway Universal](../DTA_LoRa_Gateway_Universal_v1.1/README.md), directo o a través de hasta 5
[repetidores](../DTA_LoRa_Repetidor_v1.1/README.md).

- Sketch: `DTA_LoRa_PT_v1.1.ino` · Núcleo común: `nodoLoRa.h`, `identidad.h`, `miscelaneas.h` (idénticos en todos los nodos v1.1)
- Especificaciones: [`spec/`](spec/README.md) · Batería de pruebas: [`test/`](test/README.md)
- Librerías: LoRa (sandeepmistry), LowPower (rocketscream)

> Este README se actualiza con cada cambio del proyecto. 🆕 = funcionalidad nueva.
> Versión: `v1.aammdd` + consecutivo del día (`FW_VERSION` en `configuracion.h`; se muestra al arrancar).

**Versión actual: `v1.261221002`** · Pruebas: 36

## Historial de versiones

### v1.261221002 — 2026-12-21 · Presión con código de error

#### Cambios (D-P03)
- 🆕 Sensor desconectado (ADC < 20) o en corto con Vcc (ADC > 1020) → psi **`-1`** (antes 0 o el tope, como si
  fueran lecturas). Reglas comunes (REQ-186): T −30 a 85 °C o **−127** (no presente / falla); Hr 0–100 % o **−1** (falla); presión **−1** (falla); WM 0–240 cb.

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
- 🆕 **Nomenclatura de sensores** (D-N10, REQ-172; tabla en [`3G/README.md`](../README.md)). Este nodo es **PT · DTA-PT-01**, presión de agua (antes PSI): la trama pasa
  a `DTA-PT-0x…` (antes `DTA-PSI-0x…`; el gateway v1.261220009 acepta las dos). Carpeta renombrada:
  `DTA_LoRa_Node_PSI_v1.1` → `DTA_LoRa_PT_v1.1`. Los valores no cambian (`psi,-1,-1,Vcc`).
- ⚠ Requiere el Gateway Universal v1.261220009 o posterior: los anteriores no reconocen `DTA-PT`.
- Código de tipo del Id de prueba: 1 WM, 2 PT, 3 HT, 4 SCT (5–9 reservados: WM3, NS, NS5, CP, CP2).

### v1.261220004 — 2026-12-20 · Id de prueba hexadecimal

#### Problemas resueltos
- El Id de prueba de la v1.261220003 (`0xPSI001`) no era hexadecimal y obligaba a cambiar el gateway y el alta de PWA3.

#### Nuevo
- 🆕 **Id de prueba `0x7E572<NNN>`** (D-N09): `7E57` ("TEST") + código de tipo (`TEST_TYPE_CODE`: 1 WM, 2 PSI,
  3 SHT, 4 SCT) + `TEST_NUM` de 3 dígitos. Este nodo: `DTA-PSI-0x7E572001`. Es hexadecimal: funciona con cualquier
  Gateway Universal v1.1, el repetidor y el servidor sin cambios.
- Se vuelve a exigir Id hexadecimal (D-N07). El Id aleatorio de EEPROM nunca empieza con `7E57`.

### v1.261220003 — 2026-12-20 · Modo de prueba

#### Nuevo
- 🆕 **Modo de prueba** (`TEST true` en `configuracion.h`, D-N09): el nodo se identifica como `DTA-PSI-0xPSI001`
  (`TEST_NUM` cambia el número: `PSI002`, `PSI003`...) y envía valores simulados que cambian en cada envío
  (presión 30–50 psi; Vcc 3.8–4.2 V). No usa los sensores ni el Id de la EEPROM. Sirve para probar en banco el gateway,
  los repetidores y el servidor: basta con dar de alta `0xPSI001` en el sistema.
- 🆕 `identidad.h` acepta el Id de prueba (`<TIPO><NNN>`) además del hexadecimal; `miscelaneas.h` agrega
  `mockValue()` y `reportedVcc()` (núcleo común, igual en todos los nodos).
- Requiere el Gateway Universal **v1.261220004** o posterior (los anteriores rechazan los Id que no son hexadecimales).

### v1.261220002 — 2026-12-20 · Turnos y 4 repetidores
- 🆕 **Turnos** (D-N08): duerme exactamente `Frec` minutos, que el gateway v1.261220002 calcula para que transmita antes de cada envío al servidor. Sin variación aleatoria.
- 🆕 Espera de la confirmación de 2 s + **2.4 s por salto** (11.6 s con 4 repetidores).
- 🆕 Espera aleatoria de 0–60 s al encender.
- Nota del servidor: el PSI va en sistemas de tipo `Sensor` (4 valores: `psi,-1,-1,Vcc`); el servidor acepta `psi` entre 0 y 240.

### v1.261220001 — 2026-12-20 · Cambios `DTA_LoRa_Node_PSI_v1` → v1.1

#### Problemas resueltos
- El Gateway Universal descartaba sus tramas: Id `0x0001` (contiene `0x0`), 4 campos y presión mayor que 100.
  Resuelto en el gateway v1.261220001 con la trama estándar.
- **Mismo Id en todos los nodos PSI** (`0001` fijo en el código).
- **Retransmisión sin fin:** sin confirmación, `loop()` volvía a transmitir de inmediato, para siempre (canal ocupado y batería agotada).
- Espera de la confirmación de 5–10 s: no alcanza con repetidores.
- `while(10)` colgaba el nodo si el radio no arrancaba; `delay(5000)` antes de dormir.
- `String` en la trama; arreglo de 30 `float` para la mediana.

#### Nuevo
- 🆕 **Núcleo común** con el nodo WM (D-N01): mismo protocolo, confirmación, reintentos y sueño en todos los nodos.
- 🆕 **Id único persistente** (D-P01): aleatorio de 8 dígitos guardado en EEPROM la primera vez, o `NODE_FIXED_ID`.
- 🆕 **Espera según los saltos** (D-N03), **3 intentos con pausa aleatoria** (D-N04) y sueño con ± 24 s al azar (D-N05).
- 🆕 Calibración en `configuracion.h` (`PSI_ADC_LO/HI`, `PSI_VAL_LO/HI`, `PSI_MAX`).
- Se quitan `estadisticas.h`, `sensorDS.h`, `sensorSHT4.h` y los perfiles de suelo, que no se usaban (D-P02).

## Compatibilidad
- Gateway: `DTA_LoRa_Gateway_Universal_v1.1` desde **v1.261220001**. Repetidor: `DTA_LoRa_Repetidor_v1.1`.
- Servidor: mismos valores que la v1 (`psi,-1,-1,Vcc`). ⚠ **El Id cambia**: darlo de alta con el que muestra el monitor
  serie al arrancar, o poner `NODE_FIXED_ID "0001"` para conservar el del equipo actual.

## Pendientes
- **Compilar en el IDE y revisar la RAM libre** (criterio ≥ 47 %) y probar en placa con el gateway, directo y con repetidor.
- Calibración de cada transductor (la v1 tenía un comentario para el equipo 0x0002 con los mismos puntos).
