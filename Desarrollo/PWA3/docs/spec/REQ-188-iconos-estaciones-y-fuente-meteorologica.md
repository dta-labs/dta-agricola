# REQ-188 - Iconos en la ventana de la estación y fuente meteorológica del sistema

| Campo | Valor |
|---|---|
| Estado | **Implementado** (2026-12-21) |
| Alcance | `logic/estaciones.js` (iconos, `fuenteMeteo`, `cercanas`, `estacionParaGuardar`), `core.js` (Ajustes, `pedirCatalogoDeZona`), `index.html` (`#modalEstacion`, fila `#ajusteEstacion`), `css/ventana.css`; `WS/v8` (`SensorNetwork`, `WeatherService::meteoReading`, `SensorFallback`, `SensorDbUpdater`) |
| Pruebas | 5 en `test/unit/estaciones-ajustes.test.js` (+ ajustadas REQ-121 y REQ-184.4); 6 en `WS/v8/test/Req188Test.php` |
| Compilacion | `26.12.21.009` |
| Relacionado | REQ-121/122 (estación del sistema), REQ-182/184 (estaciones en el mapa) |

**1. Iconos**: cada variable de la estación tiene icono y color (temperatura máx. `thermostat` naranja, mín. `ac_unit`
azul, humedad `water_drop`, viento `air`, radiación `wb_sunny`, lluvia `umbrella`, ETo `grass`, evaporación `waves`,
presión `speed`), en "Ahora", "Parámetros del día" y en los encabezados del historial.

**2. Datos meteorológicos del sistema** (Ajustes de redes de sensores):

| Opción | settings | El servidor completa lo que falte con… |
|---|---|---|
| Estación meteorológica cercana | `weatherSource: "station"`, `station: { fuente, id, region, name, latitude, longitude }` | la estación (UNIFRUT por `estaciones.php`; las demás redes por `WS/meteo`: condiciones actuales o el último día) → OpenWeatherMap → Open-Meteo |
| Open-Meteo (modelo meteorológico) | `weatherSource: "openmeteo"`, sin `station` | solo Open-Meteo |
| No asociar | `weatherSource: "none"`, sin `station` | nada externo: solo el promedio de los sensores del mismo tipo; la ETc sin datos de viento ni radiación |

- La lista muestra las estaciones de todas las redes a menos de 150 km del sistema, de la más cercana a la más
  lejana (12 como máximo), con su red y distancia; se actualiza al abrir Ajustes y al elegir la opción.
- Sistemas guardados antes (sin `weatherSource`): "station" si tienen estación, si no "openmeteo"; el servidor los
  trata como siempre (incluida la tabla de estaciones por clave) hasta que se guarden los ajustes.

Probado en el navegador con Firebase simulado: lista de cercanas (UNIFRUT a 52 km…), guardado de cada opción y
ventana de la estación con sus iconos.
