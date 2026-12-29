# REQ-181 - Ventana Notificaciones: acordeón y "Avisos de todos los equipos"

| Campo | Valor |
|---|---|
| Estado | **Implementado** (2026-12-21) |
| Alcance | `index.html` (`#modalNotificaciones`), `core.js` (`seccionesBandeja`, `alternarSeccionBandeja`, `abrirNotificaciones`, `accedeATodosLosEquipos`, `avisosDeTodos`, `alternarAvisosDeTodos`, `avisosPermitidos`, `processingAlerts`), `css/ventana.css` |
| Pruebas | 3 en `test/unit/bandeja-acordeon.test.js` |
| Compilacion | `26.12.20.011` |
| Relacionado | REQ-101 (bandeja), REQ-180 (administrador y desarrollador ven todos los equipos) |

**Pedido**:
- Mostrar/ocultar las notificaciones como acordeón: **Sin leer** abiertas por defecto, **Historial** cerrado por defecto.
- En Preferencias, interruptor **"Avisos de todos los equipos"**, solo para administrador y desarrollador.

**Cambios**:
- Los títulos "Sin leer" e "Historial" son botones (`aria-expanded`) que abren y cierran su lista, con el número de
  notificaciones y una flecha. Cada vez que se abre la ventana vuelven a Sin leer abierto e Historial cerrado. "Borrar
  historial" se ve con el Historial abierto.
- "Avisos de todos los equipos" solo aparece si `profile.role` es administrador o desarrollador. Está **apagado por defecto**
  y se guarda en este dispositivo, por usuario (`localStorage` `avisosTodosLosEquipos:<correo>`).
  - Apagado: la app no genera avisos (bandeja ni alarma) de los equipos a los que el usuario no está vinculado (los que ve
    solo por su rol). Sí de los equipos en su `users/{email}/systems`, si tuviera.
  - Encendido: con la app abierta recibe los avisos de todos los equipos, con sonido si "Reproducir sonido" está activo.
- Las notificaciones push no cambian: administrador y desarrollador no las reciben (no están vinculados).

**Verificación** (navegador con base simulada): al abrir, Sin leer visible e Historial oculto; los clics los alternan; al
reabrir vuelven al estado inicial; el interruptor aparece para administrador y desarrollador y no para un usuario normal.
