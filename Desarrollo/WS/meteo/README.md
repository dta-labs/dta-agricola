# WS/meteo — estaciones meteorológicas de varias redes (REQ-184)

Un solo punto de acceso para la app (PWA3) a las estaciones de:

| Clave | Red | Catálogo | Datos | Clave de acceso |
|---|---|---|---|---|
| `unifrut` | UNIFRUT REM (región central de Chihuahua) | `data/unifrut.json` (29 estaciones, coordenadas de rem.php) | `getReport.php` (diario: T máx/mín con hora, HR, viento, radiación, lluvia, ETo) | no |
| `jcas` | Red Climatológica del Estado de Chihuahua (JCAS / UACJ) | `/maps/get/estaciones` (en vivo) | últimas 24 h por hora + promedios diarios del último mes + condiciones actuales | no |
| `sih` | CONAGUA, Sistema de Información Hidrológica | `data/sih.json` (Chihuahua, con datos en el año) | `basedatos/Climas/{CLAVE}.csv` (diario: lluvia, evaporación, T máx/mín/ambiente) | no |
| `noaa` | NOAA NCEI, GHCN-Daily | Access Search Service por zona (en vivo) | Access Data Service `daily-summaries` | no |
| `meteostat` | Meteostat (datos abiertos) | `data/meteostat.json` (México) | `data.meteostat.net/daily/{año}/{id}.csv.gz` (días sin observación se marcan "estimados") | no |
| `synoptic` | Synoptic Data (Weather API v2) | `/stations/metadata` por zona | `/stations/timeseries` agregado por día (máx. 31 días) | **token** |

## Uso

```
estaciones.php?accion=catalogo&bbox=S,W,N,E[&fuentes=jcas,sih]
estaciones.php?accion=datos&fuente=jcas&id=2&fi=2026-12-14&ff=2026-12-21
```

Respuesta de `datos`: `{ fuente, nombreFuente, id, filas: [{ fecha, tmax, htmax, tmin, htmin, tprom, hmax, hmin, hprom,
vprom, vmax, vdir, rad, pret, eto, evap, pres, modelo?, periodo? }], actual: { fecha_hora, temp, hr, viento, presion } | null, nota }`.
Unidades: °C, %, km/h, kW/m², mm, hPa. `null` = la red no da ese dato.

Una red caída no afecta a las demás: el catálogo indica `fuentes.<red>.error`.

## Instalación (cPanel)

1. Subir la carpeta a `public_html/ws/meteo/` (con `config.php`, `estaciones.php`, `lib/`, `fuentes/`, `data/`, `cache/`, `tools/`).
2. `cache/` debe poder escribirse (755/775). `cache/`, `tools/` y `test/` tienen `.htaccess` que bloquea el acceso web.
3. Synoptic (opcional): crear `meteo_claves.json` **fuera de public_html** (junto a `openweather.key`):
   `{ "synoptic_token": "TU_TOKEN" }`. Sin token, Synoptic se omite.
4. Catálogo del SIH: `php tools/sih_catalogo.php Chihuahua 365` (consola o cron mensual) regenera `data/sih.json`.

## 🆕 1.261221003 — JSON con el mínimo de cifras (2026-12-21)

- `serialize_precision = -1` en `lib/bootstrap.php`: las respuestas traían números como
  `28.775065999999998922476152074523270130157470703125` (catálogo y datos); ahora `28.775066`.

## 🆕 1.261221002 — UNIFRUT (2026-12-21)

- `getReport.php` de UNIFRUT devuelve la tabla vacía si las fechas son de dos años distintos (p. ej. la última semana
  en los primeros días de enero, o un historial de un año): se pide un tramo por año y se juntan.
- Muchas estaciones de UNIFRUT dejaron de publicar el reporte diario en 2026 (p. ej. `_osm` y `_fac` desde julio; `_lno`,
  `_hbu`, `_lju` sin datos desde junio), aunque siguen en la página principal. Si el rango llega a hoy, se agregan sus
  **condiciones actuales** (`getTable.php` de su región) cuando la lectura trae hora (las que dicen ":30" o "---" no se
  actualizan y se ignoran). Sin reporte diario: nota "UNIFRUT no tiene el reporte diario de esta estación en estas fechas."
- Valores imposibles (HR fuera de 0–100 %, T fuera de −50–60 °C; p. ej. HR −43 % en Bachíniva) quedan sin dato.

## Pruebas

`php <runner> WS/meteo` (mismo ejecutor mínimo que WS/v7/v8): fixtures reales en `test/fixtures/`.
