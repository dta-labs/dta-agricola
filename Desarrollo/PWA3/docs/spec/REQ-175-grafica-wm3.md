# REQ-175 - Gráfica del WM3: una serie por tensiómetro

| Campo | Valor |
|---|---|
| Estado | **Implementado** (2026-12-20) |
| Alcance | `logic/nomenclatura.js` (`seriesWM3`), `core.js` (`processResultsFromWMSensors`, `chart`) |
| Pruebas | 2 en `test/unit/nomenclatura.test.js` |
| Compilacion | `26.12.20.003` |
| Relacionado | REQ-173 (WM3), REQ-127 (agua disponible del tensiómetro) |

**Problema**: la gráfica de humedad del suelo de un WM3 mostraba una sola serie (Ms1), como la del WM.

**Cambios**:
- En un WM3 la gráfica de humedad del suelo tiene **3 series**: "Agua disponible 1" (Ms1, de `dataRaw`),
  "Agua disponible 2" y "Agua disponible 3" (Ms2 y Ms3, de `dataWM3` de cada registro). Cada una convertida de cb
  a % de agua disponible como en el WM (REQ-127), con la tensión en cb en la información del punto.
- Colores: azul (1), naranja (2) y morado (3). La escala del eje considera las 3 series.
- El WM y los demás sensores no cambian. Los registros sin `dataWM3` dejan un hueco en las series 2 y 3.
