# REQ-192 · Resumen, fase 1: correcciones de significado

**Estado:** Implementado · compilación 26.12.21.013 · 2026-12-21
**Origen:** evaluación UX del Resumen (productor, diseño y negocio) y revisión del código de `logic/tablero.js`.
Fase 1 de 3. Las fases 2 (reorganizar el Resumen) y 3 (agua y recomendaciones) quedan para después.

## Principio

Se conservan los cinco enfoques por rol (Todo, Riego, Agronomía, Campo, Administración): para el productor es como
tener esos técnicos a su disposición. Cada cambio de esta fase dice en qué enfoques se ve.

## Cambios

1. **Suelo saturado = exceso de agua.**
   - Antes, "Mis cultivos" mostraba "Adecuado" para un suelo saturado (tensiómetro ≤ 10 cb, o un sensor por encima de su máximo), y el indicador no lo mencionaba.
   - Ahora el cultivo dice "Exceso de agua", con icono de agua en azul, y va antes que los adecuados.
   - La nota del indicador de humedad cuenta los sectores (sensores de suelo) bien, secos y con exceso: "14 de 24 sectores bien · 6 secos · 2 con exceso".
   - "Muy húmedo" (10–30 cb) sigue contando como bien, porque está cerca de capacidad de campo.
   - No se genera un aviso por suelo saturado: es normal durante horas después de cada riego, y un aviso así sería ruido.
2. **Caudal con unidad explícita.**
   - Antes, Ajustes del sistema decía "m³/s", mientras que la dosis usaba el valor como L/s y el Resumen adivinaba la unidad (< 1 → m³/s, el resto → L/s).
   - Ahora hay un selector de unidad (L/s, m³/h, m³/s) que se guarda en `caudalUnidad`.
   - Con unidad, el consumo y la dosis usan la conversión exacta (`tablero.caudalM3h`, `tablero.caudalLps`). Los equipos guardados sin unidad siguen con la regla anterior y muestran "Indica la unidad…".
   - Las válvulas del estacionario usan la unidad del equipo.
   - Los equipos nuevos se crean con L/s.
   - `setDeviceData` usaba `parseInt` y perdía los decimales (0.05 → 0); ahora usa `parseFloat`.
3. **Plagas: "Riesgo bajo" en lugar de "Sin riesgo".** Que no haya avisos en 48 h no garantiza ausencia de riesgo. La nota dice "Sin avisos en 48 h · N sensores vigilan".
4. **Equipos inactivos.**
   - Un equipo "sin comunicación" cuyo último reporte (`log.update` o `log.date`) tiene 7 días o más pasa a la categoría `inactivo`.
   - Sale del banner, de "Lo que toca hoy" y de los enfoques Todo, Riego y Agronomía.
   - Se ve agrupado ("N equipos inactivos · 7 días o más sin reportar") al final de "Qué atender primero" en **Campo** (ir a revisarlo) y **Administración** (darlo de baja).
   - `alertas.inactivos` lleva la cuenta.

## Pruebas

`test/unit/resumen-fase1.test.js` (5). Se ajustaron `resumen-agua-plagas`, `resumen-enfoques` y `resumen-seguridad`. Total: 664 pruebas.
