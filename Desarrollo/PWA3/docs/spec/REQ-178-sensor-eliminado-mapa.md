# REQ-178 - El sensor eliminado sale del mapa

| Campo | Valor |
|---|---|
| Estado | **Implementado** (2026-12-20) |
| Alcance | `core.js` (`addMarker`, `agregarMarcadoresDeSensores`, `quitarSensoresQueYaNoEstan`, `sensorVivoPorId`) |
| Pruebas | 3 en `test/unit/sensor-eliminado-mapa.test.js` |
| Compilacion | `26.12.20.006` |
| Relacionado | REQ-176 (sensores nuevos en el mapa sin recargar), REQ-177, REQ-067, REQ-072 |

**Problema**: al eliminar un sensor de una red de sensores su marcador seguía en el mapa (y, con parcela, la última
parcela de la red) hasta recargar la ventana. Además, al eliminar un sensor los demás cambian de posición (S0, S1...) y su
marcador abría "Editar sensor" de la posición vieja.

**Cambios**:
- Cada marcador de sensor recuerda su red (`_dtaRed`). Al actualizar el mapa de la red se quitan los marcadores cuyo Id ya
  no está en la red y las parcelas (`<red>S<n>` y `-rayas`) de posiciones que ya no existen.
- Al tocar el marcador se busca el sensor por su Id, no por su posición.

**Verificación** (navegador con base simulada): red con 2 sensores; al eliminar el primero queda solo el marcador del
segundo y tocarlo abre "Editar sensor" del segundo; al eliminar el segundo no queda ninguno.
