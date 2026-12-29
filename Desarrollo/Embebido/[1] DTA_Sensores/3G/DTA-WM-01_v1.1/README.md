# Nodo LoRa WM (DTA-WM-01) — v1.1

Sonda de humedad de suelo (Irrómetro Watermark) con humedad y temperatura ambiente (SHT4x o DS18B20), RFM95 sobre
ATmega328 (Arduino Pro Mini) con bajo consumo. Funciona con el
[Gateway Universal](../DTA_LoRa_Gateway_Universal_v1.1/README.md), directo o a través de hasta 5
[repetidores](../DTA_LoRa_Repetidor_v1.1/README.md).

- Sketch: `DTA_LoRa_WM_v1.1.ino` · Núcleo común: `nodoLoRa.h`, `identidad.h`, `miscelaneas.h` (idénticos en todos los nodos v1.1)
- Especificaciones: [`spec/`](spec/README.md) · Batería de pruebas: [`test/`](test/README.md)
- Librerías: LoRa (sandeepmistry), LowPower (rocketscream), OneWire, DallasTemperature, Adafruit SHT4x

> Este README se actualiza con cada cambio del proyecto. 🆕 = funcionalidad nueva.
> Versión: `v1.aammdd` + consecutivo del día (`FW_VERSION` en `configuracion.h`; se muestra al arrancar).

**Versión actual: `v1.261221002`** · Pruebas: 43

## Historial de versiones

### v1.261221002 — 2026-12-21 · Códigos de error

#### Cambios (D-W06)
- 🆕 Reglas comunes (REQ-186): T −30 a 85 °C o **−127** (no presente / falla); Hr 0–100 % o **−1** (falla); presión **−1** (falla); WM 0–240 cb.
- T fuera de −30 a 85 °C → `-127` (antes se recortaba al extremo y parecía una lectura real).
- DS18B20 sin lectura válida en 3 intentos → `-127` (antes se repetía la lectura anterior). Válido: −30 a < 85 °C
  (85.0 exacto es el valor de encendido del DS).
- SHT4x que no responde → T `-127` y Hr `-1` (antes se repetían los valores anteriores).

### v1.261221001 — 2026-12-21 · El nodo ya no se queda sin transmitir

#### Problemas resueltos (D-N11)
- 🆕 **El radio se configura de nuevo en cada ciclo** (antes solo al arrancar). Una caída de tensión breve (el pico de
  ~120 mA al transmitir a 20 dBm, el regulador del Pro Mini, la batería de 3.7 V con el panel solar) reinicia el RFM95
  sin reiniciar el microcontrolador: el radio vuelve a modo FSK / 434 MHz y el nodo seguía "transmitiendo" sin que
  nadie lo escuchara. Cuesta ~30 ms por ciclo.
- 🆕 **Transmisión sin bloqueo**: `endPacket()` de la librería espera sin límite el aviso de "transmitido"; si el radio
  se reinicia a media transmisión ese aviso no llega y el nodo quedaba colgado hasta desconectarlo. Ahora se transmite
  con `endPacket(true)` y se espera el tiempo en el aire calculado (`airtimeMs()`, 63 bytes ≈ 0.41 s).

#### Problemas resueltos (D-W05, D-N12)
- 🆕 La temperatura **nunca leída** se envía como **`-127`** (antes `-1`). `-1` es también una temperatura real —y
  frecuente en invierno—: el servidor no podía distinguirlas. Requiere el gateway ≥ v1.261221001 (acepta −127 en WM).
- 🆕 **I2C con tiempo límite** (25 ms) para el SHT4x: la librería `Wire` esperaba sin límite si el bus se trababa y el
  nodo se colgaba. Si la lectura del SHT4x falla, se conservan los valores anteriores.

### v1.261220006 — 2026-12-20 · Rangos de la trama WM

#### Nuevo (D-W04)
- 🆕 La trama respeta los rangos que valida el gateway v1.261220010: Ms 0–240 cb, Hr 0–100 % (−1 si el sensor de
  ambiente es un DS18B20), T −25–85 °C. Los valores fuera de rango se limitan al extremo (el gateway descarta la
  trama completa si uno se sale).
- El circuito abierto se envía como **240** (antes 255), igual que el cortocircuito: los dos son "error" para el
  servidor y PWA3.

### v1.261220005 — 2026-12-20 · Nomenclatura nueva

#### Nuevo
- 🆕 **Nomenclatura de sensores** (D-N10, REQ-172; tabla en [`3G/README.md`](../README.md)). Este nodo es **WM · DTA-WM-01**, tensiómetro sin base; la trama no cambia
  (`DTA-WM-0x…`). Carpeta renombrada: `DTA_LoRa_Node_v1.1` → `DTA_LoRa_WM_v1.1`.
- Código de tipo del Id de prueba: 1 WM, 2 PT, 3 HT, 4 SCT (5–9 reservados: WM3, NS, NS5, CP, CP2).

### v1.261220004 — 2026-12-20 · Id de prueba hexadecimal

#### Problemas resueltos
- El Id de prueba de la v1.261220003 (`0xWM001`) no era hexadecimal y obligaba a cambiar el gateway y el alta de PWA3.

#### Nuevo
- 🆕 **Id de prueba `0x7E571<NNN>`** (D-N09): `7E57` ("TEST") + código de tipo (`TEST_TYPE_CODE`: 1 WM, 2 PSI,
  3 SHT, 4 SCT) + `TEST_NUM` de 3 dígitos. Este nodo: `DTA-WM-0x7E571001`. Es hexadecimal: funciona con cualquier
  Gateway Universal v1.1, el repetidor y el servidor sin cambios.
- Se vuelve a exigir Id hexadecimal (D-N07). El Id aleatorio de EEPROM nunca empieza con `7E57`.

### v1.261220003 — 2026-12-20 · Modo de prueba

#### Problemas resueltos
- El modo de prueba anterior usaba un Id hexadecimal fijo (`A1B2C3D4`) que podía confundirse con un nodo real, y
  seguía leyendo el Watermark.

#### Nuevo
- 🆕 **Modo de prueba** (`TEST true` en `configuracion.h`, D-N09): el nodo se identifica como `DTA-WM-0xWM001`
  (`TEST_NUM` cambia el número: `WM002`, `WM003`...) y envía valores simulados que cambian en cada envío
  (Ms 10–50 cb, Hr 40–60 %, T 10–20 °C; Vcc 3.8–4.2 V). No usa los sensores. Sirve para probar en banco el gateway,
  los repetidores y el servidor: basta con dar de alta `0xWM001` en el sistema.
- 🆕 `identidad.h` acepta el Id de prueba (`<TIPO><NNN>`) además del hexadecimal; `miscelaneas.h` agrega
  `mockValue()` y `reportedVcc()` (núcleo común, igual en todos los nodos).
- Requiere el Gateway Universal **v1.261220004** o posterior (los anteriores rechazan los Id que no son hexadecimales).

### v1.261220002 — 2026-12-20 · Turnos y 4 repetidores

#### Problemas resueltos
- **`Ms` sin decimales:** v1.261220001 enviaba `120` y el servidor (perfil `Sensor`) exige `120.00`, como enviaba la v1: el bloque del sensor se descartaba (D-W03).
- `T = -999.0` cuando el DS nunca dio lectura: el servidor descartaba el bloque completo. Ahora `-1` (no medida).

#### Nuevo
- 🆕 **Turnos** (D-N08): duerme exactamente `Frec` minutos, que el gateway v1.261220002 calcula para que transmita antes de cada envío al servidor. Sin variación aleatoria.
- 🆕 Espera de la confirmación de 2 s + **2.4 s por salto** (11.6 s con 4 repetidores).
- 🆕 Espera aleatoria de 0–60 s al encender.

### v1.261220001 — 2026-12-20 · Cambios `DTA_LoRa_Node_v1` → v1.1

#### Problemas resueltos
- El Gateway Universal descartaba sus tramas (4 campos y `Ms` hasta 255): resuelto en el gateway v1.261220001 con la trama estándar.
- `TEST` estaba en `true`: el nodo transmitía con el Id `NODOTEST` (no hexadecimal, el gateway lo rechaza) y T = 12.5 fija.
- `wdt_enable(WDTO_8S)`: el watchdog no funciona en los Pro Mini del proyecto. Se elimina.
- `while(10)` colgaba el nodo si el radio no arrancaba.
- Espera fija de 30 s por la confirmación (3 intentos seguidos = hasta 90 s con el radio en recepción).
- **Watermark:** con la resistencia como `int` (16 bits), un circuito abierto (≥ 35 kΩ) se desbordaba y se informaba como
  cortocircuito (240 cb); una resistencia infinita daba 0 cb (suelo saturado); entre ~31 y 35 kΩ la fórmula superaba 255 cb.
- `String` en la trama, el Id y los sensores (fragmentación de memoria).

#### Nuevo
- 🆕 **Núcleo común** con el nodo PSI (D-N01): mismo protocolo, confirmación, reintentos y sueño en todos los nodos.
- 🆕 **Espera según los saltos** (D-N03): 2 s directo, +2.1 s por repetidor (12.5 s con 5); aprende los saltos de cada confirmación.
- 🆕 **3 intentos con pausa aleatoria de 3–8 s** (D-N04) y sueño con ± 24 s al azar (D-N05).
- 🆕 Watermark: 0–239 cb lectura válida, 240 corto, 255 abierto (D-W01).
- 🆕 Sin sensor de ambiente se vuelve a buscar en cada ciclo (antes solo al arrancar).
- 🆕 Minutos por defecto hasta la primera confirmación: 5 (antes 1).
- Se quitan `isIrrigationNeeded()` y el calentador del SHT4x, que no se usaban.

## Compatibilidad
- Gateway: `DTA_LoRa_Gateway_Universal_v1.1` desde **v1.261220001**. Repetidor: `DTA_LoRa_Repetidor_v1.1`.
- Servidor: mismos valores que la v1 (`Ms,Hr,T,Vcc`) y mismo Id (DS o SHT4x): no hace falta volver a dar de alta los nodos.

## Pendientes
- **Compilar en el IDE y revisar la RAM libre** (criterio ≥ 47 %) y probar en placa con el gateway, directo y con repetidor.
