# Registro de decisiones

| Id | Fecha | Decisión | Motivo |
|---|---|---|---|
| D-001 | 2026-11-16 | El checksum (suma de caracteres) se mantiene sin cambios. | Compatibilidad con el gateway y sensores existentes. |
| D-002 | 2026-11-16 | `TEST` en `false` por defecto. | Con `true` todos los nodos usan el mismo Id y datos simulados. |
| D-003 | 2026-11-16 | ~~El watchdog se activa al inicio de `setup()` y se reactiva después de cada llamada a `LowPower`.~~ Reemplazada por D-017. | La librería LowPower apaga el watchdog al despertar. |
| D-004 | 2026-11-16 | `randomSeed` con el número de serie del sensor. | Evitar que nodos encendidos al mismo tiempo choquen. |
| D-005 | 2026-11-16 | Los cambios se comparan contra el último dato confirmado; la humedad también dispara envíos (≥ 5 %); se transmite al entrar y al salir de la zona crítica. | La comparación contra la lectura anterior no detectaba cambios lentos. |
| D-006 | 2026-11-16 | Confirmación: 4 intentos de 8 s con espera creciente; 1 intento si el ciclo anterior falló. | Ahorro de batería cuando el gateway no responde. |
| D-007 | 2026-11-16 | Falla del sensor se reporta con `Hr = -1`, `T = 0.0`. El número de serie se guarda en EEPROM. | Que el servidor se entere de la falla y el nodo conserve su Id. |
| D-008 | 2026-11-16 | Se aplica la frecuencia enviada por el gateway (`USE_GATEWAY_TIMER`), limitada a 1–60 min. | Control central de la frecuencia. |
| D-009 | 2026-11-16 | Heartbeat medido en tiempo dormido real; variación aleatoria del sueño ±20 %. | Antes dependía de que cada ciclo durara 5 min. |
| D-010 | 2026-11-16 | Sin `String`; solo arreglos `char` de tamaño fijo. | Evitar fragmentación de memoria. |
| D-011 | 2026-11-16 | Se descarta la primera conversión del ADC al medir Vcc. (Los 2 decimales se revirtieron en D-015.) | Lectura más estable. |
| D-012 | 2026-11-16 | Desarrollo guiado por pruebas (TDD) con pruebas en la PC: g++, framework propio `minitest.h` y simulaciones del hardware en `test/mocks/`. | Funciona con cualquier IDE (Arduino IDE, ArduinoDroid) y sin dependencias externas. |
| D-013 | 2026-11-16 | El ID del nodo depende del sensor instalado: al reemplazar el sensor, el nodo adopta el número de serie del nuevo, lo guarda en EEPROM y el servidor debe actualizar la lista del gateway. | El código del nodo es el mismo para todos; la identidad la da el sensor. |
| D-014 | 2026-11-16 | Resuelto P-004: `(unsigned long) serial` en `%lX`; las pruebas compilan con `-Werror=format`. | Formato correcto en AVR y en la PC. |
| D-015 | 2026-11-17 | Vcc vuelve a 1 decimal. | `updateNeveraDB.php` valida Vcc con exactamente 1 decimal; con 2 decimales descartaba el bloque completo del sensor y guardaba `null`. |
| D-017 | 2026-11-17 | **Se elimina el watchdog del firmware (v1.1).** LowPower sigue usándolo solo para despertar, sin reinicio. Reemplaza a D-003. | La prueba `watchdog_simple` mostró que el bootloader del Pro Mini (ATmegaBOOT) queda reiniciándose sin parar tras un reinicio por watchdog (P-006). |
| D-018 | 2026-11-17 | Versión `v1.aammdd` + consecutivo del día en `FW_VERSION`, mostrada al arrancar; cada cambio incrementa la versión y se registra en el README. | Trazabilidad de lo que tiene cada equipo. |
| D-019 | 2026-11-18 | Se elimina la zona crítica: se transmite si T o Hr cambian ≥ 0.5 respecto al último dato confirmado (más primera lectura, señal de vida y falla/recuperación del sensor). Reemplaza la parte de umbrales de D-005. | Decisión del usuario; la zona crítica (0–3 °C) hacía transmitir con cada 0.2 °C fuera del rango de la nevera. |
| D-021 | 2026-12-20 | **Transmisión en cada ciclo, en el turno del gateway** (`TX_EVERY_CYCLE`), y sueño de exactamente `TIMER` minutos (sin ±20 %). Reemplaza la variación de D-009; los criterios de D-019 quedan para `TX_EVERY_CYCLE false`. | Requisito: una lectura de cada SHT antes de cada envío al servidor. El gateway v1.261220002 asigna turnos en `Frec` (D-045 del gateway) y corrige el desvío del reloj; la variación aleatoria haría caer al nodo fuera de su turno. |
| D-022 | 2026-12-20 | **Confirmación según los saltos:** espera 2 s + 2.4 s × (5 − TTL de la última confirmación), 14 s si no se conoce; 3 intentos siempre, con pausa aleatoria de 3–8 s. Reemplaza D-006. | Garantizar la comunicación a través de 4 repetidores (peor caso ≈ 9.3 s de ida y vuelta) y cubrir los ~10 s en que el gateway no escucha durante su envío. |
| D-023 | 2026-12-20 | `MAX_TIMER` 240; `Frec` se aplica siempre y en EEPROM solo se guarda si cambia más de 2 min. Modifica D-008. | Con modo 60 el gateway puede pedir 61–62 min; con turnos `Frec` cambia ±1 min en cada ciclo (desgaste de la EEPROM). |
| D-024 | 2026-12-20 | **Modo de prueba** (`TEST`, `TEST_NUM`): Id hexadecimal `DTA-SHT-0x7E573<NNN>` (`7E57` = "TEST", 3 = SHT; mismo esquema que D-N09 de los demás nodos) y lecturas simuladas que cambian en cada ciclo (Hr 40–80 %, T −2–6 °C, Vcc 3.8–4.2 V), con la misma función `mockValue()`. No usa el sensor ni la EEPROM. Reemplaza la serie fija `TEST_SERIAL`. *v1.261220002 usaba `0xSHT001` (no hexadecimal), descartado.* | Pedido del usuario: modo de prueba en todos los sensores manteniendo la comprobación de Id hexadecimal. T bajo cero permite probar las alertas de helada. |
| D-025 | 2026-12-20 | **HT · DTA-HT-01** (REQ-172): la trama pasa de `DTA-SHT-0x…` a `DTA-HT-0x…`; valores sin cambio. Carpeta `DTA_LoRa_HT_v1.1`. | Nueva nomenclatura de sensores (tabla en `3G/README.md`). El gateway v1.261220009 acepta los dos nombres (D-051); los gateways anteriores no reconocen `DTA-HT`. |
| D-026 | 2026-12-21 | Radio configurado en cada ciclo, `endPacket(true)` + espera del tiempo en el aire, I2C con tiempo límite (`Wire.setWireTimeout(25000, true)`). | Nodos que dejaban de transmitir con fuente estable: el RFM95 se reinicia por caídas breves sin reiniciar el AVR y `endPacket()` / `Wire` esperaban sin límite. |
| D-027 | 2026-12-21 | Falla del sensor: T `-127` (antes `0.0`); lectura válida −30 a 85 °C. | Reglas comunes (REQ-186): 0.0 °C es una lectura real (heladas). |

## Pendientes

| Id | Tema | Detalle |
|---|---|---|
| ~~P-001~~ | ~~Frecuencia del gateway~~ | Resuelto: turnos (D-021, D-045 del gateway). Antes: | El gateway envía `modo / 2`: con modo 5, el nodo despertaría cada 2 min. Confirmar si se mantiene `USE_GATEWAY_TIMER = true`. |
| P-003 | Servidor | Interpretar `Hr = -1` como falla del sensor (hoy se guarda como lectura real de 0.0 °C). |
| ~~P-005~~ | ~~Repetidores~~ | Resuelto (D-022). Antes: | Con hasta 5 repetidores entre nodo y gateway, y cada tramo retransmitiendo datos (`d`) y confirmaciones (`a`) de ~10 sensores y repetidores, la confirmación extremo a extremo puede superar la espera actual (`ACK_TIMEOUT` 8 s × 4 intentos). Opciones a evaluar: espera según número de saltos, confirmación salto a salto, o confirmación diferida con número de secuencia. |


