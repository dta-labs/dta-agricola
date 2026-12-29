# REQ-183 - Corrección: equipos que dejaron de verse y estaciones sin datos

| Campo | Valor |
|---|---|
| Estado | **Implementado** (2026-12-21) |
| Alcance | `logic/equipos.js` (`estaOculto`), `core.js` (`ocultarEquipo`, `restaurarEquipo`, consulta de estaciones), `functions/index.js`, `WS/estaciones.php` |
| Pruebas | `ajustes-eliminar-equipo.test.js` (REQ-179.1 y .5), `estaciones-mapa.test.js` (REQ-182.5 y .6) |
| Compilacion | `26.12.21.002` |
| Relacionado | REQ-179 (eliminar = ocultar), REQ-182 (estaciones en el mapa) |

**Problema 1**: dejaron de verse muchos equipos, sobre todo redes de sensores. REQ-179 marcaba un equipo eliminado con
`settings.active = false` y ocultaba todo equipo con `active` en `false`; pero `active` ya existía en los ajustes de los
equipos (la app lo crea en `true` y muchos equipos antiguos lo tienen en `false`), así que se ocultaron equipos que nadie
había eliminado.

**Cambios**:
- Un equipo eliminado se marca con **`settings.deleted = true`** (más `deletedAt` y `deletedBy`). `active` ya no se toca.
- `estaOculto`: `deleted = true`; o `active = false` **solo si además tiene `deletedAt`** (los eliminados mientras se probó
  REQ-179). App y Cloud Functions usan la misma regla.
- Restaurar quita `deleted`, `deletedAt` y `deletedBy` (y pone `active = true` si estaba en `false`).

**Problema 2**: las estaciones se veían en el mapa pero "Parámetros del día" e "Historial" fallaban ("Failed to fetch"). El
`estaciones.php` del servidor todavía es el anterior, sin la cabecera CORS, y el navegador no deja leerlo.

**Cambios**:
- `WS/estaciones.php` responde `Access-Control-Allow-Origin: *` (datos públicos de solo lectura; así funciona desde web.app,
  canales de vista previa, localhost o la red local). **Hay que subirlo al servidor.**
- La app muestra "no se pudo conectar con el servidor de estaciones" en lugar de "Failed to fetch".
