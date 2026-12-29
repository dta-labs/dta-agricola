# REQ-200 · Detalles propios de cada indicador y secciones plegables del mismo nivel

**Estado:** Implementado · compilación 26.12.21.021 · 2026-12-21
**Origen:** el usuario: los detalles de los indicadores eran casi idénticos (el de Recomendaciones repetía "Decisiones de hoy" con menos información). "Mis cultivos", "Configuración pendiente" y "Actividad de hoy" no parecían del mismo nivel, y todas las secciones deben poder mostrarse y ocultarse.

## Detalle de cada indicador, agrupado según lo que responde

`kpis.detalles[clave]` es ahora `[{ titulo, texto, nivel, items, mosaico?, barras?, confianza? }]` (`agruparDetalles` en `logic/tablero.js`).

| Indicador | Grupos |
|---|---|
| Recomendaciones | Por **confianza**: "X recomendaciones de confianza alta" con la medición directa del sensor, "Y de confianza media" con el modelo del consumo del cultivo sin sensor, "Z de confianza baja" con pocos datos (falta la fase o la imagen satelital). Cada grupo dice "Basada en:" las fuentes que de verdad lo respaldan (sensor, satélite, cultivo, clima, riego aplicado). Cada fila: acción, lámina y cuándo. |
| Riego | Con falla · Regando ahora · Por revisar (sin comunicación o por confirmar) · Detenidos |
| Suelo | Necesitan agua · Con exceso de agua · Con humedad adecuada · En reposo invernal |
| Agua | Comparados con lo que pidió el cultivo, con una **barra** de agua aplicada frente a la demanda (la marca es el 100 %) · Sin comparar, con el motivo |
| Clima | **Mosaico** de valores: mínima esta noche, máxima, lluvia y viento, cada uno con su riesgo |
| Sanidad | Avisos de las últimas 48 h |

## Secciones plegables del mismo nivel

- "Requiere tu atención", "Decisiones de hoy", "Mis cultivos", "Configuración pendiente" y "Actividad de hoy" usan el mismo encabezado plegable: título de 1.15 rem, contador y flecha (`vm.alternarSeccion`, `vm.abierta`).
- **Por defecto:**
  - abiertas: atención, decisiones y cultivos;
  - cerradas: configuración (abierta en Administración) y actividad.
- La elección se recuerda en el dispositivo (`localStorage` `dta-resumen-secciones`).

## Pruebas

- Nuevas en `test/unit/resumen-kpis.test.js` (2); ajustadas las anteriores. Total: 693 pruebas.
- Revisado en el navegador: ventana de Recomendaciones (grupos por confianza), ventana de Clima (mosaico) y encabezados plegables.
