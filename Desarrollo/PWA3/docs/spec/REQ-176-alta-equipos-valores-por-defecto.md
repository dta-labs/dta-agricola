# REQ-176 - Alta de redes de sensores, invernaderos y neveras: valores por defecto y mapa robusto

| Campo | Valor |
|---|---|
| Estado | **Implementado** (2026-12-20) |
| Alcance | `core.js` (`agregarEquipoDelAsistente`, `setNewDeviceParams`, `newSensor`, `faltaEnEquipo`, `createNewDevice`, `selectSystem`, `setDeviceData`, `initializeSystemMap`, `addMarker`), `logic/equipos.js` (`tieneUbicacion`, `completarPorDefecto`) |
| Pruebas | 7 en `test/unit/alta-equipo-defectos.test.js`; REQ-163 ajustada en `asistentes-alta.test.js` |
| Compilacion | `26.12.20.004` |
| Relacionado | REQ-162/163 (asistentes de alta), REQ-067 (tocar sensor abre "Editar sensor") |

**Problema** (reproducido en navegador con una base de datos simulada):
1. `setNewDeviceParams()` existía pero **nunca se llamaba**: los equipos nuevos se guardaban sin los valores por
   defecto de su tipo. Neveras e invernaderos ni siquiera tenían caso; la red de sensores tenía un `S0` "0x0" de relleno.
2. La ubicación no era obligatoria y la del navegador llega tarde (asíncrona): el equipo se guardaba **sin latitud ni
   longitud**. Al abrirlo, `initializeSystemMap` comparaba con el texto `"NaN"` (siempre distinto del número NaN) y Leaflet
   fallaba ("Invalid LatLng"), cortando `selectSystem`: sin marcador, sin clima, sin datos del tipo ni redes.
3. En una red de sensores nueva sin `sensors`, `addMarker` fallaba **después** de poner el icono y **antes** de asignar
   su menú: el icono aparecía pero al tocarlo no salía Historial / Sensores / Usuarios / Ajustes.
4. Con el marcador del equipo ya en el mapa, `addMarker` solo movía los sensores existentes: un sensor recién agregado
   no aparecía hasta recargar la ventana.
5. `maxVelocity` se guardaba como texto ("100") y el campo numérico de Ajustes daba error `ngModel:numfmt`.

**Cambios**:
- El asistente llama `setNewDeviceParams()` antes de guardar. Nevera e invernadero: `sensors {sensorNumber: 0}`,
  `tempUnit "C"`, `operationMode 5` (sin pisar lo que ya tenga). Red de sensores: `sensors {operation "mean", sensorNumber 0}`, sin `S0` de relleno.
- Ubicación obligatoria para agregar el equipo (se marca en Configuración); si el usuario no marca, se toma la del navegador cuando llega.
- `tieneUbicacion()`: coordenadas numéricas válidas (no vacías, NaN, 0,0 ni fuera de rango). El mapa no se dibuja sin ellas
  y un error del mapa ya no deja a medias la vista del equipo (`try/catch` en `selectSystem`).
- El menú del equipo se asigna antes de recorrer los sensores; los sensores sin datos o sin ubicación se saltan.
- Los sensores nuevos se agregan al mapa sin recargar.
- `maxVelocity` se lee como número.

**Verificación**: alta de Red de sensores, Nevera e Invernadero y alta de un sensor en cada uno, sin errores; el menú del
icono y el sensor nuevo aparecen sin definir umbrales ni recargar.
