# REQ-173 - WM3: tensiómetro de 3 mediciones en las redes de sensores

| Campo | Valor |
|---|---|
| Estado | **Implementado** (2026-12-20) |
| Alcance | `logic/nomenclatura.js`, `logic/humedad.js`, `logic/historial.js`, `logic/medidor.js`, `core.js`, `components/sistema/panel-sensores/*`, `index.html`, `functions/index.js` |
| Pruebas | 4 en `test/unit/nomenclatura.test.js` (+3 ajustadas) |
| Compilacion | `26.12.20.002` |
| Relacionado | REQ-172 (nomenclatura); servidor `WS/v8` (`SensorDataParser::forSensorTypes`, campo `dataWM3`); gateway v1.261220010 |

**Trama del WM3** (`DTA-WM3-0x…`): `Ms1,Ms2,Ms3,Hr,T,Vcc`, Ms enteros 0–240 cb, Hr 0–100 % (−1 = sin sensor de
humedad), T −25–85 °C. Se mezcla con los demás sensores de un sistema `Sensor`.

**Cómo se guarda** (WS/v8): `dataRaw` sigue con 8 valores por sensor; el WM3 pone **Ms1** donde va el Ms de cualquier
sensor. **Ms2 y Ms3** van en `log.dataWM3` = `'{"S1": [Ms2, Ms3]}'` (en el resumen diario, su promedio del día).

**Cambios**:
- El WM3 se trata como el WM en toda la app (cb, zonas del tensiómetro, gráficas, alertas, historial): las 39
  condiciones de `index.html` que comparaban con `'WM'` aceptan también `'WM3'`.
- Alta y edición: tarjeta "Tensión x3" en el asistente y opción "Tensiómetro 3 mediciones (WM3)".
- La ficha del sensor muestra "Ms2 40 · Ms3 50 cb" debajo de la lectura principal (Ms1).
- Cloud Functions: las alertas de humedad del suelo del WM3 usan su Ms1 como las del WM (**desplegar funciones**).

**Pendiente**: tabla del historial con Ms2 y Ms3 (la gráfica ya los muestra, REQ-175); firmware del nodo WM3.
