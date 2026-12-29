# REQ-180 - Roles: Administrador (root), Desarrollador y Técnico

| Campo | Valor |
|---|---|
| Estado | **Implementado** (2026-12-20) |
| Alcance | `logic/roles.js` (nuevo), `logic/equipos.js`, `services/repositorio.js` (`leerSettingsSistema`), `core.js`, `index.html`, `css/style.css`, `firebaseComm.js` (`listarTodosLosSistemas`), `database.rules.json` |
| Pruebas | 8 en `test/unit/roles.test.js`; ajustadas `primer-sensor`, `wifi-gateway`, `ajustes-eliminar-equipo` |
| Compilacion | `26.12.20.008`; ajustes `26.12.20.009` y `26.12.20.010` (rol global solo en `profile.role`, sin vínculos) |
| Relacionado | REQ-179 (eliminar = ocultar), REQ-177 (primer sensor) |

## Roles

| Rol | Se comporta como | Ventana Usuarios | Eliminar (ocultar) | Ve eliminados | Cómo se asigna |
|---|---|---|---|---|---|
| Propietario | todo | visible | sí | no | creador del equipo o invitación |
| **Administrador** (root) | control total en **todos** los equipos | no aparece | sí | **sí** (punto rojo) y los puede restaurar | `users/{email}/profile/role = "administrador"` |
| **Desarrollador** | trabajador, en **todos** los equipos | no aparece | no | no | `users/{email}/profile/role = "desarrollador"` |
| Trabajador | opera el equipo | visible | no | no | invitación |
| Observador | solo consulta | visible | no | no | invitación |
| **Técnico** | observador (solo consulta) | visible | no | no | **solo por invitación** |

- **Gestionar** (propietario, administrador): usuarios (invitar/quitar), Ajustes (editar, eliminar), umbrales de humedad, editar y eliminar sensores, WiFi del gateway.
- **Operar** (+ trabajador, desarrollador): actuar sobre el equipo (encender/apagar, planes, agregar sensores).
- **Observador / Técnico**: sin capacidad de acción. Toda escritura del equipo (`setMachineSettings`, `setMachineState`) se bloquea con el aviso "Tu rol (…) solo permite consultar este equipo" y se deshace lo cambiado en pantalla.
- Antes el desarrollador tenía, en Ajustes, los botones del propietario; ahora es como trabajador (puede abrir Ajustes y consultar).

## Administradores y desarrolladores

El **único** campo es `users/{email}/profile/role` = `"administrador"` o `"desarrollador"` (se acepta con mayúscula inicial).
`profile.rol` no se emplea.

- **No se vinculan a los equipos**: no tienen lista en `users/{email}/systems` ni aparecen en `systems/{id}/users` (por eso no
  salen en la ventana Usuarios). Al crear un equipo, si quien lo crea es administrador o desarrollador, no se vincula.
- **Ven todos los equipos**: la app pide las claves con `/systems.json?shallow=true` (REST, solo las claves). Las reglas
  (`database.rules.json`, `systems/.read`) solo lo permiten a quien tiene ese `profile.role`. Si las reglas aún no están
  desplegadas, se usa la unión de `users/*/systems` (no incluye equipos sin usuarios). La consulta espera 8 s como máximo.
- **Permisos**: el rol global manda en todos los equipos (`rolEfectivo`). El **administrador siempre tiene control total**;
  el **desarrollador tiene los permisos de un trabajador**, aunque en algún equipo figure con otro rol.
- No reciben las notificaciones de alertas (las funciones avisan a los vinculados como propietario o trabajador).
- Si en algún equipo quedó un usuario con rol `administrador` o `desarrollador` en `systems/{id}/users`, la ventana Usuarios
  tampoco lo muestra.

## Equipos eliminados

- Eliminar (REQ-179) solo lo pueden propietario y administrador.
- El administrador sigue viendo los equipos eliminados, con un **punto rojo abajo a la derecha** de la tarjeta, y en Ajustes
  tiene **Restaurar** en lugar de Eliminar.

**Verificación** (navegador con base simulada): con `profile.role = administrador` y sin vínculos ve todos los equipos (también
los eliminados) con control total; con `desarrollador`, solo operar; un equipo creado por el administrador no lo vincula; como técnico, un cambio no se guarda y se avisa; como trabajador no hay gestión ni
eliminar; como administrador, al eliminar sigue viendo el equipo con el punto rojo y lo restaura; el propietario ya no lo ve.
