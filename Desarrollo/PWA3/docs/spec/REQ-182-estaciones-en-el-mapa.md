# REQ-182 - Estaciones meteorológicas en el mapa

| Campo | Valor |
|---|---|
| Estado | **Implementado** (2026-12-21) |
| Alcance | `assets/data/estaciones.json` (coordenadas), `logic/estaciones.js`, `core.js` (capa de estaciones, `abrirEstacion`, `verModoEstacion`, `cargarHistorialEstacion`), `index.html` (`#modalEstacion`, CSP), `css/style.css`, `css/ventana.css`, `WS/estaciones.php` |
| Pruebas | 6 en `test/unit/estaciones-mapa.test.js`; ajustada `estacion-meteorologica.test.js` (catálogo con coordenadas) |
| Compilacion | `26.12.21.001` |
| Relacionado | REQ-121/122 (catálogo de estaciones), WS `estaciones.php` |

**Pedido**: icono de las estaciones meteorológicas en el mapa con un menú como el de los equipos (parámetros del día,
historial, cómo llegar); verlas/agruparlas según la zona visible del mapa; metadatos de `stations`; datos de `estaciones.php`.

**Coordenadas**: UNIFRUT REM (`includes/getInfo.php`, la misma fuente del mapa de rem.php) da latitud, longitud y altitud de
las 29 estaciones. Se agregaron a `assets/data/estaciones.json` (`latitude`, `longitude`, `altitude`). Si `/stations` en
Firebase no las trae, se completan desde ese archivo por `id`; si las trae (`latitude/longitude` o `lat/lng`), se respetan.

**Mapa** (el de la vista del equipo):
- Icono azul con termómetro por estación. Solo se dibujan las que caen en la zona visible (con un margen del 10 %) y se
  recalcula al mover o acercar. Las que quedan a menos de 56 px en pantalla se agrupan en un icono con el número; tocarlo
  acerca hasta separarlas (en el zoom máximo, o si están en el mismo punto, muestra la lista para elegir).
- Ficha de la estación (mismo estilo que la de los equipos): **Parámetros del día**, **Historial** y **Cómo llegar** (Google Maps).
- Nevera e invernadero no muestran mapa en su vista, así que ahí no se ven.

**Ventana de la estación** (`#modalEstacion`):
- **Parámetros del día**: consulta hoy y ayer; muestra hoy o, si la estación aún no reporta, el último día con datos (con su
  fecha): temperatura máx (con hora), mín (con hora) y promedio; humedad relativa máx y mín; viento promedio y máximo (con
  dirección); radiación solar (kW/m²); precipitación y ETo (mm).
- **Historial**: rango de fechas (por defecto los últimos 7 días, máximo un año), gráfica de temperaturas y lluvia, y tabla.
- Pie: **Cómo llegar** y Listo.

**estaciones.php** (`WS/estaciones.php`, en `dtaamerica.com/ws/`):
- CORS para la app: `dta-agricola.web.app`, `dta-agricola.firebaseapp.com`, canales de vista previa `dta-agricola--*.web.app`,
  `dtaamerica.com` y `localhost` (responde `OPTIONS`).
- Nuevos campos (compatibles con WS v7/v8): `htmax`, `htmin` (horas), `vprom`, `vmax` (km/h) y `vdir`.
- La CSP de la app permite `connect-src https://dtaamerica.com`.

**Verificación** (navegador con base simulada y estaciones.php simulado): zoom 8 → 13 grupos; zoom 10 → estaciones casi
todas separadas; tocar un grupo acerca y las separa; la ficha muestra el menú; Parámetros del día y Historial (7 filas y
gráfica) con las consultas `fi/ff/tp=Hora/re/es` correctas.
