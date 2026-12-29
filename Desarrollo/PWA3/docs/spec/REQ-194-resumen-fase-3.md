# REQ-194 · Resumen, fase 3: agua aplicada frente a la demanda y recomendaciones

**Estado:** Implementado · compilación 26.12.21.015 · 2026-12-21
**Origen:** evaluación UX del Resumen ("transformar los datos en decisiones"); sigue a REQ-192 y REQ-193.
**Módulo nuevo:** `assets/js/logic/agua.js` (puro, `DTALogic.agua`).

## Agua aplicada

- **Volumen.** Horas regando según los registros del pivote (`/logs`), multiplicadas por el caudal configurado (REQ-192: con unidad).
  - Un registro cuenta como riego si `status` es ON, `voltage` no es false y `safety` no es false.
  - Cada intervalo entre registros cuenta como máximo 30 min: si el equipo deja de reportar, no se inventa riego.
  - Por ahora solo pivotes (PC y PL). En estacionarios, pozos y caudalímetros queda pendiente medir el volumen.
- **Ventana de 3 días completos.** Un pivote riega cada 2–4 días, así que un solo día daría 0 % o 300 %.
  - Solo se compara si hay registros en **cada** día de la ventana. Si no, el motivo es "registros incompletos": un equipo que no reporta no "dejó de regar".
- **Demanda.** ETc = ET0 × Kc, menos la lluvia efectiva (80 %).
  - ET0 y lluvia: Open-Meteo `daily=et0_fao_evapotranspiration,precipitation_sum&past_days=3`, sumados en la ventana. Se usa la ubicación del primer equipo, como el pronóstico.
  - Kc: FAO-56 de mediados de ciclo, en la tabla `agua.KC`. Si el cultivo no está en la tabla, no se inventa un Kc (motivo "sin cultivo").
  - Si todos los cultivos del pivote están en reposo invernal, no se compara.
  - La superficie y el Kc salen de los sectores (`plans`), ponderados por su arco. Sin sectores se toma el círculo completo con `length` como radio.
- **Lámina (mm)** = m³ / (ha × 10).
- **Indicador.** Se llama "Agua hoy" y muestra los m³ de hoy, estimados. La nota dice "3 días: N % de lo que pidió el cultivo · ahora X m³/h".
  - Sin registros de riego, el indicador sigue como "Agua en uso" en m³/h.

## Recomendaciones del día

Son 3 como máximo, ordenadas por impacto. Cada una dice dónde, qué ocurre, qué hacer y el dato que la respalda, con un botón "Ver equipo".

| Tipo | Cuándo | Acción |
|---|---|---|
| falta | Menos del 60 % de la demanda en 3 días, sin lluvia fuerte pronosticada | Aumentar la lámina: más horas o menor velocidad |
| exceso | Más del 150 % | Reducir el riego: el exceso se pierde por debajo de la raíz |
| lluvia | ≥ 10 mm en 24 h con equipos regando | Considerar posponer el riego |
| seco | Sensor de suelo seco (el más seco primero) | Programar el próximo riego, o "Regar temprano" con máxima ≥ 32 °C |

- No se recomienda nada sobre un equipo con falla, sin comunicación, inactivo o esperando confirmación: ya está en "Requiere tu atención".
- Las sugerencias (REQ-115) completan hasta 3 sin repetir lo mismo. El consejo genérico solo aparece si no hay ninguna recomendación.
- Se ven en los enfoques Todo, Riego y Agronomía.

## Carga de datos

- `core.js` lee los `/logs` de los últimos 3 días y de hoy (por rango de `date`) de cada pivote con caudal, una vez cada 30 min por equipo (`pedirRegistrosDeRiego`).
- Pasa al tablero `registrosDeRiego` y `meteoDiario { et0, lluvia, dias }`.

## Pruebas

- Nuevas: `test/unit/resumen-fase3.test.js` (6).
- Ajustadas: `resumen-agua-plagas`, `resumen-fase2` y `tablero`.
- Total: 676 pruebas.
- Revisado en el navegador con un pivote con 3 días de registros (35 % de la demanda → recomendación "falta") y equipos sin registros (no se comparan), sin errores de JavaScript.

## Limitaciones

- Los porcentajes son estimados: dependen del caudal configurado, de la frecuencia de los registros y de un Kc de mediados de ciclo.
- Pendiente: Kc por etapa fenológica, ET0 por ubicación de cada equipo y volumen de estacionarios, pozos y caudalímetros.
