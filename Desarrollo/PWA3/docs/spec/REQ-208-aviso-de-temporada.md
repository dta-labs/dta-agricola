# REQ-208 · Aviso de temporada al iniciar la app (Navidad 2026)

**Estado:** Implementado · compilación 26.12.25.001 · 2026-12-25
**Origen:** el usuario: "Crea un popup que se abra automáticamente al iniciar la app con esta imagen" (felicitación de Navidad 2026 de DTA-Agrícola).

## Comportamiento

- Componente `<dta-aviso-temporada>` (`assets/js/components/comunes/aviso-temporada/`), colocado en `index.html` junto a la ayuda.
- Se abre solo al terminar la pantalla de carga (`#splash`), o a los ~8 s si esta no se oculta.
- Solo dentro de su periodo: del 20 de diciembre de 2026 al 6 de enero de 2027 (fecha local, inclusiva). Fuera de él no aparece.
- Una vez por sesión (`sessionStorage`): las recargas automáticas por actualización no lo repiten.
- Se cierra con la ×, con "Cerrar", tocando fuera de la imagen o con Escape. El foco va a "Cerrar".
- "No volver a mostrar" lo oculta para siempre en ese dispositivo (`localStorage`, clave `dta-aviso-oculto:navidad-2026`).
- La imagen ocupa el alto disponible manteniendo la proporción 4:5 (máx. 520 px de ancho).

## Imagen

`assets/images/avisos/navidad-2026.jpg`: 1080 × 1350, JPEG progresivo de ~234 KB, convertido del PNG original de 5.2 MB para que cargue rápido en el celular.

## Para próximos avisos

Agregar un objeto a `AVISOS` en `aviso-temporada.component.js` con `id`, `imagen`, `alt`, `desde` y `hasta` (`AAAA-MM-DD`). Se muestra el primero vigente que no esté oculto. Cada `id` nuevo vuelve a mostrarse aunque se haya ocultado otro.

## Pruebas

`test/unit/aviso-temporada.test.js` (2): periodo, ocultado, apertura una vez por sesión, "No volver a mostrar" y conexión en `index.html`. Revisado en el navegador (390 × 844 y 1366 × 768): se abre solo, la imagen se ve completa y se cierra tocando fuera.
