# REQ-204 · Recomendaciones y "Decisiones de hoy" por urgencia

**Estado:** Implementado · compilación 26.12.22.002 · 2026-12-22
**Origen:** el usuario: lo importante es cuántas parcelas necesitan una decisión hoy, y los grupos deben ser por **urgencia**, no por confianza (sustituye esa parte de REQ-203).

## Niveles de urgencia (de la urgencia del motor, REQ-195)

| Nivel | Decisiones |
|---|---|
| **Alta** | Regar ya, Regar hoy, Detener el riego |
| **Media** | Regar en 24 h, Aumentar el riego, Reducir el riego, Esperar la lluvia, Riego de mantenimiento |
| **Baja** | No regar hoy, No regar, Programar el riego, Sin riego, Sin datos para decidir |

## Cambios

- **KPI Recomendaciones:**
  - Lo principal, en grande: "4 parcelas necesitan una decisión hoy" (urgencia media o alta).
  - Debajo: "Urgencia: 1 alta · 3 media · 44 baja", en rojo, naranja y verde.
  - Ya no muestra conteos por confianza.
- **Decisiones de hoy:**
  - Etiquetas **Urgencia alta / media / baja**, cada una con su número; la lista muestra solo las de la etiqueta elegida.
  - Por defecto se elige el nivel más urgente que tenga parcelas, hasta que el usuario elija otro.
  - La confianza sigue en cada tarjeta.

## Pruebas

Prueba de REQ-203 reemplazada por la de urgencia en `test/unit/resumen-kpis.test.js`; ajustada `resumen-decision`. Total: 696 pruebas. Revisado en el navegador: sin urgencia alta, la lista abre en "Urgencia media".
