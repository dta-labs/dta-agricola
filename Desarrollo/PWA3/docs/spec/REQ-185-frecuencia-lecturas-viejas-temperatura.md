# REQ-185 - Frecuencia mínima, lecturas viejas del gateway y temperatura "no medida"

| Campo | Valor |
|---|---|
| Estado | **Implementado** (2026-12-21) |
| Alcance | `WS/v8` (`SensorEndpoint`, `SensorDataParser`, `SensorDbUpdater`, `NeveraDbUpdater`, `Request`, `Util`), `core.js` (`stopSearchSensor`), `functions/index.js` (alertas), firmware 3G v1.261221001 (nodos WM/PT/SCT/HT, repetidor, gateway) |
| Pruebas | 2 en `test/unit/frecuencia-y-alertas.test.js`; 14 en `WS/v8/test/Req185Test.php`; firmware: núcleo +3, WM +1, HT +2, repetidor +2, gateway +3 |
| Compilacion | `26.12.21.005` |
| Relacionado | REQ-147 (`lo`), REQ-169 (20 sensores), REQ-171 (frecuencia), REQ-173 (WM3) |

**Origen**: registros del sistema `866782040330686` (Huerta CRB): un registro cada 2 min (`operationMode = 2`) y la misma
lectura toda la noche con `lo=[-99,-99,-99,-99,…]`; un PT guardado como −1 °C.

**Cambios**
1. **Frecuencia** (WS/v8): en redes de sensores, `operationMode` 1–9 → 10 (automático). Neveras/invernaderos/SCT sin cambio.
   PWA3: "Detener búsqueda de sensores" deja `operationMode = "10"` (antes "3" = 3 min).
2. **Lecturas viejas** (WS/v8): posiciones con `lo` < 1 = sin dato nuevo. Red de sensores sin ninguna nueva → como `data=[]`.
3. **Temperatura no medida por tipo** (WS/v8): PT sin Hr/T; HT en falla (Hr −1) sin T; −127/−999 sin dato; −1 °C es real.
   PT acepta hasta 1000 psi; HT en una red de sensores con 3 valores.
4. **Alertas** (Cloud Functions): leen hasta 20 sensores (antes 10) y el orden real de `dataRaw` (ETc en 5, horas frío en 6).
5. **Firmware** (nodos, repetidor, gateway): radio reconfigurado en cada ciclo / después de cada envío al servidor y
   transmisión sin bloqueo (`endPacket(true)` + tiempo en el aire); I2C con tiempo límite en los SHT4x; el WM manda −127
   cuando la T nunca se leyó y el gateway lo acepta.

**Para publicar**: subir `WS/v8`; desplegar Cloud Functions; publicar PWA3; cargar el firmware v1.261221001 en gateway,
repetidores y nodos (el WM nuevo necesita el gateway nuevo).
