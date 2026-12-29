# Batería de pruebas — Repetidor DTA_LoRa_Repetidor v1.1

Pruebas unitarias que corren en la PC (no en el Arduino). El sketch se compila completo con g++ y el radio se
reemplaza por una simulación (`mocks/`).

**Windows** (g++ de [MSYS2](https://www.msys2.org/) o [WinLibs](https://winlibs.com/)): `cd test` y `run_tests.bat`
· **Linux / macOS / WSL:** `./run_tests.sh` · Filtrar: `run_tests.bat cadena_`

| Ruta | Contenido |
|---|---|
| `test_main.cpp` | Punto de entrada. **Contiene la ruta del sketch** |
| `test_repetidor.cpp` | Radio, validación, reenvío, cancelación por confirmación, anti-duplicados, retransmisiones, cola, cadena de 5 repetidores |
| `helpers.h` | `resetRepeater()`, `frame()`, `ack()`, `receive()`, `runFor(ms)` |
| `mocks/` | Arduino (con `random()` determinista), LoRa, LowPower, EEPROM |

Si se agrega una variable global al sketch, agregarla en `resetRepeater()`.

Limitaciones: no se simulan colisiones de radio ni tiempos de aire; `int` es de 32 bits en la PC.
