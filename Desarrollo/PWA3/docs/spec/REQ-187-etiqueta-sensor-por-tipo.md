# REQ-187 - Etiqueta del sensor en el mapa según lo que mide

| Campo | Valor |
|---|---|
| Estado | **Implementado** (2026-12-21) |
| Alcance | `logic/humedad.js` (`etiquetaFlotante`), `core.js` (`etiquetaFlotanteDeSensor`) |
| Pruebas | 4 en `test/unit/etiqueta-sensor.test.js`; ajustada REQ-098 en `medidor.test.js` |
| Compilacion | `26.12.21.008` |
| Relacionado | REQ-098 (etiqueta flotante), REQ-186 |

**Pedido**: un sensor de presión (o cualquiera que no mide humedad del suelo) no debe decir "-- Humedad adecuada";
debe mostrar la presión si la hay y, si no, "Presión no medida".

| Tipo | Con lectura | Sin lectura (o −1) |
|---|---|---|
| Presión (Psi, PT, PSI) | `42 psi` · Presión | Presión no medida |
| Caudal (Fl) | `18.5 L/min` · Caudal | Caudal no medido |
| Ambiente (HT, SHT2, Tr) | temperatura · `Hr 55 %` | temperatura · Humedad no medida |
| Suelo (WM, WM3, SHT4, Ms, NPK…) | temperatura · zona de humedad (como antes) | `--` · Sin lectura |

Probado en el navegador con Firebase simulado (red con WM, PT, HT y WM3, registros versión 8).
