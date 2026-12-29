# REQ-195 · Motor de decisión de riego por parcela

**Estado:** Implementado · compilación 26.12.21.016 · 2026-12-21
**Origen:** "transformar los datos en decisiones" y la promesa «Inteligencia agronómica desde la fuente de agua hasta la raíz».
Muchas parcelas solo tienen monitoreo, así que cada una debe recibir una decisión con lo que tenga.
**Módulo nuevo:** `assets/js/logic/decision.js` (puro, `DTALogic.decision`). Además, `satelite.js` ahora da el NDVI de cada parcela como número.

## Reglas del usuario

1. **Redes de sensores** (parcelas con cultivo definido). Manda la **medición directa del sensor**. La complementan:
   - la interpretación de la imagen satelital;
   - la fase fenológica y los requerimientos hídricos del cultivo;
   - la época del año;
   - el clima: la estación asociada si la hay; si no, Open-Meteo.
2. **Riego automatizado** (pivotes y estacionarios), con o sin sensores asociados. Sin sensores, se decide solo con satélite, fase y requerimientos, época y clima.

## Parcelas (`decision.parcelas`)

- **Pivote (PC, PL) con cultivo en sus sectores:** una parcela. Le pertenecen los sensores de suelo que están **dentro de su círculo** (distancia al centro ≤ radio), sin configurar nada.
- **Estacionario:** una parcela por válvula con cultivo. Le pertenecen los sensores dentro de su polígono.
- **Sensor de suelo con cultivo que no está dentro de un equipo:** su propia parcela de monitoreo.
- No dan parcela:
  - los sensores que no miden el suelo (PT, HT, SHT2, SCT, Irms, Fl, Contact, CP, CP2);
  - los equipos inactivos (REQ-192).

## Datos de cada parcela

| Fuente | Qué aporta | Cómo se obtiene |
|---|---|---|
| Sensor | Zona de humedad (seco, adecuado, saturado…) y valor. Si hay varios, cuenta **el más seco**. Una red "sin reportar" no cuenta como lectura. | Lecturas del tablero |
| Satélite | NDVI promedio de la parcela y fecha de la imagen → vigor y Kc. | Servicio Sentinel-2 de Esri, `computeStatisticsHistograms` con la función "NDVI Raw", sobre el polígono o el círculo del pivote. Guardado 3 días en el dispositivo; máximo 30 consultas por sesión, una a la vez. |
| Cultivo y fase | Kc FAO-56 por etapa: inicial, desarrollo (promedio), mediados o final. Las fases del selector (REQ-052) se mapean a etapas. Sin fase se usa mediados (baja la confianza). | `decision.KC` |
| Época | Reposo invernal: Kc 0.2. | Módulo `frio` (REQ-138) |
| Clima | ET0 de hoy, lluvia de 24 h y lluvia de 3 días. | Open-Meteo por celda de 0.1°, varias ubicaciones en una sola consulta, cada 3 h. Con estación asociada (`weatherSource` = station), su ETo medida (WS/meteo) y el pronóstico de lluvia de Open-Meteo. |
| Riego aplicado | Balance de los últimos 3 días. | REQ-194, solo pivotes |

**Kc combinado:** se promedian el Kc de la fase y el del satélite (Kcb ≈ 1.46·NDVI − 0.17 + 0.05), acotado entre 0.15 y 1.25. Si solo hay uno, se usa ese. En reposo manda el reposo.

## Decisión (`decision.decidir`)

**Con sensor:**

| Lectura del sensor | Decisión |
|---|---|
| Muy seco | Regar ya |
| Seco | Regar hoy, o esperar la lluvia si se esperan al menos 2 días de consumo (mínimo 5 mm) |
| Estrés moderado | Regar en 24 h, o esperar la lluvia |
| Adecuado | No regar hoy; revisar mañana o en 2–3 días según el consumo. En floración o cuajado: "no dejar secar el suelo" |
| Muy húmedo | No regar |
| Saturado | No regar, o "Detener el riego" si el equipo está regando |
| Seco o muy seco en reposo | Riego de mantenimiento, ~10 mm |

**Sin sensor:**
- Con el balance de REQ-194: "Aumentar el riego" (menos del 60 %, con la lámina que falta), "Reducir el riego" (más del 150 %) o "No regar hoy".
- Sin balance: "Programar el riego", ~3 días de consumo cada 3 días.
- Con lluvia suficiente: "Esperar la lluvia".
- En reposo: "Sin riego".
- Sin Kc ni NDVI: "Sin datos para decidir"; no se inventa.

**Siempre:**
- La lámina para regar repone ~3 días de consumo (entre 5 y 50 mm). En pivotes se agregan las horas con el caudal configurado.
- **Equipo con falla, sin comunicación o por confirmar:**
  - Sin sensor: "Antes: resolver «…»" y no cuenta como urgente.
  - Con sensor seco: se mantiene la decisión con la nota "repararlo o regar por otro medio".
- NDVI menor que 0.4 en mediados de ciclo: "Vigor bajo para la fase: revisar el cultivo en campo".
- **Confianza:** alta con sensor; media con modelo y fase o satélite; baja con poco más que el cultivo.

## Vista

- **"Decisiones de hoy"** (enfoques Todo y Riego) muestra las que piden acción, hasta 3. "Ver todas las parcelas" muestra el resto. **Agronomía** ve todas.
- Cada tarjeta: parcela · cultivo · red; decisión y lámina; cuándo; notas; evidencias por fuente (Sensor, Satélite, Cultivo, Clima, Riego); confianza; Ver equipo.
- En "Requiere tu atención", el aviso de suelo seco de una red lleva la acción de su decisión ("Regar ya en Sector 4 · ~22 mm").
- Las sugerencias del día completan la sección sin repetirse.

## Pruebas

- Nuevas: `test/unit/resumen-decision.test.js` (8).
- Ajustadas: `resumen-fase2`, `resumen-fase3` y `tablero`.
- Total: 684 pruebas.
- Revisado en el navegador con 3 sensores con cultivo y fase, 5 pivotes, NDVI y Open-Meteo simulados, en los 5 enfoques, sin errores de JavaScript.
- El servicio real de Esri se verificó en línea: "NDVI Raw" devolvió count 2295 y mean 0.055 sobre un polígono en Delicias.

## Pendiente

- Kc del cultivo regional (ajuste con datos de campo).
- Capacidad de retención del suelo para la lámina exacta.
- Tendencia del sensor (velocidad de secado).
- NDVI histórico para detectar caídas de vigor.
- Fase por fecha de siembra cuando no está registrada.
