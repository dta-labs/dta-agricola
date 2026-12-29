# REQ-203 · Recomendaciones por confianza y "Mis cultivos" coherente

**Estado:** Implementado · compilación 26.12.22.001 · 2026-12-22
**Origen:** ajustes finos del usuario.

## 1. KPI Recomendaciones

- **Valor:** cuántas recomendaciones hay de cada confianza, por ejemplo "4 alta · 28 media · 2 baja", en verde, ámbar y rojo.
- Antes decía "4 de 48 parcelas piden acción", lo mismo que el estado de abajo.
- **El estado sigue diciendo** cuántas parcelas necesitan una decisión hoy.

## 2. "Decisiones de hoy": etiquetas de confianza

- Se quitó del título el texto "(4 de 48 parcelas piden acción)".
- Debajo del título hay tres etiquetas con su número: **Confianza alta**, **Confianza media** y **Confianza baja**.
- Por defecto está seleccionada **alta**, y la lista muestra solo las recomendaciones de la etiqueta elegida (`vm.filtroConfianza`, `vm.elegirConfianza`).
- Si no hay ninguna de esa confianza: "No hay recomendaciones de confianza …".

## 3. "Mis cultivos": un solo estado que junta todo

**Problema:** el estado del cultivo salía solo del sensor de suelo. Por eso decía "Tus 10 cultivos están sin problemas" mientras, para esos mismos cultivos, había:
- sectores que necesitaban agua;
- recomendaciones de riego;
- avisos de vigor bajo;
- equipos con falla.

Además, la franja (estado del cultivo) y el punto (estado del equipo) mostraban colores distintos sin explicar por qué.

**Ahora** (`revisarCultivos` en `logic/tablero.js`):
- El **nivel del cultivo** es el peor de:
  - su sensor (helada, seco o exceso);
  - su recomendación más urgente (REQ-195);
  - el vigor bajo del satélite;
  - las incidencias de **todos** sus equipos (falla, sin comunicación, por confirmar).
- **Motivos:** cada cultivo lista lo que pide atención, con su icono. Por ejemplo, "Aumentar el riego · ~14 mm (Pivote Norte)", "Vigor bajo para la fase (satélite)" o "Abraham 8: Falla eléctrica".
- **Franja:** el peor nivel:

  | Nivel | Color |
  |---|---|
  | Crítico | Rojo |
  | Atención | Naranja |
  | Bien | Verde |
  | Reposo | Índigo |
  | Sin dato | Gris |

  El exceso de agua queda en azul si no hay nada peor.
- **Equipo:** en lugar del punto de color, un **icono de su estado** (error, aviso, correcto, inactivo) y el texto "Equipo: …".
- El estado del sensor dice "Suelo: Adecuado", para no leerse como "el cultivo está bien".
- **Orden:** primero los de nivel más grave.
- **Se quitó el mensaje "Tus N cultivos están sin problemas".**

## Pruebas

- Nuevas en `test/unit/resumen-kpis.test.js` (2); ajustada REQ-201. Total: 696 pruebas.
- Revisado en el navegador:
  - el KPI muestra "3 alta · 3 media · 0 baja";
  - las etiquetas filtran;
  - Alfalfa aparece en rojo por la falla de Abraham 8;
  - Maíz aparece en naranja por "Aumentar el riego" y el vigor bajo.
