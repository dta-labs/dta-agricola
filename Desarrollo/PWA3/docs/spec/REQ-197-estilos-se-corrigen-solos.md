# REQ-197 · Estilos que no se cargaban sin recargar a mano

**Estado:** Implementado · compilación 26.12.21.018 · 2026-12-21
**Síntoma:** "Decisiones de hoy" se veía sin estilos (iconos grandes, sin tarjetas) hasta recargar a la fuerza.

## Causa

- El service worker (`firebase-messaging-sw.js`, REQ-153) sirve los archivos con `?v=` **solo desde su copia guardada**, sin volver a la red: una versión nueva siempre tiene una URL nueva.
- Si una copia se guardó con contenido viejo bajo una versión nueva, se queda así para siempre. Pasa, por ejemplo, si se publica mientras los archivos todavía están cambiando: `tablero.css?v=26.12.21.016` se publicó antes de llevar los estilos de las decisiones.
- La recarga forzada salta el service worker solo esa vez. Por eso había que refrescar una y otra vez.

## Corrección

1. **Estilos y plantillas se corrigen solos.** Para `.css` y `.html` con `?v=` se sirve la copia (el arranque sigue siendo rápido) y además se consulta la red en segundo plano para renovarla. Si la copia estaba mal, la siguiente apertura ya sale bien. Los `.js` siguen solo con la copia, porque pesan más.
2. **`CACHE_NAME` v1.16.** Borra una vez todas las copias guardadas. La app recarga una sola vez al actualizarse (REQ-153).
3. **Versión nueva** (26.12.21.018) para todos los archivos modificados hoy: `style.css`, `core.js`, `tablero.css`, `tablero.js`, `tablero.component.js` (y su plantilla), `equipos.js`, `agua.js`, `decision.js`, `satelite.js` y `version.js`.

## Regla de trabajo

Las versiones (`?v=`) se suben como **último paso** de cada entrega, cuando los archivos ya no van a cambiar. Conviene publicar solo después de recibir la entrega completa.

## Pruebas

1 nueva en `test/unit/arranque-actualizacion.test.js`. Total: 687 pruebas.
