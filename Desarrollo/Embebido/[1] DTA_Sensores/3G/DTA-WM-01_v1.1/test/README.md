# Batería de pruebas — DTA_LoRa_WM_v1.1

Pruebas unitarias que corren en la PC (no en el Arduino). El sketch se compila completo con g++ y el hardware se
reemplaza por simulaciones (`mocks/`).

**Windows** (g++ de [MSYS2](https://www.msys2.org/) o [WinLibs](https://winlibs.com/)): `cd test` y `run_tests.bat`
· **Linux / macOS / WSL:** `./run_tests.sh` (avisa si el núcleo común difiere del de `DTA_LoRa_PT_v1.1`) · Filtrar: `run_tests.bat nucleo_`

| Ruta | Contenido |
|---|---|
| `test_main.cpp` | Punto de entrada. **Contiene la ruta del sketch** |
| `test_nucleo.cpp` | Núcleo común (**idéntico en todos los nodos**): encabezado e Id, trama, confirmación, saltos, reintentos, sueño, radio |
| `test_wm.cpp` | Id por DS/SHT4x, trama Ms,Hr,T,Vcc, sensor ausente, conversión del Watermark |
| `helpers.h` | `resetNode()`, `ackFor()`, `gatewayAnswers()` (gateway simulado que confirma cada trama) |
| `mocks/` | Arduino, LoRa, LowPower, EEPROM, OneWire, DallasTemperature, Adafruit_SHT4x |

Si se agrega una variable global al sketch, agregarla en `resetNode()` o en `resetNodeSensors()`.

Limitaciones: no se simulan colisiones ni tiempos de aire; `int` es de 32 bits en la PC; `getVcc()` devuelve un valor fijo.
