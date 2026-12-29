# Repetidor LoRa DTA — v1.1

Repetidor LoRa (RFM95) sobre ATmega328 (Arduino Pro Mini). Extiende la red de sensores hasta **5 saltos** entre el
nodo y el [Gateway Universal](../DTA_LoRa_Gateway_Universal_v1.1/README.md), sin importar el tipo de sensor:
reenvía cualquier trama DTA válida (datos y confirmaciones) sin interpretar sus valores.

- Sketch: `DTA_LoRa_Repetidor_v1.1.ino` (lógica en `repetidor.h`, parámetros en `configuracion.h`)
- Especificaciones: [`spec/`](spec/README.md)
- Batería de pruebas: [`test/`](test/README.md)

> Este README se actualiza con cada cambio del proyecto. 🆕 = funcionalidad nueva.
> Versión: `v1.aammdd` + consecutivo del día (`FW_VERSION` en `configuracion.h`; se muestra al arrancar).

**Versión actual: `v1.261221001`** · Pruebas: 22

## Historial de versiones

> 2026-12-20: sin cambios de firmware. 🆕 Prueba nueva: retransmite las tramas con Id de prueba de los nodos (`0x7E571001`, `0x7E573001`...); el repetidor no interpreta el Id.

### v1.261221001 — 2026-12-21 · Radio robusto

#### Problemas resueltos (D-R06)
- 🆕 El radio se **configura de nuevo cada 10 min** (`RADIO_REFRESH_MS`, sin tramas en espera): una caída de tensión
  breve lo deja en FSK / 434 MHz y el repetidor dejaba de oír sin saberlo.
- 🆕 **Reenvío sin bloqueo** (`endPacket(true)` + espera del tiempo en el aire): `endPacket()` esperaba sin límite y
  podía colgar el repetidor.

### v1.261220001 — 2026-12-20 · Cambios `DTA_LoRa_Repetidor` → v1.1

#### Problemas resueltos
- **Tormenta de retransmisiones:** cada repetidor reenviaba todo lo que oía, también lo que otro repetidor acababa de
  reenviar, así que con 2 o más repetidores cada trama se multiplicaba hasta agotar el TTL.
- **Choques con la confirmación:** el dato se reenviaba al instante, justo cuando el gateway enviaba la confirmación
  (500 ms después) y cuando los demás repetidores reenviaban la misma trama.
- No se revisaba el checksum: se reenviaban tramas dañadas (con un checksum nuevo, que las hacía pasar por buenas).
- `while(10)` colgaba el repetidor si el radio no arrancaba.
- `String` en cada paquete (fragmentación de memoria) e interrupción en DIO0 y `loop_old()` sin uso.

#### Nuevo
- 🆕 **Inundación controlada** (D-R01, D-R02): cada trama se reenvía **una sola vez** (firma CRC16 sin TTL ni checksum,
  memoria de 30 s); una retransmisión del nodo o del gateway (mismo TTL, 2 s o más después) sí se reenvía.
- 🆕 **Espera antes de reenviar** (D-R03): dato 800 ms + 0–400 ms al azar; confirmación 50–350 ms al azar. Si durante la
  espera se oye la confirmación del gateway para ese nodo, el dato ya no se reenvía.
- 🆕 **TTL como contador de saltos** (D-R04): se reenvía con TTL − 1; con TTL 0 ya no se reenvía (máximo 5 repetidores).
- 🆕 Validación completa de la trama (encabezado `DTA-`, tipo `d`/`a`, TTL 0–5, texto imprimible, checksum) para
  **cualquier tipo de sensor** (SHT, SCT, WM, PSI y futuros).
- 🆕 Cola de 3 tramas en espera; radio que no arranca se reintenta cada 10 s.
- 🆕 Resumen de contadores en el monitor cada 10 min (recibidas, reenviadas, duplicadas, TTL 0, inválidas, canceladas, descartadas).

## Compatibilidad
- Gateway: `DTA_LoRa_Gateway_Universal_v1.1` desde **v1.261220001** (filtra las copias y acepta TTL 0–5).
- Nodos: `DTA_LoRa_WM_v1.1`, `DTA_LoRa_PT_v1.1`, `DTA_LoRa_HT_v1.1` (desde v1.261220001) y `DTA_LoRa_SCT_v1.1` (desde v1.261220001): esperan la confirmación según los saltos.
  Los nodos con una espera fija corta pueden no alcanzar a recibir la confirmación a varios saltos.
- Radio: 915 MHz · 125 kHz · SF9 · CR 4/5 · 20 dBm (igual que nodos y gateway).

## Instalación
- Alimentación permanente: el repetidor escucha todo el tiempo (no duerme). Con batería, usar panel solar.
- Ubicarlo en cadena entre los nodos lejanos y el gateway, en alto y con línea de vista. Ver
  [`capacidad.md`](../DTA_LoRa_Gateway_Universal_v1.1/spec/capacidad.md) sobre cuántos repetidores conviene usar.

## Pendientes
- **Prueba en placa** con 2 o más repetidores en cadena y medición del tiempo de ida y vuelta.
- Escucha antes de transmitir (CAD): la librería LoRa no lo expone; hoy se evita el choque con esperas aleatorias.
