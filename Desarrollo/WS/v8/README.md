# Web Services v8 — Sensores / Neveras / SCT

## 🆕 v8 (2026-12-20): versión para el Gateway Universal v1.1

**v8 = v7 + hasta 20 sensores (REQ-169), sistemas SCT (REQ-170) y `operationMode` explícito (REQ-171).** Es una
carpeta aparte para no arriesgar lo que está en campo:

| | Entrada | Equipos |
|---|---|---|
| **v7** (sin cambios) | `/ws/sensor_v6.php` → `v7/sensor.php` | Gateways que hoy están en campo |
| **v8** | `/ws/v8/sensor.php` (directo, sin puente) | Gateway Universal v1.1 desde **v1.261220006** |

- Las dos versiones leen y escriben **la misma base de Firebase** (mismos `systems/{id}/settings`, `dayLogs`, `logs`).
  Un sistema debe tener un solo gateway: el que lo atiende decide si se procesa con v7 o con v8.
- v8 lanza sus propios procesadores (`DTA_WS_V8_URL` = `https://dtaamerica.com/ws/v8`), nunca los de v7.
- Para un sistema de hasta 10 sensores, v8 guarda exactamente lo mismo que v7: cambiar un gateway de v7 a v8 no cambia
  sus datos ni lo que ve PWA3. Las diferencias aparecen solo con más de 10 sensores o con sistemas `type = "SCT"`.
- Publicación: subir la carpeta `v8/` a `public_html/ws/v8/`. No toca `v7/` ni `sensor_v6.php`. La clave de
  OpenWeatherMap es la misma de v7 (`openweather.key`, fuera de `public_html`).
- Los cambios nuevos se hacen en v8; v7 queda solo para corregir fallas de los equipos en campo.

Lo que sigue es la documentación heredada de v7, con las rutas ya en `v8/`.

---

Refactorización de `sensor_v6.php`, `updateSensorDB.php`, `updateNeveraDB.php`,
`alertas.php` y `sensor_service_cron.php` (estos dos se quitaron el 2026-11-22). **Corre en paralelo**: los archivos v6
de `WS/` no se modificaron y los equipos actuales siguen funcionando igual.

Publicación: subir la carpeta `v8/` a `public_html/ws/v8/` →
`http://dtaamerica.com/ws/v8/sensor.php?id=...&data=[...]&si=..&qos=..&rx=..`

## Estructura

```
v8/
├── config.php               URLs, tiempos máximos, banderas (único lugar a editar)
├── sensor.php               Entrada del gateway (Gateway Universal v1.1 ≥ v1.261220006)
├── updateSensorDB.php       Procesa sistemas "Sensor" (dayLogs + resumen diario)
├── updateNeveraDB.php       Procesa sistemas "Nevera" (logs)
├── updateSctDB.php          🆕 Procesa sistemas "SCT" (corriente de 2 fases, logs) — REQ-170
├── tools/migrar_station.php Crea settings.station = { region, id } en los sistemas de la tabla (solo CLI)
├── data/estaciones.json     Respaldo del catálogo /stations (copia del de PWA3)
├── lib/                     Código compartido (sin acceso web)
│   ├── HttpClient / FirebaseClient   cURL con tiempos máximos, un solo handle
│   ├── Request                       Parámetros GET + validación del id
│   ├── LocalClock / SystemSettings   Zona horaria y settings con valores por defecto
│   ├── SensorDataParser              Parser único (perfil Sensor 4 valores / Nevera 3 / 🆕 SCT 3)
│   ├── SensorFallback                Relleno de lecturas faltantes
│   ├── WeatherService / Agronomy     Open-Meteo, ETc, horas frío
│   ├── DayLogAggregator              Registro de 8 valores/sensor y resumen diario
│   ├── SensorDiscovery / SensorNetwork / AsyncCaller / FileLogger
├── src/                     Lógica de cada endpoint (sin acceso web)
├── logs/                    Logs diarios (sin acceso web)
└── test/                    Pruebas PHPUnit
```

## Qué se mantiene igual (contrato con los equipos y la PWA)

- Parámetros de entrada: `id, data, si, qos, rx`.
- Respuesta al gateway: `"frecuencia"id0"id1"..."` (frecuencia dinámica 10/30 si operationMode = 10; 🆕 REQ-171).
- Rutas y formato en Firebase: `dayLogs`, `logs`, `settings`, fechas `Ymd hia`,
  `dataRaw` con 8 valores/sensor (Sensor) o 3 (Nevera).
- Algoritmos de validación, relleno, ETc y horas frío.
  Verificado contra el código v6: parser idéntico en 40 000 casos aleatorios;
  registro de dayLogs y resumen diario idénticos (salvo la corrección de Tmax).

## 🆕 Problemas resueltos

| # | Problema en v6 | v7 |
|---|---|---|
| 1 | Comandos `curl … &` armados con texto (en v6 los parámetros ya iban codificados con `http_build_query`, así que no había inyección; corrección del 2026-11-21) | Defensa adicional: `escapeshellarg` (`AsyncCaller`) |
| 2 | El `id` se pegaba tal cual en la ruta de Firebase (`id=../users` leía otro nodo) | `Request::systemId()` rechaza `/ . # $ [ ] ? & %` y espacios |
| 3 | Resumen diario: Tmax bajo cero quedaba como `"NaN"` (`PHP_FLOAT_MIN`) | Se usa `-INF` |
| 4 | Modo descubrimiento en Sensor terminaba en error fatal (recibía números en vez de Id) | Usa los tokens crudos, como Nevera |
| 5 | `updateSensorDB` descargaba `dayLogs` completo hasta 4 veces por petición | 1 lectura por petición |
| 7 | Cada línea de log de `sensor_v6` lanzaba un `curl` a `log_writer.php` | Escritura directa en `logs/AAAA-MM-DD_log.txt` |
| 8 | Sin tiempos máximos en cURL (un Firebase lento bloqueaba el proceso) | Conexión 5 s / total 15 s |
| 10 | Humedad de suelo de respaldo sin dato ⇒ valor falso ≈ 0 | Queda `NaN` |
| 11 | 🆕 Estaciones locales no se usaban (URL inválida) y v6 tomaba el primer renglón del día | Se toma la lectura más reciente ≤ hora actual (ver abajo) |
| 12 | 5 copias de cliente Firebase, settings, zona horaria y log | Una sola en `lib/` |

## ⚠️ Cambios de comportamiento a revisar antes de migrar equipos

1. **Firebase no responde** → `sensor.php` devuelve HTTP 503. En v6 respondía `"0"`,
   que el gateway interpretaría como modo descubrimiento. Confirmar que el firmware
   reintenta ante un error HTTP.
2. **Estaciones locales activadas.** Cuando falta la HR o la temperatura de un sensor
   (y no hay otros sensores del sistema para promediar), se usa la estación local antes
   que Open-Meteo. En v6 esto nunca funcionó: la fecha llevaba un espacio sin codificar
   y cURL rechazaba la URL, así que siempre caía a Open-Meteo.

## Pendientes detectados (no cambiados)

- Estaciones: decidir cómo usar un dato diario para rellenar una lectura de 10–30 min
  (p. ej. corregir la hora de Open-Meteo con la diferencia entre el promedio diario de la
  estación y el de Open-Meteo, o usar la estación solo para ETo/ETc y el resumen diario).

- `send_push.php` y `VAPID.php` (pruebas antiguas de Web Push) siguen con la **clave privada VAPID dentro del
  código** en un repositorio público: conviene quitarlos o generar una clave nueva.

## 🆕 Estaciones meteorológicas locales

Orden de respaldo para HR (j=1) y temperatura (j=2) de un sensor sin lectura:
**promedio de los otros sensores → estación local → Open-Meteo**.

- **Qué estación:** `settings.station = { region, id }` (p. ej. `{ "region": "NAMIQUIPA", "id": "_osm" }`),
  que se elige en PWA3 → Ajustes del sistema → región y estación (REQ-121). También acepta el
  texto `"_fac"` y, si no hay `station`, la tabla de `lib/SensorNetwork.php`; en esos casos la
  región sale del catálogo.
- **Catálogo:** Firebase `/stations` (una lectura por petición, solo si hace falta). Si no se
  puede leer, viene vacío o el formato no se reconoce, se usa `data/estaciones.json` (copia del de
  PWA3) y queda en el log de PHP "StationCatalog: /stations vacío…". Formatos aceptados: lista u
  objeto de `{ id, name, region }` (o `estacion`/`nombre`), o agrupado por región.
- **Consulta:** `estaciones.php?fi=aaaa-mm-dd&ff=aaaa-mm-dd&tp=Hora&re=<region>&es=<id>`
  (v6 mandaba `re=DTA`).
- **Migración:** `php tools/migrar_station.php` (muestra) y `--aplicar` (escribe) crea
  `settings.station` en los 19 sistemas de la tabla. `_mmi` (4 sistemas) no está en el catálogo:
  se reporta y hay que asignarles estación desde PWA3.
- **Qué devuelve estaciones.php:** un renglón **por día** (aunque se pida `tp=Hora`), con
  `fecha` aaaa-mm-dd y valores diarios (`tmax, tmin, tprom, hmax, hmin, rad, pret, eto`).
  Al final añade "Promedio / Totales", "Maximo" y "Minimo"; sin datos devuelve solo esos tres
  con `tprom = "0.00"`. v7 descarta todo renglón sin fecha válida (nunca toma ese 0 °C).
- **Qué dato se usa:** el registro más reciente de hoy o ayer (`DTA_STATION_MAX_AGE_DAYS = 1`):
  `tprom` → T y `hmin` → HR. Más viejo ⇒ Open-Meteo.
- **Una consulta por estación y día** en cada petición.
- ⚠️ **Al 2026-11-20 las estaciones no publican desde julio** (`_osm` último dato 2026-07-12,
  `_fac` 2026-07-13), también con la región correcta en `re`; hoy siempre se cae a Open-Meteo.
- ⚠️ Son valores **diarios**: el promedio de T y la HR mínima de ayer no equivalen a la lectura
  de este momento. Ver pendientes.
- Se apaga con `DTA_USE_STATIONS = false` en `config.php`.

## 🆕 Cálculos (alineados con la corrección de v6 del 2026-11-21)

- **ETc:** cada registro guarda la tasa en mm/h (2 decimales); el resumen diario es promedio × 24 = mm/día.
  v6 sumaba la tasa horaria de cada registro de 10–30 min (2 a 6 veces de más).
- **Unidades frío:** modelo Utah (Richardson); resumen diario = promedio × 24.
- **Valores faltantes:** se completan SHT, SHT4, WM, Ms, NPK y NPKML con el promedio de su mismo tipo
  (SHT/SHT4 en %, WM en cb, PSI presión: no se mezclan). A un WM no se le asigna la humedad de suelo de
  Open-Meteo (% contra cb). Vcc faltante: 4 V.
- **Tmin / Tmax / T del día:** mínimo, máximo y promedio de los registros (Tmax bajo cero ya no queda NaN).

## 🆕 HR = -1: el sensor no mide humedad relativa

- Se trata como valor faltante, igual en todos los tipos (SHT, SHT4, WM, Ms, NPK, NPKML): promedio de los
  sensores del mismo tipo en la red → estación asignada → OpenWeatherMap → Open-Meteo.
  Clave de OpenWeatherMap: variable `OPENWEATHER_API_KEY` o archivo `openweather.key` en la carpeta de la
  cuenta (fuera de `public_html`). Si el sensor no tiene coordenadas (o tiene 0,0) se usan las del sistema.
- En dayLogs anteriores, un -1 no entra en el promedio del resumen diario.

## 🆕 Puente desde la v6 (2026-11-22)

Los equipos en campo siguen llamando a `/ws/sensor_v6.php`; no hay que tocar el firmware. Ese archivo es un puente
de una línea (`require __DIR__ . '/v7/sensor.php';`) que ejecuta la v7 en el mismo servidor. No es una redirección
HTTP (los módulos GSM no las siguen): el equipo recibe la misma respuesta.

De la v6 solo quedan en `/ws/`:
- `sensor_v6.php` — el puente.
- `estaciones.php` — la v7 lo usa para las estaciones meteorológicas locales.

Se quitaron (respaldos en `ws_old/`): `sensor_v6.1.php`, `updateSensorDB.php`, `updateNeveraDB.php`, `alertas.php`,
`push.php`, `sensor_service_cron.php`, `sensor_service.php`, `log_writer.php` y archivos de prueba.
- Las alertas de humedad y temperatura las mandan las Cloud Functions de Firebase (`sendSoilMoistureNotifications`,
  `sendTemperatureNotifications`, en PWA3/functions) por FCM al crearse cada registro de `dayLogs`: aviso al cruzar
  el umbral, máximo cada 3 h. `push.php` usaba Web Push (VAPID) con `users/{u}/token`, que PWA3 ya no guarda.
- Sin el cron ya no se guardan registros estimados (`reception = "Cron"`) cuando un gateway deja de reportar.

## 🆕 `data=[]` (el gateway no tiene lecturas), 2026-11-22

- Sin registros en `dayLogs`: se crea un registro vacío (los 80 valores `NAN`; no se rellena nada).
- El último registro es de otro día: cambio de fecha, se calcula el resumen del día anterior en `logs` como siempre,
  se vacía `dayLogs` y se crea el registro vacío de hoy.
- Mismo día y el último registro es vacío: solo se actualiza su `date`.
- Mismo día y el último registro tiene valores: no se hace nada.

Los logs están en `v8/logs/` (los de los equipos en campo, en `v7/logs/`).

**Volver a la v6 corregida:** copiar desde `ws_old/` los archivos `*_261122_v6corregida.php` a `ws/` (sin el sufijo).

A partir de aquí los cambios se hacen solo en la v7 (desde el 2026-12-20, en la v8).

## 🆕 Neveras e invernaderos (2026-11-22)

`type = "Nevera"` y `type = "Invernadero"` se procesan igual (`updateNeveraDB.php`, 3 valores por sensor) y escriben
directo en `logs` (no usan `dayLogs` ni resumen diario).

- `data=[...]`: registro nuevo en `logs`; si llega `lo`, se guarda en el registro.
- `data=[]` y ya hay un registro en `logs`: se actualiza su `date` y su `lo` (PATCH; las lecturas no cambian).
- `data=[]` sin registros: se crea uno vacío (30 valores `null`) con `lo`.
- `lo` = ciclos que el gateway lleva sin recibir de cada sensor, p. ej. `"[-17,-17,-17,-17,-17,0,0,0,0,0]"`
  (negativo = sin datos). Se guarda como texto, igual que `dataRaw`. Si no es una lista de enteros, se ignora.

## 🆕 Tensiómetros y `lo` en redes de sensores (2026-11-22)

- **REQ-146** — Resumen diario: en los sensores `type = "WM"` (tensiómetros) la tensión 0 ("no listo") y 240 o más
  ("error") ya no entran al promedio del día (antes lo sesgaban). En los demás tipos no cambia nada.
  `DayLogAggregator::summarize($dayLogs, $types)` recibe el tipo de cada sensor (S0..S9).
- **REQ-147** — Redes de sensores (`type = "Sensor"`): si el gateway envía `lo`, se guarda en el registro de
  `dayLogs` (igual que en neveras). Con `data=[]` se actualiza el `lo` del último registro del día. El resumen diario
  de `logs` no lleva `lo`.

## 🆕 20 sensores, sistemas SCT y frecuencia (2026-12-20)

- **REQ-169 — Hasta 20 sensores por sistema.** Las posiciones que se procesan y se guardan son
  `settings.sensors.sensorNumber`, con un mínimo de 10 (`DTA_TOTAL_SENSORS`, lo de siempre) y un máximo de 20
  (`DTA_MAX_SENSORS`): `SystemSettings::totalSensors()`.
  - Un sistema de hasta 10 sensores guarda exactamente lo mismo que antes (`dataRaw` de 80 valores en Sensor, 30 en
    Nevera). Uno de 15 guarda 120 / 45; uno de 20, 160 / 60.
  - El Gateway Universal v1.1 (≥ v1.261220006, que llama a v8) envía siempre 20 posiciones en `data=` y `lo=`; las
    que pasan del total del sistema se ignoran. Un gateway de 10 posiciones también funciona con v8: lo que falta queda vacío.
  - El resumen diario acepta registros de cualquier múltiplo de 8 valores (p. ej. de 10 sensores el día en que el
    sistema pasa a 15); las posiciones que faltan cuentan como sin dato.
  - ⚠ PWA3: revisar que las vistas lean `dataRaw` según `sensorNumber` y no supongan 10 sensores.
- **REQ-170 — Sistemas `type = "SCT"`** (corriente eficaz): `updateSctDB.php` (`SctDbUpdater`), igual que la nevera
  (registro directo en `logs`, `lo`, `data=[]`, modo descubrimiento) con 3 valores por sensor: `Irms1, Irms2, Vcc`.
  Irms con 1 decimal entre 0 y 100 A (igual que el gateway), o `-1` = fase sin sensor (nodos con un solo SCT-013); Vcc con 1 decimal.
- **REQ-171 — `operationMode`:** `0` descubrimiento; `10` automático (10 min antes de las 7 h locales y 30 min
  después); **mayor a 30: ese número de minutos tal cual** (p. ej. 60); cualquier otro valor, esos minutos (como
  siempre). `SensorEndpoint::frequency()`. Es el mismo cálculo que v7; en v8 queda explícito y con pruebas (un valor
  negativo se envía como 0).
- **Ids de prueba de los nodos** (`0x7E57` + código de tipo + número: `0x7E571001` WM, `0x7E572001` PSI,
  `0x7E573001` SHT, `0x7E574001` SCT; modo de prueba de los nodos v1.1): son hexadecimales, así que se dan de alta,
  se descubren y se envían al gateway como cualquier otro Id. Sin cambios de código; pruebas en `CapacidadTest`.

## 🆕 REQ-172 Nomenclatura de sensores (2026-12-20)

El tipo de cada sensor (`settings.sensors.Sn.type`) puede tener el nombre nuevo o el anterior; `SensorType`
(`lib/SensorType.php`) hace la equivalencia. No se reescribe nada en Firebase.

| Id | Sensor | Dispositivo | Antes |
|---|---|---|---|
| WM | DTA-WM-01 | Tensiómetro sin base | WM |
| WM3 | DTA-WM-03 | Tensiómetro 3 mediciones | — |
| HT | DTA-HT-01 | Humedad y temperatura: invernaderos y neveras | (nodo SHT, trama `DTA-SHT`) |
| PT | DTA-PT-01 | Presión de agua | PSI / Psi (PWA3) |
| NS | DTA-NS-01 | Nutrientes del suelo | NPK |
| NS5 | DTA-NS-05 | Perfil del suelo | NPKML |
| CP | DTA-CP-01 | Composta: Ms y t | — |
| CP2 | DTA-CP-02 | Composta: Ms, pH, EC y t, NPK y fertilidad | — |

- Tipos heredados sin Id nuevo (humedad del suelo, %): `SHT`, `SHT4`, `Ms`. `SCT` no cambia.
- Relleno de faltantes: por Id nuevo (un `NPK` y un `NS` se promedian juntos). Se rellenan `SHT`, `SHT4`, `Ms`,
  `WM`, `NS`, `NS5`, igual que antes; `PT`/`PSI` nunca. Los tipos nuevos (`WM3`, `HT`, `CP`, `CP2`) no se rellenan
  hasta definir qué valores envían.
- Tensiómetros (`WM`, `WM3`): en el resumen diario no entran 0 ("no listo") ni 240 o más (error), como REQ-146.
- La trama de cada nodo lleva el Id (`DTA-HT-0x…`, `DTA-PT-0x…`); el servidor no la ve, solo los valores.
- Numeración: REQ-169 a 171 eran REQ-148 a 150 en versiones anteriores de este README (esos números ya los usaba PWA3).

## 🆕 REQ-173 WM3 en las redes de sensores (2026-12-20)

El WM3 (3 tensiómetros) se mezcla con los demás sensores de un sistema `Sensor`. Envía `Ms1,Ms2,Ms3,Hr,T,Vcc`
(Ms 0–240 cb enteros o con 2 decimales —REQ-174—, Hr 0–100 % o −1, T −25–85 °C).

- `SensorDataParser::forSensorTypes()` lee cada sensor con el número de valores de su tipo (WM3: 6; el resto: 4).
- `dataRaw` no cambia de forma: 8 valores por sensor. El WM3 pone **Ms1** donde va el Ms de cualquier sensor, así que
  PWA3, los resúmenes y las alertas lo ven como un tensiómetro.
- **Ms2 y Ms3** van en el campo `dataWM3` del registro: `{"S1": [Ms2, Ms3]}` (texto JSON, como `dataRaw`). En el
  resumen diario (`logs`), `dataWM3` lleva el promedio del día de cada uno, sin 0 ni 240 o más (como REQ-146).
- Un sistema sin WM3 se procesa exactamente igual que antes. El WM3 no se rellena con otros sensores.
- Solo con WS/v8: WS/v7 no conoce el WM3 (desalinearía la lectura de los sensores que siguen).

## 🆕 REQ-174 Ms con 2 decimales o entero (2026-12-20)

El valor de humedad de suelo / tensión (Ms, de 0 a 240) se acepta de las dos formas, en las redes de sensores y en
el WM3:

- con **2 decimales** (`120.00`), como lo envían el WM y los sensores que ya están en campo;
- **entero** (`120`), como lo envían los sensores nuevos (un byte).

Otro número de decimales (`12.5`, `120.000`) se sigue descartando, como antes. `SensorDataParser::isMs()`.

## 🆕 REQ-185 Frecuencia mínima, lecturas viejas y temperatura no medida (2026-12-21)

Encontrado en los registros del sistema `866782040330686`: un registro cada 2 min y la misma lectura toda la noche.

- **Frecuencia mínima de 10 min en redes de sensores.** `operationMode` de 1 a 9 se toma como **10** (automático:
  10 min antes de las 7 h, 30 después). El 0 sigue siendo descubrimiento. Neveras, invernaderos y SCT conservan su
  valor (la app las crea con 5 min). `DTA_MIN_FREQUENCY` en `config.php`.
- **Lecturas viejas (`lo` < 1).** El Gateway Universal manda en `data=` la **última lectura conocida** de cada
  posición, aunque sea de hace horas; `lo=` dice si es nueva (1), la misma de la vez anterior (0) o cuántos envíos lleva
  sin datos (negativo). Antes se guardaba como si fuera actual: alertas con datos viejos, promedios del día sesgados y
  una helada que podía pasar sin aviso. Ahora:
  - Las posiciones con `lo` < 1 se tratan como un sensor que no respondió (`SensorDataParser::withoutStale()`).
  - Red de sensores: si ninguna posición trae dato nuevo, se procesa como `data=[]` (no se crea un registro).
  - Neveras / invernaderos / SCT: esas posiciones quedan en `null` en el registro.
  - Sin `lo` (gateways anteriores) no cambia nada.
- **Temperatura "no medida", por tipo de sensor** (nunca por el formato: `-1` °C es una lectura real y frecuente en
  invierno, venga como `-1` o `-1.0`):
  - **PT** (`PT`, `Psi`, `PSI`): la trama es `psi,-1,-1,Vcc`; esos `-1` solo rellenan la trama → Hr y T sin dato (antes
    se guardaban −1 °C en Tmin/Tmax/Tprom). La presión se acepta de −1 (falla → sin dato) a 1000 psi, con 0–2
    decimales (antes se validaba como humedad de suelo: más de 240 psi se perdía).
  - **HT / SHT2** (neveras, invernaderos; también en una red de sensores): con el sensor en falla el nodo manda Hr `-1`
    y T `0.0` → esa T queda sin dato (antes se guardaba 0 °C).
  - **−127 y −999** ("nunca leída"): se aceptan sin perder el resto del bloque y quedan sin dato. El WM ≥
    v1.261221001 manda −127 (antes −1).
- **HT en una red de sensores**: manda 3 valores (`Hr,T,Vcc`), no 4; antes desalineaba a los sensores siguientes.
- **Ancho de `dataRaw`**: ver REQ-186 (registro versión 8 de tamaño variable).

## 🆕 REQ-186 Registro versión 8: tamaño variable (2026-12-21)

Antes cada registro tenía 8 valores por posición y al menos 10 posiciones (80 valores) aunque el sistema tuviera
menos sensores y aunque cada tipo midiera cosas distintas. Ahora (`lib/RecordV8.php`):

```
"version": 8, "sensorCounter": 3, "sensorList": ["WM", "PT", "HT"],
"dataRaw": "[[30,50,15,0.07,1,4.0],[350,3.8],[55,4.5,3.9]]"
```

| Tipo (`sensorList`, Id de la nomenclatura) | Cada envío (`dayLogs`, neveras en `logs`) | Resumen del día (`logs`) |
|---|---|---|
| WM, SHT, SHT4, Ms, NS, NS5, CP, CP2 y otros de 4 valores | `Ms, Hr, T, ETc, UF, Vcc` | `Ms, Hr, Tmin, Tmax, Tprom, ETc, UF, Vcc` |
| WM3 | `Ms1, Ms2, Ms3, Hr, T, ETc, UF, Vcc` | `Ms1, Ms2, Ms3, Hr, Tmin, Tmax, Tprom, ETc, UF, Vcc` |
| PT (Psi, PSI) | `psi, Vcc` | `psi, Vcc` (promedio) |
| HT, SHT2 | `Hr, T, Vcc` | `Hr, Tmin, Tmax, Tprom, Vcc` |
| SCT, Irms, Fl (neveras, invernaderos, SCT) | `V1, V2, Vcc` | — |
| Contact | `V1, Vcc` | — |

- `sensorCounter` = `sensorNumber`; solo se guardan los sensores configurados. `sensorList` usa los Id nuevos
  (`Psi` → `PT`, `NPK` → `NS`). El registro de cada envío y el resumen se distinguen por la cantidad de campos.
- Ya no hay `dataWM3`: Ms2 y Ms3 van en el arreglo del WM3.
- **Valores**: `null` = sin dato (no respondió, lectura vieja). **Códigos de error** (reglas comunes de todos los
  sensores): T **−127** (no presente, falla o fuera de −30 a 85 °C), Hr **−1**, presión **−1**; humedad de suelo del WM
  0 a 240 cb (otro valor = `null`); humedad de suelo en % 0 a 100 (otro valor = −1). El relleno de siempre (mismo tipo
  → estación → meteorología) se conserva: el código queda solo donde no hubo con qué rellenar.
- Se aplica a redes de sensores, neveras, invernaderos y SCT. El resumen del día funciona con registros de los dos
  formatos (el día del cambio). `data=[]` con un último registro vacío actualiza su `date`; si tiene valores, no se toca.
- PWA3 y las Cloud Functions convierten el registro versión 8 al formato anterior al leerlo
  (`logic/registro.js` = `functions/registro.js`): los equipos con WS/v7 no cambian.
- **Resumen del día** (`logs` de redes de sensores): mismos campos que cada envío (`version`, `sensorCounter`,
  `sensorList`, `dataRaw`, `signal`, `qos`, `reception`, `lo`); `signal`, `qos`, `reception` y `lo` son los del último
  registro del día (antes el resumen no llevaba `lo`, REQ-147).
- Pruebas: `test/Req186Test.php` (16).

## 🆕 REQ-188 Fuente meteorológica elegida por el usuario (2026-12-21)

- `settings.weatherSource`: `"station"` (estación cercana), `"openmeteo"` (modelo Open-Meteo) o `"none"` (sin datos
  meteorológicos externos). Sin el campo: lo de siempre (estación si la hay o la de la tabla por clave → OpenWeatherMap
  → Open-Meteo). `SensorNetwork::weatherSource()`.
- `settings.station` puede ser de cualquier red: `{ fuente, id, region, name, latitude, longitude }`. UNIFRUT sigue por
  `estaciones.php`; las demás por `WS/meteo` (`DTA_METEO_URL`, `accion=datos`): condiciones actuales si la red las da
  (JCAS) o el día más reciente de los últimos `DTA_STATION_MAX_AGE_DAYS` (`WeatherService::meteoReading`).
- `openmeteo`: sin estación ni OpenWeatherMap. `none`: solo el promedio de los sensores del mismo tipo; la ETc se
  calcula sin datos meteorológicos (sus valores por defecto).
- Pruebas: `test/Req188Test.php` (6).

## 🆕 REQ-191 JSON con el mínimo de cifras (2026-12-21)

- El PHP del servidor tiene `serialize_precision` alto: `json_encode(12.4)` escribía
  `12.4000000000000003552713678800500929355621337890625`. Un `dataRaw` de 4 sensores medía ~280 caracteres en lugar de
  ~66 (≈ 4 veces más almacenamiento y descarga en Firebase).
- `lib/bootstrap.php` fija `serialize_precision = -1` (el mínimo de cifras que representa el número) y
  `Util::json()` lo aplica en `dataRaw` y en todo lo que se envía a Firebase aunque cambie la configuración. Si un valor
  no se puede codificar, no se escribe nada (antes podía escribir `null`).
- `dataRaw` sigue siendo **texto**: Firebase no guarda `null` (un sensor sin dato desaparecería de un arreglo nativo y
  se correrían las posiciones), y como texto pesa menos y se escribe completo.
- Pruebas: `test/Req191Test.php` (2).

## Pruebas

```bash
cd WS
composer install          # instala phpunit (require-dev de composer.json)
vendor/bin/phpunit -c v8/phpunit.xml
```

97 pruebas (🆕 `Wm3Test`, `NomenclaturaTest`, `CapacidadTest`: 20 sensores, SCT, operationMode, Ids de prueba, v8 separada de v7): parser, registro/resumen diario, respuesta al gateway, seguridad
(inyección e id), flujo completo de updateSensorDB/updateNeveraDB
(primer registro, cambio de día, lectura única de dayLogs, `data=[]`, descubrimiento) y
estaciones (renglón correcto, formatos de fecha, datos viejos, prioridad sobre Open-Meteo, fechas aaaa-mm-dd) y HR = -1.
Usan un Firebase falso en memoria: no tocan la base real.

Requisitos: PHP ≥ 7.4 con cURL.
