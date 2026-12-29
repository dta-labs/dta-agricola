# REQ-196 · Decisiones agrupadas por red y satélite solo del equipo seleccionado

**Estado:** Implementado · compilación 26.12.21.017 · 2026-12-21
**Origen:** ajustes del usuario sobre REQ-195 y la vista satelital.

## 1. "Decisiones de hoy": título sin el alias del sensor

- **Antes:** una tarjeta por sensor, con el título "{alias del sensor} · cultivo · red". "Marías 1", "Oso" y "Pantera" son los alias (`sensor.alias`) de los sensores.
- **Ahora:**
  - El título es **"cultivo · red"**; en equipos de riego, "cultivo · equipo o válvula".
  - Los sensores de una misma red con el mismo cultivo y la misma decisión forman **una sola tarjeta** (`decision.agrupar`):
    - el título agrega "· N sensores";
    - las evidencias listan la lectura de cada sensor;
    - la lámina, la urgencia y la confianza son las mayores, y las notas no se repiten.
- El aviso de suelo en "Requiere tu atención" usa el mismo criterio: "Regar ya · Maíz · ~22 mm".

## 2. Vista satelital: solo las parcelas del equipo seleccionado

- **Antes (REQ-157):** al activar "Satélite" en un equipo se pedían las imágenes de **todos** los equipos del usuario que estuvieran a la vista.
- **Ahora:** solo las del equipo abierto (`satelite.areasDelEquipo(actualSystem)`):
  - pivote: su círculo;
  - red de sensores: las parcelas de sus sensores;
  - estacionario: sus válvulas.
- Al cambiar de equipo la vista satelital se apaga (REQ-089).
- Si el equipo no tiene parcelas dibujadas: "Este equipo aún no tiene parcelas dibujadas en el mapa."
- El NDVI que usa el motor de decisión (REQ-195) ya era por parcela; no cambia.

## Pruebas

- 2 nuevas en `test/unit/resumen-decision.test.js`; ajustadas `satelite.test.js` y `resumen-decision`. Total: 686 pruebas.
- Revisado en el navegador:
  - pivote abierto: 1 área (su círculo);
  - red abierta: solo sus parcelas.
