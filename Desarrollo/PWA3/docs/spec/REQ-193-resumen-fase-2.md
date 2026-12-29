# REQ-193 · Resumen, fase 2: reorganizar por rol

**Estado:** Implementado · compilación 26.12.21.014 · 2026-12-21
**Origen:** evaluación UX del Resumen; sigue a REQ-192 (fase 1). La fase 3 (agua aplicada frente a ETc, recomendaciones) queda pendiente.

## Principio

Los cinco enfoques (Todo, Riego, Agronomía, Campo, Administración) son como técnicos a disposición del productor. Cada uno ve sus secciones, sus avisos y sus indicadores, en el orden en que ese técnico los mira. Cada indicador responde una pregunta.

## Cambios

1. **Banner = estado general.**
   - Dice cuántos problemas hay, no cuáles: "Atención necesaria · 1 problema crítico · 1 aviso de suelo · 4 por revisar".
   - Se quitaron las pastillas de cuentas, que repetían lo mismo.
   - Con todo en orden: "Todo en orden · N equipos sin alertas", sin contar los inactivos.
2. **Una sola lista, "Requiere tu atención".**
   - Sustituye a "Qué atender primero" y "Lo que toca hoy", que mostraban los mismos avisos dos veces.
   - Cada aviso lleva su acción ("→ Revisar falla eléctrica en Abraham 8") y una casilla de hecho. Las marcas se guardan en este dispositivo y se reinician cada día.
   - El título muestra cuántas acciones quedan por hacer.
   - Los inactivos (REQ-192) no llevan acción.
3. **Cinco indicadores, sin "Pendientes".**

   | Indicador | Pregunta | Contenido |
   |---|---|---|
   | Riego | ¿Qué está regando? | Equipos regando; detenidos por falla, solo de equipos de riego (la helada de una red de sensores ya no cuenta como falla del riego) |
   | Suelo | ¿Dónde falta o sobra agua? | Sectores que necesitan agua, si no los que tienen exceso, si no "Bien"; la nota da el detalle |
   | Agua en uso | ¿Cuánta agua se usa ahora? | m³/h estimado; antes se llamaba "Consumo de agua" |
   | Clima | ¿Hay riesgo meteorológico? | El riesgo más importante de las próximas 24 h (helada, calor ≥ 38 °C, lluvia ≥ 10 mm o ≥ 70 %, viento ≥ 25 km/h con "no aplicar agroquímicos"); si no hay, "Sin riesgos próximos" con mínima y máxima |
   | Sanidad | ¿Hay riesgo fitosanitario? | Avisos de plagas de 48 h |

   Indicadores por enfoque:

   | Enfoque | Indicadores, en orden |
   |---|---|
   | Todo | riego, suelo, agua, clima, sanidad |
   | Riego | riego, agua, suelo, clima |
   | Agronomía | suelo, clima, sanidad, agua |
   | Campo | riego, clima, suelo |
   | Administración | riego, agua, suelo, sanidad, clima |

4. **Mis cultivos.** Primero solo los que piden atención (helada, seco, exceso). El resto queda tras "Ver todos (N sin problemas)". Si no hay ninguno con problemas: "Tus N cultivos están sin problemas".
5. **Sugerencias del día.** Ya no repiten la falta de comunicación, que está en la lista con su acción.
6. **Pronóstico.** `core.js` pide a Open-Meteo también `precipitation`, `precipitation_probability` y `wind_speed_10m`. Lo procesa `tablero.riesgosDelClima` y se pasa como `opciones.clima`.
7. **Fechas en inactivos.** `diasSinReportar` acepta "AAAAMMDD hhmmam" y "AAAAMMDD HH:MM".

## Pruebas

- Nuevas: `test/unit/resumen-fase2.test.js` (6).
- Ajustadas: `resumen-agua-plagas`, `resumen-enfoques`, `tablero` y `resumen-fase1`.
- Total: 670 pruebas.
- Revisado en el navegador con datos simulados, en los 5 enfoques, sin errores de JavaScript.
