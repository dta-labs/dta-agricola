# REQ-184 - Estaciones meteorológicas de varias redes (Meteostat, NOAA NCEI, Synoptic, CONAGUA SIH, JCAS/UACJ)

| Campo | Valor |
|---|---|
| Estado | **Implementado** (2026-12-21) |
| Alcance | `WS/meteo/` (nuevo: `estaciones.php`, `fuentes/*.php`, `data/*.json`, `tools/sih_catalogo.php`), `logic/estaciones.js`, `core.js` (capa de estaciones y ventana), `index.html` (`#modalEstacion`), `css/style.css` |
| Pruebas | 5 en `test/unit/estaciones-redes.test.js`; 8 en `WS/meteo/test/FuentesTest.php` (fixtures reales); ajustadas `estaciones-mapa.test.js` |
| Compilacion | `26.12.21.004` |
| Relacionado | REQ-182 (estaciones en el mapa), REQ-183 |

**Pedido**: las estaciones de UNIFRUT no mostraban datos; agregar las de Meteostat, NOAA NCEI, Synoptic Data, CONAGUA SIH y JCAS/UACJ.

**Arquitectura**: la app ya no consulta cada red; pide todo a `https://dtaamerica.com/ws/meteo/estaciones.php`
(CORS `*`, caché en disco, una red caída no afecta a las demás):
- `?accion=catalogo&bbox=S,W,N,E` → estaciones de todas las redes en la zona.
- `?accion=datos&fuente=&id=&fi=&ff=` → renglones diarios con un mismo formato (`tmax, htmax, tmin, htmin, tprom, hmax,
  hmin, hprom, vprom, vmax, vdir, rad, pret, eto, evap, pres`, `modelo`, `periodo`) + `actual` + `nota`.

| Red | Catálogo | Datos | Observaciones |
|---|---|---|---|
| UNIFRUT REM | local (29) | reporte diario | igual que antes, ahora por el servidor |
| JCAS / UACJ | en vivo (`/maps/get/estaciones`) | últimas 24 h por hora (máx/mín de hoy), promedios diarios del último mes, condiciones actuales | no publica máx/mín de días anteriores ni más de 30 días |
| CONAGUA SIH | `data/sih.json` (34 estaciones de Chihuahua con datos en 2026) | CSV diario por estación | 1+ días de atraso; `tools/sih_catalogo.php` lo regenera |
| NOAA NCEI | en vivo (Search Service por zona) | GHCN-Daily (Data Service) | México con semanas de atraso; sin clave |
| Meteostat | `data/meteostat.json` (91 estaciones de México) | CSV diario por año | días sin observación marcados "estimado" (modelo) |
| Synoptic Data | en vivo (metadata por zona) | timeseries agregado por día (máx. 31 días) | **requiere token** en `meteo_claves.json` fuera de public_html; sin token se omite |

**App**:
- El catálogo de las redes se pide por celdas de 2° (las del centro primero, máx. 16 por movimiento, cada una una sola vez)
  a partir del zoom 6; se combina con el catálogo local de UNIFRUT.
- Icono por red: UNIFRUT azul, JCAS morado, SIH verde, NOAA turquesa, Meteostat naranja, Synoptic rojo; grupo de varias
  redes gris. La ficha y la ventana muestran la red.
- Parámetros del día: condiciones actuales (si la red las da) y el último día con datos de la última semana (con su fecha,
  "últimas 24 h" o "estimado"); solo los parámetros que la estación reporta. Nota de la red (atrasos, promedios, estimados).
- Historial: tabla (HR como mín–máx o promedio; ETo o evaporación) y gráfica con las series disponibles.

**Para publicar**: subir `WS/meteo/` a `public_html/ws/meteo/` (cache escribible); opcional el token de Synoptic.
