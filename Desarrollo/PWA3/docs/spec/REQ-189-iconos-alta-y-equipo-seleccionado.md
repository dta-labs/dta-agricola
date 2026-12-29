# REQ-189 - Iconos en "Agregar equipo" y equipo seleccionado en el mapa

| Campo | Valor |
|---|---|
| Estado | **Implementado** (2026-12-21) |
| Alcance | `index.html` (`#modalNuevoEquipo`, paso 1), `core.js` (`marcarEquipoSeleccionado`), `css/style.css` |
| Pruebas | 2 en `test/unit/mapa-y-alta-iconos.test.js` |
| Compilacion | `26.12.21.010`; contraste en `26.12.21.011` y `26.12.21.012` |
| Relacionado | REQ-088 (marcador de equipo), REQ-111 (iconos del listado), REQ-161 (rejilla del alta) |

1. **Agregar equipo**: las fotos (Pv66, AG7-Xtreme, Gateway, sensores, Eq1) se cambian por los mismos iconos del
   listado de equipos: pivote dibujado, parcela, red de sensores, copo de nieve, flor (invernadero) y bomba, en gris.
2. **Equipo seleccionado en el mapa**: su marcador emite dos ondas elípticas muy suaves desde el pie del pin, del color
   de su estado (2.8 s, desfasadas), y el pin lleva un halo blanco. Con "reducir movimiento" del sistema operativo queda
   un anillo fijo. La clase `marcador-equipo-seleccionado` se pone al seleccionar el equipo, al crear su marcador y
   cada vez que cambia su icono.

**Ajuste (26.12.21.011)**: las ondas no se notaban. Ahora: trazo de 3 px del color del estado con borde blanco y
sombra oscura, relleno translúcido del mismo color, empiezan opacas y llegan a 4.2 veces su tamaño (cada 1.2 s); el pin
seleccionado lleva un anillo del color del estado y otro blanco. Se distinguen sobre satélite, calles y fondo gris.

**Ajuste (26.12.21.012)**: el pin seleccionado vuelve a su aspecto normal (sin doble borde) y el borde blanco de la onda
pasa a 1 px, solo para que se distinga del fondo.

Probado en el navegador con Firebase simulado.
