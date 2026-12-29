# REQ-177 - Equipo de sensores sin sensores: "Agregar sensor" se abre solo

| Campo | Valor |
|---|---|
| Estado | **Implementado** (2026-12-20) |
| Alcance | `logic/equipos.js` (`necesitaPrimerSensor`), `core.js` (`selectSystem`, `ofrecerPrimerSensor`, `updateNewDevice`, carga de equipos, `deleteActualSensor`) |
| Pruebas | 4 en `test/unit/primer-sensor.test.js` |
| Compilacion | `26.12.20.005` |
| Relacionado | REQ-176 (alta con valores por defecto), REQ-162/163 (asistente "Agregar sensor") |

**Pedido**: al crear una red de sensores, invernadero o nevera, o al eliminar todos sus sensores, como no hay ningún sensor
debe mostrarse automáticamente la ventana de nuevo sensor.

**Cambios**:
- `necesitaPrimerSensor(sistema, rol)`: tipo `Sensor`, `Nevera` o `Invernadero` con `sensorNumber` 0 (o sin `sensors`), y
  usuario que puede agregar sensores (propietario, administrador, desarrollador; o sin rol cargado aún, recién creado).
- Al **abrir** un equipo así se abre el asistente "Agregar sensor" desde el paso Tipo. No se abre en las actualizaciones de
  datos del equipo (`selectSystem(sistema, true)`), para no reiniciar el asistente mientras se llena.
- **Tras el alta** (la app se recarga) se abre el equipo nuevo automáticamente (`sessionStorage` `dta-abrir-tras-alta`) y,
  por lo anterior, el asistente.
- **Tras eliminar el último sensor** se cierra "Editar sensor", se redibuja el mapa y se abre el asistente.
- Si el usuario cancela, el asistente no vuelve a abrirse hasta que abra de nuevo el equipo.

**Verificación** (navegador con base simulada, los 3 tipos): tras el alta queda abierto el equipo con el asistente; una
actualización de datos no lo reinicia; con un sensor no se abre; al eliminar el único sensor se abre de nuevo.
