# REQ-179 - Ajustes del sistema: Eliminar (ocultar) el equipo y Editar todos los campos

| Campo | Valor |
|---|---|
| Estado | **Implementado** (2026-12-20) |
| Alcance | `index.html` (`#modalAdjust`), `core.js` (`ajustes`, `alternarEdicionDeAjustes`, `bloquearAjustes`, `ocultarEquipo`, `quitarEquipoDeLaVista`, carga de equipos, `selectSystem`, `setMachineConfig`), `logic/equipos.js` (`estaOculto`, `CAMPOS_DE_AJUSTES`, `copiaDeAjustes`, `restaurarAjustes`), `functions/index.js` |
| Pruebas | 5 en `test/unit/ajustes-eliminar-equipo.test.js` |
| Compilacion | `26.12.20.007` |
| Relacionado | REQ-121 (estación meteorológica), REQ-097 (WiFi del gateway) |

**Pedido**:
- Botón para eliminar el dispositivo en Ajustes, entre Cancelar y Editar.
- Eliminar solo oculta el dispositivo (no es un borrado real).
- Editar actúa sobre todos los campos, excepto Fecha de instalación e Id del equipo, que no se pueden cambiar.

**Cambios**:
- Botones de Ajustes (propietario, administrador, desarrollador): **Cancelar · Eliminar · Editar · Confirmar**.
- **Eliminar**: confirma ("dejará de mostrarse en la app para todos sus usuarios; sus datos no se borran") y guarda
  `settings.deleted = true` (REQ-183; antes `active = false`), `deletedAt` (ISO) y `deletedBy` (correo). La app deja de cargar equipos con `active = false`
  (listado, resumen, mapa) y, si estaba abierto, vuelve al listado. Las Cloud Functions no envían alertas de esos equipos.
  **Recuperar**: poner `systems/<Id>/settings/active = true` en Firebase.
- **Editar**: antes solo bloqueaba los campos de texto; Temperatura y Muestreo no tenían bloqueo y Zona horaria y Horario
  de verano usaban `ng-readonly`, que no aplica a listas. Ahora todos los campos (texto con `ng-readonly`, listas con
  `ng-disabled`) siguen `ajustes.bloqueados`. Instalación e Id del equipo son texto fijo.
- **Cancelar** deshace lo editado sin guardar (copia de los campos al pulsar Editar) y vuelve a bloquear. Confirmar guarda y
  bloquea. Al abrir otro equipo, los ajustes empiezan bloqueados.

**Verificación** (navegador con base simulada, PC y Nevera): campos bloqueados al abrir y editables tras Editar; Cancelar
devuelve el nombre original; Eliminar deja `active = false` con los datos intactos, el equipo sale del listado y no vuelve
al recargar.
