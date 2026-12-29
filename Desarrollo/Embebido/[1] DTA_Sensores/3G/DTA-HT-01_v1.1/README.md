# Nodo LoRa HT (DTA-HT-01) — v1.1

Nodo de temperatura y humedad relativa (SHT4x) con radio LoRa RFM95, alimentado por batería.
Envía sus lecturas al [Gateway Universal](../DTA_LoRa_Gateway_Universal_v1.1/README.md), directo o a través de
hasta 5 [repetidores](../DTA_LoRa_Repetidor_v1.1/README.md).

- Especificaciones: [`spec/`](spec/README.md)
- Batería de pruebas: [`test/`](test/README.md)

> Este README se actualiza con cada cambio del proyecto. 🆕 = funcionalidad nueva.
> Versión: `v1.aammdd` + consecutivo del día (`FW_VERSION` en `configuracion.h`; se muestra al arrancar).

**Versión actual: `v1.261221002`** · Pruebas: 60

## Historial de versiones

### v1.261221002 — 2026-12-21 · Códigos de error

#### Cambios (D-027)
- 🆕 Sensor en falla: Hr `-1` y T **`-127`** (antes `0.0`, que es una temperatura real). Lectura válida: −30 a 85 °C
  (antes −40 a 125 °C, el rango del SHT4x). Reglas comunes (REQ-186): T −30 a 85 °C o **−127** (no presente / falla); Hr 0–100 % o **−1** (falla); presión **−1** (falla); WM 0–240 cb.

### v1.261221001 — 2026-12-21 · El nodo ya no se queda sin transmitir

#### Problemas resueltos (D-026)
- 🆕 **El radio se configura de nuevo en cada ciclo** (antes solo si había fallado): una caída de tensión breve
  reinicia el RFM95 sin reiniciar el microcontrolador (vuelve a FSK / 434 MHz) y el nodo transmitía sin que nadie lo
  escuchara.
- 🆕 **Transmisión sin bloqueo** (`endPacket(true)` + espera del tiempo en el aire): `endPacket()` esperaba sin límite
  el aviso de "transmitido" y el nodo podía quedar colgado.
- 🆕 **I2C con tiempo límite** (25 ms) para el SHT4x: la librería `Wire` se colgaba si el bus se trababa.
- Sin cambios en la trama. Recordatorio: con el sensor en falla se envía Hr `-1` y T `0.0`; el servidor `WS/v8`
  (REQ-185) ya no toma ese `0.0` como temperatura.

### v1.261220004 — 2026-12-20 · Nomenclatura nueva

#### Nuevo
- 🆕 **HT · DTA-HT-01**, humedad y temperatura para invernaderos y neveras (D-025, REQ-172; tabla en
  [`3G/README.md`](../README.md)). La trama pasa a `DTA-HT-0x…` (antes `DTA-SHT-0x…`); los valores no cambian
  (`Hr,T,Vcc`). Carpeta renombrada: `DTA_LoRa_SHT_v1.1` → `DTA_LoRa_HT_v1.1`. Id de prueba `0x7E573<NNN>`.
- ⚠ Requiere el Gateway Universal v1.261220009 o posterior: los anteriores no reconocen `DTA-HT`.

### v1.261220003 — 2026-12-20 · Id de prueba hexadecimal

#### Problemas resueltos
- El Id de prueba de la v1.261220002 (`0xSHT001`) no era hexadecimal y obligaba a cambiar el gateway y PWA3.

#### Nuevo
- 🆕 **Id de prueba `DTA-SHT-0x7E573<NNN>`** (D-024): `7E57` ("TEST") + código de tipo 3 (SHT) + `TEST_NUM`, igual
  que los demás nodos. Es hexadecimal: funciona con cualquier gateway, repetidor y servidor.

### v1.261220002 — 2026-12-20 · Modo de prueba

#### Problemas resueltos
- El modo de prueba usaba la serie fija `0xF46A000` (con forma de Id real) y lecturas fijas (T = 0.3, Hr = 30):
  en el servidor no se veía si llegaban datos nuevos.

#### Nuevo
- 🆕 **Modo de prueba** (`TEST true`, D-024): Id `DTA-SHT-0xSHT001` (`TEST_NUM` cambia el número) y lecturas simuladas
  que cambian en cada ciclo: Hr 40–80 %, T −2–6 °C (para probar las alertas de helada), Vcc 3.8–4.2 V. No usa el
  sensor ni guarda el Id en EEPROM. Dar de alta `0xSHT001` en el sistema.
- Requiere el Gateway Universal **v1.261220004** o posterior.

### v1.261220001 — 2026-12-20 · Una lectura antes de cada envío al servidor

#### Problemas resueltos
- Con la variación aleatoria de ±20 % en el sueño y la transmisión solo por cambio, no estaba garantizado que el
  gateway tuviera una lectura nueva antes de cada envío al servidor.
- Espera fija de 8 s por la confirmación: no alcanzaba a través de 4 repetidores (ida y vuelta ≈ 9.3 s).
- Tras un ciclo sin confirmación hacía un solo intento: la lectura de ese ciclo podía perderse.
- `Frec` mayor que 60 se ignoraba (el gateway puede pedir 61–62 con modo 60).
- Cada cambio de `Frec` se guardaba en EEPROM (con turnos cambia ±1 min seguido).

#### Nuevo
- 🆕 **Transmite en cada ciclo, en su turno** (D-021): el gateway v1.261220002 le pide en `Frec` los minutos hasta su
  turno, antes del siguiente envío al servidor. Duerme **exactamente** `Frec` minutos (sin ±20 %; los turnos ya evitan
  que los nodos coincidan). Con `TX_EVERY_CYCLE false` vuelve a transmitir solo por cambio.
- 🆕 **Espera de la confirmación según los saltos** (D-022): 2 s + 2.4 s por repetidor (11.6 s con 4, 14 s si no se
  conoce); 3 intentos siempre, con pausa aleatoria de 3–8 s (cubre la sesión GSM del gateway).
- 🆕 `Frec` aceptada hasta 240 min; en EEPROM solo se guarda si cambia más de 2 min (D-023).
- 🆕 Espera aleatoria de 0–60 s al encender (nodos que arrancan juntos tras un corte de luz).
- La trama no cambia: compatible con los gateways anteriores.

### v1.261118001 — 2026-11-18
- **Sin zona crítica:** se transmite cuando la temperatura **o** la humedad cambian **≥ 0.5** respecto al último dato confirmado por el gateway (antes: 0.2 °C / 0.5 °C según la zona crítica, y 5 % de humedad). Siguen la primera lectura, la señal de vida (1 h) y la falla/recuperación del sensor. (D-019)
- Los cambios graduales se acumulan contra el último dato confirmado (verificado con pruebas de subidas y bajadas lentas de temperatura y humedad).

### v1.261117002 — 2026-11-17
- Watchdog eliminado: el bootloader del Pro Mini queda reiniciándose sin parar tras un reinicio por watchdog (comprobado con `test/hardware/watchdog_simple`). LowPower sigue usándolo solo para despertar. En la v1 tampoco actuaba: LowPower lo apagaba tras el primer sueño. (D-017)
- 🆕 Número de versión `FW_VERSION` (`v1.aammdd` + consecutivo), mostrado al arrancar. (D-018)

### v1.261117001 — 2026-11-17
- Vcc vuelve a 1 decimal: `updateNeveraDB.php` rechazaba el bloque completo del sensor con 2 decimales y guardaba `null`. (D-015)

### v1.261116001 — 2026-11-16 · Cambios v1 → v1.1

#### Problemas resueltos
- `TEST = true` dejaba a todos los nodos con el mismo ID y datos simulados.
- `while(10)` colgaba el nodo si LoRa fallaba.
- `random()` sin semilla: todos los nodos tenían los mismos tiempos y chocaban.
- Los cambios se comparaban contra la lectura anterior: una deriva lenta nunca se transmitía.
- La humedad nunca disparaba un envío.
- Un dato se daba por enviado aunque no hubiera confirmación.
- Si el gateway no respondía, el nodo gastaba hasta ~3.5 min de radio por ciclo (6 intentos × 30 s).
- Un sensor en falla producía el ID `0x0`: tramas rechazadas, falla invisible y batería desperdiciada.
- No se validaba `getEvent()`, así que se enviaban lecturas basura.
- El heartbeat suponía ciclos de 5 min; el jitter podía dar 0 ciclos.
- Uso de `String` (fragmentación de memoria).
- El ID se armaba con `String` y `+=` (se acumulaba si se llamaba dos veces); ahora `snprintf` con formato portable (`(unsigned long)` en `%lX`).
- Código sin uso: `nextWake`, `interval`, `jitter`, la función del calentador, `sensorType`, código después de `return`.

#### Nuevo
- 🆕 Reporte de falla del sensor con `Hr = -1`, `T = 0.0`.
- 🆕 Número de serie y frecuencia guardados en EEPROM con CRC: el nodo conserva su ID aunque falle el sensor. Al reemplazar el sensor, el ID cambia al del nuevo (el servidor debe actualizar la lista del gateway).
- 🆕 Transmisión al **salir** de la zona crítica (eliminada en v1.261118001).
- 🆕 Aplica la frecuencia enviada por el gateway (`USE_GATEWAY_TIMER`, 1–60 min).
- 🆕 Reintentos con espera creciente, y 1 solo intento si el ciclo anterior falló.
- 🆕 Reintento automático del sensor y de LoRa en cada ciclo.
- 🆕 Watchdog activo durante todo el ciclo (reemplazado en v1.261117002).
- 🆕 Vcc con 2 decimales y descarte de la primera conversión del ADC (los 2 decimales se revirtieron en v1.261117001).

#### Pruebas y documentación
- 🆕 Carpeta `spec/` con protocolo, funcionamiento, funciones y decisiones.
- 🆕 Batería de pruebas `test/` en la PC, con simulaciones del hardware y un gateway simulado.

## Compatibilidad
- **Con el gateway v1:** compatible. Mientras no se resuelva P-001, cargar con `USE_GATEWAY_TIMER false`; si no, el nodo despertará cada `modo / 2` minutos (2 min con modo 5).
- **Con el gateway v1.1:** compatible.

## Pendientes antes de llevarlo a campo
- **P-001:** frecuencia del gateway (`modo / 2` → 2 min).
- **P-003:** el servidor debe interpretar `Hr = -1` como falla del sensor.
- **P-005 (repetidores):** con hasta 5 repetidores y tráfico de otros 10 sensores por tramo, la confirmación puede tardar más que la espera actual (4 × 8 s). Revisar el esquema de confirmación antes de usar repetidores.


