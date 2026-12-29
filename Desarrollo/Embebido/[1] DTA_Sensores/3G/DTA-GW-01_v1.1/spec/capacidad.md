# Capacidad de la red: 20 sensores por gateway (D-044, D-045)

Requisitos: al menos 15 sensores por Gateway Universal, de preferencia 20; periodo definido en el servidor (mínimo
10 min); una lectura de cada sensor antes de cada envío al servidor; comunicación a través de hasta 4 repetidores
(ida y vuelta); máxima compatibilidad con los equipos instalados.

Sensores incluidos: `DTA_LoRa_HT_v1.1`, `DTA_LoRa_SCT_v1.1`, `DTA_LoRa_WM_v1.1` (WM), `DTA_LoRa_PT_v1.1` y
el repetidor `DTA_LoRa_Repetidor_v1.1`.

## Resumen

| Tema | Decisión | Compatibilidad |
|---|---|---|
| Frecuencia | **Turnos** (D-045): una transmisión por sensor y por envío, en su turno antes del envío. Se elimina `modo / 2` | Total: la confirmación no cambia de formato |
| Tramas LoRa | Sin cambios | Total |
| Parámetros LoRa | Sin cambios (SF9 / 125 kHz / CR 4/5 / 20 dBm) | Total |
| Memoria del gateway | Optimizada: 20 sensores con la RAM que antes usaban 10 | Interna |
| URL | Tope de 530 caracteres (SIM800) | Interna |
| Servidor | `WS/v8` (este gateway, D-049) procesa hasta 20 sensores (REQ-169) y sistemas SCT (REQ-170); `WS/v7` queda para los equipos en campo | Sistemas de hasta 10 sensores sin cambios |

## 1. Turnos en lugar de `modo / 2`

`modo / 2` garantizaba una lectura por envío transmitiendo dos veces. Con turnos el gateway le dice a cada nodo, en el
campo `Frec` de la confirmación, cuántos minutos dormir para transmitir **justo antes del siguiente envío**:

```
          ventana de turnos (mitad del periodo)        2 min
 envío ─────────────────┬────────────────────────────┬────────┬ envío
                        │ S19  S18  …  S1   S0        │ reservas│
```

- Turnos repartidos de forma pareja: con 20 sensores y modo 10, cada 9 s entre 5 y 2 min antes del envío.
- En régimen `Frec` ≈ periodo (modo 10 → 9, 10 u 11 min).
- **Desvío del reloj:** el watchdog con que duerme el Pro Mini varía ±10 %. El gateway mide cuánto tardó cada nodo
  entre dos datos y corrige su `Frec` (promedio móvil, límite ±25 %).
- Si un nodo transmite dentro de la ventana (aunque sea antes de su turno), el siguiente es el del envío siguiente.
- Los 2 min de reserva cubren 3 intentos a través de 4 repetidores (≈ 50 s).
- **Nodos de campo:** usan `Frec` como siempre (minutos hasta la siguiente lectura), así que también se sincronizan.
  Los que suman una variación aleatoria (SHT v1.1 anterior: ±20 %) pueden caer alguna vez después del envío; en ese
  periodo el gateway informa su dato anterior con `lo = 0`. Los nodos v1.1 actualizados no tienen esa variación.
- Probado por simulación (`test_capacidad.cpp`): 20 nodos, modos 10 y 60, relojes ±10 %, 12 s de retraso por 4
  repetidores, sin ningún envío al servidor sin la lectura de cada nodo.

### Ocupación del canal

Cada lectura confirmada ocupa ≈ 0.58 s (dato 52 caracteres ≈ 330 ms + confirmación ≈ 250 ms a SF9/125 kHz).

| 20 sensores, modo 10 | Transmisiones por sensor y envío | Choques entre nodos del mismo gateway |
|---|---|---|
| Antes (`modo / 2`, al azar) | 2 | ~7 % sin repetidor, ~37 % con 5 que se oyen entre sí |
| Con turnos | 1 | Casi nulos: los turnos están separados ~9 s y cada transacción dura < 1 s |

## 2. Tramas y parámetros LoRa: sin cambios

Con 20 sensores cada 10 min el canal queda ocupado < 2 %. Acortar la trama ahorraría ~10 % de aire y cambiar SF9 por
SF8 casi duplicaría la velocidad (−25 % de alcance), pero los dos obligan a reprogramar todos los equipos a la vez.

| Configuración | Dato 52 caracteres | Alcance relativo |
|---|---|---|
| **SF9 / 125 kHz (se mantiene)** | **330 ms** | **referencia** |
| SF8 / 125 kHz | 185 ms | −2.5 dB |
| SF7 / 125 kHz | 103 ms | −5 dB |
| SF9 / 250 kHz | 164 ms | −3 dB |

## 3. Memoria del gateway (ATmega328, criterio ≥ 47 % libre)

| Por sensor | Antes | Ahora |
|---|---|---|
| Id | 8 B (64 bits) | 4 B (clave de 32 bits; igual al Id en SHT, SCT y PSI) |
| Última lectura | 24 B (texto) | 12 B (4 bits por carácter, mismo texto al servidor) |
| Antigüedad `lo` | 1 B | 1 B |
| Filtro de copias | 7 B | 20 B fijos en total (4 entradas) |
| Turnos | — | 4 B |
| **Total** | **40 B** | **21 B** |

| | 10 sensores (v1.261220001) | 20 sensores (v1.261220002) |
|---|---|---|
| RAM global estimada | ≈ 956 B (47 %) | **≈ 1000 B (49 %)** |
| Respuesta del servidor (pila) | 300 B | 460 B (`HTTPREAD=0,420`) |

⚠ Son estimaciones: confirmar en el IDE la RAM libre y en placa la mínima libre desde el arranque (aviso si < 150 B).

## 4. URL de envío

El SIM800 acepta 556 caracteres por comando (≈ 530 para la URL). El servidor solo acepta GET (`$_GET`).

| Caso (20 sensores) | URL | El gateway |
|---|---|---|
| 20 SHT (`55,23.4,3.3`) | ≈ 380 | Normal |
| 20 WM típicos (`45.00,63,8.4,3.3`), `lo` hasta −99 | ≈ 520 | Normal |
| 20 WM con lecturas largas y `lo` −99 | ≈ 540 | `lo` limitado a −9 |
| 20 WM en el peor caso (`239.00,100,-12.5,3.3`) | ≈ 560 | Sin `lo` en esa petición |

Los datos nunca se recortan. El ESP8266 acepta líneas de 640 y devuelve cuerpos de 450 caracteres.

## 5. Nodos

| Nodo | Cambios (v1.261220001/2) |
|---|---|
| `DTA_LoRa_HT_v1.1` | Transmite en cada ciclo (en su turno), sin ±20 %, espera de confirmación según saltos (2 s + 2.4 s/salto), 3 intentos con pausa de 3–8 s, acepta `Frec` hasta 240, EEPROM solo si `Frec` cambia más de 2 min |
| `DTA_LoRa_SCT_v1.1` | Pasa al núcleo común: Id único, dos fases correctas, sin watchdog ni `String` |
| `DTA_LoRa_WM_v1.1` / `PSI_v1.1` | Sin variación aleatoria, 2.4 s por salto, espera aleatoria al encender; WM: `Ms` con 2 decimales y `T = -1` sin lectura (formato del servidor) |
| `DTA_LoRa_Repetidor_v1.1` | Sin cambios |

Ida y vuelta por 4 repetidores en el peor caso: 4 × (1.2 s + 0.33 s) + 0.75 s + 4 × (0.35 s + 0.25 s) ≈ 9.3 s; los
nodos esperan 11.6 s (2 s + 4 × 2.4 s).

## 6. Servidor (`WS/v8`; los equipos en campo siguen en `WS/v7`)

- **REQ-169:** procesa `settings.sensors.sensorNumber` posiciones, con un mínimo de 10 y un máximo de 20
  (`SystemSettings::totalSensors()`). Un sistema de hasta 10 sensores guarda exactamente lo mismo que antes. El
  gateway envía siempre 20 posiciones (D-046); las que sobran se ignoran.
- El tipo de sistema fija los campos: `Sensor` 4 valores (WM y PSI: `Ms` con 2 decimales, `Hr` entero, `T` con 1
  decimal o `-1`, Vcc con 1 decimal); `Nevera`/`Invernadero` 3 (SHT); 🆕 `SCT` 3 (`Irms1, Irms2, Vcc`, REQ-170). Un
  gateway no mezcla esos tipos.
- **REQ-171:** `operationMode` 10 = automático (10 min antes de las 7 h y 30 después); mayor a 30 = esos minutos.
- ⚠ PWA3: revisar que lea `dataRaw` y `lo` según `sensorNumber` (hasta 20).
