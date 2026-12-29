# REQ-190 - Las estaciones dejaron de mostrar información

| Campo | Valor |
|---|---|
| Estado | **Implementado** (2026-12-21) |
| Alcance | `WS/meteo` 1.261221002 (`fuentes/Unifrut.php`, `lib/Util.php`), `WS/estaciones.php`, `WS/v8/lib/WeatherService.php` |
| Pruebas | 3 nuevas en `WS/meteo/test/FuentesTest.php` (11 en total); `WS/v8` ajustada `StationTest` (133) |
| Relacionado | REQ-182, REQ-184, REQ-188 |

**Diagnóstico** (consultas reales a dtaamerica.com y a UNIFRUT el 2026-12-21):
- `WS/meteo` está publicado y responde con CORS desde la app (JCAS, CONAGUA SIH y Meteostat devuelven datos).
- **UNIFRUT dejó de publicar el reporte diario de la mayoría de sus estaciones**: Óscar Soto Maynez y FACIATEC desde
  julio de 2026, Las Cruces desde junio, La Noria, Hacienda de Bustillos y La Junta sin datos en el segundo semestre;
  solo algunas (Bachíniva, Zona Dorada) siguen. Su página principal sí muestra condiciones actuales (`getTable.php`),
  pero varias con la hora vacía (":30"), es decir, sin actualizar.
- **Error nuestro**: `getReport.php` de UNIFRUT devuelve la tabla vacía si las dos fechas son de años distintos; un
  historial de un año o la "última semana" en los primeros días de enero salían vacíos.
- Bachíniva publica HR negativa (−43 %, −58 %): sensor dañado en la red.

**Cambios**
- `WS/meteo` (UNIFRUT): un tramo por año; condiciones actuales de `getTable.php` (si traen hora) cuando el rango llega a
  hoy, así las estaciones sin reporte diario que sí reportan en vivo vuelven a mostrar "Ahora"; nota cuando no hay
  reporte diario; HR fuera de 0–100 % y T fuera de −50–60 °C quedan sin dato (todas las redes).
- `WS/estaciones.php`: un tramo por año (lo usan los equipos con WS/v7).
- `WS/v8`: las lecturas de estación de UNIFRUT también van por `WS/meteo` (tramos por año y condiciones actuales).

**Para publicar**: subir `WS/meteo/`, `WS/estaciones.php` y `WS/v8/`. La app no cambia.
